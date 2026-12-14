"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import FilterBar from "../../components/ui/FilterBar";
import MetricCard from "../../components/ui/MetricCard";
import FrotaUtilizacao from "../../components/charts/FrotaUtilizacao";
import FrotaBullet from "../../components/charts/FrotaBullet";
import {
  frotaSeriesMetric,
  priorYearPeriod,
  volumeHeadline,
  yieldHeadline,
  yoyPercent,
  type FrotaSeriesMetric,
} from "../../lib/metrics";

interface FrotaRow {
  sigla_atual: string;
  nome_comercial: string;
  ano: number;
  mes: number;
  periodo: string;
  ask: number | null;
  decolagens: number | null;
  ask_por_aeronave: number | null;
  ciclos_por_aeronave: number | null;
  idade_media: number | null;
  aeronaves_ativas: number | null;
  load_factor: number | null;
}

const SERIES_LABEL: Record<FrotaSeriesMetric, string> = {
  ask: "ASK (seat-km)",
  decolagens: "Decolagens",
  load_factor: "Load factor",
};

function seriesHeadline(metrica: FrotaSeriesMetric, value: number | null) {
  if (metrica === "ask") return volumeHeadline("ask_total", value);
  if (metrica === "load_factor") return yieldHeadline("load_factor", value);
  return { value: value == null ? null : Math.round(value), unit: "decolagens" };
}

function fmtSnapshot(value: number | null, digits = 1) {
  if (value == null) return "—";
  return value.toLocaleString("pt-BR", { maximumFractionDigits: digits });
}

function FrotaContent() {
  const params = useSearchParams();
  const empresas   = params.get("empresas")?.split(",").filter(Boolean) ?? ["LATAM", "GOL", "AZUL"];
  const anoInicio  = Number(params.get("anoInicio") ?? new Date().getFullYear() - 4);
  const anoFim     = Number(params.get("anoFim")    ?? new Date().getFullYear());
  const metrica    = frotaSeriesMetric(params.get("metrica"));

  const [rows, setRows]       = useState<FrotaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams({
      empresas: empresas.join(","),
      anoInicio: String(anoInicio),
      anoFim: String(anoFim),
    });
    fetch(`/api/frota?${qs}`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: FrotaRow[]) => {
        setRows(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [empresas.join(","), anoInicio, anoFim]);

  const allPeriodos = Array.from(new Set(rows.map(r => r.periodo))).sort();
  const timeSeriesData = allPeriodos.map(p => {
    const entry: { periodo: string; [key: string]: string | number | null } = { periodo: p };
    empresas.forEach(emp => {
      const row = rows.find(r => r.sigla_atual === emp && r.periodo === p);
      entry[emp] = row ? row[metrica] : null;
    });
    return entry;
  });

  const latest = rows.reduce((acc: Record<string, FrotaRow>, r) => {
    if (!acc[r.sigla_atual] || r.ano > acc[r.sigla_atual].ano ||
        (r.ano === acc[r.sigla_atual].ano && r.mes > acc[r.sigla_atual].mes)) {
      acc[r.sigla_atual] = r;
    }
    return acc;
  }, {});

  const bulletData = empresas.map(emp => {
    const empRows = rows.filter(r => r.sigla_atual === emp && r[metrica] != null);
    const media = empRows.length
      ? empRows.reduce((s, r) => s + (r[metrica] as number), 0) / empRows.length
      : 0;
    return {
      empresa:          emp,
      valor_atual:      latest[emp]?.[metrica] ?? 0,
      media_historica:  media,
      label:            SERIES_LABEL[metrica],
    };
  }).filter(d => d.valor_atual > 0);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">A4 — Utilização de Frota</h1>
        <p className="text-sm text-gray-500 mt-1">
          Aviação doméstica · A série mostra ASK, decolagens e load factor · A utilização por aeronave vale só para o snapshot atual do RAB
        </p>
      </div>

      <FilterBar mode="frota" />

      {error && (
        <div className="mb-4 p-3 rounded-lg border border-red-900 bg-red-950/30 text-red-400 text-sm flex justify-between">
          <span>Erro ao carregar dados: {error}</span>
          <button onClick={() => window.location.reload()} className="underline">Tentar novamente</button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {empresas.map(emp => {
          const row = latest[emp];
          const prev = row
            ? rows.find(r => r.sigla_atual === emp && r.periodo === priorYearPeriod(row.periodo))
            : undefined;
          const headline = seriesHeadline(metrica, row?.[metrica] ?? null);
          const delta = yoyPercent(row?.[metrica] ?? null, prev?.[metrica] ?? null);
          return (
            <MetricCard
              key={emp}
              label={`${emp} — ${SERIES_LABEL[metrica]}`}
              value={headline.value}
              unit={headline.unit}
              delta={delta ?? undefined}
              deltaLabel="vs ano anterior"
              loading={loading}
            />
          );
        })}
        <MetricCard
          label="Aeronaves ativas no snapshot RAB"
          value={Object.values(latest).reduce((s, r) => s + (r.aeronaves_ativas ?? 0), 0) || null}
          unit="aeronaves"
          loading={loading}
        />
      </div>

      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-400 mb-3">
          {SERIES_LABEL[metrica]} por empresa — {anoInicio} a {anoFim}
        </h2>
        <FrotaUtilizacao
          data={timeSeriesData}
          empresas={empresas}
          metrica={metrica}
          yLabel={SERIES_LABEL[metrica]}
          loading={loading}
        />
      </div>

      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-400 mb-3">
          {SERIES_LABEL[metrica]} — mês mais recente vs. média do período selecionado
        </h2>
        <FrotaBullet data={bulletData} metrica={metrica} loading={loading} />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-400 mb-1">
          Utilização no snapshot atual do RAB
        </h2>
        <p className="text-xs text-gray-500 mb-3">
          ASK por aeronave, ciclos e idade usam a frota ativa do último snapshot do RAB
          aplicada ao mês operacional mais recente de cada empresa. Não existe série histórica de frota,
          então esses números não aparecem no gráfico.
        </p>
        <div className="overflow-x-auto rounded-lg border border-gray-800">
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-500 bg-gray-900">
              <tr>
                <th className="text-left font-medium px-3 py-2">Empresa</th>
                <th className="text-right font-medium px-3 py-2">Mês</th>
                <th className="text-right font-medium px-3 py-2">Aeronaves</th>
                <th className="text-right font-medium px-3 py-2">Idade (anos)</th>
                <th className="text-right font-medium px-3 py-2">ASK/aeronave (M)</th>
                <th className="text-right font-medium px-3 py-2">Ciclos/aeronave</th>
              </tr>
            </thead>
            <tbody>
              {empresas.map(emp => {
                const row = latest[emp];
                return (
                  <tr key={emp} className="border-t border-gray-800">
                    <td className="px-3 py-2 text-gray-200">{emp}</td>
                    <td className="px-3 py-2 text-right text-gray-400">{row?.periodo ?? "—"}</td>
                    <td className="px-3 py-2 text-right text-gray-200">{fmtSnapshot(row?.aeronaves_ativas ?? null, 0)}</td>
                    <td className="px-3 py-2 text-right text-gray-200">{fmtSnapshot(row?.idade_media ?? null)}</td>
                    <td className="px-3 py-2 text-right text-gray-200">
                      {row?.ask_por_aeronave == null ? "—" : fmtSnapshot(row.ask_por_aeronave / 1e6)}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-200">{fmtSnapshot(row?.ciclos_por_aeronave ?? null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function FrotaPage() {
  return (
    <Suspense>
      <FrotaContent />
    </Suspense>
  );
}
