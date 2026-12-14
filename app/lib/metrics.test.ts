import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  formatVolumeAxis,
  frotaSeriesMetric,
  priorYearPeriod,
  shareOfSector,
  volumeCompanyField,
  volumeHeadline,
  yieldHeadline,
  yoyPercent,
} from "./metrics.ts";

describe("volume metric control", () => {
  it("maps the filter metric onto the company series", () => {
    assert.equal(volumeCompanyField("ask_total"), "ask");
    assert.equal(volumeCompanyField("pax_total"), "pax_pagos");
    assert.equal(volumeCompanyField("load_factor_setor"), "load_factor");
  });

  it("formats ASK, passengers, and load factor the way the sector chart does", () => {
    assert.equal(formatVolumeAxis("ask", 2.5e9), "2.5 Bi");
    assert.equal(formatVolumeAxis("pax_pagos", 1.2e6), "1.2 M");
    assert.equal(formatVolumeAxis("load_factor", 0.824), "82.4%");
    assert.equal(formatVolumeAxis("share", 0.412), "41.2%");
  });

  it("scales headline numbers without relabeling load factor as a fraction", () => {
    assert.deepEqual(volumeHeadline("ask_total", 18.4e9), { value: 18, unit: "Bi seat-km" });
    assert.deepEqual(volumeHeadline("pax_total", 3.2e6), { value: 3.2, unit: "M pax" });
    assert.deepEqual(volumeHeadline("pax_total", 4e5), { value: 0.4, unit: "M pax" });
    assert.deepEqual(volumeHeadline("load_factor_setor", 0.824), { value: 82.4, unit: "%" });
    assert.deepEqual(volumeHeadline("ask_total", null), { value: null, unit: "Bi seat-km" });
  });
});

describe("year-over-year headlines", () => {
  it("returns a percent change against the same period last year", () => {
    assert.equal(yoyPercent(110, 100), 10);
    assert.equal(yoyPercent(80, 100), -20);
    assert.equal(yoyPercent(82, null), null);
    assert.equal(yoyPercent(1, 0), null);
  });

  it("steps a monthly or quarterly label back one year", () => {
    assert.equal(priorYearPeriod("2024-03"), "2023-03");
    assert.equal(priorYearPeriod("2024-T2"), "2023-T2");
  });
});

describe("share and yield units", () => {
  it("divides company volume by the sector total", () => {
    assert.equal(shareOfSector(25, 100), 0.25);
    assert.equal(shareOfSector(25, 0), null);
    assert.equal(shareOfSector(null, 100), null);
  });

  it("prints yield in R$/RPK and load factor as a percent", () => {
    assert.deepEqual(yieldHeadline("yield_nominal", 0.421), { value: 0.421, unit: "R$/RPK" });
    assert.deepEqual(yieldHeadline("prask", 0.318), { value: 0.318, unit: "R$/ASK" });
    assert.deepEqual(yieldHeadline("load_factor", 0.824), { value: 82.4, unit: "%" });
  });
});

describe("fleet time series", () => {
  it("keeps only historical series and falls back when the url still asks for a snapshot metric", () => {
    assert.equal(frotaSeriesMetric("ask"), "ask");
    assert.equal(frotaSeriesMetric("decolagens"), "decolagens");
    assert.equal(frotaSeriesMetric("load_factor"), "load_factor");
    assert.equal(frotaSeriesMetric("ask_por_aeronave"), "ask");
    assert.equal(frotaSeriesMetric(null), "ask");
  });
});

describe("quarterly load factor view", () => {
  it("weights the quarter by RPK over ASK instead of averaging monthly ratios", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
    const sql = readFileSync(join(root, "sql/views_yield.sql"), "utf8");
    const view = sql.slice(sql.indexOf("v_yield_trimestral"));
    assert.match(view, /SUM\(o\.rpk\)\s*\/\s*SUM\(o\.ask\)/);
    assert.doesNotMatch(view, /AVG\(o\.load_factor\)/);
  });
});
