import { withAbort } from "./requests.js?v=vitosha-planning-20261005";
import { availableMapViewport, cameraFramePose, createFrameScheduler, placeFramePoint, popupPlacement, routeFramePoints } from "./map-framing.js?v=vitosha-trails-20261119-4";
import { createMarkedTrailLayer } from "./marked-trail-layer.js?v=vitosha-polish-20261120";
import { createSlopeLayer } from "./slope-layer.js?v=vitosha-slopes-20261203";

const HOME = { longitude: 23.283, latitude: 42.5585, height: 2000, range: 11000, heading: -24, pitch: -43 };
let cesiumLoadPromise;

export function loadCesium() {
  if (window.Cesium) return Promise.resolve(window.Cesium);
  if (cesiumLoadPromise) return cesiumLoadPromise;
  const base = document.querySelector("[data-cesium-base]")?.getAttribute("data-cesium-base");
  if (!base) return Promise.reject(new Error("Липсва адресът на картния модул / Map module location is missing"));
  window.CESIUM_BASE_URL = base;
  cesiumLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      cesiumLoadPromise = null;
      reject(new Error("Картният модул не се зареди / Map module did not load"));
    };
    const timeout = window.setTimeout(fail, 20000);
    script.src = `${base}Cesium.js?v=vitosha-slopes-20261203`;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.Cesium) resolve(window.Cesium);
      else fail();
    };
    document.head.append(script);
  });
  return cesiumLoadPromise;
}

function radians(value) {
  return window.Cesium.Math.toRadians(value);
}

function viewTarget(viewer, { longitude, latitude, height = 1900, range, heading, pitch }, duration = 0) {
  const Cesium = window.Cesium;
  const target = Cesium.Cartesian3.fromDegrees(longitude, latitude, height);
  const sphere = new Cesium.BoundingSphere(target, 0);
  const offset = new Cesium.HeadingPitchRange(radians(heading), radians(pitch), range);
  if (duration) viewer.camera.flyToBoundingSphere(sphere, { offset, duration });
  else viewer.camera.viewBoundingSphere(sphere, offset);
}

function pickedCoordinates(viewer, movement) {
  const Cesium = window.Cesium;
  const ray = viewer.camera.getPickRay(movement);
  const position = ray && viewer.scene.globe.pick(ray, viewer.scene);
  if (!position) return null;
  const point = Cesium.Cartographic.fromCartesian(position);
  return { lon: Cesium.Math.toDegrees(point.longitude), lat: Cesium.Math.toDegrees(point.latitude), height: point.height };
}

export function createRouteLayer(Cesium, entities) {
  const routes = new Map();
  const material = candidate => candidate.approximate
    ? new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.fromCssColorString(candidate.color), dashLength: 18 })
    : Cesium.Color.fromCssColorString(candidate.color);

  return (candidates) => {
    const visibleIds = new Set();
    for (const candidate of candidates) {
      if (candidate.path.length < 2) continue;
      const id = candidate.id;
      const coordinates = candidate.path.flatMap((point) => [point[0], point[1]]);
      const width = candidate.active ? 6 : 4.5;
      const approximate = candidate.approximate === true;
      visibleIds.add(id);
      const current = routes.get(id);

      if (!current) {
        const entity = entities.add({ id: `route:${id}`, polyline: {
          positions: Cesium.Cartesian3.fromDegreesArray(coordinates),
          width,
          material: material(candidate),
          clampToGround: true,
        } });
        routes.set(id, { entity, coordinates, width, color: candidate.color, approximate });
        continue;
      }

      // Recreating a ground-clamped entity restarts its asynchronous geometry build.
      // Leave unchanged geometry alone, even if React supplies new array objects.
      const sameCoordinates = current.coordinates.length === coordinates.length
        && current.coordinates.every((value, index) => value === coordinates[index]);
      if (!sameCoordinates) {
        current.entity.polyline.positions = Cesium.Cartesian3.fromDegreesArray(coordinates);
        current.coordinates = coordinates;
      }
      if (current.width !== width) {
        current.entity.polyline.width = width;
        current.width = width;
      }
      if (current.color !== candidate.color || current.approximate !== approximate) {
        current.entity.polyline.material = material(candidate);
        current.color = candidate.color;
        current.approximate = approximate;
      }
    }

    for (const [id, route] of routes) {
      if (visibleIds.has(id)) continue;
      entities.remove(route.entity);
      routes.delete(id);
    }
  };
}

export async function createCesiumMap(container, accessToken, callbacks) {
  const controller = new AbortController();
  const relay = () => controller.abort(callbacks.signal.reason);
  if (callbacks.signal?.aborted) relay();
  else callbacks.signal?.addEventListener("abort", relay, { once: true });
  const deadline = window.setTimeout(() => controller.abort(new DOMException("Map startup timed out", "TimeoutError")), 20000);
  let Cesium, imagery, terrain;
  try {
    Cesium = await withAbort(loadCesium(), controller.signal);
    Cesium.Ion.defaultAccessToken = accessToken;
    // Aerial imagery has no city, road or country names baked into its tiles.
    [imagery, terrain] = await withAbort(Promise.all([
      Cesium.IonImageryProvider.fromAssetId(2),
      Cesium.createWorldTerrainAsync({ requestVertexNormals: true }),
    ]), controller.signal);
  } finally {
    window.clearTimeout(deadline);
    callbacks.signal?.removeEventListener("abort", relay);
  }
  const viewer = new Cesium.CesiumWidget(container, {
    baseLayer: new Cesium.ImageryLayer(imagery),
    terrainProvider: terrain,
    shouldAnimate: false,
    scene3DOnly: true,
    // Render only when the camera, tiles or our own changes need a new frame,
    // instead of 60 frames per second while nothing moves.
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
  });
  viewer.scene.globe.depthTestAgainstTerrain = true;
  viewer.scene.globe.enableLighting = true;
  viewer.scene.globe.maximumScreenSpaceError = 1.25;
  viewer.scene.globe.lambertDiffuseMultiplier = 0.6;
  viewer.scene.globe.vertexShadowDarkness = 0.5;
  const lightTransform = Cesium.FixedFrameTransforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(HOME.longitude, HOME.latitude));
  const lightDirection = Cesium.Matrix4.multiplyByPointAsVector(lightTransform, new Cesium.Cartesian3(0.35, 0.55, -0.76), new Cesium.Cartesian3());
  viewer.scene.light = new Cesium.DirectionalLight({ direction: Cesium.Cartesian3.normalize(lightDirection, lightDirection), intensity: 1.05 });
  viewer.scene.skyAtmosphere.show = true;
  viewer.scene.screenSpaceCameraController.minimumZoomDistance = 100;
  viewer.scene.screenSpaceCameraController.maximumZoomDistance = 400000;
  viewer.scene.screenSpaceCameraController.enableCollisionDetection = true;
  viewTarget(viewer, HOME);

  const panelElements = [...container.parentElement.querySelectorAll(".peak-panel, .summit-panel, .mobile-command, .map-readout, [data-map-occluder]"), ...container.querySelectorAll(".cesium-widget-credits")];
  const occluderRects = bounds => panelElements.filter(element => element.getClientRects().length).map(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left - bounds.left, top: rect.top - bounds.top, right: rect.right - bounds.left, bottom: rect.bottom - bounds.top };
  });
  const readViewport = () => {
    return availableMapViewport(container.clientWidth, container.clientHeight, occluderRects(container.getBoundingClientRect()));
  };
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const framing = createFrameScheduler({ readViewport, requestFrame: callback => window.requestAnimationFrame(callback), cancelFrame: id => window.cancelAnimationFrame(id),
    applyFrame({ points, options, viewport, duration }) {
      viewer.resize();
      const pose = cameraFramePose(Cesium, points, viewport, viewer.camera.frustum, options);
      if (!pose) return;
      viewer.camera.cancelFlight();
      const view = { destination: pose.destination, orientation: { direction: pose.direction, up: pose.up }, endTransform: Cesium.Matrix4.IDENTITY };
      if (duration && !reducedMotion()) viewer.camera.flyTo({ ...view, duration });
      else viewer.camera.setView(view);
      viewer.scene.requestRender();
    },
  });
  let overviewPoints = [[HOME.longitude, HOME.latitude, HOME.height]];
  framing.request(overviewPoints, { heading: HOME.heading, pitch: HOME.pitch, minimumRange: HOME.range }, 0);
  const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => framing.layoutChanged());
  [container, ...panelElements].forEach(element => resizeObserver?.observe(element));
  window.addEventListener("resize", framing.layoutChanged);

  const overlay = document.createElement("div");
  overlay.className = "cesium-marker-overlay";
  container.append(overlay);
  const markers = new Set();
  const setRouteLayer = createRouteLayer(Cesium, viewer.entities);
  const trails = createMarkedTrailLayer(Cesium, viewer.scene);
  const slopes = createSlopeLayer(Cesium, viewer.scene);
  // Trail passports: the recorded GPX line, drawn on the terrain above other routes.
  let passportEntities = [], passportTrailId = null;
  // Ground-clamped routes build over several frames, so keep rendering briefly
  // after a change; afterwards the scene goes back to rendering on demand.
  let settleUntil = 0;
  const keepRendering = () => { if (performance.now() < settleUntil) viewer.scene.requestRender(); };
  viewer.scene.preUpdate.addEventListener(keepRendering);
  const markerDirection = new Cesium.Cartesian3();
  const markerPixel = new Cesium.Cartesian2();
  const updateMarkers = () => {
    const camera = viewer.camera;
    const labelBounds = [];
    const viewWidth = container.clientWidth, viewHeight = container.clientHeight;
    const orderedMarkers = [...markers].sort((left, right) => Number(right.element.classList.contains("selected")) - Number(left.element.classList.contains("selected")));
    for (const marker of orderedMarkers) {
      if (marker.groundPoint) {
        const sampled = viewer.scene.globe.getHeight(marker.groundPoint);
        if (Number.isFinite(sampled) && marker.groundPoint.height !== sampled + 14) {
          marker.groundPoint.height = sampled + 14;
          viewer.scene.globe.ellipsoid.cartographicToCartesian(marker.groundPoint, marker.position);
        }
      }
      const direction = Cesium.Cartesian3.subtract(marker.position, camera.positionWC, markerDirection);
      const ahead = !marker.element.hidden && Cesium.Cartesian3.dot(direction, camera.directionWC) > 0;
      const pixel = ahead ? Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, marker.position, markerPixel) : null;
      const visible = Boolean(pixel && pixel.x >= -40 && pixel.y >= -40 && pixel.x <= viewWidth + 40 && pixel.y <= viewHeight + 40);
      if (marker.visible !== visible) marker.element.style.display = visible ? "grid" : "none";
      marker.visible = visible;
      if (!visible) continue;
      if (marker.x !== pixel.x || marker.y !== pixel.y) {
        marker.element.style.transform = `translate3d(${pixel.x}px, ${pixel.y}px, 0) translate(-50%, -100%)`;
        marker.x = pixel.x;
        marker.y = pixel.y;
      }
      const label = marker.label;
      if (!label) continue;
      const selected = marker.element.classList.contains("selected");
      const width = Math.min(145, label.textContent.length * 6.5 + 12);
      const bounds = { left: pixel.x - width / 2, right: pixel.x + width / 2, top: pixel.y + 1, bottom: pixel.y + 19 };
      const overlaps = labelBounds.some((other) => bounds.left < other.right && bounds.right > other.left && bounds.top < other.bottom && bounds.bottom > other.top);
      const show = selected || (viewWidth >= 760 && !overlaps);
      label.style.display = show ? "block" : "none";
      if (show) labelBounds.push(bounds);
    }
  };
  viewer.scene.postRender.addEventListener(updateMarkers);

  const popupPixel = new Cesium.Cartesian2();
  const globeOccluder = new Cesium.EllipsoidalOccluder(viewer.scene.globe.ellipsoid);
  function trackPopup(element, anchor, onVisible) {
    const { lon, lat, height, marker } = anchor;
    const position = marker?.position ?? Cesium.Cartesian3.fromDegrees(lon, lat, height ?? 1900);
    let shown = false, active = true;
    const update = () => {
      if (!active || !element.isConnected) return;
      const camera = viewer.camera, bounds = container.getBoundingClientRect();
      globeOccluder.cameraPosition = camera.positionWC;
      const toAnchor = Cesium.Cartesian3.subtract(position, camera.positionWC, markerDirection);
      const canSee = Cesium.Cartesian3.dot(toAnchor, camera.directionWC) > 0
        && globeOccluder.isPointVisible(position);
      const pixel = canSee && Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, position, popupPixel);
      const target = pixel && popupPlacement({ x: pixel.x, y: pixel.y - (marker ? 12 : 0) },
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: bounds.width, height: bounds.height }, occluderRects(bounds));
      if (!target) {
        element.dataset.positioned = "false";
        return;
      }
      element.style.transform = `translate3d(${target.left + bounds.left}px, ${target.top + bounds.top}px, 0)`;
      element.style.setProperty("--popup-arrow", `${target.arrow}px`);
      element.dataset.side = target.side;
      element.dataset.positioned = "true";
      if (!shown) { shown = true; onVisible(); }
    };
    const remove = viewer.scene.postRender.addEventListener(update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    [...panelElements, container, element].forEach(node => observer?.observe(node));
    update();
    viewer.scene.requestRender();
    return () => { active = false; observer?.disconnect(); remove(); };
  }

  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  let pendingMove, moveFrame = 0;
  const interruptFraming = () => { framing.interrupt(); viewer.camera.cancelFlight(); };
  [Cesium.ScreenSpaceEventType.LEFT_DOWN, Cesium.ScreenSpaceEventType.RIGHT_DOWN, Cesium.ScreenSpaceEventType.MIDDLE_DOWN, Cesium.ScreenSpaceEventType.WHEEL, Cesium.ScreenSpaceEventType.PINCH_START]
    .forEach(event => handler.setInputAction(interruptFraming, event));
  handler.setInputAction((event) => {
    // Picking the globe is costly: handle at most one pointer position per frame.
    pendingMove = event.endPosition;
    if (moveFrame) return;
    moveFrame = window.requestAnimationFrame(() => {
      moveFrame = 0;
      const point = pickedCoordinates(viewer, pendingMove);
      if (point) callbacks.onMove?.(point);
    });
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  handler.setInputAction((event) => {
    const point = pickedCoordinates(viewer, event.position);
    callbacks.onClick?.(point, point ? trails.pick(event.position) : null);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  return {
    viewer,
    refreshLayout: framing.layoutChanged,
    refreshMarkers() { viewer.scene.requestRender(); },
    trackPopup,
    setOverview(peaks) { const points = peaks.map(placeFramePoint).filter(Boolean); if (points.length) overviewPoints = points; },
    resetView(duration = 1.2) { framing.request(overviewPoints, { heading: HOME.heading, pitch: HOME.pitch, minimumRange: 8000 }, duration); },
    focusPeak(peak, close) {
      const point = placeFramePoint(peak);
      if (point) framing.request([point], { heading: close ? -12 : -26, pitch: close ? -28 : -42, minimumRange: close ? 2800 : 6800 });
    },
    focusHut(hut) {
      const point = placeFramePoint(hut);
      if (!point) return;
      if (hut.properties.elevation_m === null) {
        const height = viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(point[0], point[1]));
        if (Number.isFinite(height)) point[2] = height + 14;
      }
      framing.request([point], { minimumRange: 3500 });
    },
    focusRoutes(entries, summit) {
      const points = routeFramePoints(entries, summit);
      if (points.length) framing.request(points);
    },
    addMarker(element, coordinates, height = 1900) {
      const position = Cesium.Cartesian3.fromDegrees(coordinates[0], coordinates[1], (height ?? 1900) + 14);
      const groundPoint = height === null ? Cesium.Cartographic.fromDegrees(coordinates[0], coordinates[1], 1914) : null;
      const marker = { element, position, groundPoint, label: element.querySelector(".map-peak-label"), remove() { markers.delete(marker); element.remove(); } };
      markers.add(marker);
      overlay.append(element);
      updateMarkers();
      return marker;
    },
    setRoutes(candidates) {
      setRouteLayer(candidates);
      settleUntil = performance.now() + 3000;
      viewer.scene.requestRender();
    },
    setMarkedTrails(features) {
      trails.setFeatures(features);
      settleUntil = performance.now() + 3000;
    },
    styleMarkedTrails(ids, dimmed) { trails.setStyle(ids, dimmed); },
    setSlopeLayer(visible) {
      slopes.setVisible(visible);
      // A new globe material compiles new terrain shaders in the background and may reload tiles.
      // With on-demand rendering nothing redraws when they are ready, so keep drawing for a while.
      const start = performance.now();
      const pump = () => {
        if (viewer.isDestroyed()) return;
        viewer.scene.requestRender();
        const elapsed = performance.now() - start;
        if (elapsed < 6000 || (elapsed < 20000 && !viewer.scene.globe.tilesLoaded)) window.requestAnimationFrame(pump);
      };
      window.requestAnimationFrame(pump);
    },
    setPassportRoute(trail) {
      if ((trail?.id ?? null) === passportTrailId) return;
      passportEntities.forEach(entity => viewer.entities.remove(entity));
      passportEntities = [];
      passportTrailId = trail?.id ?? null;
      if (trail) {
        const positions = Cesium.Cartesian3.fromDegreesArray(trail.track.coordinates.flatMap(point => [point[0], point[1]]));
        passportEntities = [
          viewer.entities.add({ id: `passport-outline:${trail.id}`, polyline: { positions, width: 9, material: Cesium.Color.fromCssColorString("#10151f").withAlpha(0.8), clampToGround: true, zIndex: 10 } }),
          viewer.entities.add({ id: `passport:${trail.id}`, polyline: { positions, width: 5, material: Cesium.Color.fromCssColorString(trail.color), clampToGround: true, zIndex: 11 } }),
        ];
      }
      settleUntil = performance.now() + 3000;
      viewer.scene.requestRender();
    },
    focusPassport(trail) {
      const coordinates = trail.track.coordinates, step = Math.max(1, Math.floor(coordinates.length / 60));
      const points = coordinates.filter((_, index) => index % step === 0 || index === coordinates.length - 1).map(([lon, lat, height]) => [lon, lat, height ?? 1500]);
      framing.request(points, { heading: -20, pitch: -40, minimumRange: 2500 });
    },
    focusPoint(coordinates) {
      const height = viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(coordinates[0], coordinates[1]));
      framing.request([[coordinates[0], coordinates[1], Number.isFinite(height) ? height + 10 : 1500]], { minimumRange: 1200, pitch: -38 });
    },
    destroy() {
      framing.destroy(); resizeObserver?.disconnect(); window.removeEventListener("resize", framing.layoutChanged);
      handler.destroy();
      window.cancelAnimationFrame(moveFrame);
      viewer.scene.preUpdate.removeEventListener(keepRendering);
      trails.destroy();
      viewer.scene.postRender.removeEventListener(updateMarkers);
      markers.forEach((marker) => marker.remove());
      viewer.destroy();
    },
  };
}
