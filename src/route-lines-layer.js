// The "routes" map layers: every modelled summit approach and every passport track, in one
// ground batch. Lines are built once; layer switches and the route filter only toggle the
// per-line `show` attribute, so nothing flickers while the user filters.

export const APPROACH_LINE_COLOR = "#f3efe4"; // Neutral: an approach is not an official waymarked trail.
const HALO = "#10151f";
const PICK_SIZE = 14;

export function createRouteLinesLayer(Cesium, scene) {
  let primitive = null, instances = [], visible = new Set(), applied = null;
  let lines = [];

  function applyStyle() {
    if (!primitive?.ready || applied === visible) return;
    for (const { id } of instances) {
      const attributes = primitive.getGeometryInstanceAttributes(id);
      const show = visible.has(id.routeLine.key);
      if (Boolean(attributes.show[0]) !== show) attributes.show = Cesium.ShowGeometryInstanceAttribute.toValue(show, attributes.show);
    }
    primitive.show = visible.size > 0;
    applied = visible;
    scene.requestRender();
  }
  const removeListener = scene.postRender.addEventListener(applyStyle);

  function instance(line, positions, width, color) {
    const id = { routeLine: line };
    return {
      id,
      geometry: new Cesium.GeometryInstance({
        id,
        geometry: new Cesium.GroundPolylineGeometry({ positions, width }),
        attributes: {
          color: Cesium.ColorGeometryInstanceAttribute.fromColor(Cesium.Color.fromCssColorString(color).withAlpha(color === HALO ? 0.72 : 1)),
          show: new Cesium.ShowGeometryInstanceAttribute(false),
        },
      }),
    };
  }

  return {
    /** `next`: [{ key, kind: "approach" | "passport", id, coordinates: [[lon, lat], ...], color }] */
    setLines(next) {
      const signature = next.map(line => `${line.key}:${line.color}:${line.coordinates.length}`).join("|");
      if (signature === lines.signature) return;
      lines = Object.assign([...next], { signature });
      if (primitive) scene.groundPrimitives.remove(primitive);
      primitive = null; instances = []; applied = null;
      if (!lines.length) return;
      const halos = [], cores = [];
      for (const line of lines) {
        if (line.coordinates.length < 2) continue;
        const positions = Cesium.Cartesian3.fromDegreesArray(line.coordinates.flatMap(point => [point[0], point[1]]));
        const wide = line.kind === "passport";
        halos.push(instance(line, positions, wide ? 7 : 5, HALO));
        cores.push(instance(line, positions, wide ? 4.5 : 2.6, line.color));
      }
      instances = [...halos, ...cores];
      primitive = scene.groundPrimitives.add(new Cesium.GroundPolylinePrimitive({
        geometryInstances: instances.map(item => item.geometry),
        appearance: new Cesium.PolylineColorAppearance({ translucent: true }),
        classificationType: Cesium.ClassificationType.TERRAIN,
      }));
      applyStyle();
      scene.requestRender();
    },
    /** Keys of the lines to show; an empty set hides the layer. */
    setVisible(keys) {
      visible = new Set(keys);
      applyStyle();
      scene.requestRender();
    },
    pick(position) {
      if (!primitive?.ready || !primitive.show) return null;
      // A thin line on a phone needs room: pick within a small square around the finger or pointer.
      const line = scene.pick(position, PICK_SIZE, PICK_SIZE)?.id?.routeLine;
      return line && visible.has(line.key) ? line : null;
    },
    destroy() {
      removeListener();
      if (primitive) scene.groundPrimitives.remove(primitive);
    },
  };
}
