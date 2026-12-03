import test from "node:test";
import assert from "node:assert/strict";
import { SLOPE_ALPHA, SLOPE_CLASSES, SLOPE_RAMP_WIDTH, slopeRampPixels } from "../src/slope-layer.js";
import { translate } from "../src/i18n.js";

const texel = degrees => {
  const pixels = slopeRampPixels(), x = Math.floor(degrees / 90 * SLOPE_RAMP_WIDTH) * 4;
  return [...pixels.slice(x, x + 4)];
};

test("slopes under 30° stay transparent and each avalanche class has its colour", () => {
  for (const degrees of [0, 15, 29.9]) assert.equal(texel(degrees)[3], 0, `${degrees}°`);
  const alpha = Math.round(SLOPE_ALPHA * 255);
  for (const [degrees, color] of [[30.05, "#f2d230"], [37, "#f08a24"], [44.9, "#d7263d"], [60, "#8e3ab5"]]) {
    const hex = color.slice(1);
    assert.deepEqual(texel(degrees), [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16)).concat(alpha), `${degrees}°`);
  }
});

test("slope classes are contiguous from 30° and labelled in both languages", () => {
  assert.equal(SLOPE_CLASSES[0].min, 30);
  SLOPE_CLASSES.slice(1).forEach((entry, index) => assert.equal(entry.min, SLOPE_CLASSES[index].max));
  for (const language of ["bg", "en"]) {
    for (const key of ["steepSlopesLayer", "legendInfoSlopes", "slopeClasses", ...SLOPE_CLASSES.map(entry => entry.key)]) {
      assert.notEqual(translate(language, key), key, `${language}:${key}`);
    }
  }
});
