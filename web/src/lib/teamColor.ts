function channels(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number | null {
  const rgb = channels(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast between two hex colors, 1 when either cannot be read. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  if (la == null || lb == null) return 1;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The team color to paint as a tick. Navy and black primaries vanish on the
 * dark arena floor, and white or gold ones on fresh ice; fall back to the
 * secondary color when it stands out better.
 */
export function teamTickColor(
  primary: string,
  secondary: string | null | undefined,
  dark: boolean,
): string {
  const lp = luminance(primary);
  const ls = secondary ? luminance(secondary) : null;
  if (lp == null || ls == null) return primary;
  if (dark && lp < 0.05 && ls > lp) return secondary!;
  if (!dark && lp > 0.6 && ls < lp) return secondary!;
  return primary;
}

export const PAPER = "#ffffff";
export const PRINT = "#0b141b";

/** A page header in the team's color, with whichever of white or near-black
 * reads best on it. */
export function teamPaint(primary: string): { background: string; text: string; onDark: boolean } {
  const onDark = contrast(primary, PAPER) >= contrast(primary, PRINT);
  return { background: primary, text: onDark ? PAPER : PRINT, onDark };
}
