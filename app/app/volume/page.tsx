"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import FilterBar from "../../components/ui/FilterBar";
import MetricCard from "../../components/ui/MetricCard";
import VolumeLinhas from "../../components/charts/VolumeLinhas";
import VolumeEmpresa from "../../components/charts/VolumeEmpresa";
import VolumeSetor from "../../components/charts/VolumeSetor";
import {
  priorYearPeriod,
  shareOfSector,
  volumeCompanyField,
  volumeHeadline,
  yoyPercent,
} from "../../lib/metrics";

interface VolumeRow {
  sigla_atual: string;
  nome_comercial: string;
  ano: number;
  mes: number;
  periodo: string;
  ask: number | null;
  rpk: number | null;
  pax_pagos: number | null;
  load_factor: number | null;
  decolagens: number | null;
}

interface SetorRow {
  periodo: string;
  ask_total: number | null;
  rpk_total: number | null;
  pax_total: number | null;
  load_factor_setor: number | null;
}

interface EmpresaOption {
  value: string;
  label: string;
}

interface ApiResponse {
  byEmpresa: VolumeRow[];
  setor: SetorRow[];
  empresasDisponiveis: EmpresaOption[];
}

const NATUREZAS = [
  { value: "DOMÉSTICA",      label: "Doméstico" },
  { value: "INTERNACIONAL",  label: "Internacional" },
];

function VolumeContent() {
  const router = useRouter();
  const params = useSearchParams();

  const natureza  = params.get("natureza")  ?? "DOMÉSTICA";
  const empresas  = params.get("empresas")?.split(",").filter(Boolean) ?? ["LATAM", "GOL", "AZUL"];
  const anoInicio = Number(params.get("anoInicio") ?? new Date().getFullYear() - 4);
  const anoFim    = Number(params.get("anoFim")    ?? new Date().getFullYear());
  const metrica   = (params.get("metrica") ?? "ask_total") as
    "ask_total" | "pax_total" | "load_factor_setor";

  const [byEmpresa, setByEmpresa]               = useState<VolumeRow[]>([]);
  const [setor, setSetor]                       = useState<SetorRow[]>([]);
  const [empresasDisponiveis, setEmpresasDisp]  = useState<EmpresaOption[]>([]);
  const [loading, setLoading]                   = useState(true);
  const [error, setError]                       = useState<string | null>(null);
  const [empresaSingle, setEmpresaSingle]       = useState<string>(empresas[0]);

  // Sync empresaSingle when empresa filter changes
  useEffect(() => {
    if (!empresas.includes(empresaSingle)) setEmpresaSingle(empresas[0]);
  }, [empresas.join(",")]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams({
      empresas: empresas.join(","),
      anoInicio: String(anoInicio),
      anoFim: String(anoFim),
      natureza,
    });
    fetch(`/api/volume?${qs}`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: ApiResponse) => {
        setByEmpresa(data.byEmpresa);
        setSetor(data.setor);
        setEmpresasDisp(data.empresasDisponiveis ?? []);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [empresas.join(","), anoInicio, anoFim, natureza]);

  const handleNaturezaChange = (newNatureza: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("natureza", newNatureza);
    router.push(`?${next.toString()}`, { scroll: false });
  };

  useEffect(() => {
    if (loading || empresasDisponiveis.length === 0) return;
    const available = new Set(empresasDisponiveis.map(e => e.value));
    const kept = empresas.filter(e => available.has(e));
    if (kept.length === empresas.length) return;
    const nextEmpresas = kept.length > 0
      ? kept
      : empresasDisponiveis.slice(0, 3).map(e => e.value);
    const next = new URLSearchParams(params.toString());
    next.set("empresas", nextEmpresas.join(","));
    router.replace(`?${next.toString()}`, { scroll: false });
  }, [empresasDisponiveis, loading, empresas.join(","), params, router]);

  // Pivot byEmpresa → time series for VolumeLinhas
  const allPeriodos = useMemo(
    () => Array.from(new Set(byEmpresa.map(r => r.periodo))).sort(),
    [byEmpresa]
  );

  const field = volumeCompanyField(metrica);

  const timeSeriesData = useMemo(() =>
    allPeriodos.map(p => {
      const entry: { periodo: string; [key: string]: string | number | null } = { periodo: p };
      empresas.forEach(emp => {
        const row = byEmpresa.find(r => r.sigla_atual === emp && r.periodo === p);
        entry[emp] = row?.[field] ?? null;
      });
      return entry;
    }),
    [allPeriodos, byEmpresa, empresas.join(","), field]
  );

  const shareData = useMemo(() =>
    allPeriodos.map(p => {
      const entry: { periodo: string; [key: string]: string | number | null } = { periodo: p };
      const sector = setor.find(s => s.periodo === p);
      empresas.forEach(emp => {
        const row = byEmpresa.find(r => r.sigla_atual === emp && r.periodo === p);
        entry[emp] = shareOfSector(row?.ask ?? null, sector?.ask_total ?? null);
      });
      return entry;
    }),
    [allPeriodos, byEmpresa, setor, empresas.join(",")]
  );

  // Single empresa series with Y/Y growth
  const empresaSingleData = useMemo(() => {
    const rows = byEmpresa
      .filter(r => r.sigla_atual === empresaSingle)
      .sort((a, b) => a.periodo.localeCompare(b.periodo));
    return rows.map(row => {
      const [y, m] = row.periodo.split("-").map(Number);
      const prevPeriod = `${y - 1}-${String(m).padStart(2, "0")}`;
      const prev = rows.find(r => r.periodo === prevPeriod);
      const curr = row[field];
      const prevVal = prev?.[field] ?? null;
      const yoy = yoyPercent(curr, prevVal);
      return { periodo: row.periodo, value: curr, yoy };
    });
  }, [byEmpresa, empresaSingle, field]);

  // Latest entry per empresa for KPI cards
  const latest = useMemo(() =>
    byEmpresa.reduce((acc: Record<string, VolumeRow>, r) => {
      if (!acc[r.sigla_atual] || r.ano > acc[r.sigla_atual].ano ||
          (r.ano === acc[r.sigla_atual].ano && r.mes > acc[r.sigla_atual].mes)) {
        acc[r.sigla_atual] = r;
      }
      return acc;
    }, {}),
    [byEmpresa]
  );

  const latestSetor = setor[setor.length - 1];
  const prevSetor = latestSetor
    ? setor.find(s => s.periodo === priorYearPeriod(latestSetor.periodo))
    : undefined;
  const sectorHeadline = volumeHeadline(metrica, latestSetor?.[metrica] ?? null);
  const sectorDelta = yoyPercent(latestSetor?.[metrica] ?? null, prevSetor?.[metrica] ?? null);

  const seriesLabel: Record<typeof field, string> = {
    ask: "ASK (seat-km)",
    pax_pagos: "Passageiros pagos",
    load_factor: "Load factor",
  };
  const kpiLabel: Record<typeof metrica, string> = {
    ask_total: "ASK",
    pax_total: "Passageiros",
    load_factor_setor: "Load factor",
  };
  const mercado = natureza === "INTERNACIONAL" ? "internacional" : "doméstica";

  // Empresa options for FilterBar: use dynamic list once loaded, fallback to selected
  const empresasOpcoes: EmpresaOption[] = empresasDisponiveis.length > 0
    ? empresasDisponiveis
    : empresas.map(e => ({ value: e, label: e }));

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">A2 — Volume Mensal</h1>
        <p className="text-sm text-gray-500 mt-1">
          Aviação {mercado} · ASK, passageiros e load factor · Granularidade mensal
        </p>
      </div>

      {/* Seletor de natureza */}
      <div className="flex gap-1 mb-4">
        {NATUREZAS.map(n => (
          <button
            key={n.value}
            onClick={() => handleNaturezaChange(n.value)}
            className={`text-sm px-4 py-1.5 rounded-full border transition-colors ${
              natureza === n.value
                ? "border-blue-600 bg-blue-900/40 text-blue-300 font-medium"
                : "border-gray-700 text-gray-400 hover:border-gray-500 hover:text-gray-200"
            }`}
          >
            {n.label}
          </button>
        ))}
      </div>

      <FilterBar mode="volume" empresasOpcoes={empresasOpcoes} />

      {error && (
        <div className="mb-4 p-3 rounded-lg border border-red-900 bg-red-950/30 text-red-400 text-sm flex justify-between">
          <span>Erro ao carregar dados: {error}</span>
          <button onClick={() => window.location.reload()} className="underline">Tentar novamente</button>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {empresas.map(emp => {
          const row = latest[emp];
          const prev = row
            ? byEmpresa.find(r => r.sigla_atual === emp && r.periodo === priorYearPeriod(row.periodo))
            : undefined;
          const headline = volumeHeadline(metrica, row?.[field] ?? null);
          const delta = yoyPercent(row?.[field] ?? null, prev?.[field] ?? null);
          return (
            <MetricCard
              key={emp}
              label={`${emp} — ${kpiLabel[metrica]}`}
              value={headline.value}
              unit={headline.unit}
              delta={delta ?? undefined}
              deltaLabel="vs ano anterior"
              loading={loading}
            />
          );
        })}
        <MetricCard
          label={`Setor — ${kpiLabel[metrica]}`}
          value={sectorHeadline.value}
          unit={sectorHeadline.unit}
          delta={sectorDelta ?? undefined}
          deltaLabel="vs ano anterior"
          loading={loading}
        />
      </div>

      {/* ASK por empresa — visão comparativa */}
      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-400 mb-3">
          {seriesLabel[field]} por empresa — {anoInicio} a {anoFim}
        </h2>
        <VolumeLinhas
          data={timeSeriesData}
          empresas={empresas}
          series={field}
          yLabel={seriesLabel[field]}
          loading={loading}
        />
      </div>

      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-400 mb-3">
          Participação no ASK setorial — {anoInicio} a {anoFim}
        </h2>
        <VolumeLinhas
          data={shareData}
          empresas={empresas}
          series="share"
          yLabel="Participação no ASK"
          loading={loading}
        />
      </div>

      {/* Análise por empresa com crescimento Y/Y */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-3">
          <h2 className="text-sm font-semibold text-gray-400">
            {seriesLabel[field]} + crescimento Y/Y —
          </h2>
          <select
            value={empresaSingle}
            onChange={e => setEmpresaSingle(e.target.value)}
            className="text-xs bg-gray-800 border border-gray-700 rounded px-2 py-1 text-gray-300"
          >
            {empresas.map(emp => (
              <option key={emp} value={emp}>{emp}</option>
            ))}
          </select>
        </div>
        <VolumeEmpresa
          data={empresaSingleData}
          empresa={empresaSingle}
          series={field}
          yLabel={seriesLabel[field]}
          loading={loading}
        />
      </div>

      {/* Visão setorial */}
      <div>
        <h2 className="text-sm font-semibold text-gray-400 mb-3">
          Visão setorial + crescimento Y/Y — {anoInicio} a {anoFim}
        </h2>
        <VolumeSetor
          data={setor}
          metrica={metrica}
          loading={loading}
        />
      </div>
    </div>
  );
}

export default function VolumePage() {
  return (
    <Suspense>
      <VolumeContent />
    </Suspense>
  );
}
