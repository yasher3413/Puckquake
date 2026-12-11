from types import SimpleNamespace

from aftershock.jobs.scoring import credit_changes


def test_an_assist_added_after_the_game_is_picked_up() -> None:
    """LAK-ANA, Nov 28: the league added two assists to goal 533 after the
    game; the stored goal had none."""
    stored = {"scorer_id": 8482155, "assist1_id": None, "assist2_id": None, "goalie_id": 1}
    play = SimpleNamespace(scorer_id=8482155, assist1_id=8476879, assist2_id=8478550, goalie_id=1)
    assert credit_changes(stored, play) == {"assist1_id": 8476879, "assist2_id": 8478550}  # type: ignore[arg-type]
    same = {**stored, "assist1_id": 8476879, "assist2_id": 8478550}
    assert credit_changes(same, play) == {}  # type: ignore[arg-type]
