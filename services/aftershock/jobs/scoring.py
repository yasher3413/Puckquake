"""Scoring changes after the final horn.

The NHL often adds or moves an assist, or changes a scorer, hours after a
game ends. The live worker only sees changes while it polls a game, so
those later changes never reached the stored goals, and assists and points
fell behind NHL.com. This refetches the play-by-play of recently finished
games, reloads their plays and players, and updates each stored goal's
scorer, assists, and goalie to what the league now has.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import structlog
from sqlalchemy import select

from aftershock.db.models import Game, Tremor
from aftershock.db.session import session_scope
from aftershock.ingest.load import player_rows, replace_plays, upsert_players
from aftershock.live import persist as P
from aftershock.live.state import hockey_night
from aftershock.nhl.client import NhlClient
from aftershock.nhl.parse import FINISHED_STATES, Play, parse_play_by_play

log = structlog.get_logger(__name__)

CREDIT = ("scorer_id", "assist1_id", "assist2_id", "goalie_id")


def credit_changes(stored: dict[str, Any], play: Play) -> dict[str, Any]:
    """The credit fields where the league's play now differs from the stored goal."""
    return {a: getattr(play, a) for a in CREDIT if stored.get(a) != getattr(play, a)}


async def run_scoring_changes(season: int, *, days: int | None = 7) -> dict[str, Any]:
    """Bring stored goals in line with the league's latest scoring for the
    last ``days`` nights (every finished game of the season when None)."""
    from datetime import UTC, datetime

    async with session_scope() as s:
        q = select(Game.id).where(
            Game.season == season,
            Game.game_type.in_((2, 3)),
            Game.state.in_(tuple(FINISHED_STATES)),
        )
        if days is not None:
            since = hockey_night(datetime.now(UTC)) - timedelta(days=days)
            q = q.where(Game.night_date >= since)
        game_ids = list((await s.execute(q.order_by(Game.id))).scalars())
    changed_goals = 0
    games_changed = 0
    async with NhlClient() as client:
        for gid in game_ids:
            raw = await client.play_by_play(gid, use_cache=False)
            if raw.get("gameState") not in FINISHED_STATES:
                continue
            parsed = parse_play_by_play(raw)
            goals = {p.event_id: p for p in parsed.plays if p.type == "goal"}
            async with session_scope() as s:
                conn = await s.connection()
                await replace_plays(conn, [parsed], keep_raw=True)
                await upsert_players(s, player_rows(parsed))
                rows = (
                    await s.execute(
                        select(
                            Tremor.id, Tremor.event_id, *(getattr(Tremor, a) for a in CREDIT)
                        ).where(Tremor.game_id == gid)
                    )
                ).all()
                n = 0
                for tid, eid, *credit in rows:
                    play = goals.get(eid)
                    if play is None:
                        continue
                    changes = credit_changes(dict(zip(CREDIT, credit, strict=True)), play)
                    if changes:
                        await P.update_attribution(s, tid, changes)
                        n += 1
            if n:
                games_changed += 1
                changed_goals += n
                log.info("scoring.changed", game=gid, goals=n)
    if changed_goals:
        async with session_scope() as s:
            await P.refresh_ppa_view(s)
    stats = {"games": len(game_ids), "games_changed": games_changed, "goals": changed_goals}
    log.info("scoring.done", season=season, **stats)
    return stats
