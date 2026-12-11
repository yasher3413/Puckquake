"""Repair tremors measured from a wrong game state.

Before the engine handled goals the feed restores out of order (see
``SeasonEngine._restore``), a restored goal rewound the game to the score it
was scored at, so that goal and the next one were measured from the wrong
state. Such a tremor is easy to spot: its score before and after do not
differ by exactly the goal. This finds the nights that hold one, recomputes
them from the final play-by-play (tremor ids are kept, so links still
work), refreshes the season leaderboards, and rewrites those nights' recaps.
"""

from __future__ import annotations

from datetime import date
from typing import Any

import structlog
from sqlalchemy import select

from aftershock.db.models import Game, Recap, Tremor
from aftershock.db.session import session_scope

log = structlog.get_logger(__name__)


def scores_consistent(team: str, home: str, before: dict[str, int], after: dict[str, int]) -> bool:
    """A goal adds one to the scoring side and nothing to the other."""
    side, other = ("home", "away") if team == home else ("away", "home")
    return after.get(side) == before.get(side, -9) + 1 and after.get(other) == before.get(other)


async def bad_tremors(season: int) -> list[tuple[int, date]]:
    """(tremor id, night) for every standing goal whose scores do not add up."""
    async with session_scope() as s:
        rows = (
            await s.execute(
                select(
                    Tremor.id,
                    Tremor.night_date,
                    Tremor.team,
                    Game.home,
                    Tremor.score_before,
                    Tremor.score_after,
                )
                .join(Game, Game.id == Tremor.game_id)
                .where(
                    Tremor.season == season,
                    Tremor.shootout.is_(False),
                    Tremor.overturned.is_(False),
                )
            )
        ).all()
    return [
        (tid, night)
        for tid, night, team, home, before, after in rows
        if not scores_consistent(team, home, before, after)
    ]


async def repair_tremors(season: int, *, dry_run: bool = False) -> dict[str, Any]:
    from aftershock.jobs.precompute import SeasonPrecompute
    from aftershock.live.persist import refresh_ppa_view
    from aftershock.recap.generate import generate_recap

    bad = await bad_tremors(season)
    nights = sorted({n for _, n in bad})
    log.info("repair.found", season=season, tremors=len(bad), nights=[str(n) for n in nights])
    if dry_run or not nights:
        return {"tremors": [t for t, _ in bad], "nights": [str(n) for n in nights]}
    stats = await SeasonPrecompute(season).run(only=set(nights), force=True)
    async with session_scope() as s:
        await refresh_ppa_view(s)
        with_recap = set(
            (await s.execute(select(Recap.night_date).where(Recap.night_date.in_(nights))))
            .scalars()
            .all()
        )
    for night in nights:
        if night in with_recap:
            await generate_recap(night)
    left = await bad_tremors(season)
    log.info("repair.done", season=season, still_bad=len(left), **stats)
    return {
        "tremors": [t for t, _ in bad],
        "nights": [str(n) for n in nights],
        "recomputed": stats,
        "still_bad": [t for t, _ in left],
    }
