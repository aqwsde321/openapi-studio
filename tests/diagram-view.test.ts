import assert from "node:assert/strict";
import test from "node:test";

import { clampZoom, fitScale, hasOwnTheme, readableTextColor } from "../src/ui/pages/api-testing/lib/diagram-view";

test("screen fit shrinks large diagrams but never enlarges small ones", () => {
  assert.equal(fitScale("screen", { width: 200, height: 100 }, { width: 1000, height: 800 }), 1);
  assert.equal(fitScale("screen", { width: 500, height: 1600 }, { width: 1000, height: 800 }), 0.5);
  assert.equal(fitScale("width", { width: 500, height: 1600 }, { width: 1000, height: 800 }), 2);
});
test("zoom stays within its limits", () => {
  assert.equal(clampZoom(100), 4);
  assert.equal(clampZoom(0.001), 0.1);
  assert.equal(clampZoom(1.5), 1.5);
});
test("only text that is hard to read on its background is recolored", () => {
  assert.equal(readableTextColor("rgb(20, 24, 28)", "rgb(20, 40, 80)"), "#ffffff");
  assert.equal(readableTextColor("rgb(255, 255, 255)", "rgb(255, 235, 120)"), "#14181c");
  assert.equal(readableTextColor("rgb(20, 24, 28)", "rgb(255, 255, 255)"), undefined);
  // A nearly transparent dark fill still looks light on the canvas.
  assert.equal(readableTextColor("rgb(20, 24, 28)", "rgba(0, 0, 0, 0.1)"), undefined);
  assert.equal(readableTextColor("rgb(20, 24, 28)", "none"), undefined);
});
test("a theme chosen in the source is detected, theme variables alone are not", () => {
  assert.equal(hasOwnTheme('%%{init: {"theme": "forest"}}%%\nflowchart LR\na-->b'), true);
  assert.equal(hasOwnTheme("---\nconfig:\n  theme: dark\n---\nflowchart LR\na-->b"), true);
  assert.equal(hasOwnTheme('%%{init: {"themeVariables": {"lineColor": "#f00"}}}%%\nflowchart LR\na-->b'), false);
  assert.equal(hasOwnTheme("flowchart LR\na[theme: dark]-->b"), false);
});
