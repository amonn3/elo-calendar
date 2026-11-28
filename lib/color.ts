// Calendar colors are stored as #rrggbb. The wheel walks OKLCH hues at a fixed lightness and chroma, so every hue reads with similar weight.
export const WHEEL_LIGHTNESS = 0.62;
export const WHEEL_CHROMA = 0.15;
// Below this chroma a color is effectively gray and has no meaningful position on the wheel.
const GRAY_CHROMA = 0.03;
export const isHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);
// Accepts "#abc", "abc", "#aabbcc" or "aabbcc" in any case; returns lowercase "#aabbcc" or null.
export function normalizeHex(input: string): string | null {
  const value = input.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(value)) return `#${[...value].map(c => c + c).join('')}`;
  return /^[0-9a-f]{6}$/.test(value) ? `#${value}` : null;
}
const toLinear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toGamma = (c: number) => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
function oklchToLinearRgb(l: number, c: number, h: number) {
  const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, s_ = (l - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_];
}
const inGamut = (rgb: number[]) => rgb.every(v => v >= -1e-4 && v <= 1 + 1e-4);
// Out-of-gamut hues keep their hue and lightness and lose chroma until they fit in sRGB.
export function oklchToHex(l: number, c: number, h: number) {
  let low = 0, high = c, rgb = oklchToLinearRgb(l, c, h);
  if (!inGamut(rgb)) { for (let i = 0; i < 20; i++) { const mid = (low + high) / 2; if (inGamut(oklchToLinearRgb(l, mid, h))) low = mid; else high = mid; } rgb = oklchToLinearRgb(l, low, h); }
  return `#${rgb.map(v => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, '0')).join('')}`;
}
export function hexToOklch(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_, A = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_, B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
  return { l: L, c: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
}
// Any hue from 0 to 359 on the wheel, as the hex the calendar will store.
export const wheelHex = (hue: number) => oklchToHex(WHEEL_LIGHTNESS, WHEEL_CHROMA, ((Math.round(hue) % 360) + 360) % 360);
// Where a hex sits on the wheel, or null for grays.
export function wheelHue(hex: string) { const { c, h } = hexToOklch(hex); return c < GRAY_CHROMA ? null : Math.round(h) % 360; }
// Legacy colors are CSS class names (purple, rose, …); hex colors render through the .tone class plus a generated per-color rule.
export const toneClass = (color: string | null | undefined) => !color ? '' : isHexColor(color) ? `tone tone-${color.slice(1)}` : color;
// Only validated #rrggbb values reach the stylesheet, so the generated CSS cannot carry anything else.
export const toneRules = (colors: (string | null | undefined)[]) => [...new Set(colors.filter(isHexColor))].map(c => `.tone-${c.slice(1)}{--c:${c}}`).join('');
