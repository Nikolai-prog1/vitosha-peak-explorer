import test from "node:test";
import assert from "node:assert/strict";
import { checkDraft, exifGps, HAZARD_KEY, readSignals, validSignal, writeSignals } from "../src/hazard-signals.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const signal = (changes = {}) => ({
  id: "hazard-0f8fad5b-d9cb-469f-a165-70867728950e", type: "ice", level: 3, photo: PHOTO, description: "",
  longitude: 23.2783, latitude: 42.5641, createdAt: "2026-12-07T10:00:00.000Z", resolvedAt: null, ...changes,
});
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), data };
}

test("a draft needs a type, a level, a photo and a place inside Vitosha", () => {
  assert.deepEqual(Object.keys(checkDraft({ description: "" }).errors).sort(), ["coordinates", "level", "photo", "type"]);
  assert.equal(checkDraft({ type: "ice", level: 2, photo: PHOTO, latitude: "23.27", longitude: "42.56", description: "" }).errors.coordinates, "hazardErrorPlace");
  const ok = checkDraft({ type: "ice", level: 2, photo: PHOTO, latitude: " 42.5641 ", longitude: "23.2783", description: "" });
  assert.equal(ok.errors, null);
  assert.deepEqual(ok.coordinates, { longitude: 23.2783, latitude: 42.5641 });
});

test("stored signals are validated; a broken store reads empty and is reported", () => {
  const storage = memoryStorage();
  writeSignals(storage, [signal()]);
  assert.equal(readSignals(storage).signals.length, 1);
  assert.equal(validSignal(signal({ type: "bear" })), null);
  assert.equal(validSignal(signal({ photo: "javascript:alert(1)" })), null);
  assert.equal(validSignal(signal({ longitude: 25 })), null);
  const broken = memoryStorage({ [HAZARD_KEY]: "{\"version\":1,\"signals\":[{\"id\":1}]}" });
  assert.deepEqual(readSignals(broken), { signals: [], error: "hazardStoreInvalid", raw: broken.data.get(HAZARD_KEY) });
});

test("a full store is an error the form shows, not a silent loss", () => {
  const storage = { getItem: () => null, setItem() { throw new Error("QuotaExceededError"); } };
  assert.throws(() => writeSignals(storage, [signal()]), error => error.code === "hazardStorageFull");
  assert.throws(() => writeSignals(memoryStorage(), Array.from({ length: 31 }, () => signal())), error => error.code === "hazardLimit");
});

// A minimal JPEG: SOI, APP1 Exif with a GPS IFD (42°33'50.76"N, 23°16'41.88"E), then EOI.
function jpegWithGps() {
  const tiff = [];
  const u16 = value => tiff.push(value >> 8 & 255, value & 255);
  const u32 = value => tiff.push(value >>> 24 & 255, value >>> 16 & 255, value >>> 8 & 255, value & 255);
  tiff.push(0x4d, 0x4d); u16(42); u32(8);              // big-endian TIFF, IFD0 at 8
  u16(1); u16(0x8825); u16(4); u32(1); u32(26); u32(0); // IFD0: GPS pointer → 26
  u16(4);                                               // GPS IFD: 4 entries
  u16(1); u16(2); u32(2); tiff.push(78, 0, 0, 0);       // N
  u16(2); u16(5); u32(3); u32(80);                      // latitude rationals at 80
  u16(3); u16(2); u32(2); tiff.push(69, 0, 0, 0);       // E
  u16(4); u16(5); u32(3); u32(104);                     // longitude rationals at 104
  u32(0);
  while (tiff.length < 80) tiff.push(0);
  for (const [num, den] of [[42, 1], [33, 1], [5076, 100], [23, 1], [16, 1], [4188, 100]]) { u32(num); u32(den); }
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const size = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, size >> 8, size & 255, ...app1, 0xff, 0xd9]).buffer;
}

test("the photo's EXIF GPS becomes [lon, lat]", () => {
  const [lon, lat] = exifGps(jpegWithGps());
  assert.ok(Math.abs(lat - 42.5641) < 1e-4, String(lat));
  assert.ok(Math.abs(lon - 23.2783) < 1e-4, String(lon));
  assert.equal(exifGps(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer), null);
  assert.equal(exifGps(new Uint8Array([1, 2, 3]).buffer), null);
});
