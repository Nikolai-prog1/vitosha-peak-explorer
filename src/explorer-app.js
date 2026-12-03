import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import htm from "htm";
import { ChevronDown, ChevronUp, CircleHelp, CloudSun, ExternalLink, House, LocateFixed, MapPinned, Mountain, Navigation, RotateCcw, Search, Tent, TreePine, X } from "@vitosha/icons";
import { createCesiumMap } from "./cesium-map.js?v=vitosha-slopes-20261203";
import { appLocation, getAppConfig } from "./config.js?v=vitosha-pages-20261024-1";
import { EMPTY_EXPLORER_DATA, loadExplorerData } from "./explorer-data.js?v=vitosha-huts-20261120-2";
import { translate, placeName, formatNumber } from "./i18n.js?v=vitosha-slopes-20261203";
import { buildHutIndex, hutClosed, hutsSorted, hutKindKey, PEAK_APPROACH, summitApproaches } from "./huts.js?v=vitosha-huts-20261120-2";
import { formatWebsiteHref } from "./hut-details.js?v=vitosha-huts-20261120-2";
import { hutMarkerSvg, peakMarkerSvg, REPORT_MARKER_SVG } from "./map-markers.js?v=vitosha-trails-20261119-4";
import { MapPopup, OSM_COPYRIGHT } from "./map-popup.js?v=vitosha-huts-20261120-2";
import { MapLegend } from "./map-legend.js?v=vitosha-slopes-20261203";
import { restoreFocus } from "./focus-management.js?v=vitosha-trails-20261119-4";
import { contextualTrailIds, trailColor, VIA_MARKED_TRAILS, visibleMarkings } from "./trail-display.js?v=vitosha-polish-20261120";
import { routeFacts, routeDifficulty, parsePlanHash, sharedPlanUrl, createGpx, resolveSavedPlan } from "./planning.js?v=vitosha-camera-20261005-2";
import { WORKSPACE_KEY, LEGACY_REPORTS_KEY, PREFERENCES_KEY, MAX_BACKUP_BYTES, readWorkspace, commitWorkspace, createBackup, parseBackup, mergeWorkspaces, readLanguage, writeLanguage, parseNoteCoordinates } from "./local-workspace.js?v=vitosha-accessibility-20261005-2";
import { ApproachPlanner, PersonalLibrary, PlanningDialog, ReportDialog } from "./planning-ui.js?v=vitosha-huts-20261120-2";
import { SummitWeather } from "./weather-ui.js?v=vitosha-huts-20261120-2";
import { useOfflineFacts, OfflineFactsPanel } from "./offline-ui.js?v=vitosha-huts-20261120-2";
import { FileExportDialog } from "./file-export-ui.js?v=vitosha-huts-20261120-2";
import { SafetyDisclaimer } from "./safety-disclaimer.js?v=vitosha-huts-20261120-2";
import { COVER_SUMMIT, CoverScene } from "./cover-scene.js?v=vitosha-huts-20261120-2";
import { loadTrailPassports, makePassportMarkerElement, TrailPassportButton, TrailPassportPanel } from "./trail-passports.js?v=vitosha-passports-20261129";

const html = htm.bind(React.createElement);
const APP_CONFIG = getAppConfig();
const COVER_BASE = `${appLocation().publicBase}assets`;
// The fourth colour belongs to a hut-only approach chosen from a hut card.
const ROUTE_COLORS = ["#ff6b2c", "#2f80ed", "#a259ff", "#0f8b6d"];
function Icon({ component: Component, size = 17 }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }
function browserStorage() { try { return window.localStorage; } catch { return null; } }
function formatCoord(value) { return Number(value).toFixed(5); }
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
  element.className = `map-hut-marker neutral${hutClosed(hut) ? " closed" : ""}`;
  element.innerHTML = hutMarkerSvg(hut.properties.kind);
  return element;
}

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
  const retryMap = useCallback(() => setMapRevision(value => value + 1), []);
  const mapNode = useRef(null), mapRef = useRef(null), summitPanelRef = useRef(null), importInputRef = useRef(null);
  const searchRef = useRef(null), comboRef = useRef(null), summitHeadingRef = useRef(null);
  const noteButtonRef = useRef(null), placementCancelRef = useRef(null);
  const popupRef = useRef(null), popupReturnFocus = useRef(undefined);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  const [pendingFocus, setPendingFocus] = useState(null);
  const reportPlacementActiveRef = useRef(false), initialLinkChecked = useRef(false), initialCameraFramed = useRef(false), importRevision = useRef(0);
  const peakMarkersRef = useRef([]), hutMarkersRef = useRef([]), reportMarkersRef = useRef([]);
  const hutMarkerClickRef = useRef(null);
  const passportMarkersRef = useRef([]);
  // null while loading, false when the optional file is unavailable.
  const [passports, setPassports] = useState(null), [passportOpen, setPassportOpen] = useState(false);
  const [activePassportId, setActivePassportId] = useState(null), [showPassportIssues, setShowPassportIssues] = useState(true);
  const [passportPoiId, setPassportPoiId] = useState(null);
  const { data, phase: dataPhase, retry: retryData } = useExplorerData();
  const [language, setLanguage] = useState(() => parsePlanHash(window.location.hash).language || readLanguage(browserStorage()));
  const [selectedPeakId, setSelectedPeakId] = useState(() => parsePlanHash(window.location.hash).peakId || null);
  const [selectedHutId, setSelectedHutId] = useState(null), [query, setQuery] = useState(""), [sortMode, setSortMode] = useState("elevation-desc");
  const [overviewView, setOverviewView] = useState("summits");
  const [mapPopup, setMapPopup] = useState(null);
  const [hutSort, setHutSort] = useState("elevation-desc");
  const [showHuts, setShowHuts] = useState(true), [legendOpen, setLegendOpen] = useState(!isMobile);
  const [showAllTrails, setShowAllTrails] = useState(false), [showSlopes, setShowSlopes] = useState(false);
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
  const coverEnterRef = useRef(null), brandRef = useRef(null);
  const [coverSceneFailed, setCoverSceneFailed] = useState(false);
  // The cover's own 3D scene needs the same map access as the explorer.
  const coverSceneEnabled = showCover && !APP_CONFIG.configurationUnavailable && !APP_CONFIG.offlineLaunch && navigator.onLine !== false;
  const t = useCallback((key, values) => translate(language, key, values), [language]);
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
  const listedHuts = useMemo(() => hutsSorted(data.huts, hutSort, language), [data.huts, hutSort, language]);
  const hutIndex = useMemo(() => buildHutIndex(data.huts, data.hutRoutes), [data.huts, data.hutRoutes]);
  const peakIndex = useMemo(() => new Map(data.peaks.map(peak => [peak.properties.id, peak])), [data.peaks]);
  const routeIndex = useMemo(() => new Map(data.hutRoutes.map(route => [route.properties.id, route])), [data.hutRoutes]);
  const trailIndex = useMemo(() => new Map(data.markedTrails.map(trail => [trail.properties.id, trail])), [data.markedTrails]);
  const popupHutId = mapPopup?.kind === "hut" ? mapPopup.feature.properties.id : null;
  const contextualIds = useMemo(() => {
    const hutRoutes = popupHutId === null ? undefined :
      (hutIndex.get(popupHutId)?.approaches ?? []).map(approach => routeIndex.get(approach.routeId)).filter(Boolean);
    return contextualTrailIds({ hutRoutes, activeRoute: activeRoute?.routeFeature });
  }, [popupHutId, hutIndex, routeIndex, activeRoute?.routeFeature]);
  const visibleTrailIds = showAllTrails ? null : contextualIds;
  const popupInPanel = Boolean(mapPopup && (isMobile || mapPhase !== "ready"));
  const activeTrailReport = trailReports.find(report => report.id === activeReportId) || null;
  const clearMarkers = ref => { ref.current.forEach(marker => marker.remove()); ref.current = []; };
  const resetView = useCallback(() => { mapRef.current?.resetView(); setMapStatus("map3d"); }, []);
  const focusPeak = useCallback((peak, close = false) => { if (!mapRef.current || !peak) return; mapRef.current.focusPeak(peak, close); setMapStatus(close ? "summitFocused" : "selectedSummit"); }, []);
  const focusRouteCandidates = useCallback((candidates, summit = selectedPeak) => { const entries = Array.isArray(candidates) ? candidates : [candidates]; mapRef.current?.focusRoutes(entries, summit); setMapStatus(entries.length > 1 ? "routesAll" : "routeShown"); }, [selectedPeak]);
  const selectPeak = useCallback(peak => { setMapPopup(null); setSelectedPeakId(peak.properties.id); setSelectedHutId(null); setRouteViewMode("none"); setDetailsPanelCollapsed(false); setSheet(current => current === "peek" ? "half" : current); if (summitPanelRef.current) summitPanelRef.current.scrollTop = 0; focusPeak(peak); }, [focusPeak]);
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
    setPendingFocus("details");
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
      summitPanelRef.current.scrollTop = 0;
      focusTitle();
      return undefined;
    }
    const feature = mapPopup.feature;
    const marker = mapPopup.kind === "hut" ? hutMarkersRef.current.find(item => item.hut === feature) : null;
    const anchor = mapPopup.anchor ?? { lon: feature.geometry.coordinates[0], lat: feature.geometry.coordinates[1], height: feature.properties.elevation_m };
    return mapRef.current?.trackPopup(node, { ...anchor, marker }, focusTitle);
  }, [mapPopup, popupInPanel]);
  useEffect(() => {
    if (!mapPopup) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      closeMapPopup();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [mapPopup, closeMapPopup]);
  const pickFromCombo = peak => { selectPeak(peak); setQuery(""); setComboOpen(false); searchRef.current?.blur(); };
  const comboKey = event => {
    if (event.key === "ArrowDown") { event.preventDefault(); setComboOpen(true); setActiveIndex(index => Math.min(index + 1, filteredPeaks.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex(index => Math.max(index - 1, 0)); }
    else if (event.key === "Enter" && filteredPeaks[activeIndex]) { event.preventDefault(); pickFromCombo(filteredPeaks[activeIndex]); }
    else if (event.key === "Escape" && comboOpen) { event.preventDefault(); setComboOpen(false); }
  };
  const openChooser = () => { setComboOpen(true); setPendingFocus("search"); };
  const skipToDetails = event => { event.preventDefault(); setDetailsPanelCollapsed(false); setSheet(current => current === "peek" ? "half" : current); setPendingFocus("details"); };
  const cancelNotePlacement = useCallback(() => { reportPlacementActiveRef.current = false; setReportPlacementActive(false); setDetailsPanelCollapsed(false); setSheet("half"); setPendingFocus("note"); }, []);
  const clearSelection = useCallback(() => { setMapPopup(null); setSelectedPeakId(null); setSelectedHutId(null); setRouteViewMode("none"); setDetailsPanelCollapsed(false); if (summitPanelRef.current) summitPanelRef.current.scrollTop = 0; resetView(); }, [resetView]);
  const enterExplorer = (peak = null) => { setShowCover(false); setPendingFocus("details"); if (peak) selectPeak(peak); else if (!selectedPeak) setSheet("half"); };
  const cycleSheet = () => setSheet(current => current === "peek" ? "half" : current === "half" ? "full" : "peek");

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const changed = () => setIsMobile(media.matches);
    changed(); media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  useEffect(() => { setLegendOpen(!isMobile); }, [isMobile]);
  useEffect(() => {
    if (!comboOpen) return undefined;
    const outside = event => { if (!comboRef.current?.contains(event.target)) setComboOpen(false); };
    document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside);
  }, [comboOpen]);
  useEffect(() => { document.getElementById(`peak-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" }); }, [activeIndex, comboOpen]);
  useLayoutEffect(() => { if (showCover) coverEnterRef.current?.focus(); }, [showCover]);
  useEffect(() => {
    if (!showCover) return undefined;
    const leave = event => { if (event.key === "Escape") { event.preventDefault(); setShowCover(false); setPendingFocus("details"); } };
    window.addEventListener("keydown", leave); return () => window.removeEventListener("keydown", leave);
  }, [showCover]);
  useLayoutEffect(() => {
    if (!pendingFocus) return;
    const target = pendingFocus === "details" ? summitHeadingRef.current || summitPanelRef.current : pendingFocus === "note" ? noteButtonRef.current : searchRef.current;
    target?.focus(); setPendingFocus(null);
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
    createCesiumMap(mapNode.current, APP_CONFIG.ionAccessToken, { signal: controller.signal, onMove: point => coordsSinkRef.current?.(point), onClick: (point, trail) => {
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
    return () => { cancelled = true; controller.abort(); clearMarkers(passportMarkersRef); clearMarkers(peakMarkersRef); clearMarkers(hutMarkersRef); clearMarkers(reportMarkersRef); mapRef.current?.destroy(); mapRef.current = null; };
  }, [mapRevision, disclaimerAccepted]);
  useEffect(() => {
    if (mapPhase !== "ready" || dataPhase !== "ready" || initialCameraFramed.current) return;
    initialCameraFramed.current = true;
    mapRef.current.setOverview([...data.peaks, ...data.huts]);
    if (activeRoute) focusRouteCandidates(activeRoute);
    else if (selectedPeak) focusPeak(selectedPeak);
    else mapRef.current.resetView(0);
  }, [mapPhase, dataPhase, activeRoute, selectedPeak, data.peaks, data.huts, focusPeak, focusRouteCandidates]);
  useEffect(() => { if (mapPhase === "ready") mapRef.current?.refreshLayout(); }, [mapPhase, detailsPanelCollapsed, sheet, language, legendOpen, passportOpen]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    clearMarkers(peakMarkersRef);
    data.peaks.forEach(peak => {
      const element = makePeakMarkerElement(peak.properties.id === selectedPeak?.properties.id, placeName(peak, language));
      element.title = placeName(peak, language); element.setAttribute("aria-label", `${placeName(peak, language)} · ${peak.properties.elevation_m} ${t("metreUnit")}`);
      element.addEventListener("click", event => { event.stopPropagation(); selectPeak(peak); });
      peakMarkersRef.current.push(map.addMarker(element, peak.geometry.coordinates, peak.properties.elevation_m));
    });
  }, [data.peaks, mapPhase, selectedPeak, language, selectPeak, t]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    map.setRoutes(visibleRouteCandidates.map(candidate => ({ ...candidate, color: ROUTE_COLORS[candidate.rank] || ROUTE_COLORS[0], approximate: candidate.routeFeature.properties.geometry_kind === "approximate" })));
    // Route geometry is independent of labels, language, pointer coordinates and
    // forecasts. Keep it mounted until the actual route selection changes.
  }, [mapPhase, visibleRouteCandidates]);
  const activePassport = useMemo(() => passports ? passports.trails.find(trail => trail.id === activePassportId) ?? null : null, [passports, activePassportId]);
  const passportPoi = activePassport?.pois.find(poi => poi.id === passportPoiId) ?? null;
  useEffect(() => {
    const controller = new AbortController();
    loadTrailPassports({ base: `${appLocation().publicBase}data`, signal: controller.signal })
      .then(document => { if (!controller.signal.aborted) setPassports(document); })
      .catch(() => { if (!controller.signal.aborted) setPassports(false); });
    return () => controller.abort();
  }, []);
  // The open menu and the open legend would overlap on the right edge: show one at a time.
  const togglePassport = useCallback(open => { setPassportOpen(open); if (open) setLegendOpen(false); }, []);
  const showLegend = useCallback(open => { setLegendOpen(open); if (open) setPassportOpen(false); }, []);
  const selectPassport = useCallback(id => { setActivePassportId(id); setPassportPoiId(null); }, []);
  const focusPassport = useCallback(() => { if (activePassport) { mapRef.current?.focusPassport(activePassport); setMapStatus("passportShown"); } }, [activePassport]);
  const selectPassportPoi = useCallback(poi => {
    setPassportPoiId(poi.id); setPassportOpen(true); setLegendOpen(false);
    if (poi.group === "issue") setShowPassportIssues(true);
    if (poi.coordinates) mapRef.current?.focusPoint(poi.coordinates);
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
      element.addEventListener("click", event => { event.stopPropagation(); setPassportPoiId(poi.id); setPassportOpen(true); setLegendOpen(false); });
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
  useEffect(() => {
    if (mapPhase === "ready") mapRef.current?.setSlopeLayer(showSlopes);
  }, [mapPhase, showSlopes]);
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
      element.className = `map-hut-marker ${state}${hutClosed(hut) ? " closed" : ""}`;
      if (candidate) element.style.setProperty("--marker-color", ROUTE_COLORS[candidate.rank]);
      else element.style.removeProperty("--marker-color");
      element.hidden = !showHuts;
      element.title = hutClosed(hut) ? `${placeName(hut, language)} · ${t("hutClosed")}` : placeName(hut, language);
      element.setAttribute("aria-label", element.title);
    }
    map.refreshMarkers();
  }, [mapPhase, data.huts, routeCandidates, selectedPeak, language, showHuts]);
  useEffect(() => {
    const map = mapRef.current; if (!map || mapPhase !== "ready") return;
    clearMarkers(reportMarkersRef);
    trailReports.filter(report => !report.resolvedAt).forEach(report => {
      const element = document.createElement("button"); element.type = "button"; element.className = `map-report-marker${report.id === activeReportId ? " active" : ""}`;
      element.innerHTML = REPORT_MARKER_SVG;
      element.tabIndex = -1; // Every note has a keyboard-accessible personal-library entry.
      element.title = `${t("reportHeading")} · ${t(report.severity)}`; element.setAttribute("aria-label", element.title);
      element.addEventListener("click", event => { event.stopPropagation(); setActionError(""); setActiveReportId(report.id); });
      reportMarkersRef.current.push(map.addMarker(element, [report.longitude, report.latitude]));
    });
  }, [activeReportId, mapPhase, trailReports, t]);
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
  const metre = value => Number.isFinite(value) ? `${formatNumber(value, language, 0)} ${t("metreUnit")}` : "—";
  const km = value => `${formatNumber(value, language)} ${t("kilometreUnit")}`;
  const duration = minutes => minutes >= 60 ? t("durationHm", { h: Math.floor(minutes / 60), m: String(minutes % 60).padStart(2, "0") }) : t("durationM", { m: minutes });
  const status = t(dataPhase === "ready" ? "dataReady" : dataPhase === "error" ? "dataError" : "dataLoading");
  const nearest = routeOptions[0];
  const panelOpen = isMobile || !detailsPanelCollapsed;
  // Desktop panels fold to their header, both on the overview and on a summit.
  const collapseButton = isMobile ? null : html`<button type="button" className="v2-icon" title=${t(detailsPanelCollapsed ? "expandPanel" : "collapsePanel")} aria-label=${t(detailsPanelCollapsed ? "expandPanel" : "collapsePanel")} aria-expanded=${!detailsPanelCollapsed} aria-controls="summit-content" onClick=${() => setDetailsPanelCollapsed(value => !value)}><${Icon} component=${detailsPanelCollapsed ? ChevronDown : ChevronUp}/></button>`;
  const toggleAllRoutes = () => { if (routeViewMode === "all") { setRouteViewMode("none"); setSelectedHutId(null); } else { setSelectedHutId(null); setRouteViewMode("all"); focusRouteCandidates(routeCandidates); } };
  const showHutLayer = show => { setShowHuts(show); if (!show && mapPopup?.kind === "hut" && !mapPopup.trigger) setMapPopup(null); };
  const showTrailLayer = show => {
    setShowAllTrails(show);
    if (!show && mapPopup?.kind === "trail" && !contextualIds.has(mapPopup.feature.properties.id)) setMapPopup(null);
  };
  const renderPopup = embedded => html`<${MapPopup} key=${mapPopup.feature.properties.id} popup=${mapPopup} embedded=${embedded} popupRef=${popupRef} onClose=${closeMapPopup}
    onApproach=${selectHutApproach} language=${language} hutIndex=${hutIndex} peaks=${peakIndex} routes=${routeIndex}/>`;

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
    return html`<li key=${props.id} className=${`approach-row ${candidate.active ? "active" : ""} ${approximate ? "approximate" : ""}`} style=${{ "--route": ROUTE_COLORS[candidate.rank] }}>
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
      <div className="approach-markings">
        <span>${t("byMarking")} · ${t("markedPercent", { value: formatNumber(route.marked_share * 100, language, 0) })}</span>
        ${markings.length ? html`<ul>${markings.map(item => html`<li key=${item.trail_id}>
          <i aria-hidden="true" style=${{ "--trail-color": trailColor(item.colour) }}></i>${item.ref || placeName(trailIndex.get(item.trail_id), language) || t("markedTrail")}
        </li>`)}</ul>` : null}
      </div>
      <a className="approach-link" href=${website || websiteSearch} target="_blank" rel="noopener noreferrer">${t(website ? "hutWebsite" : "hutSearch")}<${Icon} component=${ExternalLink} size=${12}/></a>
    </li>`;
  });

  return html`<main className="app-shell v2"><div className="app-content">
    <nav className="skip-navigation surface" inert=${showCover} aria-label=${t("quickNavigation")}><a href="#peak-search" onClick=${event => { event.preventDefault(); openChooser(); }}>${t("skipToSummits")}</a><a href="#summit-details" onClick=${skipToDetails}>${t("skipToDetails")}</a></nav>
    <p className="sr-only" role="status" aria-atomic="true">${selectedPeak ? activeRoute ? t("approachAnnouncement", { hut: placeName(activeRoute.feature, language), peak: placeName(selectedPeak, language) }) : t("selectionAnnouncement", { peak: placeName(selectedPeak, language) }) : ""}</p>
    <div ref=${mapNode} className=${`map-canvas ${reportPlacementActive ? "is-reporting" : ""}`} role="region" aria-label=${t("mapRegion")} aria-busy=${mapPhase === "loading"}></div>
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
        <nav aria-label=${t("coverNav")}>
          <span aria-current="page">${t("coverNavHome")}</span>
          <button type="button" onClick=${() => enterExplorer()}>${t("coverNavMap")}</button>
          ${coverPeak ? html`<button type="button" onClick=${() => enterExplorer(coverPeak)}>${placeName(coverPeak, language)}</button>` : null}
        </nav>
        <div className="x-home-language" role="group" aria-label=${t("coverLanguage")}>
          <button type="button" lang="bg" aria-pressed=${language === "bg"} onClick=${() => chooseLanguage("bg")}>BG</button><span aria-hidden="true">/</span><button type="button" lang="en" aria-pressed=${language === "en"} onClick=${() => chooseLanguage("en")}>EN</button>
        </div>
      </header>
      <div className="x-home-hero">
        ${coverSceneFailed ? html`<img className="x-home-photo" src=${`${COVER_BASE}/vitosha-cover-1800.webp`} srcSet=${`${COVER_BASE}/vitosha-cover-1000.webp 1000w, ${COVER_BASE}/vitosha-cover-1800.webp 1800w`} sizes="(max-width: 760px) 100vw, 64vw" alt=${t("coverPhotoAlt")} decoding="async"/>`
          : html`<${CoverScene} language=${language} accessToken=${APP_CONFIG.ionAccessToken} enabled=${coverSceneEnabled} onOpen=${() => enterExplorer(coverPeak)} onFail=${() => setCoverSceneFailed(true)}/>`}
        <div className="x-home-content">
          <p className="x-home-eyebrow">${t("coverEyebrow")}</p>
          <h1 id="cover-title">${t("coverTitle").split("\n").map((line, index) => html`<${React.Fragment} key=${index}>${index ? html`<br/>` : null}${line}</${React.Fragment}>`)}</h1>
          <p className="x-home-lead">${t("coverLead")}</p>
          <div className="x-home-actions">
            <button ref=${coverEnterRef} type="button" className="primary" onClick=${() => enterExplorer()}>${t("coverEnter")}<span aria-hidden="true">→</span></button>
            ${coverPeak ? html`<button type="button" className="secondary" onClick=${() => enterExplorer(coverPeak)}>${t("coverToSummit", { peak: placeName(coverPeak, language) })}<span aria-hidden="true">→</span></button>` : null}
          </div>
          ${dataPhase === "ready" ? html`<nav className="x-home-suggested" aria-label=${t("coverStartFrom")}><span>${t("coverStartFrom")}</span><ul>${highestPeaks.map(peak => html`<li key=${peak.properties.id}><button type="button" onClick=${() => enterExplorer(peak)}>${placeName(peak, language)}</button></li>`)}</ul></nav>` : null}
          <dl className="x-home-stats">
            ${[["coverStatPeaks", data.peaks.length], ["coverStatHuts", data.huts.length], ["coverStatRoutes", data.hutRoutes.length]].map(([key, count]) => html`<div key=${key}><dt>${t(key)}</dt><dd>${dataPhase === "ready" ? formatNumber(count, language, 0) : "…"}</dd></div>`)}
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
      <button ref=${brandRef} type="button" className="v2-brand" title=${t("backToCover")} aria-label=${t("backToCover")} onClick=${() => { setMapPopup(null); setShowCover(true); }}><span className="v2-brand-mark"><${Icon} component=${Mountain} size=${18}/></span><span><strong>${t("brandName")}</strong><small>${t("brandTagline")}</small></span></button>
      <div ref=${comboRef} className=${`v2-search ${comboOpen ? "open" : ""}`}>
        <label className="v2-search-field"><${Icon} component=${Search} size=${17}/><input ref=${searchRef} id="peak-search" role="combobox" aria-expanded=${comboOpen} aria-controls="peak-options" aria-autocomplete="list" aria-activedescendant=${comboOpen && filteredPeaks[activeIndex] ? `peak-option-${activeIndex}` : undefined} value=${query} placeholder=${t("findSummit")} aria-label=${t("searchSummit")} onFocus=${() => setComboOpen(true)} onInput=${event => { setQuery(event.target.value); setActiveIndex(0); setComboOpen(true); }} onKeyDown=${comboKey}/><span className="v2-search-count">${t("summitCount", { count: data.peaks.length })}</span><button type="button" className="v2-search-toggle" tabIndex="-1" aria-label=${t("toggleSummitList")} aria-expanded=${comboOpen} aria-controls="peak-options" onPointerDown=${event => event.preventDefault()} onClick=${() => { setComboOpen(open => !open); searchRef.current?.focus(); }}><${Icon} component=${ChevronDown} size=${18}/></button></label>
        ${comboOpen ? html`<div className="v2-search-menu">
          <div className="v2-sort" role="group" aria-label=${t("sortSummits")}><button type="button" aria-pressed=${sortMode === "elevation-desc"} onClick=${() => setSortMode("elevation-desc")}>${t("elevation")}</button><button type="button" aria-pressed=${sortMode === "name"} onClick=${() => setSortMode("name")}>${t("alphabetical")}</button></div>
          <ul id="peak-options" role="listbox" aria-label=${t("chooseSummit")}>${filteredPeaks.length ? filteredPeaks.map((peak, index) => html`<li key=${peak.properties.id} id=${`peak-option-${index}`} role="option" aria-selected=${index === activeIndex} className=${`${index === activeIndex ? "active" : ""} ${peak.properties.id === selectedPeak?.properties.id ? "current" : ""}`} onPointerDown=${event => event.preventDefault()} onClick=${() => pickFromCombo(peak)} onPointerMove=${() => setActiveIndex(index)}><${Icon} component=${Mountain} size=${15}/><span>${placeName(peak, language)}<small>${peak.properties[language === "bg" ? "name_en" : "name_bg"]}</small></span><b>${metre(peak.properties.elevation_m)}</b></li>`) : html`<li className="v2-empty" role="presentation">${t("noSummits")} ${t("searchHint")}</li>`}</ul>
        </div>` : null}
        <p className="sr-only" role="status" aria-atomic="true">${comboOpen && dataPhase === "ready" ? t("matchingSummits", { count: filteredPeaks.length }) : ""}</p>
      </div>
      <button type="button" className="v2-chip-button" title=${t("languageSwitch")} aria-label=${t("languageSwitch")} onClick=${switchLanguage}>${language === "bg" ? "EN" : "БГ"}</button>
    </header>

    <aside ref=${summitPanelRef} id="summit-details" tabIndex="-1" className=${`v2-panel sheet-${sheet} ${detailsPanelCollapsed ? "collapsed" : ""}`} inert=${showCover} aria-label=${t("details")} data-map-occluder>
      ${isMobile ? html`<button type="button" className="v2-sheet-handle" aria-label=${t(sheet === "full" ? "collapsePanel" : "expandPanel")} onClick=${cycleSheet}><span></span></button>` : null}
      ${popupInPanel ? renderPopup(true) : null}
      ${selectedPeak ? html`<header className="v2-hero" hidden=${popupInPanel}>
        <div><small>${t("summitEyebrow")}</small><h1 ref=${summitHeadingRef} tabIndex="-1">${placeName(selectedPeak, language)}</h1>${nearest ? html`<p>${t("nearestStart", { hut: placeName(nearest.feature, language), distance: km(nearest.routeKm) })}</p>` : null}</div>
        <div className="v2-hero-side"><strong>${formatNumber(selectedPeak.properties.elevation_m, language, 0)}<small> ${t("metreUnit")}</small></strong><div className="v2-hero-actions"><button type="button" className="v2-icon" title=${t("clearSelection")} aria-label=${t("clearSelection")} onClick=${clearSelection}><${Icon} component=${X}/></button>${collapseButton}</div></div>
      </header>` : html`<header className="v2-hero" hidden=${popupInPanel}><div><small>${t("overviewEyebrow")}</small><h1 ref=${summitHeadingRef} tabIndex="-1">${t("brandName")}</h1><p>${t("overviewLead")}</p></div>${collapseButton ? html`<div className="v2-hero-side">${collapseButton}</div>` : null}</header>`}
      <div id="summit-content" className="v2-content" hidden=${!panelOpen || popupInPanel}>
      ${selectedPeak ? null : html`<section className="v2-section" aria-label=${t("overviewPlaces")}>
        <div className="v2-place-switch" role="group" aria-label=${t("overviewPlaces")}>
          <button type="button" aria-pressed=${overviewView === "summits"} onClick=${() => setOverviewView("summits")}>${t("overviewSummits", { count: data.peaks.length })}</button>
          <button type="button" aria-pressed=${overviewView === "huts"} onClick=${() => setOverviewView("huts")}>${t("overviewHuts", { count: data.huts.length })}</button>
        </div>
        <${TrailPassportButton} t=${t} open=${passportOpen} onToggle=${togglePassport}/>
        ${overviewView === "huts" ? html`
          <div className="v2-sort v2-hut-sort" role="group" aria-label=${t("sortHuts")}>
            <button type="button" aria-pressed=${hutSort === "elevation-desc"} onClick=${() => setHutSort("elevation-desc")}>${t("elevation")}</button>
            <button type="button" aria-pressed=${hutSort === "name"} onClick=${() => setHutSort("name")}>${t("alphabetical")}</button>
          </div>
          <ul className="v2-summit-list v2-hut-list">${listedHuts.map(hut => html`<li key=${hut.properties.id}>
            <button type="button" onClick=${event => openHut(hut, event.currentTarget)}>
              <${Icon} component=${hut.properties.kind === "shelter" ? Tent : House} size=${17}/>
              <span>${placeName(hut, language)}<small>${t(hutKindKey(hut))}${hutClosed(hut) ? ` · ${t("hutClosed")}` : ""}</small></span><b>${metre(hut.properties.elevation_m)}</b>
            </button></li>`)}</ul>`
          : html`<ul className="v2-summit-list">${[...data.peaks].sort((left, right) => right.properties.elevation_m - left.properties.elevation_m).map(peak => html`<li key=${peak.properties.id}><button type="button" onClick=${() => selectPeak(peak)}><${Icon} component=${Mountain} size=${15}/><span>${placeName(peak, language)}</span><b>${metre(peak.properties.elevation_m)}</b></button></li>`)}</ul>`}
      </section>`}
      ${selectedPeak ? html`
        <section className="v2-section" aria-labelledby="approaches-heading">
          <div className="v2-section-head"><h2 id="approaches-heading">${t("whereToStart")}</h2><button type="button" className="v2-link" aria-pressed=${routeViewMode === "all"} disabled=${!routeCandidates.length || mapPhase !== "ready"} onClick=${toggleAllRoutes}>${t(routeViewMode === "all" ? "hideFromMap" : "showOnMapAll")}</button></div>
          ${routeCandidates.length ? html`<ul className="v2-approaches">${approachRows}</ul><p className="v2-fineprint">${t("timeEstimateNote")} ${t("routeSelectionNote")}</p>` : html`<p className="v2-fineprint">${t("noApproaches")}</p>`}
        </section>
        ${activeRoute ? html`<section className="v2-section v2-plan" style=${{ "--route": ROUTE_COLORS[activeRoute.rank] }}><${ApproachPlanner} language=${language} peak=${selectedPeak} route=${activeRoute} saved=${workspace.plans.some(plan => plan.routeId === activeRoute.id)} onSave=${savePlan} onShare=${sharePlan} onGpx=${exportGpx}/></section>` : null}
        <details className="v2-drawer" open=${weatherExpanded} onToggle=${event => setWeatherExpanded(event.currentTarget.open)}><summary><${Icon} component=${CloudSun} size=${18}/><span>${t("weather")}</span><${Icon} component=${ChevronDown} size=${16}/></summary><div className="v2-drawer-body" id="summit-weather"><${SummitWeather} key=${selectedPeak.properties.id} peak=${selectedPeak} active=${weatherExpanded && panelOpen} offline=${offlineState.offline} configurationUnavailable=${APP_CONFIG.configurationUnavailable} language=${language} evaluation=${APP_CONFIG.evaluation}/></div></details>` : null}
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
      selectedPoi=${passportPoi} onPoi=${selectPassportPoi} onFocus=${focusPassport}
      mapReady=${mapPhase === "ready"} inert=${showCover}/>
    <div className="v2-map-dock">
      <${MapLegend} t=${t} open=${legendOpen} onToggle=${showLegend} showHuts=${showHuts} onShowHuts=${showHutLayer}
        showAllTrails=${showAllTrails} onShowAllTrails=${showTrailLayer} showSlopes=${showSlopes} onShowSlopes=${setShowSlopes} mapReady=${mapPhase === "ready"} inert=${showCover}/>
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
