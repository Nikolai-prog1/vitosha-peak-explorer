// Hazard signals: a photo, a place and a danger level, kept in this browser only.
// There is no server yet: nothing here is sent anywhere, and the interface says so.
import { parseNoteCoordinates } from "./local-workspace.js?v=vitosha-accessibility-20261005-2";

export const HAZARD_KEY = "vitosha-peak-explorer:hazard-signals:v1";
export const HAZARD_TYPES = ["fallen_tree", "ice", "wild_animal", "structure", "missing_marking", "avalanche"];
// 1 take care · 2 hard to pass · 3 dangerous · 4 impassable
export const HAZARD_LEVELS = [1, 2, 3, 4];
export const HAZARD_LEVEL_COLORS = { 1: "#e9c03a", 2: "#f08c2e", 3: "#e2582b", 4: "#b71c1c" };
export const MAX_SIGNALS = 30;
export const MAX_PHOTO_CHARS = 600_000; // A data URL of about 450 kB.
export const MAX_DESCRIPTION = 1000;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

/** A stored signal, or null when any field is missing or out of range. */
export function validSignal(value) {
  if (!value || typeof value !== "object") return null;
  const { id, type, level, photo, description, createdAt, resolvedAt } = value;
  const coordinates = parseNoteCoordinates(value.longitude, value.latitude);
  if (typeof id !== "string" || !/^hazard-[0-9a-f-]{8,64}$/i.test(id)) return null;
  if (!HAZARD_TYPES.includes(type) || !HAZARD_LEVELS.includes(level) || !coordinates) return null;
  if (typeof photo !== "string" || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > MAX_PHOTO_CHARS) return null;
  if (typeof description !== "string" || description.length > MAX_DESCRIPTION) return null;
  if (typeof createdAt !== "string" || !ISO.test(createdAt) || (resolvedAt !== null && (typeof resolvedAt !== "string" || !ISO.test(resolvedAt)))) return null;
  return { id, type, level, photo, description, createdAt, resolvedAt, ...coordinates };
}

/** Reads the stored list; an unreadable store reads as empty and is reported, never overwritten silently. */
export function readSignals(storage) {
  let raw = null;
  try { raw = storage?.getItem(HAZARD_KEY) ?? null; } catch { return { signals: [], error: "storageUnavailable" }; }
  if (raw === null) return { signals: [], error: null };
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !Array.isArray(parsed.signals)) throw new Error();
    const signals = parsed.signals.map(validSignal);
    if (signals.some(signal => !signal)) throw new Error();
    return { signals, error: null };
  } catch { return { signals: [], error: "hazardStoreInvalid", raw }; }
}

export function writeSignals(storage, signals) {
  if (signals.length > MAX_SIGNALS) throw Object.assign(new Error("hazardLimit"), { code: "hazardLimit" });
  try { storage.setItem(HAZARD_KEY, JSON.stringify({ version: 1, signals })); }
  catch { throw Object.assign(new Error("hazardStorageFull"), { code: "hazardStorageFull" }); }
}

/** The form's draft → field errors (keys of i18n messages), or a signal ready to store. */
export function checkDraft(draft) {
  const errors = {};
  if (!HAZARD_TYPES.includes(draft.type)) errors.type = "hazardErrorType";
  if (!HAZARD_LEVELS.includes(draft.level)) errors.level = "hazardErrorLevel";
  if (!draft.photo) errors.photo = "hazardErrorPhoto";
  const coordinates = parseNoteCoordinates(draft.longitude, draft.latitude);
  if (String(draft.latitude ?? "").trim() === "" || String(draft.longitude ?? "").trim() === "") errors.coordinates = "hazardErrorNoPlace";
  else if (!coordinates) errors.coordinates = "hazardErrorPlace";
  if ((draft.description ?? "").length > MAX_DESCRIPTION) errors.description = "hazardErrorDescription";
  return Object.keys(errors).length ? { errors } : { errors: null, coordinates };
}

// ---------------------------------------------------------------- photo

/**
 * GPS position from a JPEG's EXIF block ([lon, lat]), or null. Reads only the APP1 Exif
 * segment's GPS IFD; anything unexpected returns null rather than a guessed place.
 */
export function exifGps(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset), size = view.getUint16(offset + 2);
    if (marker === 0xffe1 && offset + 10 <= view.byteLength && view.getUint32(offset + 4) === 0x45786966) return readTiffGps(view, offset + 10);
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null;
    offset += 2 + size;
  }
  return null;
}

function readTiffGps(view, tiff) {
  if (tiff + 8 > view.byteLength) return null;
  const little = view.getUint16(tiff) === 0x4949;
  if (!little && view.getUint16(tiff) !== 0x4d4d) return null;
  const u16 = at => view.getUint16(at, little), u32 = at => view.getUint32(at, little);
  const entries = ifd => {
    if (ifd + 2 > view.byteLength) return [];
    const count = u16(ifd), list = [];
    for (let index = 0; index < count; index += 1) {
      const at = ifd + 2 + index * 12;
      if (at + 12 > view.byteLength) break;
      list.push({ tag: u16(at), type: u16(at + 2), count: u32(at + 4), valueAt: at + 8 });
    }
    return list;
  };
  const gpsPointer = entries(tiff + u32(tiff + 4)).find(entry => entry.tag === 0x8825);
  if (!gpsPointer) return null;
  const gps = new Map(entries(tiff + u32(gpsPointer.valueAt)).map(entry => [entry.tag, entry]));
  const ref = tag => { const entry = gps.get(tag); return entry ? String.fromCharCode(view.getUint8(entry.valueAt)) : null; };
  const degrees = tag => {
    const entry = gps.get(tag);
    if (!entry || entry.type !== 5 || entry.count !== 3) return null;
    const start = tiff + u32(entry.valueAt);
    if (start + 24 > view.byteLength) return null;
    const parts = [0, 1, 2].map(index => { const den = u32(start + index * 8 + 4); return den ? u32(start + index * 8) / den : NaN; });
    return parts.every(Number.isFinite) ? parts[0] + parts[1] / 60 + parts[2] / 3600 : null;
  };
  const lat = degrees(2), lon = degrees(4);
  if (lat === null || lon === null) return null;
  const signedLat = ref(1) === "S" ? -lat : lat, signedLon = ref(3) === "W" ? -lon : lon;
  return [Math.round(signedLon * 1e6) / 1e6, Math.round(signedLat * 1e6) / 1e6];
}

/** Scales a photo file down to a JPEG data URL that fits the store (browser only). */
export async function photoDataUrl(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const [edge, quality] of [[1280, 0.72], [1024, 0.66], [800, 0.6], [640, 0.55]]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= MAX_PHOTO_CHARS) return url;
    }
  } finally { bitmap.close?.(); }
  throw Object.assign(new Error("hazardPhotoTooLarge"), { code: "hazardPhotoTooLarge" });
}
