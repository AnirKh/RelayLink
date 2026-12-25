/*
  Tests for the shared screen beside the two small pictures.

  Reported: on a phone held sideways the small pictures lay over the shared
  screen's corners while the space at its sides stood empty. besidePlan() is
  lifted out of app.js and run; the dragging needs a real page.
*/

"use strict";

const test   = require("node:test");
const assert = require("node:assert/strict");
const fs     = require("node:fs");
const path   = require("node:path");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8").replace(/\r\n/g, "\n");
const app  = read("app.js");
const css  = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");

const consts = app.match(/^const (BESIDE_\w+|SCREEN_KEEPS)\s*=.*$/gm).join("\n");
const source = app.match(/^function besidePlan\([^)]*\)\s*\{[\s\S]*?^\}/m)[0];
const besidePlan = new Function(`${consts}\n${source}\nreturn besidePlan;`)();
const plan = (areaW, areaH, videoW = 1920, videoH = 1080, safeL = 0, safeR = 0) =>
  besidePlan({ areaW, areaH, videoW, videoH, safeL, safeR });

test("wherever there is a plan, screen and pictures share no pixel, on either side, clear of the notch", () => {
  let planned = 0;
  for (const [w, h] of [[832, 384], [891, 411], [844, 390], [800, 360], [1920, 970], [1280, 720], [667, 375], [390, 844]]) {
    for (const [vw, vh] of [[1920, 1080], [1920, 1200], [1440, 1080], [2000, 1000], [1080, 2340]]) {
      for (const safe of [0, 47]) {
        const p = plan(w, h, vw, vh, safe, safe);
        if (!p) continue;
        planned++;
        const at = JSON.stringify({ w, h, vw, vh, safe, p });
        const near = 1e-6;
        assert.ok(p.picturesRight >= safe - near, at);
        assert.ok(p.picturesRight + p.width <= w - safe - 8 - p.tile + near, at);
        assert.ok(p.picturesLeft >= safe + 8 + p.tile - near, at);
        assert.ok(p.picturesLeft + p.width <= w - safe + near, at);
        assert.ok(p.tile >= 78 - near && p.tile <= 156, at);
        assert.ok(p.width >= 0.85 * h * vw / vh - near, at);
      }
    }
  }
  assert.ok(planned > 20, `only ${planned} planned`);
});

test("a phone held sideways, a computer's screen shared: its full size, moved over", () => {
  const p = plan(832, 384);
  assert.equal(p.width, 384 * 16 / 9);
  assert.ok(p.picturesRight < (832 - p.width) / 2);
});

test("a notch at each side: the screen gives up a little for the column", () => {
  const p = plan(844, 390, 1920, 1080, 47, 47);
  assert.ok(p.width < 390 * 16 / 9);
  assert.equal(p.tile, 78);
});

test("room enough without moving: the screen stays in the middle", () => {
  const p = plan(1920, 970, 1080, 1080);
  assert.equal(p.picturesRight, (1920 - 970) / 2);
  assert.equal(p.picturesLeft, p.picturesRight);
});

test("held upright, filled exactly, or nothing to measure: as before", () => {
  assert.equal(plan(390, 844), null);
  assert.equal(plan(1920, 1080), null);
  assert.equal(plan(0, 0), null);
  assert.equal(plan(832, 384, 0, 0), null);
});

test("wired up: with the screen's start and end, its shape, and the call's size", () => {
  assert.match(app, /^function showScreenBig\(\)\s*\{[\s\S]*?layOutBeside\(\);\n\}/m);
  assert.match(app, /screenVideo\.addEventListener\("resize", layOutBeside\)/);
  assert.match(app, /new ResizeObserver\(layOutBeside\)\.observe\(callOverlay\)/);
  assert.match(css, /\.call-overlay\.beside:not\(\.mini\) #screenVideo\s*\{[^}]*touch-action:\s*pan-y pinch-zoom/);
});
