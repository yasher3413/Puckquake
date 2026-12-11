from aftershock.jobs.repair import scores_consistent


def test_a_goal_adds_one_to_the_scoring_side_only() -> None:
    assert scores_consistent("ANA", "ANA", {"home": 4, "away": 3}, {"home": 5, "away": 3})
    assert scores_consistent("OTT", "ANA", {"home": 0, "away": 0}, {"home": 0, "away": 1})
    # The two ANA-OTT tremors from 2026-11-01 that a restored goal broke.
    assert not scores_consistent("OTT", "ANA", {"home": 5, "away": 3}, {"home": 0, "away": 1})
    assert not scores_consistent("ANA", "ANA", {"home": 0, "away": 1}, {"home": 6, "away": 3})
    assert not scores_consistent("WSH", "CAR", {"home": 0, "away": 2}, {"home": 0, "away": 2})
