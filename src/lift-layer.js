// The lifts and tows: a dark halo under every line, a solid green line for a lift that runs
// and a red dashed line for one that does not. Lines are built once; the layer switches only
// toggle the per-line `show` attribute, so nothing flickers.
import { LIFT_COLORS } from "./map-markers.js?v=vitosha-lifts-20261207";

const HALO = "#10151f";
const PICK_SIZE = 14;

export function createLiftLayer(Cesium, scene) {
  let solid = null, dashed = null, instances = [], visible = new Set(), applied = null, signature = "";
  const primitives = () => [solid, dashed].filter(Boolean);

  function applyStyle() {
    const built = primitives();
    if (!built.length || !built.every(primitive => primitive.ready) || applied === visible) return;
    for (const { primitive, id } of instances) {
      const attributes = primitive.getGeometryInstanceAttributes(id);
      const show = visible.has(id.liftLine.id);
      if (Boolean(attributes.show[0]) !== show) attributes.show = Cesium.ShowGeometryInstanceAttribute.toValue(show, attributes.show);
    }
    built.forEach(primitive => { primitive.show = visible.size > 0; });
    applied = visible;
    scene.requestRender();
  }
  const removeListener = scene.postRender.addEventListener(applyStyle);

  function instance(line, positions, width, color) {
    const id = { liftLine: line };
    const attributes = { show: new Cesium.ShowGeometryInstanceAttribute(false) };
    if (color) attributes.color = Cesium.ColorGeometryInstanceAttribute.fromColor(Cesium.Color.fromCssColorString(color).withAlpha(color === HALO ? 0.72 : 1));
    return { id, geometry: new Cesium.GeometryInstance({ id, geometry: new Cesium.GroundPolylineGeometry({ positions, width }), attributes }) };
  }
  function clear() {
    primitives().forEach(primitive => scene.groundPrimitives.remove(primitive));
    solid = null; dashed = null; instances = []; applied = null;
  }

  return {
    /** `features`: the lift GeoJSON features; a lift's `class` sets its width, its `status` its line. */
    setLines(features) {
      const next = features.map(feature => `${feature.properties.id}:${feature.properties.status}:${feature.geometry.coordinates.length}`).join("|");
      if (next === signature) return;
      signature = next;
      clear();
      const halos = [], running = [], stopped = [];
      for (const feature of features) {
        const { id, status } = feature.properties, wide = feature.properties.class === "lift";
        const positions = Cesium.Cartesian3.fromDegreesArray(feature.geometry.coordinates.flatMap(point => [point[0], point[1]]));
        const line = { kind: "lift", id };
        halos.push(instance(line, positions, wide ? 7.5 : 6, HALO));
        if (status === "open") running.push(instance(line, positions, wide ? 4 : 3, LIFT_COLORS.open));
        else stopped.push(instance(line, positions, wide ? 4 : 3, null));
      }
      const solidInstances = [...halos, ...running];
      if (solidInstances.length) solid = scene.groundPrimitives.add(new Cesium.GroundPolylinePrimitive({
        geometryInstances: solidInstances.map(item => item.geometry),
        appearance: new Cesium.PolylineColorAppearance({ translucent: true }),
        classificationType: Cesium.ClassificationType.TERRAIN,
      }));
      if (stopped.length) dashed = scene.groundPrimitives.add(new Cesium.GroundPolylinePrimitive({
        geometryInstances: stopped.map(item => item.geometry),
        appearance: new Cesium.PolylineMaterialAppearance({ material: Cesium.Material.fromType("PolylineDash", {
          color: Cesium.Color.fromCssColorString(LIFT_COLORS.closed), gapColor: Cesium.Color.TRANSPARENT, dashLength: 11,
        }) }),
        classificationType: Cesium.ClassificationType.TERRAIN,
      }));
      instances = [...solidInstances.map(item => ({ ...item, primitive: solid })), ...stopped.map(item => ({ ...item, primitive: dashed }))];
      applyStyle();
      scene.requestRender();
    },
    /** Ids of the lifts to show; an empty list hides the layer. */
    setVisible(ids) {
      visible = new Set(ids);
      applyStyle();
      scene.requestRender();
    },
    /** Keep the lifts above the route and trail lines that are rebuilt after them. */
    raise() { primitives().forEach(primitive => scene.groundPrimitives.raiseToTop(primitive)); },
    pick(position) {
      if (!visible.size || !primitives().some(primitive => primitive.ready && primitive.show)) return null;
      const line = scene.pick(position, PICK_SIZE, PICK_SIZE)?.id?.liftLine;
      return line && visible.has(line.id) ? line : null;
    },
    destroy() {
      removeListener();
      clear();
    },
  };
}
