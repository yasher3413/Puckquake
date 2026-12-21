import { contrast, PAPER, PRINT, teamPaint } from "./teamColor";

// Every club's primary color, as served by the api.
const PRIMARIES =
  "FC4C02 FFB81C 003087 CE1126 002654 C8102E CF0A2C 6F263D 006847 041E42 111111 154734 AF1E2D 00539B 0038A8 C52032 F74902 FCB514 001628 006D75 002F87 002868 00205B 6CACE4 B4975A".split(
    " ",
  );

it.each(PRIMARIES)("header text reads on #%s", (hex) => {
  const paint = teamPaint(`#${hex}`);
  expect([PAPER, PRINT]).toContain(paint.text);
  expect(contrast(paint.background, paint.text)).toBeGreaterThanOrEqual(4.5);
});
