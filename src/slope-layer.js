// Steep-slope shading for avalanche terrain, drawn by the globe from World Terrain normals.
// Classes follow the usual avalanche slope maps: avalanches mostly release between 30° and 45°.
// This is terrain steepness only, not an avalanche forecast.
export const SLOPE_CLASSES = Object.freeze([
  Object.freeze({ key: "slope30", min: 30, max: 35, color: "#f2d230" }),
  Object.freeze({ key: "slope35", min: 35, max: 40, color: "#f08a24" }),
  Object.freeze({ key: "slope40", min: 40, max: 45, color: "#d7263d" }),
  Object.freeze({ key: "slope45", min: 45, max: 90, color: "#8e3ab5" }),
]);
export const SLOPE_ALPHA = 0.6;
export const SLOPE_RAMP_WIDTH = 900;

// The globe shader samples the ramp at slope / 90°, so one texel covers 0.1°.
export function slopeRampPixels(width = SLOPE_RAMP_WIDTH) {
  const pixels = new Uint8ClampedArray(width * 4);
  for (let x = 0; x < width; x += 1) {
    const degrees = (x + 0.5) * 90 / width;
    const slopeClass = SLOPE_CLASSES.find(entry => degrees >= entry.min && degrees < entry.max);
    if (!slopeClass) continue;
    const hex = slopeClass.color.slice(1);
    pixels.set([0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16)).concat(Math.round(SLOPE_ALPHA * 255)), x * 4);
  }
  return pixels;
}

export function createSlopeLayer(Cesium, scene) {
  let material = null;
  return {
    setVisible(visible) {
      if (visible && !material) {
        const canvas = document.createElement("canvas");
        canvas.width = SLOPE_RAMP_WIDTH; canvas.height = 1;
        canvas.getContext("2d").putImageData(new ImageData(slopeRampPixels(), SLOPE_RAMP_WIDTH, 1), 0, 0);
        // A data URL, not the canvas: Cesium then draws its default texture until the ramp is
        // ready, while a canvas leaves the sampler empty for one frame and stops the render loop.
        material = Cesium.Material.fromType("SlopeRamp", { image: canvas.toDataURL("image/png") });
      }
      scene.globe.material = visible ? material : undefined;
      scene.requestRender();
    },
  };
}
