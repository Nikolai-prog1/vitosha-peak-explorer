import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import htm from "htm";
import { ChevronDown, ChevronUp, CircleHelp, CloudSun, ExternalLink, Footprints, House, Layers, LocateFixed, MapPinned, Mountain, Navigation, RotateCcw, Search, Tent, TreePine, TriangleAlert, X } from "@vitosha/icons";
import { createCesiumMap } from "./cesium-map.js?v=vitosha-interactions-20261210";
import { appLocation, getAppConfig } from "./config.js?v=vitosha-pages-20261024-1";
import { EMPTY_EXPLORER_DATA, loadExplorerData } from "./explorer-data.js?v=vitosha-additional-peaks-20261210";
import { translate, placeName, formatNumber } from "./i18n.js?v=vitosha-unslop-20261210";
import { buildHutIndex, hutClosed, hutsByName, hutKindKey, PEAK_APPROACH, RETAINED_APPROACH, summitApproaches } from "./huts.js?v=vitosha-additional-peaks-20261210";
import { formatWebsiteHref } from "./hut-details.js?v=vitosha-huts-20261120-2";
import { FOUNTAIN_MARKER_SVG, hazardMarkerSvg, hutMarkerSvg, liftBadgeSvg, peakMarkerSvg, REPORT_MARKER_SVG } from "./map-markers.js?v=vitosha-unslop-20261210";
import { MapPopup, OSM_COPYRIGHT } from "./map-popup.js?v=vitosha-additional-peaks-20261210";
import { DEFAULT_LAYERS, LayerPanel, layerOn } from "./map-legend.js?v=vitosha-unslop-20261210";
import { RouteFilterBar, RouteFilterButton } from "./route-filter-ui.js?v=vitosha-seasons-20261210";
import { approachBand, EMPTY_ROUTE_FILTER, activeFilterCount, mapPlaces, matchesRouteFilter, passportFilterFacts, passportFountains, passportsNear, placesAlong } from "./route-links.js?v=vitosha-layers-20261207";
import { APPROACH_LINE_COLOR } from "./route-lines-layer.js?v=vitosha-layers-20261207";
import { passportColor } from "./route-colors.js?v=vitosha-layers-20261207";
import { checkDraft, exifGps, HAZARD_LEVEL_COLORS, photoDataUrl, readSignals, writeSignals } from "./hazard-signals.js?v=vitosha-layers-20261207";
import { EMPTY_HAZARD_DRAFT, HazardPage } from "./hazard-ui.js?v=vitosha-layers-20261207";
import { restoreFocus } from "./focus-management.js?v=vitosha-trails-20261119-4";
import { contextualTrailIds, trailColor, VIA_MARKED_TRAILS, visibleMarkings } from "./trail-display.js?v=vitosha-polish-20261120";
import { routeFacts, routeDifficulty, parsePlanHash, sharedPlanUrl, createGpx, resolveSavedPlan } from "./planning.js?v=vitosha-camera-20261005-2";
import { WORKSPACE_KEY, LEGACY_REPORTS_KEY, PREFERENCES_KEY, MAX_BACKUP_BYTES, readWorkspace, commitWorkspace, createBackup, parseBackup, mergeWorkspaces, readLanguage, writeLanguage, parseNoteCoordinates } from "./local-workspace.js?v=vitosha-accessibility-20261005-2";
import { ApproachPlanner, PersonalLibrary, PlanningDialog, ReportDialog } from "./planning-ui.js?v=vitosha-interactions-20261210";
import { SummitWeather } from "./weather-ui.js?v=vitosha-interactions-20261210";
import { useOfflineFacts, OfflineFactsPanel } from "./offline-ui.js?v=vitosha-huts-20261120-2";
import { FileExportDialog } from "./file-export-ui.js?v=vitosha-interactions-20261210";
import { SafetyDisclaimer } from "./safety-disclaimer.js?v=vitosha-interactions-20261210";
import { COVER_SUMMIT, CoverScene } from "./cover-scene.js?v=vitosha-interactions-20261210";
import { SummitPhoto } from "./summit-photo.js?v=vitosha-additional-peaks-20261210";
import { loadTrailPassports, makePassportMarkerElement, TrailPassportPanel } from "./trail-passports.js?v=vitosha-layers-20261207";
import { liftLayerKey, liftMidpoint, loadLifts, sortLifts } from "./lifts.js?v=vitosha-lifts-20261207";

const html = htm.bind(React.createElement);
const APP_CONFIG = getAppConfig();
const ASSET_BASE = `${appLocation().publicBase}assets`;
// The fourth colour belongs to a hut-only approach chosen from a hut card.
const ROUTE_COLORS = ["#ff6b2c", "#2f80ed", "#a259ff", "#0f8b6d"];
function Icon({ component: Component, size = 17 }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }
function browserStorage() { try { return window.localStorage; } catch { return null; } }
function formatCoord(value) { return Number(value).toFixed(5); }
function revealPlanLink(node) { node?.scrollIntoView({ block: "nearest" }); }
// DAV/Swiss rule of thumb: the larger of horizontal and vertical time plus half the smaller.
function climbMinutes(km, ascent) { const horizontal = km / 4 * 60, vertical = Math.max(0, ascent) / 300 * 60; return Math.round((Math.max(horizontal, vertical) + Math.min(horizontal, vertical) / 2) / 5) * 5; }

function DataSources({ t }) {
  return html`<span>${t("coverSources")} · <a href=${OSM_COPYRIGHT} target="_blank" rel="noopener noreferrer">OpenStreetMap (ODbL)</a> · BRouter · Cesium ion · Open-Meteo</span>`;
}

function useExplorerData() {
  const [state, setState] = useState({ phase: "loading", data: EMPTY_EXPLORER_DATA });
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState(current => ({ ...current, phase: "loading", error: null }));
    const base = `${appLocation().publicBase}data`;
    loadExplorerData({ base, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setState({ phase: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setState(current => ({ ...current, phase: "error" })); });
    return () => controller.abort();
  }, [revision]);
  return { ...state, retry };
}

function makePeakMarkerElement(selected, label) {
  const element = document.createElement("button");
  element.type = "button";
  element.tabIndex = -1; // The summit list is the complete, unobscured keyboard equivalent.
  element.className = `map-peak-marker${selected ? " selected" : ""}`;
  element.innerHTML = peakMarkerSvg(selected);
  const caption = document.createElement("span"); caption.className = "map-peak-label"; caption.textContent = label; element.append(caption);
  return element;
}
function makeHutMarkerElement(hut) {
  const element = document.createElement("button");
  element.tabIndex = -1;
  element.type = "button";
  element.className = `map-hut-marker neutral${hutClosed(hut) ? " closed" : ""}${hut.properties.kind === "shelter" ? " shelter" : ""}`;
  element.innerHTML = hutMarkerSvg(hut.properties.kind);
  return element;
}

function makeFountainMarkerElement() {
  const element = document.createElement("button");
  element.type = "button"; element.tabIndex = -1; // Each fountain is listed in its passport's points.
  element.className = "map-fountain-marker"; element.innerHTML = FOUNTAIN_MARKER_SVG;
  return element;
}
function makeHazardMarkerElement(level, preview = false) {
  const element = document.createElement(preview ? "span" : "button");
  if (!preview) { element.type = "button"; element.tabIndex = -1; } // The signal page lists every signal.
  element.className = `map-hazard-marker${preview ? " preview" : ""}`;
  element.innerHTML = hazardMarkerSvg(level ? HAZARD_LEVEL_COLORS[level] : "#ffffff");
  return element;
}
function hutVisibleIn(layers, hut) {
  if (hut.properties.kind === "shelter") return layers.shelters;
  return layers.huts && (hutClosed(hut) ? layers.hutsClosed : layers.hutsOpen);
}
// The first view shows these three only: the highest summit and two huts above Sofia.
const INTRO_PLACES = ["peak-26862677", "hut-55188093", "hut-296397022"];
const INTRO_SET = new Set(INTRO_PLACES);
function makeLiftMarkerElement(lift) {
  const element = document.createElement("button");
  element.type = "button"; element.tabIndex = -1; // The lift lists in the layer panel are the keyboard equivalent.
  element.className = `map-lift-marker ${lift.properties.status}`;
  element.innerHTML = liftBadgeSvg(lift.properties.kind, lift.properties.status);
  return element;
}
const PLACE_KIND_LABELS = { peak: "summit", hut: "hutKindHut", shelter: "hutKindShelter", fountain: "passportKind_fountain" };

// Pointer coordinates change on every mouse move; keep that state out of App so
// moving the mouse re-renders only this text, not the whole explorer.
function PointerCoordinates({ sinkRef }) {
  const [coords, setCoords] = useState(null);
  useEffect(() => { sinkRef.current = setCoords; return () => { sinkRef.current = null; }; }, [sinkRef]);
  return coords ? ` · ${formatCoord(coords.lat)}, ${formatCoord(coords.lon)}` : "";
}
function ConnectionStatus({ mapPhase, dataPhase, onRetryData, onRetryMap, offline, language }) {
  if (mapPhase === "ready" && dataPhase === "ready" && !offline) return null;
  const t = (key, values) => translate(language, key, values), failed = mapPhase === "error" || dataPhase === "error";
  if (mapPhase === "config-error") return html`<section className="connection-status surface" role="status" aria-label=${t("connectionStatus")}><div><strong>${t("configurationUnavailable")}</strong><p>${t("configurationUnavailableHint")}</p><button type="button" className="route-show-button" onClick=${() => window.location.reload()}>${t("reloadConfiguration")}</button></div></section>`;
  if (offline || mapPhase === "offline") return html`<section className="connection-status surface" role="status" aria-label=${t("connectionStatus")}><div><strong>${t("offlinePlanning")}</strong><p>${t(dataPhase === "error" ? "offlineDataUnavailable" : dataPhase === "loading" ? "offlineDataLoading" : mapPhase === "ready" ? "offlineMapPartial" : "offlinePlanningLimits")}</p>${dataPhase === "error" ? html`<button type="button" className="route-show-button" onClick=${onRetryData}>${t("retryData")}</button>` : null}<button type="button" className="route-show-button" onClick=${() => window.location.reload()}>${t("offlineReconnect")}</button></div></section>`;
  return html`<section className="connection-status surface" role="status" aria-live="polite" aria-label=${t("connectionStatus")}><${Icon} component=${failed ? CircleHelp : Mountain} size=${24} /><div><strong>${t(dataPhase === "error" ? "dataUnavailable" : mapPhase === "error" ? "mapUnavailable" : "loadingExplorer")}</strong><p>${t(failed ? "connectionRetry" : "loadingExplanation")}</p>${dataPhase === "error" ? html`<button type="button" className="route-show-button" onClick=${onRetryData}>${t("retryData")}</button>` : null}${mapPhase === "error" ? html`<button type="button" className="route-show-button" onClick=${onRetryMap}>${t("reloadMap")}</button>` : null}</div></section>`;
}

function App() {
  const offlineState = useOfflineFacts(APP_CONFIG.offlineLaunch);
  const [mapRevision, setMapRevision] = useState(0);
  const mapNode = useRef(null), mapRef = useRef(null), summitPanelRef = useRef(null), importInputRef = useRef(null);
  const summitContentRef = useRef(null);
  const retryMap = () => {
    mapNode.current?.focus({ preventScroll: true });
    setMapRevision(value => value + 1);
  };
  const searchRef = useRef(null), comboRef = useRef(null), summitHeadingRef = useRef(null), planHeadingRef = useRef(null);
  const noteButtonRef = useRef(null), placementCancelRef = useRef(null);
  const popupRef = useRef(null), popupReturnFocus = useRef(undefined);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  const [pendingFocus, setPendingFocus] = useState(null);
  const reportPlacementActiveRef = useRef(false), initialLinkChecked = useRef(false), initialCameraFramed = useRef(false), importRevision = useRef(0);
  const peakMarkersRef = useRef([]), hutMarkersRef = useRef([]), reportMarkersRef = useRef([]);
  const hutMarkerClickRef = useRef(null);
  const passportMarkersRef = useRef([]), fountainMarkersRef = useRef([]), hazardMarkersRef = useRef([]), mapClickRef = useRef(null);
  const liftMarkersRef = useRef([]), liftMarkerClickRef = useRef(null);
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [routeFilter, setRouteFilter] = useState(EMPTY_ROUTE_FILTER), [filterOpen, setFilterOpen] = useState(false);
  // On wide screens the filters sit in the header as pills; this is the pill whose list is open.
  const [filterPill, setFilterPill] = useState(null);
  const [passportFlash, setPassportFlash] = useState(0);
  const [hazardOpen, setHazardOpen] = useState(false), [hazardDraft, setHazardDraft] = useState(EMPTY_HAZARD_DRAFT);
  const [hazardErrors, setHazardErrors] = useState(null), [hazardTried, setHazardTried] = useState(false), [hazardBusy, setHazardBusy] = useState(false);
  const [hazardSaved, setHazardSaved] = useState(false), [hazardPicking, setHazardPicking] = useState(false), [locating, setLocating] = useState(false);
  const [signalState, setSignalState] = useState(() => readSignals(browserStorage()));
  const hazardButtonRef = useRef(null);
  // null while loading, false when the optional file is unavailable.
  const [passports, setPassports] = useState(null), [passportOpen, setPassportOpen] = useState(false);
  const [activePassportId, setActivePassportId] = useState(null), [showPassportIssues, setShowPassportIssues] = useState(true);
  const [passportPoiId, setPassportPoiId] = useState(null);
  // Lifts and tows: null while loading, false when the optional file is unavailable.
  const [lifts, setLifts] = useState(null);
  // Until the first click, entry or map gesture the map shows only the three intro places.
  const [intro, setIntro] = useState(() => !parsePlanHash(window.location.hash).peakId);
  const [spotId, setSpotId] = useState(null);
  const { data, phase: dataPhase, retry: reloadExplorerData } = useExplorerData();
  const retryData = () => {
    summitPanelRef.current?.focus({ preventScroll: true });
    reloadExplorerData();
  };
  const [language, setLanguage] = useState(() => parsePlanHash(window.location.hash).language || readLanguage(browserStorage()));
  const [selectedPeakId, setSelectedPeakId] = useState(() => parsePlanHash(window.location.hash).peakId || null);
  const [selectedHutId, setSelectedHutId] = useState(null), [query, setQuery] = useState(""), [sortMode, setSortMode] = useState("elevation-desc");
  const [mapPopup, setMapPopup] = useState(null);
  // Layers whose list is open in the layer panel; all start folded, so every layer and group shows at a glance.
  const [openLayers, setOpenLayers] = useState(() => new Set());
  const [comboOpen, setComboOpen] = useState(false), [activeIndex, setActiveIndex] = useState(0);
  const [routeViewMode, setRouteViewMode] = useState("none"), [sheet, setSheet] = useState("half");
  const [detailsPanelCollapsed, setDetailsPanelCollapsed] = useState(false), [weatherExpanded, setWeatherExpanded] = useState(true);
  const [mapPhase, setMapPhase] = useState("loading"), [mapStatus, setMapStatus] = useState("map3d");
  const coordsSinkRef = useRef(null);
  const [workspaceState, setWorkspaceState] = useState(() => readWorkspace(browserStorage()));
  const [reportPlacementActive, setReportPlacementActive] = useState(false), [reportDraft, setReportDraft] = useState(null), [activeReportId, setActiveReportId] = useState(null);
  const [notice, setNotice] = useState(""), [actionError, setActionError] = useState(""), [shareUrl, setShareUrl] = useState(""), [importPreview, setImportPreview] = useState(null);
  const [fileExport, setFileExport] = useState(null), [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [showCover, setShowCover] = useState(() => !parsePlanHash(window.location.hash).peakId);
  const coverEnterRef = useRef(null);
  const [coverSceneFailed, setCoverSceneFailed] = useState(false);
  // The cover's own 3D scene needs the same map access as the explorer.
  const coverSceneEnabled = showCover && !APP_CONFIG.configurationUnavailable && !APP_CONFIG.offlineLaunch && navigator.onLine !== false;
  const t = useCallback((key, values) => translate(language, key, values), [language]);
  const spotlight = intro && !selectedPeakId, spot = spotlight ? spotId : null;
  const workspace = workspaceState.workspace, trailReports = workspace.reports;
  const selectedPeak = useMemo(() => data.peaks.find(peak => peak.properties.id === selectedPeakId) || null, [data.peaks, selectedPeakId]);
  const coverPeak = useMemo(() => data.peaks.find(peak => peak.properties.id === COVER_SUMMIT.id) || null, [data.peaks]);
  const highestPeaks = useMemo(() => [...data.peaks].sort((left, right) => right.properties.elevation_m - left.properties.elevation_m).slice(0, 6), [data.peaks]);
  const filteredPeaks = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(language);
    const list = needle ? data.peaks.filter(peak => `${peak.properties.name_bg} ${peak.properties.name_en}`.toLocaleLowerCase(language).includes(needle)) : [...data.peaks];
    return list.sort((left, right) => sortMode === "name" ? placeName(left, language).localeCompare(placeName(right, language), language) : right.properties.elevation_m - left.properties.elevation_m);
  }, [data.peaks, query, sortMode, language]);
  const routeOptions = useMemo(() => {
    if (!selectedPeak) return [];
    return summitApproaches(data.hutRoutes, selectedPeak.properties.id, selectedHutId)
      .map((route, rank) => {
        const hut = data.huts.find(item => item.properties.id === route.properties.hut_id), facts = routeFacts(route);
        return hut ? { id: route.properties.id, feature: hut, routeFeature: route, rank, path: route.geometry.coordinates[0], routeKm: route.properties.distance_km, trailNodeCount: route.properties.trail_node_count, source: route.properties.source, facts, difficulty: routeDifficulty(facts) } : null;
      }).filter(Boolean);
  }, [data.hutRoutes, data.huts, selectedPeak, selectedHutId]);
  const activeHutId = routeOptions.some(entry => entry.feature.properties.id === selectedHutId) ? selectedHutId : null;
  const routeCandidates = useMemo(() => routeOptions.map(entry => ({ ...entry, visible: routeViewMode === "all" || (routeViewMode === "single" && entry.feature.properties.id === activeHutId), active: routeViewMode === "single" && entry.feature.properties.id === activeHutId })), [activeHutId, routeOptions, routeViewMode]);
  const visibleRouteCandidates = useMemo(() => routeCandidates.filter(candidate => candidate.visible), [routeCandidates]);
  const activeRoute = routeCandidates.find(candidate => candidate.active) || null;
  const listedHuts = useMemo(() => hutsByName(data.huts, language), [data.huts, language]);
  const currentApproaches = useMemo(() => data.hutRoutes.filter(route => route.properties.ranking_mode !== RETAINED_APPROACH), [data.hutRoutes]);
  const hutIndex = useMemo(() => buildHutIndex(data.huts, currentApproaches), [data.huts, currentApproaches]);
  const peakIndex = useMemo(() => new Map(data.peaks.map(peak => [peak.properties.id, peak])), [data.peaks]);
  const routeIndex = useMemo(() => new Map(data.hutRoutes.map(route => [route.properties.id, route])), [data.hutRoutes]);
  const trailIndex = useMemo(() => new Map(data.markedTrails.map(trail => [trail.properties.id, trail])), [data.markedTrails]);
  const panelOpen = isMobile ? sheet !== "peek" : !detailsPanelCollapsed;
  const popupInPanel = Boolean(mapPopup && (isMobile || mapPhase !== "ready"));
  const popupVisible = Boolean(mapPopup && (!popupInPanel || panelOpen));
  const popupHutId = popupVisible && mapPopup.kind === "hut" ? mapPopup.feature.properties.id : null;
  const contextualIds = useMemo(() => {
    const hutRoutes = popupHutId === null ? undefined :
      (hutIndex.get(popupHutId)?.approaches ?? []).map(approach => routeIndex.get(approach.routeId)).filter(Boolean);
    return contextualTrailIds({ hutRoutes, activeRoute: activeRoute?.routeFeature });
  }, [popupHutId, hutIndex, routeIndex, activeRoute?.routeFeature]);
  const visibleTrailIds = layerOn(layers, "markedTrails") && !spotlight ? null : contextualIds;
  // Shelters are their own layer; huts and lodges follow the hut layer and its open/closed filter.
  const hutLayerShows = useCallback(hut => hutVisibleIn(layers, hut), [layers]);
  const hutCounts = useMemo(() => ({
    open: data.huts.filter(hut => hut.properties.kind !== "shelter" && !hutClosed(hut)).length,
    closed: data.huts.filter(hut => hut.properties.kind !== "shelter" && hutClosed(hut)).length,
  }), [data.huts]);
  const activeTrailReport = trailReports.find(report => report.id === activeReportId) || null;
  const clearMarkers = ref => { ref.current.forEach(marker => marker.remove()); ref.current = []; };
  const resetView = useCallback(() => { mapRef.current?.resetView(); setMapStatus("map3d"); }, []);
  const focusPeak = useCallback((peak, close = false) => { if (!mapRef.current || !peak) return; mapRef.current.focusPeak(peak, close); setMapStatus(close ? "summitFocused" : "selectedSummit"); }, []);
  const focusRouteCandidates = useCallback((candidates, summit = selectedPeak) => { const entries = Array.isArray(candidates) ? candidates : [candidates]; mapRef.current?.focusRoutes(entries, summit); setMapStatus(entries.length > 1 ? "routesAll" : "routeShown"); }, [selectedPeak]);
  const selectPeak = useCallback(peak => {
    setMapPopup(null); setSelectedPeakId(peak.properties.id); setSelectedHutId(null); setRouteViewMode("none");
    setDetailsPanelCollapsed(false); setSheet(current => current === "peek" ? "half" : current);
    summitContentRef.current?.scrollTo(0, 0);
    setPendingFocus("details"); focusPeak(peak);
  }, [focusPeak]);
  const selectRoute = useCallback((candidate, summit) => { setMapPopup(null); setSelectedHutId(candidate.feature.properties.id); setRouteViewMode("single"); focusRouteCandidates(candidate, summit); }, [focusRouteCandidates]);
  const focusHut = hut => {
    if (!mapRef.current) return;
    mapRef.current.focusHut(hut);
    setMapStatus("map3d");
  };
  const openHut = (hut, trigger = null) => {
    const candidate = routeCandidates.find(entry => entry.feature === hut);
    if (candidate) selectRoute(candidate);
    else focusHut(hut);
    setDetailsPanelCollapsed(false);
    setSheet("half");
    setMapPopup({ kind: "hut", feature: hut, trigger });
  };
  const closeMapPopup = useCallback(() => {
    if (!mapPopup) return;
    popupReturnFocus.current = mapPopup.trigger;
    setMapPopup(null);
  }, [mapPopup]);
  const selectHutApproach = (approach, hut) => {
    const selection = resolveSavedPlan(data, { ...approach, hutId: hut.properties.id });
    if (!selection) return;
    selectPeak(selection.peak);
    selectRoute(selection.candidate, selection.peak);
  };
  useLayoutEffect(() => { hutMarkerClickRef.current = openHut; });
  useLayoutEffect(() => {
    if (!mapPopup) {
      const trigger = popupReturnFocus.current;
      popupReturnFocus.current = undefined;
      if (trigger !== undefined) restoreFocus(trigger, () => summitHeadingRef.current || summitPanelRef.current);
      return undefined;
    }
    const node = popupRef.current;
    if (!node) return undefined;
    const focusTitle = () => node.querySelector("h2").focus({ preventScroll: true });
    if (popupInPanel) {
      node.parentElement.scrollTop = 0;
      focusTitle();
      return undefined;
    }
    const feature = mapPopup.feature;
    const marker = mapPopup.kind === "hut" ? hutMarkersRef.current.find(item => item.hut === feature)
      : mapPopup.kind === "lift" && mapPopup.anchor?.badge ? liftMarkersRef.current.find(item => item.liftId === feature.properties.id) : null;
    const anchor = mapPopup.anchor ?? { lon: feature.geometry.coordinates[0], lat: feature.geometry.coordinates[1], height: feature.properties.elevation_m };
    return mapRef.current?.trackPopup(node, { ...anchor, marker }, focusTitle);
  }, [mapPopup, popupInPanel]);
  useEffect(() => {
    if (!popupVisible) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      closeMapPopup();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [popupVisible, closeMapPopup]);
  const pickFromCombo = peak => { selectPeak(peak); setQuery(""); setComboOpen(false); };
  const comboKey = event => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setComboOpen(true);
      setActiveIndex(index => comboOpen ? Math.max(0, Math.min(index + 1, filteredPeaks.length - 1)) : 0);
    }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex(index => Math.max(index - 1, 0)); }
    else if (event.key === "Enter" && comboOpen && filteredPeaks[activeIndex]) { event.preventDefault(); pickFromCombo(filteredPeaks[activeIndex]); }
  };
  const closeComboWithEscape = event => {
    if (event.key !== "Escape" || !comboOpen) return;
    event.preventDefault();
    searchRef.current?.focus();
    setComboOpen(false);
  };
  const sortSummits = mode => {
    setSortMode(mode);
    setActiveIndex(0);
  };
  const openChooser = () => { setComboOpen(true); setPendingFocus("search"); };
  const skipToDetails = event => { event.preventDefault(); setDetailsPanelCollapsed(false); setSheet(current => current === "peek" ? "half" : current); setPendingFocus("details"); };
  const cancelNotePlacement = useCallback(() => { reportPlacementActiveRef.current = false; setReportPlacementActive(false); setDetailsPanelCollapsed(false); setSheet("half"); setPendingFocus("note"); }, []);
  const clearSelection = useCallback(() => {
    setMapPopup(null); setSelectedPeakId(null); setSelectedHutId(null); setRouteViewMode("none");
    setDetailsPanelCollapsed(false);
    summitContentRef.current?.scrollTo(0, 0);
    setPendingFocus("details"); resetView();
  }, [resetView]);
  const enterExplorer = (peak = null) => { setShowCover(false); setPendingFocus("details"); if (peak) selectPeak(peak); else if (!selectedPeak) setSheet("half"); };
  const cycleSheet = () => setSheet(current => current === "peek" ? "half" : current === "half" ? "full" : "peek");

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const changed = () => setIsMobile(media.matches);
    changed(); media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    if (!comboOpen) return undefined;
    const outside = event => { if (!comboRef.current?.contains(event.target)) setComboOpen(false); };
    document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside);
  }, [comboOpen]);
  useEffect(() => { document.getElementById(`peak-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" }); }, [activeIndex, comboOpen]);
  useEffect(() => {
    if (!showCover) return undefined;
    const leave = event => { if (event.key === "Escape") { event.preventDefault(); setShowCover(false); setPendingFocus("details"); } };
    window.addEventListener("keydown", leave); return () => window.removeEventListener("keydown", leave);
  }, [showCover]);
  // The first view: three places only. The first click, entry or map gesture shows the rest;
  // the timeout lets that click finish its own work before the panel it came from changes.
  useEffect(() => {
    if (!spotlight || showCover || !disclaimerAccepted) return undefined;
    const leave = () => window.setTimeout(() => setIntro(false), 0);
    window.addEventListener("click", leave, true); window.addEventListener("input", leave, true);
    return () => { window.removeEventListener("click", leave, true); window.removeEventListener("input", leave, true); };
  }, [spotlight, showCover, disclaimerAccepted]);
  useLayoutEffect(() => {
    if (!pendingFocus) return;
    const target = {
      cover: coverEnterRef.current,
      details: summitHeadingRef.current || summitPanelRef.current,
      layers: summitContentRef.current?.querySelector("#lp-layers"),
      note: noteButtonRef.current,
      plan: planHeadingRef.current,
      search: searchRef.current,
    }[pendingFocus];
    if (pendingFocus === "plan" || pendingFocus === "layers") {
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    } else {
      target?.focus();
    }
    setPendingFocus(null);
  }, [pendingFocus, detailsPanelCollapsed, sheet, isMobile]);

  useEffect(() => {
    document.documentElement.lang = language; document.title = t("appTitle"); document.querySelector('meta[name="description"]')?.setAttribute("content", t("appDescription"));
  }, [language, t]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 8000); return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const onStorage = event => {
      if ([WORKSPACE_KEY, LEGACY_REPORTS_KEY, null].includes(event.key)) setWorkspaceState(readWorkspace(browserStorage()));
      if ([PREFERENCES_KEY, null].includes(event.key)) setLanguage(readLanguage(browserStorage()));
    };
    window.addEventListener("storage", onStorage); return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    if (dataPhase !== "ready") return undefined;
    const applyLink = () => {
      const plan = parsePlanHash(window.location.hash);
      const peak = data.peaks.find(item => item.properties.id === plan.peakId);
      const route = data.hutRoutes.find(item => item.properties.id === plan.routeId);
      if (plan.invalid || (plan.peakId && !peak) || (plan.routeId && !route)) setNotice("invalidSharedPlan");
      setMapPopup(null);
      setSelectedPeakId(peak?.properties.id || null);
      setSelectedHutId(route && peak ? route.properties.hut_id : null); setRouteViewMode(route && peak ? "single" : "none");
      if (plan.language) setLanguage(plan.language);
      if (mapRef.current && route && peak) focusRouteCandidates({ path: route.geometry.coordinates[0], routeFeature: route, feature: data.huts.find(hut => hut.properties.id === route.properties.hut_id) }, peak);
      else if (mapRef.current && peak) focusPeak(peak);
    };
    if (!initialLinkChecked.current) { applyLink(); initialLinkChecked.current = true; }
    window.addEventListener("hashchange", applyLink); return () => window.removeEventListener("hashchange", applyLink);
  }, [dataPhase, data.peaks, data.huts, data.hutRoutes, focusPeak, focusRouteCandidates]);
  useEffect(() => {
    if (dataPhase !== "ready" || !initialLinkChecked.current) return;
    if (!selectedPeak) { window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`); return; }
    const url = sharedPlanUrl(window.location.href, selectedPeak.properties.id, activeRoute?.id, language);
    window.history.replaceState(null, "", url);
  }, [dataPhase, selectedPeak, activeRoute?.id, language]);
  useEffect(() => {
    if (!mapNode.current || !disclaimerAccepted) return undefined;
    if (APP_CONFIG.configurationUnavailable) { setMapPhase("config-error"); setMapStatus("configurationUnavailable"); return undefined; }
    if (APP_CONFIG.offlineLaunch || (navigator.onLine === false && mapRevision === 0)) { setMapPhase("offline"); setMapStatus("offlinePlanning"); return undefined; }
    initialCameraFramed.current = false; setMapPhase("loading");
    let cancelled = false; const controller = new AbortController();
    createCesiumMap(mapNode.current, APP_CONFIG.ionAccessToken, { signal: controller.signal, retryAttempt: mapRevision, onMove: point => coordsSinkRef.current?.(point), onGesture: () => setIntro(false), onClick: (point, trail, routeLine) => {
      if (!reportPlacementActiveRef.current && mapClickRef.current?.(point, trail, routeLine)) return;
      if (!reportPlacementActiveRef.current) {
        if (trail) {
          setDetailsPanelCollapsed(false);
          setSheet("half");
          setMapPopup({ kind: "trail", feature: trail, anchor: point, trigger: null });
        } else setMapPopup(null);
        return;
      }
      if (!point) return;
      reportPlacementActiveRef.current = false; setReportPlacementActive(false); setDetailsPanelCollapsed(false); setSheet("half"); setActionError("");
      setReportDraft({ longitude: point.lon, latitude: point.lat, severity: "blocked", note: "" }); setMapStatus("reportDescribe");
    } }).then(map => { if (cancelled) { map.destroy(); return; } mapRef.current = map; setMapPhase("ready"); setMapStatus("map3d"); })
      .catch(() => { if (!cancelled) { setMapPhase("error"); setMapStatus("mapUnavailable"); } });
    return () => { cancelled = true; controller.abort(); clearMarkers(liftMarkersRef); clearMarkers(passportMarkersRef); clearMarkers(fountainMarkersRef); clearMarkers(hazardMarkersRef); clearMarkers(peakMarkersRef); clearMarkers(hutMarkersRef); clearMarkers(reportMarkersRef); mapRef.current?.destroy(); mapRef.current = null; };
  }, [mapRevision, disclaimerAccepted]);
  useEffect(() => {
    if (mapPhase !== "ready" || dataPhase !== "ready" || initialCameraFramed.current) return;
    initialCameraFramed.current = true;
    mapRef.current.setOverview([...data.peaks, ...data.huts]);
    if (activeRoute) focusRouteCandidates(activeRoute);
    else if (selectedPeak) focusPeak(selectedPeak);
    else mapRef.current.resetView(0);
  }, [mapPhase, dataPhase, activeRoute, selectedPeak, data.peaks, data.huts, focusPeak, focusRouteCandidates]);
  useEffect(() => { if (mapPhase === "ready") mapRef.current?.refreshLayout(); }, [mapPhase, detailsPanelCollapsed, sheet, language, passportOpen]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    clearMarkers(peakMarkersRef);
    data.peaks.forEach(peak => {
      const element = makePeakMarkerElement(peak.properties.id === selectedPeak?.properties.id, placeName(peak, language));
      element.title = placeName(peak, language); element.setAttribute("aria-label", `${placeName(peak, language)} · ${peak.properties.elevation_m} ${t("metreUnit")}`);
      element.addEventListener("click", event => { event.stopPropagation(); selectPeak(peak); });
      const featured = spotlight && INTRO_SET.has(peak.properties.id);
      element.classList.toggle("featured", featured);
      element.hidden = spotlight ? !featured : !layers.peaks && peak.properties.id !== selectedPeak?.properties.id;
      const marker = map.addMarker(element, peak.geometry.coordinates, peak.properties.elevation_m);
      marker.placeId = peak.properties.id;
      peakMarkersRef.current.push(marker);
    });
  }, [data.peaks, mapPhase, selectedPeak, language, selectPeak, t, layers.peaks, spotlight]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    map.setRoutes(visibleRouteCandidates.map(candidate => ({ ...candidate, color: ROUTE_COLORS[candidate.rank] || ROUTE_COLORS[0], approximate: candidate.routeFeature.properties.geometry_kind === "approximate" })));
    // Route geometry is independent of labels, language, pointer coordinates and
    // forecasts. Keep it mounted until the actual route selection changes.
  }, [mapPhase, visibleRouteCandidates]);
  const activePassport = useMemo(() => passports ? passports.trails.find(trail => trail.id === activePassportId) ?? null : null, [passports, activePassportId]);
  const passportPoi = activePassport?.pois.find(poi => poi.id === passportPoiId) ?? null;
  const passportTrails = useMemo(() => passports ? passports.trails : [], [passports]);
  const fountains = useMemo(() => passportFountains(passportTrails), [passportTrails]);
  const places = useMemo(() => mapPlaces({ peaks: data.peaks, huts: data.huts, fountains }).map(place => ({
    ...place, label: place.kind === "fountain" ? place.feature.title_bg.split(",")[0] : placeName(place.feature, language), kindLabel: PLACE_KIND_LABELS[place.kind],
  })), [data.peaks, data.huts, fountains, language]);
  // Facts the route filter reads: one record per approach and per passport.
  const approachFilterFacts = useMemo(() => new Map(currentApproaches.map(route => {
    const facts = routeFacts(route), difficulty = routeDifficulty(facts), km = route.properties.distance_km;
    return [route.properties.id, { lengthKm: km, ascentM: facts?.ascent ?? null, durationMin: facts ? climbMinutes(km, facts.ascent) : null, band: approachBand(difficulty?.level), seasons: null }];
  })), [currentApproaches]);
  const filterMatches = useMemo(() => ({
    passports: new Set(passportTrails.filter(trail => matchesRouteFilter(passportFilterFacts(trail), routeFilter)).map(trail => trail.id)),
    approaches: new Set(currentApproaches.filter(route => matchesRouteFilter(approachFilterFacts.get(route.properties.id), routeFilter)).map(route => route.properties.id)),
  }), [passportTrails, currentApproaches, approachFilterFacts, routeFilter]);
  const filtering = activeFilterCount(routeFilter) > 0;
  const routeLines = useMemo(() => [
    ...currentApproaches.map(route => ({ key: `approach:${route.properties.id}`, kind: "approach", id: route.properties.id, coordinates: route.geometry.coordinates[0], color: APPROACH_LINE_COLOR })),
    ...passportTrails.map(trail => ({ key: `passport:${trail.id}`, kind: "passport", id: trail.id, coordinates: trail.track.coordinates, color: passportColor(trail) })),
  ], [currentApproaches, passportTrails]);
  const approachesShown = !spotlight && layerOn(layers, "approaches"), passportsShown = !spotlight && layerOn(layers, "passports");
  const visibleLineKeys = useMemo(() => [
    ...(approachesShown ? currentApproaches.filter(route => filterMatches.approaches.has(route.properties.id)).map(route => `approach:${route.properties.id}`) : []),
    ...(passportsShown ? passportTrails.filter(trail => filterMatches.passports.has(trail.id) && trail.id !== activePassportId).map(trail => `passport:${trail.id}`) : []),
  ], [approachesShown, passportsShown, currentApproaches, passportTrails, filterMatches, activePassportId]);
  const signals = signalState.signals;
  const hazardPlace = hazardOpen ? parseNoteCoordinates(hazardDraft.longitude, hazardDraft.latitude) : null;
  const alongRoute = useCallback((line, exclude) => placesAlong(line, places, { exclude }), [places]);
  const passportAlong = useMemo(() => activePassport ? alongRoute(activePassport.track.coordinates, []) : [], [activePassport, alongRoute]);
  const summitPassports = useMemo(() => selectedPeak ? passportsNear(selectedPeak.geometry.coordinates, passportTrails) : [], [selectedPeak, passportTrails]);
  const summitHutApproaches = useMemo(() => selectedPeak ? currentApproaches.filter(route => route.properties.peak_id === selectedPeak.properties.id && route.properties.ranking_mode !== PEAK_APPROACH) : [], [selectedPeak, currentApproaches]);
  useEffect(() => {
    const controller = new AbortController();
    loadTrailPassports({ base: `${appLocation().publicBase}data`, signal: controller.signal })
      .then(document => { if (!controller.signal.aborted) setPassports(document); })
      .catch(() => { if (!controller.signal.aborted) setPassports(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    loadLifts({ base: `${appLocation().publicBase}data`, signal: controller.signal })
      .then(document => { if (!controller.signal.aborted) setLifts(document); })
      .catch(() => { if (!controller.signal.aborted) setLifts(false); });
    return () => controller.abort();
  }, []);
  const liftFeatures = useMemo(() => lifts ? lifts.features : [], [lifts]);
  const liftIndex = useMemo(() => new Map(liftFeatures.map(lift => [lift.properties.id, lift])), [liftFeatures]);
  const visibleLiftIds = useMemo(() => spotlight ? [] : liftFeatures.filter(lift => layerOn(layers, liftLayerKey(lift))).map(lift => lift.properties.id), [spotlight, liftFeatures, layers]);
  const togglePassport = useCallback(open => setPassportOpen(open), []);
  const selectPassport = useCallback(id => { setActivePassportId(id); setPassportPoiId(null); if (id) setLayers(current => current.routes && current.passports ? current : { ...current, routes: true, passports: true }); }, []);
  const focusPassport = useCallback(() => { if (activePassport) { mapRef.current?.focusPassport(activePassport); setMapStatus("passportShown"); } }, [activePassport]);
  const selectPassportPoi = useCallback(poi => {
    setPassportPoiId(poi.id); setPassportOpen(true); setPassportFlash(value => value + 1);
    if (poi.group === "issue") setShowPassportIssues(true);
    if (poi.coordinates) mapRef.current?.focusPoint(poi.coordinates);
  }, []);
  const openPassport = useCallback((id, poiId = null) => {
    setMapPopup(null); setActivePassportId(id); setPassportPoiId(poiId); setPassportOpen(true);
    setLayers(current => current.routes && current.passports ? current : { ...current, routes: true, passports: true });
    if (poiId) setPassportFlash(value => value + 1);
  }, []);
  useEffect(() => {
    if (mapPhase !== "ready") return;
    mapRef.current?.setPassportRoute(activePassport);
    if (activePassport) { mapRef.current?.focusPassport(activePassport); setMapStatus("passportShown"); }
  }, [mapPhase, activePassport]);
  useEffect(() => {
    const map = mapRef.current; clearMarkers(passportMarkersRef);
    if (!map || mapPhase !== "ready" || !activePassport) return;
    // Problems first so the route's own points stay on top where they coincide.
    const pois = activePassport.pois.filter(poi => poi.coordinates && (showPassportIssues || poi.group !== "issue"))
      .sort((left, right) => (left.group === "issue" ? 0 : 1) - (right.group === "issue" ? 0 : 1));
    for (const poi of pois) {
      const element = makePassportMarkerElement(poi, activePassport, poi.id === passportPoiId);
      element.title = poi.title_bg; element.setAttribute("aria-label", poi.title_bg);
      element.addEventListener("click", event => { event.stopPropagation(); setPassportPoiId(poi.id); setPassportOpen(true); setPassportFlash(value => value + 1); });
      passportMarkersRef.current.push(map.addMarker(element, poi.coordinates, null));
    }
  }, [mapPhase, activePassport, showPassportIssues, passportPoiId]);
  useEffect(() => {
    if (mapPhase === "ready") mapRef.current?.setMarkedTrails(data.markedTrails);
  }, [mapPhase, data.markedTrails]);
  const dimMarkedTrails = Boolean(activeRoute);
  useEffect(() => {
    if (mapPhase === "ready") mapRef.current?.styleMarkedTrails(visibleTrailIds, dimMarkedTrails);
  }, [mapPhase, visibleTrailIds, dimMarkedTrails]);
  useEffect(() => { if (mapPhase === "ready") mapRef.current?.setRouteLines(routeLines); }, [mapPhase, routeLines]);
  useEffect(() => { if (mapPhase === "ready") mapRef.current?.showRouteLines(visibleLineKeys); }, [mapPhase, visibleLineKeys]);
  useEffect(() => { if (mapPhase === "ready") mapRef.current?.setLifts(liftFeatures); }, [mapPhase, liftFeatures]);
  useEffect(() => { if (mapPhase === "ready") mapRef.current?.showLifts(visibleLiftIds); }, [mapPhase, visibleLiftIds]);
  useEffect(() => {
    const map = mapRef.current; clearMarkers(liftMarkersRef);
    if (!map || mapPhase !== "ready") return;
    const shown = new Set(visibleLiftIds);
    // A cable lift carries a badge on its line that tells a chair from a cabin; tows are lines only.
    for (const lift of liftFeatures.filter(item => item.properties.class === "lift")) {
      const element = makeLiftMarkerElement(lift);
      element.title = `${placeName(lift, language)} · ${t(`liftKind_${lift.properties.kind}`)} · ${t(lift.properties.status === "open" ? "liftOpen" : "liftClosed")}`;
      element.setAttribute("aria-label", element.title);
      element.hidden = !shown.has(lift.properties.id);
      element.addEventListener("click", event => { event.stopPropagation(); liftMarkerClickRef.current?.(lift, null, false); });
      const marker = map.addMarker(element, liftMidpoint(lift.geometry.coordinates), null);
      marker.liftId = lift.properties.id;
      liftMarkersRef.current.push(marker);
    }
  }, [mapPhase, liftFeatures, visibleLiftIds, language, t]);
  useEffect(() => {
    const map = mapRef.current; clearMarkers(fountainMarkersRef);
    if (!map || mapPhase !== "ready" || !layers.fountains || spotlight) return;
    for (const fountain of fountains) {
      const element = makeFountainMarkerElement();
      element.title = fountain.title_bg; element.setAttribute("aria-label", `${t("passportKind_fountain")} · ${fountain.title_bg}`);
      element.addEventListener("click", event => { event.stopPropagation(); setDetailsPanelCollapsed(false); setSheet("half");
        setMapPopup({ kind: "fountain", feature: fountain, anchor: { lon: fountain.coordinates[0], lat: fountain.coordinates[1], height: fountain.elevation_m ?? 1500 }, trigger: null }); });
      fountainMarkersRef.current.push(map.addMarker(element, fountain.coordinates, null));
    }
  }, [mapPhase, fountains, layers.fountains, spotlight, t]);
  useEffect(() => {
    const map = mapRef.current; clearMarkers(hazardMarkersRef);
    if (!map || mapPhase !== "ready") return;
    if (layers.hazards && !spotlight) for (const signal of signals.filter(item => !item.resolvedAt)) {
      const element = makeHazardMarkerElement(signal.level);
      element.title = `${t(`hazardType_${signal.type}`)} · ${t(`hazardLevel_${signal.level}`)}`; element.setAttribute("aria-label", element.title);
      element.addEventListener("click", event => { event.stopPropagation(); openSignal(signal); });
      hazardMarkersRef.current.push(map.addMarker(element, [signal.longitude, signal.latitude], null));
    }
    // The place being typed or picked in the signal form, live on the map.
    if (hazardPlace) hazardMarkersRef.current.push(map.addMarker(makeHazardMarkerElement(hazardDraft.level, true), [hazardPlace.longitude, hazardPlace.latitude], null));
  }, [mapPhase, signals, layers.hazards, spotlight, hazardPlace?.longitude, hazardPlace?.latitude, hazardDraft.level, t]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    clearMarkers(hutMarkersRef);
    data.huts.forEach(hut => {
      const element = makeHutMarkerElement(hut);
      element.addEventListener("click", event => { event.stopPropagation(); hutMarkerClickRef.current?.(hut); });
      const marker = map.addMarker(element, hut.geometry.coordinates, hut.properties.elevation_m);
      hutMarkersRef.current.push({ ...marker, hut });
    });
  }, [mapPhase, data.huts]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    const byHut = new Map(routeCandidates.map(candidate => [candidate.feature.properties.id, candidate]));
    for (const { element, hut } of hutMarkersRef.current) {
      const candidate = byHut.get(hut.properties.id);
      const state = candidate?.active ? "active" : candidate ? "candidate" : selectedPeak ? "dimmed" : "neutral";
      const featured = spotlight && INTRO_SET.has(hut.properties.id);
      element.className = `map-hut-marker ${state}${hutClosed(hut) ? " closed" : ""}${hut.properties.kind === "shelter" ? " shelter" : ""}${featured ? " featured" : ""}`;
      if (candidate) element.style.setProperty("--marker-color", ROUTE_COLORS[candidate.rank]);
      else element.style.removeProperty("--marker-color");
      element.hidden = spotlight ? !featured : !hutLayerShows(hut);
      element.title = hutClosed(hut) ? `${placeName(hut, language)} · ${t("hutClosed")}` : placeName(hut, language);
      element.setAttribute("aria-label", element.title);
    }
    map.refreshMarkers();
  }, [mapPhase, data.huts, routeCandidates, selectedPeak, language, hutLayerShows, spotlight]);
  // Pointing at a place in the intro list lifts its marker on the map.
  useEffect(() => {
    peakMarkersRef.current.forEach(marker => marker.element.classList.toggle("spot", marker.placeId === spot));
    hutMarkersRef.current.forEach(({ element, hut }) => element.classList.toggle("spot", hut.properties.id === spot));
    mapRef.current?.refreshMarkers();
  }, [spot, mapPhase, data.peaks, data.huts, selectedPeak, language, layers.peaks, routeCandidates, hutLayerShows, spotlight]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    clearMarkers(reportMarkersRef);
    (spotlight ? [] : trailReports.filter(report => !report.resolvedAt)).forEach(report => {
      const element = document.createElement("button"); element.type = "button"; element.className = `map-report-marker${report.id === activeReportId ? " active" : ""}`;
      element.innerHTML = REPORT_MARKER_SVG;
      element.tabIndex = -1; // Every note has a keyboard-accessible personal-library entry.
      element.title = `${t("reportHeading")} · ${t(report.severity)}`; element.setAttribute("aria-label", element.title);
      element.addEventListener("click", event => { event.stopPropagation(); setActionError(""); setActiveReportId(report.id); });
      reportMarkersRef.current.push(map.addMarker(element, [report.longitude, report.latitude]));
    });
  }, [activeReportId, mapPhase, trailReports, t, spotlight]);
  useLayoutEffect(() => { if (reportPlacementActive) placementCancelRef.current?.focus(); }, [reportPlacementActive]);
  useEffect(() => {
    reportPlacementActiveRef.current = reportPlacementActive;
    if (!reportPlacementActive) return undefined;
    const cancel = event => { if (event.key === "Escape") { event.preventDefault(); cancelNotePlacement(); } };
    window.addEventListener("keydown", cancel); return () => window.removeEventListener("keydown", cancel);
  }, [reportPlacementActive, cancelNotePlacement]);

  const persistWorkspace = useCallback((next, recover = false) => {
    try { setWorkspaceState(commitWorkspace(browserStorage(), next, workspaceState, { recover })); setActionError(""); return true; }
    catch (error) { const code = error.code || "storageUnavailable"; setNotice(code); setActionError(code); return false; }
  }, [workspaceState]);
  const chooseLanguage = next => { if (next === language) return; setLanguage(next); if (!writeLanguage(browserStorage(), next)) setNotice("storageUnavailable"); };
  const switchLanguage = () => { const next = language === "bg" ? "en" : "bg"; setLanguage(next); if (!writeLanguage(browserStorage(), next)) setNotice("storageUnavailable"); };
  const savePlan = useCallback(() => {
    if (!activeRoute || !selectedPeak || workspace.plans.some(plan => plan.routeId === activeRoute.id)) return;
    const plan = { routeId: activeRoute.id, peakId: selectedPeak.properties.id, hutId: activeRoute.feature.properties.id, savedAt: new Date().toISOString() };
    if (persistWorkspace({ ...workspace, plans: [...workspace.plans, plan] })) setNotice("planSaved");
  }, [activeRoute, selectedPeak, workspace, persistWorkspace]);
  const openPlan = useCallback(plan => {
    const selection = resolveSavedPlan(data, plan); if (!selection) { setNotice("invalidSharedPlan"); return; }
    setMapPopup(null);
    setSelectedPeakId(selection.peak.properties.id); setSelectedHutId(selection.candidate.feature.properties.id); setRouteViewMode("single"); setDetailsPanelCollapsed(false);
    setSheet(current => current === "peek" ? "half" : current);
    setPendingFocus("plan");
    focusRouteCandidates(selection.candidate, selection.peak);
  }, [data.hutRoutes, data.peaks, data.huts, focusRouteCandidates]);
  const removePlan = useCallback(id => { if (persistWorkspace({ ...workspace, plans: workspace.plans.filter(plan => plan.routeId !== id) })) setNotice("planRemoved"); }, [workspace, persistWorkspace]);
  const sharePlan = useCallback(() => { if (selectedPeak) { setActionError(""); setShareUrl(sharedPlanUrl(window.location.href, selectedPeak.properties.id, activeRoute?.id, language)); } }, [selectedPeak, activeRoute?.id, language]);
  const exportGpx = useCallback(() => {
    if (!activeRoute || !selectedPeak) return;
    try { setFileExport({ kind: "gpx", content: createGpx(activeRoute.routeFeature, selectedPeak, activeRoute.feature, language), filename: `${activeRoute.id}.gpx`, type: "application/gpx+xml" }); }
    catch { setNotice("gpxUnavailable"); }
  }, [activeRoute, selectedPeak, language]);
  const exportBackup = useCallback(() => {
    try { setFileExport({ kind: "backup", content: createBackup(workspace), filename: `vitosha-backup-${new Date().toISOString().slice(0, 10)}.json`, type: "application/json" }); }
    catch { setNotice("invalidBackup"); }
  }, [workspace]);
  const exportOriginal = useCallback(() => setFileExport({ kind: "original", content: workspaceState.raw ?? workspaceState.legacyRaw ?? "", filename: "vitosha-unreadable-original.json", type: "text/plain" }), [workspaceState]);
  const startImport = useCallback(() => importInputRef.current?.click(), []);
  const reloadLocal = useCallback(() => { setWorkspaceState(readWorkspace(browserStorage())); setActionError(""); setNotice(""); }, []);
  const addNote = useCallback(() => { if (mapPhase !== "ready") { setNotice("mapRequiredForNote"); return; } setDetailsPanelCollapsed(true); setSheet("peek"); setActionError(""); reportPlacementActiveRef.current = true; setReportPlacementActive(true); }, [mapPhase]);
  const addCoordinateNote = useCallback(() => { reportPlacementActiveRef.current = false; setReportPlacementActive(false); setActionError(""); setReportDraft({ manualCoordinates: true, longitude: "", latitude: "", severity: "blocked", note: "" }); }, []);
  const openNote = useCallback(id => { setActionError(""); setActiveReportId(id); }, []);
  const saveNote = event => {
    event.preventDefault(); if (!reportDraft) return;
    const coordinates = parseNoteCoordinates(reportDraft.longitude, reportDraft.latitude);
    if (!coordinates) { setActionError("invalidNoteCoordinates"); return; }
    const report = { ...coordinates, severity: reportDraft.severity, note: reportDraft.note, id: `fallen-tree-${crypto.randomUUID()}`, createdAt: new Date().toISOString(), reviewedAt: null, resolvedAt: null };
    if (persistWorkspace({ ...workspace, reports: [...trailReports, report] })) { setReportDraft(null); setActiveReportId(report.id); setNotice("noteSaved"); }
  };
  const updateNote = (id, changes) => { if (persistWorkspace({ ...workspace, reports: trailReports.map(report => report.id === id ? { ...report, ...changes } : report) })) setNotice("noteUpdated"); };
  const closeNote = () => { setReportDraft(null); setActiveReportId(null); setActionError(""); };
  const importFile = async event => {
    const file = event.target.files?.[0], revision = ++importRevision.current; event.target.value = ""; if (!file) return;
    try { if (file.size > MAX_BACKUP_BYTES) throw new Error(); const imported = parseBackup(await file.text()); if (revision === importRevision.current) { setActionError(""); setImportPreview(imported); } }
    catch { if (revision === importRevision.current) setNotice("invalidBackup"); }
  };
  const finishImport = () => {
    try { if (persistWorkspace(mergeWorkspaces(workspace, importPreview), workspaceState.error === "storageInvalid")) { setImportPreview(null); setNotice("importComplete"); } }
    catch { setActionError("invalidBackup"); }
  };
  // ------------------------------------------------------------ hazard signals (device-local)
  const persistSignals = next => {
    try { writeSignals(browserStorage(), next); setSignalState({ signals: next, error: null }); return true; }
    catch (error) { setHazardErrors(current => ({ ...current, form: error.code || "hazardStorageFull" })); return false; }
  };
  const openHazard = () => {
    setMapPopup(null); setFilterOpen(false); setHazardSaved(false); setHazardOpen(true);
    if (signalState.error) setHazardErrors({ form: signalState.error });
  };
  const closeHazard = () => { setHazardOpen(false); setHazardPicking(false); setHazardErrors(null); setHazardTried(false); window.requestAnimationFrame(() => hazardButtonRef.current?.focus()); };
  const changeHazardDraft = next => {
    setHazardDraft(next); setHazardSaved(false);
    if (hazardTried) setHazardErrors(checkDraft(next).errors);
  };
  const readHazardPhoto = async file => {
    setHazardBusy(true);
    try {
      const gps = file.type === "image/jpeg" ? exifGps(await file.arrayBuffer()) : null;
      const usable = gps && parseNoteCoordinates(gps[0], gps[1]) ? gps : null;
      const photo = await photoDataUrl(file);
      setHazardDraft(current => {
        const empty = String(current.latitude).trim() === "" && String(current.longitude).trim() === "";
        const next = { ...current, photo, photoGps: usable, ...(usable && empty ? { latitude: String(usable[1]), longitude: String(usable[0]) } : {}) };
        if (hazardTried) setHazardErrors(checkDraft(next).errors);
        return next;
      });
      setHazardSaved(false);
    } catch (error) {
      setHazardErrors(current => ({ ...current, photo: error.code === "hazardPhotoTooLarge" ? "hazardPhotoTooLarge" : "hazardPhotoUnreadable" }));
    } finally { setHazardBusy(false); }
  };
  const locateHazard = () => {
    if (!navigator.geolocation) { setHazardErrors(current => ({ ...current, coordinates: "hazardLocateFailed" })); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      setLocating(false);
      const { longitude, latitude } = position.coords;
      changeHazardDraft({ ...hazardDraft, longitude: longitude.toFixed(6), latitude: latitude.toFixed(6) });
      if (!parseNoteCoordinates(longitude, latitude)) setHazardErrors(current => ({ ...current, coordinates: "hazardLocateOutside" }));
      else mapRef.current?.focusPoint([longitude, latitude]);
    }, () => { setLocating(false); setHazardErrors(current => ({ ...current, coordinates: "hazardLocateFailed" })); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };
  const saveHazard = event => {
    event.preventDefault();
    setHazardTried(true);
    const { errors, coordinates } = checkDraft(hazardDraft);
    if (errors) {
      setHazardErrors(errors); setHazardSaved(false);
      window.requestAnimationFrame(() => document.querySelector(".hz-form [aria-invalid='true'] input, .hz-form input[aria-invalid='true'], .hz-photo-pick.invalid input")?.focus());
      return;
    }
    const signal = { id: `hazard-${crypto.randomUUID()}`, type: hazardDraft.type, level: hazardDraft.level, photo: hazardDraft.photo,
      description: hazardDraft.description.trim(), ...coordinates, createdAt: new Date().toISOString(), resolvedAt: null };
    if (!persistSignals([...signals, signal])) return;
    setHazardDraft(EMPTY_HAZARD_DRAFT); setHazardErrors(null); setHazardTried(false); setHazardSaved(true); setHazardPicking(false);
    setLayers(current => ({ ...current, hazards: true }));
  };
  const resolveSignal = (id, resolved) => persistSignals(signals.map(signal => signal.id === id ? { ...signal, resolvedAt: resolved ? new Date().toISOString() : null } : signal));
  const openSignal = signal => {
    setLayers(current => ({ ...current, hazards: true }));
    mapRef.current?.focusPoint([signal.longitude, signal.latitude]);
    setDetailsPanelCollapsed(false); setSheet("half");
    setMapPopup({ kind: "hazard", feature: signal, anchor: { lon: signal.longitude, lat: signal.latitude, height: null }, trigger: null });
  };
  const layerCounts = {
    peaks: data.peaks.length, huts: hutCounts.open + hutCounts.closed, hutsOpen: hutCounts.open, hutsClosed: hutCounts.closed,
    shelters: data.huts.filter(hut => hut.properties.kind === "shelter").length, fountains: fountains.length,
    hazards: signals.filter(signal => !signal.resolvedAt).length, passports: filterMatches.passports.size, approaches: filterMatches.approaches.size,
    markedTrails: data.markedTrails.length,
    liftsAerial: lifts ? liftFeatures.filter(lift => lift.properties.class === "lift").length : undefined,
    liftsTows: lifts ? liftFeatures.filter(lift => lift.properties.class === "tow").length : undefined,
  };
  // Map clicks: the signal form takes the place; a route line opens its card. Returns true when handled.
  mapClickRef.current = (point, trail, routeLine) => {
    if (hazardOpen) {
      if (point) { changeHazardDraft({ ...hazardDraft, longitude: point.lon.toFixed(6), latitude: point.lat.toFixed(6) }); setHazardPicking(false); }
      return true;
    }
    if (!routeLine || !point) return false;
    setDetailsPanelCollapsed(false); setSheet("half");
    if (routeLine.kind === "lift") {
      const lift = liftIndex.get(routeLine.id);
      if (lift) setMapPopup({ kind: "lift", feature: lift, source: lifts?.sources?.[lift.properties.status_ref] ?? null, anchor: point, trigger: null });
    } else if (routeLine.kind === "passport") {
      const trail = passportTrails.find(item => item.id === routeLine.id);
      if (trail) setMapPopup({ kind: "passport", feature: trail, anchor: point, trigger: null });
    } else {
      const route = routeIndex.get(routeLine.id);
      if (route) setMapPopup({ kind: "approach", feature: route, peak: peakIndex.get(route.properties.peak_id), hut: data.huts.find(hut => hut.properties.id === route.properties.hut_id), anchor: point, trigger: null });
    }
    return true;
  };
  const metre = value => Number.isFinite(value) ?`${formatNumber(value, language, 0)} ${t("metreUnit")}` : "—";
  const km = value => `${formatNumber(value, language)} ${t("kilometreUnit")}`;
  const duration = minutes => minutes >= 60 ? t("durationHm", { h: Math.floor(minutes / 60), m: String(minutes % 60).padStart(2, "0") }) : t("durationM", { m: minutes });
  const status = t(dataPhase === "ready" ? "dataReady" : dataPhase === "error" ? "dataError" : "dataLoading");
  const nearest = routeOptions[0];
  // Desktop panels fold to their header, both on the overview and on a summit.
  const collapseButton = isMobile ? null : html`<button type="button" className="v2-icon" title=${t(detailsPanelCollapsed ? "expandPanel" : "collapsePanel")} aria-label=${t(detailsPanelCollapsed ? "expandPanel" : "collapsePanel")} aria-expanded=${!detailsPanelCollapsed} aria-controls="summit-content" onClick=${() => setDetailsPanelCollapsed(value => !value)}><${Icon} component=${detailsPanelCollapsed ? ChevronDown : ChevronUp}/></button>`;
  const toggleAllRoutes = () => {
    setSelectedHutId(null);
    if (routeViewMode === "all") {
      setRouteViewMode("none");
      setMapStatus("selectedSummit");
    } else {
      setRouteViewMode("all");
      focusRouteCandidates(routeCandidates);
    }
  };
  const setLayer = (key, show) => {
    const next = { ...layers, [key]: show };
    setLayers(next);
    // The selected passport is drawn on its own: hiding its layer or group must take it off the map too.
    if ((key === "passports" || key === "routes") && !show) { setActivePassportId(null); setPassportPoiId(null); }
    if (show || !mapPopup || mapPopup.trigger) return;
    const kind = mapPopup.kind, feature = mapPopup.feature;
    const hidden = (kind === "hut" && !hutVisibleIn(next, feature)) || (kind === "trail" && !layerOn(next, "markedTrails") && !contextualIds.has(feature.properties.id))
      || (kind === "fountain" && !next.fountains) || (kind === "hazard" && !next.hazards)
      || (kind === "passport" && !layerOn(next, "passports")) || (kind === "approach" && !layerOn(next, "approaches"))
      || (kind === "lift" && !layerOn(next, liftLayerKey(feature)));
    if (hidden) setMapPopup(null);
  };
  const changeRouteFilter = next => {
    setRouteFilter(next);
    // A filter acts on the route layers: show them, or the filter would seem to do nothing.
    if (activeFilterCount(next) && !layerOn(layers, "passports") && !layerOn(layers, "approaches"))
      setLayers(current => ({ ...current, routes: true, ...(current.passports || current.approaches ? {} : { passports: true, approaches: true }) }));
  };
  const openPlace = place => {
    if (place.kind === "peak") selectPeak(place.feature);
    else if (place.kind === "fountain") { mapRef.current?.focusPoint(place.coordinates); setMapPopup({ kind: "fountain", feature: place.feature, anchor: { lon: place.coordinates[0], lat: place.coordinates[1], height: place.feature.elevation_m ?? 1500 }, trigger: null }); }
    else openHut(place.feature);
  };
  const openLift = (lift, trigger = null, frame = true) => {
    const [lon, lat] = liftMidpoint(lift.geometry.coordinates), layer = liftLayerKey(lift);
    setLayers(current => current.lifts && current[layer] ? current : { ...current, lifts: true, [layer]: true });
    if (frame) mapRef.current?.focusLift(lift);
    setDetailsPanelCollapsed(false); setSheet("half");
    setMapPopup({ kind: "lift", feature: lift, source: lifts?.sources?.[lift.properties.status_ref] ?? null,
      anchor: { lon, lat, height: null, badge: lift.properties.class === "lift" }, trigger });
  };
  useLayoutEffect(() => { liftMarkerClickRef.current = openLift; });
  const popupAlong = useMemo(() => {
    if (mapPopup?.kind === "passport") return alongRoute(mapPopup.feature.track.coordinates, []);
    if (mapPopup?.kind === "approach") return alongRoute(mapPopup.feature.geometry.coordinates[0], [mapPopup.feature.properties.hut_id, mapPopup.feature.properties.peak_id]);
    return [];
  }, [mapPopup, alongRoute]);
  const popupPassports = mapPopup?.kind === "hut" ? passportsNear(mapPopup.feature.geometry.coordinates, passportTrails) : [];
  const popupKey = mapPopup ? `${mapPopup.kind}:${mapPopup.feature.properties?.id ?? mapPopup.feature.id}` : "";
  const chooseApproachFromPopup = () => {
    const route = mapPopup?.feature;
    if (!route) return;
    selectHutApproach({ peakId: route.properties.peak_id, routeId: route.properties.id }, mapPopup.hut);
  };
  const expandLayer = (key, open) => setOpenLayers(current => {
    const next = new Set(current);
    if (open) next.add(key); else next.delete(key);
    return next;
  });
  const liftLength = lift => lift.properties.length_m >= 1000 ? km(lift.properties.length_m / 1000) : metre(lift.properties.length_m);
  const listFormat = items => new Intl.ListFormat(language === "en" ? "en-GB" : "bg-BG", { type: "conjunction" }).format(items);
  const openLiftNames = sortLifts(liftFeatures.filter(lift => lift.properties.status === "open"), language).map(lift => placeName(lift, language));
  const liftSourceLabels = lifts ? [...new Set(liftFeatures.map(lift => lifts.sources[lift.properties.status_ref]?.[language === "en" ? "label_en" : "label_bg"]).filter(Boolean))].join("; ") : "";
  const placeButton = (key, icon, name, detail, value, onClick) => html`<li key=${key}><button type="button" onClick=${onClick}>
    ${icon}<span>${name}${detail ? html`<small>${detail}</small>` : null}</span>${value ? html`<b>${value}</b>` : null}</button></li>`;
  const hutRows = kindFilter => listedHuts.filter(hut => kindFilter(hut) && (hut.properties.kind === "shelter" || (hutClosed(hut) ? layers.hutsClosed : layers.hutsOpen)))
    .map(hut => placeButton(hut.properties.id, html`<${Icon} component=${hut.properties.kind === "shelter" ? Tent : House} size=${16}/>`, placeName(hut, language),
      `${t(hutKindKey(hut))}${hutClosed(hut) ? ` · ${t("hutClosed")}` : ""}`, metre(hut.properties.elevation_m), event => openHut(hut, event.currentTarget)));
  const activeSignals = signals.filter(signal => !signal.resolvedAt);
  const liftList = liftClass => lifts ? html`<ul className="v2-summit-list v2-hut-list lp-list lp-lift-list">${sortLifts(liftFeatures.filter(lift => lift.properties.class === liftClass), language)
      .map(lift => placeButton(lift.properties.id, html`<span className="legend-symbol lift" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: liftBadgeSvg(lift.properties.kind, lift.properties.status) }}></span>`,
        // As in the hut list: the state leads the detail line, the number stands on the right.
        placeName(lift, language), html`<span className=${`lift-state ${lift.properties.status}`}>${t(lift.properties.status === "open" ? "liftOpen" : "liftClosed")}</span> · ${t(`liftKind_${lift.properties.kind}`)}`,
        liftLength(lift), event => openLift(lift, event.currentTarget)))}</ul>`
    : html`<p className="lp-empty">${t(lifts === false ? "liftsUnavailable" : "liftsLoading")}</p>`;
  const layerBodies = {
    peaks: html`<ul className="v2-summit-list lp-list">${[...data.peaks].sort((left, right) => right.properties.elevation_m - left.properties.elevation_m)
      .map(peak => placeButton(peak.properties.id, html`<${Icon} component=${Mountain} size=${15}/>`, placeName(peak, language), null, metre(peak.properties.elevation_m), () => selectPeak(peak)))}</ul>`,
    huts: html`<${React.Fragment}><div className="lp-tools">
        <div className="v2-hut-status" role="group" aria-label=${t("hutStatusFilter")}>
          <label><input type="checkbox" checked=${layers.hutsOpen} disabled=${!layers.huts} onChange=${event => setLayer("hutsOpen", event.target.checked)}/><span className="legend-symbol hut-state open" aria-hidden="true"></span>${t("hutsOperating")}<span className="layer-count">${hutCounts.open}</span></label>
          <label><input type="checkbox" checked=${layers.hutsClosed} disabled=${!layers.huts} onChange=${event => setLayer("hutsClosed", event.target.checked)}/><span className="legend-symbol hut-state closed" aria-hidden="true"></span>${t("hutsNotOperating")}<span className="layer-count">${hutCounts.closed}</span></label>
        </div>
      </div>
      <ul className="v2-summit-list v2-hut-list lp-list">${hutRows(hut => hut.properties.kind !== "shelter")}</ul></${React.Fragment}>`,
    shelters: html`<ul className="v2-summit-list v2-hut-list lp-list">${hutRows(hut => hut.properties.kind === "shelter")}</ul>`,
    fountains: html`<ul className="v2-summit-list lp-list">${places.filter(place => place.kind === "fountain")
      .map(place => placeButton(place.id, html`<span className="legend-symbol" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: FOUNTAIN_MARKER_SVG }}></span>`, place.feature.title_bg, null, metre(place.feature.elevation_m), () => openPlace(place)))}</ul>`,
    hazards: html`<${React.Fragment}>${activeSignals.length ? html`<ul className="v2-summit-list lp-list">${activeSignals.map(signal => placeButton(signal.id,
        html`<span className="legend-symbol" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: hazardMarkerSvg(HAZARD_LEVEL_COLORS[signal.level]) }}></span>`,
        t(`hazardType_${signal.type}`), t(`hazardLevel_${signal.level}`), null, () => openSignal(signal)))}</ul>` : html`<p className="lp-empty">${t("layerNoSignals")}</p>`}
      <button type="button" className="lp-action" onClick=${() => openHazard()}><${Icon} component=${TriangleAlert} size=${15}/>${t("hazardButton")}</button></${React.Fragment}>`,
    passports: passportTrails.length ? html`<ul className="v2-summit-list lp-list">${passportTrails.map(trail => placeButton(trail.id,
      html`<i className="passport-swatch" aria-hidden="true" style=${{ background: passportColor(trail) }}></i>`, language === "en" ? trail.short_en : trail.short_bg,
      `${formatNumber(trail.facts.length_km, language)} ${t("kilometreUnit")} · ${trail.facts.difficulty}${filtering && !filterMatches.passports.has(trail.id) ? ` · ${t("filterNoMatch")}` : ""}`,
      null, () => openPassport(trail.id)))}</ul>` : html`<p className="lp-empty">${t(passports === false ? "passportUnavailable" : "passportLoading")}</p>`,
    approaches: selectedPeak ? null : html`<p className="lp-empty">${t("layerApproachHint")}</p>`,
    // The lifts group opens with its key: green runs, red dashed does not, and where that comes from.
    lifts: lifts ? html`<div className="lp-lift-key">
        <span><i className="lift-key open" aria-hidden="true"></i>${t("liftOpen")}</span>
        <span><i className="lift-key closed" aria-hidden="true"></i>${t("liftClosed")}</span>
        <small>${t("liftStatusSource", { source: liftSourceLabels })}</small>
      </div>` : null,
    liftsAerial: liftList("lift"),
    liftsTows: liftList("tow"),
  };
  const layerHints = { lifts: lifts ? openLiftNames.length ? t("liftsRunningHint", { names: listFormat(openLiftNames) }) : t("liftsNoneRunning") : undefined };
  const layerPanel = idPrefix => html`<${LayerPanel} t=${t} layers=${layers} onLayer=${setLayer} counts=${layerCounts} mapReady=${mapPhase === "ready"}
    expanded=${openLayers} onExpand=${expandLayer} bodies=${layerBodies} hints=${layerHints} idPrefix=${idPrefix}/>`;
  // The first view links the three featured places and the ordinary layer panel.
  const introCard = html`<section className="v2-section v2-intro" aria-labelledby="intro-heading">
    <h2 id="intro-heading" className="v2-intro-title">${t("introTitle")}</h2>
    <ul className="v2-intro-list">${INTRO_PLACES.map(id => peakIndex.get(id) ?? data.huts.find(hut => hut.properties.id === id)).filter(Boolean).map(feature => {
      const id = feature.properties.id, isPeak = peakIndex.has(id);
      const detail = isPeak ? t(highestPeaks[0]?.properties.id === id ? "introHighest" : "summit") : t(hutKindKey(feature));
      return html`<li key=${id}><button type="button" onPointerEnter=${() => setSpotId(id)} onPointerLeave=${() => setSpotId(null)} onFocus=${() => setSpotId(id)} onBlur=${() => setSpotId(null)}
        onClick=${event => (isPeak ? selectPeak(feature) : openHut(feature, event.currentTarget))}>
        <span className=${`legend-symbol v2-intro-mark${isPeak ? "" : " hut-open"}`} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: isPeak ? peakMarkerSvg(false) : hutMarkerSvg(feature.properties.kind) }}></span>
        <span className="v2-intro-name"><strong>${placeName(feature, language)}</strong><small>${detail}</small></span>
        <b>${metre(feature.properties.elevation_m)}</b>
      </button></li>`;
    })}</ul>
    <button type="button" className="v2-intro-all" onClick=${() => { setIntro(false); setPendingFocus("layers"); }}><${Icon} component=${Layers} size=${16}/>${t("introLayers")}</button>
  </section>`;
  const renderPopup = embedded => html`<${MapPopup} key=${popupKey} popup=${mapPopup} embedded=${embedded} popupRef=${popupRef} onClose=${closeMapPopup}
    onApproach=${selectHutApproach} language=${language} hutIndex=${hutIndex} peaks=${peakIndex} routes=${routeIndex}
    passports=${passportTrails} passportLinks=${popupPassports} along=${popupAlong} onPlace=${openPlace} onOpenPassport=${openPassport}
    onChooseApproach=${chooseApproachFromPopup} onResolveHazard=${(id, resolved) => { resolveSignal(id, resolved); setMapPopup(null); }}/>`;

  const difficultyBadge = difficulty => difficulty
    ? html`<span className="approach-difficulty" data-level=${difficulty.level} role="img" aria-label=${t("difficultyAria", { level: difficulty.level, label: t(`difficulty${difficulty.level}`) })} title=${t("difficultyTitle", { label: t(`difficulty${difficulty.level}`), effort: formatNumber(difficulty.effortKm, language), grade: difficulty.steepestGrade })}>
        <span className="difficulty-meter" aria-hidden="true">${[1, 2, 3, 4, 5].map(step => html`<i key=${step} className=${step <= difficulty.level ? "on" : ""}></i>`)}</span>
        <b aria-hidden="true">${difficulty.level}<small>/5</small></b><small aria-hidden="true">${t("difficultyShort")}</small>
      </span>`
    : html`<span className="approach-difficulty none" title=${t("difficultyNone")} aria-label=${t("difficultyNone")} role="img"><b aria-hidden="true">—</b><small aria-hidden="true">${t("difficultyShort")}</small></span>`;
  const approachRows = routeCandidates.map(candidate => {
    const props = candidate.feature.properties, approximate = candidate.routeFeature.properties.geometry_kind === "approximate", facts = candidate.facts;
    const route = candidate.routeFeature.properties;
    const markings = visibleMarkings(candidate.routeFeature);
    const website = formatWebsiteHref(props.details.website?.value);
    const websiteSearch = `https://www.google.com/search?q=${encodeURIComponent(placeName(candidate.feature, language) + " hut official website")}`;
    const along = alongRoute(candidate.path, [props.id, selectedPeak?.properties.id]);
    const filteredOut = filtering && !filterMatches.approaches.has(candidate.id);
    return html`<li key=${props.id} className=${`approach-row ${candidate.active ? "active" : ""} ${approximate ? "approximate" : ""} ${filteredOut ? "filtered-out" : ""}`} style=${{ "--route": ROUTE_COLORS[candidate.rank] }}>
      <button type="button" className="approach-select" aria-pressed=${candidate.active} onClick=${() => selectRoute(candidate)}>
        <span className="approach-head">
          <span className="approach-name"><strong>${placeName(candidate.feature, language)}</strong><small>${metre(props.elevation_m)} · ${t(approximate ? "sketchShort" : route.source === VIA_MARKED_TRAILS ? "modelledViaMarking" : "routedShort")}${route.ranking_mode === PEAK_APPROACH ? "" : ` · ${t("hutApproachShort")}`}</small></span>
          ${difficultyBadge(candidate.difficulty)}
        </span>
        <span className="approach-stats">
          <span><b>${km(candidate.routeKm)}</b><small>${t("distanceShort")}</small></span>
          <span><b>${facts ? `↑ ${metre(facts.ascent)}` : "—"}</b><small>${t("climbShort")}</small></span>
          <span><b>${facts ? duration(climbMinutes(candidate.routeKm, facts.ascent)) : "—"}</b><small>${t("timeShort")}</small></span>
        </span>
      </button>
      ${candidate.active ? html`<button ref=${revealPlanLink} type="button" className="v2-link approach-plan-link" aria-controls="approach-plan" onClick=${() => setPendingFocus("plan")}>${t(facts ? "viewProfilePlan" : "viewApproachPlan")}<${Icon} component=${ChevronDown} size=${16}/></button>` : null}
      <div className="approach-markings">
        <span>${t("byMarking")} · ${t("markedPercent", { value: formatNumber(route.marked_share * 100, language, 0) })}</span>
        ${markings.length ? html`<ul>${markings.map(item => html`<li key=${item.trail_id}>
          <i aria-hidden="true" style=${{ "--trail-color": trailColor(item.colour) }}></i>${item.ref || placeName(trailIndex.get(item.trail_id), language) || t("markedTrail")}
        </li>`)}</ul>` : null}
      </div>
      ${along.length ? html`<p className="approach-along">${t("alongThisRoute")}: ${along.map(place => place.label).join(", ")}</p>` : null}
      ${filteredOut ? html`<p className="approach-filter-note">${t("filterNoMatch")}</p>` : null}
      <a className="approach-link" href=${website || websiteSearch} target="_blank" rel="noopener noreferrer">${t(website ? "hutWebsite" : "hutSearch")}<${Icon} component=${ExternalLink} size=${12}/></a>
    </li>`;
  });

  return html`<main className="app-shell v2"><div className="app-content">
    <nav className="skip-navigation surface" inert=${showCover} aria-label=${t("quickNavigation")}><a href="#peak-search" onClick=${event => { event.preventDefault(); openChooser(); }}>${t("skipToSummits")}</a><a href="#summit-details" onClick=${skipToDetails}>${t("skipToDetails")}</a></nav>
    <p className="sr-only" role="status" aria-atomic="true">${selectedPeak ? activeRoute ? t("approachAnnouncement", { hut: placeName(activeRoute.feature, language), peak: placeName(selectedPeak, language) }) : t("selectionAnnouncement", { peak: placeName(selectedPeak, language) }) : ""}</p>
    <div ref=${mapNode} className=${`map-canvas ${reportPlacementActive ? "is-reporting" : ""}`} role="region" tabIndex="-1" aria-label=${t("mapRegion")} aria-busy=${mapPhase === "loading"}></div>
    <${ConnectionStatus} mapPhase=${mapPhase} dataPhase=${dataPhase} onRetryData=${retryData} onRetryMap=${retryMap} offline=${offlineState.offline} language=${language} />
    ${notice ? html`<div className="action-notice surface" role="status" aria-live="polite"><span>${t(notice)}</span><button type="button" className="icon-button" aria-label=${t("close")} onClick=${() => setNotice("")}><${Icon} component=${X} size=${16}/></button></div>` : null}
    ${reportPlacementActive ? html`<div className="trail-report-placement" role="status"><${Icon} component=${TreePine} size=${20}/><span><strong>${t("reportPlacement")}</strong><small>${t("reportPlacementHint")}</small></span><button ref=${placementCancelRef} type="button" onClick=${cancelNotePlacement} aria-label=${t("cancel")}><${Icon} component=${X} size=${18}/></button></div>` : null}
    ${reportDraft || activeTrailReport ? html`<${ReportDialog} language=${language} draft=${reportDraft} report=${activeTrailReport} onClose=${closeNote} returnFocus=${() => noteButtonRef.current} onDraftChange=${setReportDraft} onSave=${saveNote} onUpdate=${updateNote} error=${actionError}/>` : null}
    ${disclaimerAccepted || showCover ? null : html`<${SafetyDisclaimer} onAccept=${() => setDisclaimerAccepted(true)} returnFocus=${() => summitPanelRef.current}/>`}
    ${fileExport ? html`<${FileExportDialog} language=${language} file=${fileExport} onClose=${() => setFileExport(null)}/>` : null}
    ${shareUrl ? html`<${PlanningDialog} titleId="share-title" onClose=${() => setShareUrl("")}><header className="dialog-header"><h2 id="share-title">${t("shareHeading")}</h2><button type="button" className="icon-button" onClick=${() => setShareUrl("")} aria-label=${t("close")}><${Icon} component=${X}/></button></header><p>${t("shareNote")}</p><label className="share-field"><span>${t("shareHeading")}</span><input data-initial-focus value=${shareUrl} readOnly onFocus=${event => event.target.select()}/></label><button type="button" className="route-show-button" onClick=${async () => { try { await navigator.clipboard.writeText(shareUrl); setActionError("linkCopied"); } catch { setActionError("manualCopy"); } }}>${t("copyLink")}</button>${actionError ? html`<p role="status">${t(actionError)}</p>` : null}</${PlanningDialog}>` : null}
    ${importPreview ? html`<${PlanningDialog} titleId="import-title" onClose=${() => setImportPreview(null)}><header className="dialog-header"><h2 id="import-title">${t("importHeading")}</h2><button type="button" className="icon-button" onClick=${() => setImportPreview(null)} aria-label=${t("close")}><${Icon} component=${X}/></button></header><p>${t("importPreview", { plans: importPreview.plans.length, reports: importPreview.reports.length })}</p>${workspaceState.error ? html`<p className="storage-state">${t(workspaceState.error)}</p>` : null}<div className="plan-actions"><button type="button" className="route-show-button" onClick=${() => setImportPreview(null)}>${t("cancel")}</button><button type="button" className="route-show-button active" onClick=${finishImport}>${t(workspaceState.error === "storageInvalid" ? "recoveryConfirm" : "importConfirm")}</button></div>${actionError ? html`<p className="storage-state" role="alert">${t(actionError)}</p>` : null}</${PlanningDialog}>` : null}
    ${showCover ? html`<section className=${`x-home ${coverSceneFailed ? "scene-failed" : ""}`} aria-labelledby="cover-title">
      <header className="x-home-header">
        <span className="x-home-wordmark"><span className="x-home-mark"><${Icon} component=${Mountain} size=${20}/></span>${t("brandName")}</span>
        <div className="x-home-language" role="group" aria-label=${t("coverLanguage")}>
          <button type="button" lang="bg" aria-pressed=${language === "bg"} onClick=${() => chooseLanguage("bg")}>BG</button><span aria-hidden="true">/</span><button type="button" lang="en" aria-pressed=${language === "en"} onClick=${() => chooseLanguage("en")}>EN</button>
        </div>
      </header>
      <div className="x-home-hero">
        ${coverSceneFailed ? html`<img className="x-home-photo" src=${`${ASSET_BASE}/vitosha-cover-1800.webp`} srcSet=${`${ASSET_BASE}/vitosha-cover-1000.webp 1000w, ${ASSET_BASE}/vitosha-cover-1800.webp 1800w`} sizes="(max-width: 760px) 100vw, 64vw" alt=${t("coverPhotoAlt")} decoding="async"/>`
          : html`<${CoverScene} language=${language} accessToken=${APP_CONFIG.ionAccessToken} enabled=${coverSceneEnabled} onOpen=${() => enterExplorer(coverPeak)} onFail=${() => setCoverSceneFailed(true)}/>`}
        <div className="x-home-content">
          <p className="x-home-eyebrow">${t("coverEyebrow")}</p>
          <h1 id="cover-title">${t("coverTitle").split("\n").map((line, index) => html`<${React.Fragment} key=${index}>${index ? html`<br/>` : null}${line}</${React.Fragment}>`)}</h1>
          <p className="x-home-lead">${t("coverLead")}</p>
          <div className="x-home-actions">
            <button ref=${coverEnterRef} type="button" className="primary" onClick=${() => enterExplorer()}>${t("coverEnter")}<span aria-hidden="true">→</span></button>
          </div>
          ${dataPhase === "ready" ? html`<nav className="x-home-suggested" aria-label=${t("coverStartFrom")}><span>${t("coverStartFrom")}</span><ul>${highestPeaks.map(peak => html`<li key=${peak.properties.id}><button type="button" onClick=${() => enterExplorer(peak)}>${placeName(peak, language)}</button></li>`)}</ul></nav>` : null}
          <dl className="x-home-stats">
            ${[["coverStatPeaks", data.peaks.length], ["coverStatHuts", data.huts.length], ["coverStatRoutes", currentApproaches.length]].map(([key, count]) => html`<div key=${key}><dt>${t(key)}</dt><dd>${dataPhase === "ready" ? formatNumber(count, language, 0) : "…"}</dd></div>`)}
            <div><dt>${t("coverStatHighest")}</dt><dd>${dataPhase === "ready" && highestPeaks[0] ? metre(highestPeaks[0].properties.elevation_m) : "…"}</dd></div>
          </dl>
        </div>
      </div>
      <footer className="x-home-footer">
        <span><b>Vitosha Peak Explorer</b><i aria-hidden="true"></i>${t("coverFooterTag")}</span>
        <${DataSources} t=${t}/>
      </footer>
    </section>` : null}
    <input ref=${importInputRef} type="file" accept=".json,application/json" hidden onChange=${importFile} aria-label=${t("importBackup")}/>

    <header className="v2-topbar" inert=${showCover} data-map-occluder>
      <button type="button" className="v2-brand" title=${t("backToCover")} aria-label=${t("backToCover")} onClick=${() => { setMapPopup(null); setShowCover(true); setPendingFocus("cover"); }}><span className="v2-brand-mark"><${Icon} component=${Mountain} size=${18}/></span><span><strong>${t("brandName")}</strong><small>${t("brandTagline")}</small></span></button>
      <div ref=${comboRef} className=${`v2-search ${comboOpen ? "open" : ""}`}
        onBlur=${event => { if (!event.currentTarget.contains(event.relatedTarget)) setComboOpen(false); }} onKeyDown=${closeComboWithEscape}>
        <div className="v2-search-field">
          <label className="v2-search-target">
            <${Icon} component=${Search} size=${17}/>
            <input ref=${searchRef} id="peak-search" role="combobox" aria-expanded=${comboOpen} aria-controls=${comboOpen ? "peak-options" : undefined} aria-autocomplete="list" aria-activedescendant=${comboOpen && filteredPeaks[activeIndex] ? `peak-option-${activeIndex}` : undefined} value=${query} placeholder=${t("findSummit")} aria-label=${t("searchSummit")} onFocus=${() => setComboOpen(true)} onClick=${() => setComboOpen(true)} onInput=${event => { setQuery(event.target.value); setActiveIndex(0); setComboOpen(true); }} onKeyDown=${comboKey}/>
            <span className="v2-search-count">${t("summitCount", { count: data.peaks.length })}</span>
          </label>
          <button type="button" className="v2-search-toggle" tabIndex="-1" aria-label=${t("toggleSummitList")} aria-expanded=${comboOpen} aria-controls=${comboOpen ? "peak-options" : undefined} onPointerDown=${event => event.preventDefault()} onClick=${() => { searchRef.current?.focus(); setComboOpen(!comboOpen); }}><${Icon} component=${ChevronDown} size=${18}/></button>
        </div>
        ${comboOpen ? html`<div className="v2-search-menu">
          <div className="v2-sort" role="group" aria-label=${t("sortSummits")} onPointerDown=${event => event.preventDefault()}><button type="button" aria-pressed=${sortMode === "elevation-desc"} onClick=${() => sortSummits("elevation-desc")}>${t("elevation")}</button><button type="button" aria-pressed=${sortMode === "name"} onClick=${() => sortSummits("name")}>${t("alphabetical")}</button></div>
          <ul id="peak-options" role="listbox" aria-label=${t("chooseSummit")}>${filteredPeaks.length ? filteredPeaks.map((peak, index) => html`<li key=${peak.properties.id} id=${`peak-option-${index}`} role="option" aria-selected=${index === activeIndex} className=${`${index === activeIndex ? "active" : ""} ${peak.properties.id === selectedPeak?.properties.id ? "current" : ""}`} onPointerDown=${event => event.preventDefault()} onClick=${() => pickFromCombo(peak)} onPointerMove=${() => setActiveIndex(index)}><${Icon} component=${Mountain} size=${15}/><span>${placeName(peak, language)}<small>${peak.properties[language === "bg" ? "name_en" : "name_bg"]}</small></span><b>${metre(peak.properties.elevation_m)}</b></li>`) : html`<li className="v2-empty" role="presentation">${t("noSummits")} ${t("searchHint")}</li>`}</ul>
        </div>` : null}
        <p className="sr-only" role="status" aria-atomic="true">${comboOpen && dataPhase === "ready" ? t("matchingSummits", { count: filteredPeaks.length }) : ""}</p>
      </div>
      <${RouteFilterButton} t=${t} open=${filterOpen} onOpen=${setFilterOpen} filter=${routeFilter} onFilter=${changeRouteFilter}
        result=${{ passports: filterMatches.passports.size, approaches: filterMatches.approaches.size }}/>
      <${RouteFilterBar} t=${t} open=${filterPill} onOpen=${setFilterPill} filter=${routeFilter} onFilter=${changeRouteFilter}
        result=${{ passports: filterMatches.passports.size, approaches: filterMatches.approaches.size }}/>
      <button type="button" className="v2-chip-button v2-language" title=${t("languageSwitch")} aria-label=${t("languageSwitch")} onClick=${switchLanguage}>${language === "bg" ? "EN" : "БГ"}</button>
      <button ref=${hazardButtonRef} type="button" className=${`v2-hazard-button${hazardOpen ? " open" : ""}`} aria-expanded=${hazardOpen} onClick=${() => (hazardOpen ? closeHazard() : openHazard())}>
        <${Icon} component=${TriangleAlert} size=${17}/><span>${t("hazardButton")}</span></button>
    </header>
    <${HazardPage} t=${t} language=${language} open=${hazardOpen} draft=${hazardDraft} onDraft=${changeHazardDraft} errors=${hazardErrors} busy=${hazardBusy}
      onPhoto=${readHazardPhoto} onLocate=${locateHazard} locating=${locating} onPick=${() => setHazardPicking(value => !value)} picking=${hazardPicking}
      onSubmit=${saveHazard} onClose=${closeHazard} signals=${signals} onShowSignal=${openSignal} onResolve=${resolveSignal} saved=${hazardSaved} inert=${showCover}/>

    <aside ref=${summitPanelRef} id="summit-details" tabIndex="-1" className=${`v2-panel sheet-${sheet} ${detailsPanelCollapsed ? "collapsed" : ""}`} inert=${showCover} aria-label=${t("details")} data-map-occluder>
      ${isMobile ? html`<button type="button" className="v2-sheet-handle" aria-label=${t(sheet === "full" ? "collapsePanel" : "expandPanel")} aria-expanded=${panelOpen} aria-controls=${popupInPanel ? "summit-popup" : "summit-content"} onClick=${cycleSheet}><span></span></button>` : null}
      ${popupInPanel ? html`<div id="summit-popup" className="v2-panel-scroll" hidden=${!panelOpen}>${renderPopup(true)}</div>` : null}
      ${selectedPeak ? html`<header className="v2-hero v2-hero-summit" hidden=${popupInPanel && panelOpen}>
        <div><h1 ref=${summitHeadingRef} tabIndex="-1">${placeName(selectedPeak, language)}</h1>${nearest ? html`<p>${t("nearestStart", { hut: placeName(nearest.feature, language), distance: km(nearest.routeKm) })}</p>` : null}</div>
        <div className="v2-hero-side"><strong>${formatNumber(selectedPeak.properties.elevation_m, language, 0)}<small> ${t("metreUnit")}</small></strong><div className="v2-hero-actions"><button type="button" className="v2-icon" title=${t("clearSelection")} aria-label=${t("clearSelection")} onClick=${clearSelection}><${Icon} component=${X}/></button>${collapseButton}</div></div>
      </header>` : html`<header className="v2-hero" hidden=${popupInPanel && panelOpen}><div><small>${t("overviewEyebrow")}</small><h1 ref=${summitHeadingRef} tabIndex="-1">${t("brandName")}</h1><p>${t(spotlight ? "introLead" : "overviewLeadLayers")}</p></div>${collapseButton ? html`<div className="v2-hero-side">${collapseButton}</div>` : null}</header>`}
      <div ref=${summitContentRef} id="summit-content" className="v2-panel-scroll" hidden=${!panelOpen || popupInPanel}>
      ${selectedPeak ? null : spotlight ? introCard : html`<div className="v2-section lp-section">${layerPanel("lp")}</div>`}
      ${selectedPeak ? html`
        ${offlineState.offline ? null : html`<${SummitPhoto} key=${selectedPeakId} peakId=${selectedPeakId} language=${language} assetBase=${ASSET_BASE}/>`}
        <section className="v2-section" aria-labelledby="approaches-heading">
          <div className="v2-section-head"><h2 id="approaches-heading">${t("whereToStart")}</h2><button type="button" className="v2-link" aria-pressed=${routeViewMode === "all"} disabled=${!routeCandidates.length || mapPhase !== "ready"} onClick=${toggleAllRoutes}>${t(routeViewMode === "all" ? "hideFromMap" : "showOnMapAll")}</button></div>
          ${routeCandidates.length ? html`<ul className="v2-approaches">${approachRows}</ul><p className="v2-fineprint">${t("timeEstimateNote")} ${t("routeSelectionNote")}</p>` : html`<p className="v2-fineprint">${t("noApproaches")}</p>`}
        </section>
        ${summitPassports.length || summitHutApproaches.length ? html`<section className="v2-section" aria-labelledby="other-routes-heading">
          <div className="v2-section-head"><h2 id="other-routes-heading">${t("otherRoutesHere")}</h2></div>
          <ul className="v2-other-routes">
            ${summitPassports.map(({ trail, distanceM }) => html`<li key=${trail.id} className=${filtering && !filterMatches.passports.has(trail.id) ? "filtered-out" : ""}><button type="button" onClick=${() => openPassport(trail.id)}>
              <${Icon} component=${Footprints} size=${16}/><span><strong><i className="passport-swatch" style=${{ background: passportColor(trail) }}></i>${language === "en" ? trail.short_en : trail.short_bg}</strong><small>${t("passportLayerOne")} · ${formatNumber(trail.facts.length_km, language)} ${t("kilometreUnit")} · ${trail.facts.difficulty} · ${t("passportFromPlace", { m: Math.round(distanceM) })}</small></span></button></li>`)}
            ${summitHutApproaches.map(route => { const hut = data.huts.find(item => item.properties.id === route.properties.hut_id); return hut ? html`<li key=${route.properties.id} className=${filtering && !filterMatches.approaches.has(route.properties.id) ? "filtered-out" : ""}><button type="button" onClick=${() => selectHutApproach({ peakId: route.properties.peak_id, routeId: route.properties.id }, hut)}>
              <${Icon} component=${hut.properties.kind === "shelter" ? Tent : House} size=${16}/><span><strong>${placeName(hut, language)}</strong><small>${t("hutApproachShort")} · ${km(route.properties.distance_km)}</small></span></button></li>` : null; })}
          </ul>
        </section>` : null}
        ${activeRoute ? html`<section id="approach-plan" className="v2-section v2-plan" style=${{ "--route": ROUTE_COLORS[activeRoute.rank] }}><${ApproachPlanner} language=${language} peak=${selectedPeak} route=${activeRoute} headingRef=${planHeadingRef} saved=${workspace.plans.some(plan => plan.routeId === activeRoute.id)} onSave=${savePlan} onShare=${sharePlan} onGpx=${exportGpx}/></section>` : null}
        <details className="v2-drawer" open=${weatherExpanded} onToggle=${event => setWeatherExpanded(event.currentTarget.open)}><summary><${Icon} component=${CloudSun} size=${18}/><span>${t("weather")}</span><${Icon} component=${ChevronDown} size=${16}/></summary><div className="v2-drawer-body" id="summit-weather"><${SummitWeather} key=${selectedPeak.properties.id} peak=${selectedPeak} active=${weatherExpanded && panelOpen} offline=${offlineState.offline} configurationUnavailable=${APP_CONFIG.configurationUnavailable} language=${language} evaluation=${APP_CONFIG.evaluation}/></div></details>` : null}
        ${selectedPeak ? html`<details className="v2-drawer"><summary><${Icon} component=${Layers} size=${18}/><span>${t("mapLayers")}</span><${Icon} component=${ChevronDown} size=${16}/></summary><div className="v2-drawer-body">${layerPanel("lp-summit")}</div></details>` : null}
        <details className="v2-drawer"><summary><${Icon} component=${MapPinned} size=${18}/><span>${t("myPlansNotes")}</span><b className="v2-count">${workspace.plans.length + workspace.reports.length}</b><${Icon} component=${ChevronDown} size=${16}/></summary><div className="v2-drawer-body"><${PersonalLibrary} language=${language} workspaceState=${workspaceState} data=${data} mapReady=${mapPhase === "ready"} noteButtonRef=${noteButtonRef} onOpenPlan=${openPlan} onRemovePlan=${removePlan} onExport=${exportBackup} onImport=${startImport} onReload=${reloadLocal} onOriginal=${exportOriginal} onAddNote=${addNote} onCoordinateNote=${addCoordinateNote} onOpenNote=${openNote}/></div></details>
        <details className="v2-drawer"><summary><${Icon} component=${CircleHelp} size=${18}/><span>${t("aboutData")}</span><${Icon} component=${ChevronDown} size=${16}/></summary><div className="v2-drawer-body">
          <p className="v2-fineprint"><${DataSources} t=${t}/></p>
          ${selectedPeak ? html`<h3 className="v2-subhead">${t("summitData")}</h3><dl className="v2-facts"><div><dt>${t("altitude")}</dt><dd>${metre(selectedPeak.properties.elevation_m)}</dd></div><div><dt>${t("latitude")}</dt><dd>${formatCoord(selectedPeak.geometry.coordinates[1])}</dd></div><div><dt>${t("longitude")}</dt><dd>${formatCoord(selectedPeak.geometry.coordinates[0])}</dd></div><div><dt>${t("source")}</dt><dd>${t("osmNode", { id: selectedPeak.properties.osm_id })}</dd></div></dl><p className="v2-fineprint">${t("peakSourceNote")}</p><h3 className="v2-subhead">${t("routeHelpTitle")}</h3><p className="v2-fineprint">${t("routeHelpText")} ${t("difficultyHelp")} ${t("planningWarning")}</p>` : null}
          <${OfflineFactsPanel} language=${language} state=${offlineState} quality=${data.quality}/>
        </div></details>
      </div>
    </aside>

    ${mapPopup && !popupInPanel ? renderPopup(false) : null}
    <${TrailPassportPanel} t=${t} language=${language} passports=${passports} open=${passportOpen} onClose=${() => togglePassport(false)}
      activeTrailId=${activePassportId} onSelectTrail=${selectPassport} showIssues=${showPassportIssues} onShowIssues=${setShowPassportIssues}
      selectedPoi=${passportPoi} flash=${passportFlash} onPoi=${selectPassportPoi} onFocus=${focusPassport}
      along=${passportAlong} onPlace=${openPlace} matches=${filtering ? filterMatches.passports : null}
      mapReady=${mapPhase === "ready"} inert=${showCover}/>
    <div className="v2-map-dock">
      <div className="v2-dock-row">
        <p className="v2-readout" aria-live="off"><${Icon} component=${Navigation} size=${13}/> ${t(mapPhase === "offline" ? "offlinePlanning" : mapPhase === "config-error" ? "configurationUnavailable" : mapPhase === "error" ? "mapUnavailable" : mapStatus)}<${PointerCoordinates} sinkRef=${coordsSinkRef}/> · ${status}</p>
        <div className="v2-map-controls" inert=${showCover} role="group" aria-label=${t("mapControls")} data-map-occluder>
          ${selectedPeak ? html`<button type="button" className="v2-icon" title=${t("zoomSummit")} aria-label=${t("zoomSummit")} disabled=${mapPhase !== "ready"} onClick=${() => focusPeak(selectedPeak, true)}><${Icon} component=${LocateFixed}/></button>` : null}
          <button type="button" className="v2-home-button" title=${t("homeView")} disabled=${mapPhase !== "ready" && !selectedPeak} onClick=${clearSelection}><${Icon} component=${RotateCcw}/><span>${t("homeView")}</span></button>
        </div>
      </div>
    </div>
  </div></main>`;
}
document.getElementById("boot-loader")?.remove();
createRoot(document.getElementById("root")).render(html`<${App}/>`);
