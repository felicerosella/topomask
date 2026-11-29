// SPDX-License-Identifier: Apache-2.0
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadCore() {
  const html = fs.readFileSync(path.join(__dirname, "..", "src", "topomask.html"), "utf8");
  const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
  assert.ok(m, 'missing <script id="core"> in topomask.html');
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(m[1], sandbox, { filename: "topomask-core.js" });
  return sandbox.module.exports;
}

module.exports = { loadCore };
