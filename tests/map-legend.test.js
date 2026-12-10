import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const icons = new URL("../src/icons.js", import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  return next(specifier === "@vitosha/icons" ? ${JSON.stringify(icons)} : specifier, context);
}`)}`);
const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const { DEFAULT_LAYERS, LAYER_PARENT, LAYER_TREE, LayerPanel, layerOn } = await import("../src/map-legend.js");
const { translate } = await import("../src/i18n.js");

const render = (language, { layers = DEFAULT_LAYERS, expanded = new Set(), bodies = {}, hints = {} } = {}) => renderToStaticMarkup(React.createElement(LayerPanel, {
  t: (key, values) => translate(language, key, values), layers, onLayer() {}, counts: { peaks: 17, huts: 20 }, mapReady: true,
  expanded, onExpand() {}, bodies, hints,
}));

test("places are single layers; routes and lifts are groups, each switch labelled", () => {
  const markup = render("bg");
  const groups = [...markup.matchAll(/<h2 id="lp-[^"]+" class="lp-group-title"[^>]*>([^<]+)</g)].map(match => match[1]);
  assert.deepEqual(groups, [translate("bg", "layerGroupLayers")]);
  assert.match(markup, /<h2 id="lp-layers"[^>]*tabindex="-1">/);
  assert.deepEqual(LAYER_TREE.map(item => Array.isArray(item) ? item[0] : item.group), ["peaks", "huts", "shelters", "fountains", "hazards", "routes", "lifts"]);
  assert.deepEqual(LAYER_PARENT, { passports: "routes", approaches: "routes", markedTrails: "routes", liftsAerial: "lifts", liftsTows: "lifts" });
  const switches = [...markup.matchAll(/<input type="checkbox"[^>]*class="lp-check"[^>]*aria-label="([^"]+)"/g)].map(match => match[1]);
  const labels = LAYER_TREE.flatMap(item => Array.isArray(item) ? [item[1]] : [item.label, ...item.rows.map(([, label]) => label)]);
  assert.deepEqual(switches, labels.map(label => translate("bg", "layerVisible", { layer: translate("bg", label) })));
  assert.match(markup, /Върхове<\/span><b class="lp-count">17<\/b>/);
});

test("a group keeps its layers hidden until it is on, and says what it holds while off", () => {
  const off = render("en");
  for (const group of ["routes", "lifts"]) {
    assert.match(off, new RegExp(`<div id="lp-group-${group}" class="lp-group-body" hidden="">`));
    assert.match(off, new RegExp(`aria-controls="lp-group-${group}" aria-describedby="lp-hint-${group}"`));
  }
  assert.match(off, new RegExp(`<p id="lp-hint-routes" class="lp-group-hint">${translate("en", "routesGroupHint")}</p>`));
  const on = render("en", { layers: { ...DEFAULT_LAYERS, routes: true }, hints: { lifts: "Running: A and B." } });
  assert.match(on, /<div id="lp-group-routes" class="lp-group-body">/);
  assert.doesNotMatch(on, /id="lp-hint-routes"/);
  assert.match(on, /<p id="lp-hint-lifts" class="lp-group-hint">Running: A and B.<\/p>/);
});

test("a grouped layer shows on the map only while its group is on", () => {
  assert.equal(layerOn(DEFAULT_LAYERS, "peaks"), true);
  assert.equal(layerOn(DEFAULT_LAYERS, "passports"), false);
  assert.equal(layerOn({ ...DEFAULT_LAYERS, routes: true }, "passports"), true);
  assert.equal(layerOn({ ...DEFAULT_LAYERS, routes: true }, "markedTrails"), false, "all marked trails stay a separate choice");
  assert.equal(layerOn({ ...DEFAULT_LAYERS, lifts: true }, "liftsTows"), true);
  assert.equal(layerOn({ ...DEFAULT_LAYERS, lifts: true, liftsTows: false }, "liftsTows"), false);
});

test("groups start off, places start visible, and a hidden layer is marked off", () => {
  for (const key of ["routes", "lifts", "markedTrails"]) assert.equal(DEFAULT_LAYERS[key], false, key);
  for (const key of ["peaks", "huts", "hutsOpen", "hutsClosed", "shelters", "fountains", "hazards", "passports", "approaches", "liftsAerial", "liftsTows"]) assert.equal(DEFAULT_LAYERS[key], true, key);
  assert.match(render("en", { layers: { ...DEFAULT_LAYERS, peaks: false } }), /class="lp-layer off"><div class="lp-row"><input type="checkbox" class="lp-check"[^>]*aria-label="Show on the map: Summits"/);
});

test("a layer's list opens from its name and is hidden otherwise", () => {
  const closed = render("en", { bodies: { peaks: React.createElement("p", null, "LIST") } });
  assert.match(closed, /aria-expanded="false" aria-controls="lp-body-peaks"/);
  assert.match(closed, /<div id="lp-body-peaks" class="lp-body" hidden="">[\s\S]*?LIST/);
  const open = render("en", { expanded: new Set(["peaks"]), bodies: { peaks: React.createElement("p", null, "LIST") } });
  assert.match(open, /aria-expanded="true" aria-controls="lp-body-peaks"/);
  assert.match(open, /<div id="lp-body-peaks" class="lp-body">/);
});

test("the legend sits in the panel; each symbol has a collapsed, labelled explanation", () => {
  for (const language of ["bg", "en"]) {
    const markup = render(language);
    assert.match(markup, /<details class="lp-legend">/);
    const buttons = [...markup.matchAll(/<button[^>]*class="legend-info-button"[^>]*>/g)].map(match => match[0]);
    assert.equal(buttons.length, 5);
    for (const button of buttons) {
      assert.match(button, /aria-expanded="false"/);
      const id = button.match(/aria-controls="([^"]+)"/)[1];
      assert.match(markup, new RegExp(`<p id="${id}" class="legend-info" hidden="">[^<]+</p>`));
    }
  }
});
