import { test, expect, fixture } from "./fixtures";
import type { GameResponse } from "../src/api/types.gen";

test("a scheduled game without a projection does not display a fake box score", async ({
  page,
}) => {
  const game = fixture("game-2026020007") as GameResponse;
  game.game.state = "FUT";
  game.preview = null;
  await page.route("**/api/games/2026020007", (route) => route.fulfill({ json: game }));
  await page.goto("/game/2026020007");
  await expect(page.getByText("Game projections are unavailable.")).toBeVisible();
  await expect(page.getByText("Expected goals")).toHaveCount(0);
});

test("a schedule error can be retried without leaving the night", async ({ page }) => {
  await page.route("**/api/games?date=*", (route) => route.fulfill({ status: 404, json: {} }), {
    times: 1,
  });
  await page.goto("/night/2026-09-30");
  await page.getByRole("button", { name: "Try again" }).click({ timeout: 5000 });
  await expect(page.locator('a[href^="/game/"]')).toHaveCount(3);
});
