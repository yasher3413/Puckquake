from aftershock.jobs.repair import scores_consistent


def test_a_goal_adds_one_to_the_scoring_side_only() -> None:
    assert scores_consistent("ANA", "ANA", {"home": 4, "away": 3}, {"home": 5, "away": 3})
    assert scores_consistent("OTT", "ANA", {"home": 0, "away": 0}, {"home": 0, "away": 1})
    # The two ANA-OTT tremors from 2026-11-01 that a restored goal broke.
    assert not scores_consistent("OTT", "ANA", {"home": 5, "away": 3}, {"home": 0, "away": 1})
    assert not scores_consistent("ANA", "ANA", {"home": 0, "away": 1}, {"home": 6, "away": 3})
    assert not scores_consistent("WSH", "CAR", {"home": 0, "away": 2}, {"home": 0, "away": 2})


def test_odds_history_keeps_only_the_recomputed_runs_of_a_recomputed_night() -> None:
    from datetime import UTC, datetime, timedelta

    from aftershock.api.queries import prefer_recomputed

    night = datetime(2026, 11, 2, 1, 0, tzinfo=UTC)  # Nov 1, 8 p.m. Eastern
    other = datetime(2026, 11, 3, 1, 0, tzinfo=UTC)
    later = datetime(2026, 12, 11, 5, 0, tzinfo=UTC)
    rows = [
        (1, night, night, "goal", "live"),
        (2, night + timedelta(minutes=5), night + timedelta(minutes=5), "goal", "live"),
        (3, other, other, "goal", "live"),
        (9, night + timedelta(minutes=1), later, "goal", "redone"),
    ]
    kept = prefer_recomputed(rows)
    assert [r[0] for r in kept] == [3, 9]
