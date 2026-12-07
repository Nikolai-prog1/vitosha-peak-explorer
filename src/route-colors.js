// A passport route is drawn in the colour of its waymarking, as recorded in the passport
// ("Лятна лентова маркировка, зелен цвят" → green). A route without a recorded marking keeps
// a neutral line, like a modelled approach.
export const NEUTRAL_ROUTE_COLOR = "#f3efe4";

export function passportColor(trail) {
  const swatch = trail?.marking_swatch;
  return typeof swatch === "string" && /^#[0-9a-f]{6}$/i.test(swatch) ? swatch : NEUTRAL_ROUTE_COLOR;
}

/** Dark or white ink for a glyph drawn on `hex`, by WCAG relative luminance. */
export function inkOn(hex) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  // Contrast with #1b1b1b vs. with white: pick the larger.
  return (luminance + 0.05) / (0.0109 + 0.05) >= 1.05 / (luminance + 0.05) ? "#1b1b1b" : "#ffffff";
}
