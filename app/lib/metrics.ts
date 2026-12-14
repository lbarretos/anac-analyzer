export type VolumeMetric = "ask_total" | "pax_total" | "load_factor_setor";
export type VolumeSeries = "ask" | "pax_pagos" | "load_factor" | "share";
export type YieldMetric = "yield_nominal" | "prask" | "load_factor";
export type FrotaSeriesMetric = "ask" | "decolagens" | "load_factor";

const FROTA_SERIES: readonly FrotaSeriesMetric[] = ["ask", "decolagens", "load_factor"];

export function volumeCompanyField(metric: VolumeMetric): Exclude<VolumeSeries, "share"> {
  if (metric === "pax_total") return "pax_pagos";
  if (metric === "load_factor_setor") return "load_factor";
  return "ask";
}

export function formatVolumeAxis(series: VolumeSeries, value: number): string {
  if (series === "load_factor") return `${(value * 100).toFixed(1)}%`;
  if (series === "share") return `${(value * 100).toFixed(1)}%`;
  if (series === "pax_pagos") return `${(value / 1e6).toFixed(1)} M`;
  return `${(value / 1e9).toFixed(1)} Bi`;
}

function headlineScale(value: number, divisor: number): number {
  const scaled = value / divisor;
  const abs = Math.abs(scaled);
  if (abs >= 10) return Math.round(scaled);
  if (abs >= 0.1) return Math.round(scaled * 10) / 10;
  return Math.round(scaled * 100) / 100;
}

export function volumeHeadline(
  metric: VolumeMetric,
  value: number | null,
): { value: number | null; unit: string } {
  if (metric === "pax_total") {
    return { value: value == null ? null : headlineScale(value, 1e6), unit: "M pax" };
  }
  if (metric === "load_factor_setor") {
    return { value: value == null ? null : Math.round(value * 1000) / 10, unit: "%" };
  }
  return { value: value == null ? null : headlineScale(value, 1e9), unit: "Bi seat-km" };
}

export function yoyPercent(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function priorYearPeriod(periodo: string): string {
  const quarter = periodo.match(/^(\d{4})-T(\d)$/);
  if (quarter) return `${Number(quarter[1]) - 1}-T${quarter[2]}`;
  const month = periodo.match(/^(\d{4})-(\d{2})$/);
  if (month) return `${Number(month[1]) - 1}-${month[2]}`;
  return periodo;
}

export function shareOfSector(company: number | null, sector: number | null): number | null {
  if (company == null || sector == null || sector === 0) return null;
  return company / sector;
}

export function yieldHeadline(
  metric: YieldMetric,
  value: number | null,
): { value: number | null; unit: string } {
  if (metric === "load_factor") {
    return { value: value == null ? null : Math.round(value * 1000) / 10, unit: "%" };
  }
  if (metric === "prask") return { value, unit: "R$/ASK" };
  return { value, unit: "R$/RPK" };
}

export function frotaSeriesMetric(raw: string | null): FrotaSeriesMetric {
  if (raw && (FROTA_SERIES as readonly string[]).includes(raw)) return raw as FrotaSeriesMetric;
  return "ask";
}
