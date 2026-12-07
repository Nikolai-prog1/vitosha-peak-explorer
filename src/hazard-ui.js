// The hazard signal page: what, how dangerous, a photo and the place. The place shows on the
// map while it is typed, picked on the map, read from the photo or taken from the device.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import htm from "htm";
import { Camera, Construction, Crosshair, Locate, MountainSnow, PawPrint, Signpost, Snowflake, TreePine, TriangleAlert, X } from "@vitosha/icons";
import { formatDate, formatNumber } from "./i18n.js?v=vitosha-lifts-20261207";
import { NOTE_COORDINATE_BOUNDS, parseNoteCoordinates } from "./local-workspace.js?v=vitosha-accessibility-20261005-2";
import { HAZARD_LEVEL_COLORS, HAZARD_LEVELS, HAZARD_TYPES, MAX_DESCRIPTION } from "./hazard-signals.js?v=vitosha-layers-20261207";

const html = htm.bind(React.createElement);
function Icon({ component: Component, size = 17 }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }
const TYPE_ICONS = { fallen_tree: TreePine, ice: Snowflake, wild_animal: PawPrint, structure: Construction, missing_marking: Signpost, avalanche: MountainSnow };

export const EMPTY_HAZARD_DRAFT = Object.freeze({ type: null, level: null, photo: null, photoGps: null, latitude: "", longitude: "", description: "" });

function FieldError({ id, message }) {
  return html`<p className="hz-error" id=${id} hidden=${!message}>${message}</p>`;
}

export function HazardPage({ t, language, open, draft, onDraft, errors, busy, onPhoto, onLocate, locating, onPick, picking, onSubmit, onClose,
  signals, onShowSignal, onResolve, saved, inert }) {
  const headingRef = useRef(null);
  const [listOpen, setListOpen] = useState(false);
  useLayoutEffect(() => { if (open) headingRef.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => { if (saved) setListOpen(true); }, [saved]);
  if (!open) return null;
  const err = key => errors?.[key] ? t(errors[key]) : "";
  const place = parseNoteCoordinates(draft.longitude, draft.latitude);
  const bounds = { south: formatNumber(NOTE_COORDINATE_BOUNDS.south, language, 2), north: formatNumber(NOTE_COORDINATE_BOUNDS.north, language, 2), west: formatNumber(NOTE_COORDINATE_BOUNDS.west, language, 2), east: formatNumber(NOTE_COORDINATE_BOUNDS.east, language, 2) };
  const active = signals.filter(signal => !signal.resolvedAt), resolved = signals.filter(signal => signal.resolvedAt);
  const setField = (key, value) => onDraft({ ...draft, [key]: value });
  return html`<section className=${`hz-page${picking ? " picking" : ""}`} aria-labelledby="hz-title" inert=${inert} data-map-occluder>
    <header className="hz-head">
      <div><h2 id="hz-title" ref=${headingRef} tabIndex="-1">${t("hazardTitle")}</h2><p>${t("hazardLocalOnly")}</p></div>
      <button type="button" className="v2-icon" aria-label=${t("close")} title=${t("close")} onClick=${onClose}><${Icon} component=${X}/></button>
    </header>
    <form className="hz-form" noValidate onSubmit=${onSubmit}>
      <fieldset className="hz-types" aria-describedby="hz-type-error" aria-invalid=${Boolean(errors?.type)}>
        <legend>${t("hazardWhat")} <span className="hz-required">${t("required")}</span></legend>
        <div className="hz-type-grid">${HAZARD_TYPES.map(type => html`<label key=${type} className="hz-type">
          <input type="radio" name="hz-type" value=${type} checked=${draft.type === type} onChange=${() => setField("type", type)}/>
          <span><${Icon} component=${TYPE_ICONS[type]} size=${20}/>${t(`hazardType_${type}`)}</span>
        </label>`)}</div>
        <${FieldError} id="hz-type-error" message=${err("type")}/>
      </fieldset>

      <fieldset className="hz-levels" aria-describedby="hz-level-error" aria-invalid=${Boolean(errors?.level)}>
        <legend>${t("hazardHowBad")} <span className="hz-required">${t("required")}</span></legend>
        <div className="hz-level-row">${HAZARD_LEVELS.map(level => html`<label key=${level} className="hz-level" style=${{ "--level": HAZARD_LEVEL_COLORS[level] }}>
          <input type="radio" name="hz-level" value=${level} checked=${draft.level === level} onChange=${() => setField("level", level)}/>
          <span><b>${level}</b>${t(`hazardLevel_${level}`)}</span>
        </label>`)}</div>
        <${FieldError} id="hz-level-error" message=${err("level")}/>
      </fieldset>

      <div className="hz-field">
        <span className="hz-label" id="hz-photo-label">${t("hazardPhoto")} <span className="hz-required">${t("required")}</span></span>
        <div className="hz-photo">
          ${draft.photo ? html`<img src=${draft.photo} alt=${t("hazardPhotoAlt")} width="160" height="120"/>` : null}
          <label className=${`hz-photo-pick${errors?.photo ? " invalid" : ""}`}>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-labelledby="hz-photo-label" aria-describedby="hz-photo-error hz-photo-help"
              disabled=${busy} onChange=${event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onPhoto(file); }}/>
            <${Icon} component=${Camera} size=${18}/>${t(draft.photo ? "hazardPhotoReplace" : "hazardPhotoAdd")}
          </label>
        </div>
        <p className="hz-help" id="hz-photo-help">${busy ? t("hazardPhotoReading") : t("hazardPhotoHelp")}</p>
        ${draft.photoGps ? html`<p className="hz-gps">${t("hazardPhotoHasGps", { lat: draft.photoGps[1].toFixed(5), lon: draft.photoGps[0].toFixed(5) })}
          <button type="button" className="v2-link" onClick=${() => onDraft({ ...draft, latitude: String(draft.photoGps[1]), longitude: String(draft.photoGps[0]) })}>${t("hazardUsePhotoGps")}</button></p>` : null}
        <${FieldError} id="hz-photo-error" message=${err("photo")}/>
      </div>

      <fieldset className="hz-place" aria-describedby="hz-place-help hz-place-error">
        <legend>${t("hazardWhere")} <span className="hz-required">${t("required")}</span></legend>
        <p className="hz-help" id="hz-place-help">${t("hazardWhereHelp", bounds)}</p>
        <div className="hz-coords">
          <label><span>${t("latitude")}</span><input type="text" inputMode="decimal" autoComplete="off" value=${draft.latitude} aria-invalid=${Boolean(errors?.coordinates)}
            onInput=${event => setField("latitude", event.target.value)} placeholder="42.5641"/></label>
          <label><span>${t("longitude")}</span><input type="text" inputMode="decimal" autoComplete="off" value=${draft.longitude} aria-invalid=${Boolean(errors?.coordinates)}
            onInput=${event => setField("longitude", event.target.value)} placeholder="23.2810"/></label>
        </div>
        <div className="hz-place-actions">
          <button type="button" className="hz-secondary" aria-pressed=${picking} onClick=${onPick}><${Icon} component=${Crosshair} size=${16}/>${t(picking ? "hazardPicking" : "hazardPickOnMap")}</button>
          <button type="button" className="hz-secondary" disabled=${locating} onClick=${onLocate}><${Icon} component=${Locate} size=${16}/>${t(locating ? "hazardLocating" : "hazardMyLocation")}</button>
        </div>
        <p className="hz-live" role="status">${place ? t("hazardPlaceShown", { lat: place.latitude.toFixed(5), lon: place.longitude.toFixed(5) }) : ""}</p>
        <${FieldError} id="hz-place-error" message=${err("coordinates")}/>
      </fieldset>

      <label className="hz-field">
        <span className="hz-label">${t("hazardDescription")} <span className="hz-optional">${t("optional")}</span></span>
        <textarea rows="3" maxLength=${MAX_DESCRIPTION} value=${draft.description} aria-describedby="hz-description-count"
          onInput=${event => setField("description", event.target.value)}></textarea>
        <span className="hz-help" id="hz-description-count">${t("hazardDescriptionCount", { count: draft.description.length, max: MAX_DESCRIPTION })}</span>
      </label>

      <div className="hz-submit">
        <button type="submit" className="hz-primary" disabled=${busy}><${Icon} component=${TriangleAlert} size=${17}/>${t("hazardSave")}</button>
        <p role="status" className="hz-result">${saved ? t("hazardSaved") : errors?.form ? t(errors.form) : ""}</p>
      </div>
    </form>

    <details className="hz-list" open=${listOpen} onToggle=${event => setListOpen(event.currentTarget.open)}>
      <summary>${t("hazardMine")} <b className="v2-count">${active.length}</b></summary>
      ${signals.length ? null : html`<p className="hz-help">${t("hazardNone")}</p>`}
      <ul>${[...active, ...resolved].map(signal => html`<li key=${signal.id} className=${signal.resolvedAt ? "resolved" : ""} style=${{ "--level": HAZARD_LEVEL_COLORS[signal.level] }}>
        <img src=${signal.photo} alt="" width="56" height="42"/>
        <span><strong>${t(`hazardType_${signal.type}`)}</strong><small>${t(`hazardLevel_${signal.level}`)} · ${formatDate(signal.createdAt, language)}${signal.resolvedAt ? ` · ${t("hazardResolvedShort")}` : ""}</small></span>
        <span className="hz-row-actions">
          <button type="button" className="v2-link" disabled=${Boolean(signal.resolvedAt)} onClick=${() => onShowSignal(signal)}>${t("hazardShow")}</button>
          <button type="button" className="v2-link" onClick=${() => onResolve(signal.id, !signal.resolvedAt)}>${t(signal.resolvedAt ? "hazardRestore" : "hazardResolve")}</button>
        </span>
      </li>`)}</ul>
    </details>
  </section>`;
}

/** The map card of one signal. */
export function HazardFacts({ t, language, signal, onResolve }) {
  return html`<div className="map-popup-body hz-card">
    <img className="hz-card-photo" src=${signal.photo} alt=${t("hazardPhotoAlt")}/>
    <dl className="map-popup-facts">
      <div><dt>${t("hazardLevelLabel")}</dt><dd><i className="hz-chip" style=${{ "--level": HAZARD_LEVEL_COLORS[signal.level] }}></i>${t(`hazardLevel_${signal.level}`)}</dd></div>
      <div><dt>${t("added")}</dt><dd>${formatDate(signal.createdAt, language)}</dd></div>
      <div><dt>${t("coordinates")}</dt><dd>${signal.latitude.toFixed(5)}, ${signal.longitude.toFixed(5)}</dd></div>
    </dl>
    ${signal.description ? html`<p className="map-popup-blurb">${signal.description}</p>` : null}
    <div className="map-popup-actions"><button type="button" onClick=${() => onResolve(signal.id, true)}>${t("hazardResolve")}</button></div>
  </div>`;
}
