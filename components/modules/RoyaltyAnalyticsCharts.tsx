'use client';

import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { BarChart3, Globe, CalendarRange, TrendingUp } from 'lucide-react';
import type { ReleaseDoc, StoreReportDoc } from '@/lib/emk-types';
import { formatNumber, formatUsd } from '@/lib/emk-types';

interface RoyaltyAnalyticsChartsProps {
  storeReports: StoreReportDoc[];
  releases: ReleaseDoc[];
}

type ChartView = 'dsp' | 'territory' | 'timeline';
type MetricMode = 'revenue' | 'streams';

const BAR_PALETTE = [
  '#f59e0b',
  '#10b981',
  '#38bdf8',
  '#a78bfa',
  '#fb7185',
  '#f97316',
  '#14b8a6',
  '#eab308',
];

interface TooltipEntry {
  name?: string;
  value?: number;
  color?: string;
  payload?: {
    label?: string;
    revenue?: number;
    streams?: number;
    rpm?: number;
    sharePct?: number;
  };
}

function AnalyticsTooltip({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string;
  payload?: TooltipEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  return (
    <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-700 text-xs space-y-1.5 shadow-xl">
      <p className="font-semibold text-zinc-100 border-b border-zinc-800 pb-1">
        {row?.label || label}
      </p>
      {row && (
        <>
          <div className="flex items-center justify-between gap-5">
            <span className="text-zinc-400">Receita Bruta</span>
            <span className="font-mono font-semibold text-amber-400 tabular-nums">
              {formatUsd(row.revenue || 0)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-5">
            <span className="text-zinc-400">Streams</span>
            <span className="font-mono font-semibold text-emerald-400 tabular-nums">
              {formatNumber(row.streams || 0)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-5">
            <span className="text-zinc-400">RPM ($/1k streams)</span>
            <span className="font-mono text-zinc-200 tabular-nums">
              {formatUsd(row.rpm || 0)}
            </span>
          </div>
          {typeof row.sharePct === 'number' && (
            <div className="flex items-center justify-between gap-5">
              <span className="text-zinc-400">Quota</span>
              <span className="font-mono text-zinc-300 tabular-nums">
                {row.sharePct.toFixed(1)}%
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function RoyaltyAnalyticsCharts({
  storeReports,
  releases,
}: RoyaltyAnalyticsChartsProps) {
  const [view, setView] = useState<ChartView>('dsp');
  const [metric, setMetric] = useState<MetricMode>('revenue');
  const [releaseFilter, setReleaseFilter] = useState<string>('all');

  const filteredReports = useMemo(() => {
    if (releaseFilter === 'all') return storeReports;
    return storeReports.filter((r) => r.releaseId === releaseFilter);
  }, [storeReports, releaseFilter]);

  const totals = useMemo(() => {
    let revenue = 0;
    let streams = 0;
    const territories = new Set<string>();
    const dsps = new Set<string>();
    for (const r of filteredReports) {
      revenue += r.grossAmountUsd;
      streams += r.streamsCount;
      if (r.territory.trim()) territories.add(r.territory.trim());
      if (r.dsp.trim()) dsps.add(r.dsp.trim());
    }
    const rpm = streams > 0 ? (revenue / streams) * 1000 : 0;
    return {
      revenue: Number(revenue.toFixed(2)),
      streams,
      rpm: Number(rpm.toFixed(2)),
      territoriesCount: territories.size,
      dspsCount: dsps.size,
    };
  }, [filteredReports]);

  const dspSeries = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; streams: number }>();
    for (const r of filteredReports) {
      const key = r.dsp.trim() || 'Outro';
      const prev = map.get(key) || { label: key, revenue: 0, streams: 0 };
      prev.revenue = Number((prev.revenue + r.grossAmountUsd).toFixed(2));
      prev.streams += r.streamsCount;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        rpm: item.streams > 0 ? Number(((item.revenue / item.streams) * 1000).toFixed(2)) : 0,
        sharePct:
          metric === 'revenue'
            ? totals.revenue > 0
              ? (item.revenue / totals.revenue) * 100
              : 0
            : totals.streams > 0
              ? (item.streams / totals.streams) * 100
              : 0,
      }))
      .sort((a, b) =>
        metric === 'revenue' ? b.revenue - a.revenue : b.streams - a.streams
      );
  }, [filteredReports, metric, totals.revenue, totals.streams]);

  const territorySeries = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; streams: number }>();
    for (const r of filteredReports) {
      const key = r.territory.trim() || 'Global';
      const prev = map.get(key) || { label: key, revenue: 0, streams: 0 };
      prev.revenue = Number((prev.revenue + r.grossAmountUsd).toFixed(2));
      prev.streams += r.streamsCount;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        rpm: item.streams > 0 ? Number(((item.revenue / item.streams) * 1000).toFixed(2)) : 0,
        sharePct:
          metric === 'revenue'
            ? totals.revenue > 0
              ? (item.revenue / totals.revenue) * 100
              : 0
            : totals.streams > 0
              ? (item.streams / totals.streams) * 100
              : 0,
      }))
      .sort((a, b) =>
        metric === 'revenue' ? b.revenue - a.revenue : b.streams - a.streams
      )
      .slice(0, 10);
  }, [filteredReports, metric, totals.revenue, totals.streams]);

  const timelineSeries = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; streams: number }>();
    for (const r of filteredReports) {
      const key = r.periodMonth.trim() || 'Sem data';
      const prev = map.get(key) || { label: key, revenue: 0, streams: 0 };
      prev.revenue = Number((prev.revenue + r.grossAmountUsd).toFixed(2));
      prev.streams += r.streamsCount;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((item) => ({
        ...item,
        rpm: item.streams > 0 ? Number(((item.revenue / item.streams) * 1000).toFixed(2)) : 0,
      }));
  }, [filteredReports]);

  const formatCompactValue = (val: number) => {
    if (metric === 'revenue') {
      if (val >= 1000) return `$${(val / 1000).toFixed(1)}k`;
      return `$${val}`;
    }
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${(val / 1_000).toFixed(0)}k`;
    return String(val);
  };

  return (
    <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
      {/* Header + Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <div className="flex items-start gap-2.5">
          <TrendingUp className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Análise Interativa de Streams & Receitas (Territórios & Lojas DSP)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Desempenho real consolidado a partir dos relatórios reconciliados na conta.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {releases.length > 0 && (
            <select
              value={releaseFilter}
              onChange={(e) => setReleaseFilter(e.target.value)}
              aria-label="Filtrar análise por lançamento"
              className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none focus:border-amber-500/70"
            >
              <option value="all">Todo o catálogo ({releases.length})</option>
              {releases.map((rel) => (
                <option key={rel.id} value={rel.id}>
                  {rel.title}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center p-0.5 bg-zinc-950 border border-zinc-800 rounded-lg">
            <button
              type="button"
              onClick={() => setMetric('revenue')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metric === 'revenue'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Receita (USD)
            </button>
            <button
              type="button"
              onClick={() => setMetric('streams')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metric === 'streams'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Streams
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
          <p className="text-zinc-500">Receita Bruta Filtrada</p>
          <p className="text-lg font-bold font-mono text-amber-400 tabular-nums mt-0.5">
            {formatUsd(totals.revenue)}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
          <p className="text-zinc-500">Total de Streams</p>
          <p className="text-lg font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
            {formatNumber(totals.streams)}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
          <p className="text-zinc-500">RPM Médio ($/1.000 streams)</p>
          <p className="text-lg font-bold font-mono text-zinc-100 tabular-nums mt-0.5">
            {formatUsd(totals.rpm)}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800/80">
          <p className="text-zinc-500">Cobertura Reconciliada</p>
          <p className="text-lg font-bold font-mono text-zinc-100 tabular-nums mt-0.5">
            {totals.dspsCount} DSP · {totals.territoriesCount} territ.
          </p>
        </div>
      </div>

      {/* View Switch Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-950 border border-zinc-800 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setView('dsp')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            view === 'dsp'
              ? 'bg-zinc-800 text-amber-400 font-semibold'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Por Loja Parceira (DSP)
        </button>
        <button
          type="button"
          onClick={() => setView('territory')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            view === 'territory'
              ? 'bg-zinc-800 text-amber-400 font-semibold'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          Por Território
        </button>
        <button
          type="button"
          onClick={() => setView('timeline')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            view === 'timeline'
              ? 'bg-zinc-800 text-amber-400 font-semibold'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <CalendarRange className="w-3.5 h-3.5" />
          Evolução Mensal
        </button>
      </div>

      {/* Chart Area */}
      {filteredReports.length === 0 ? (
        <div className="h-64 rounded-lg border border-dashed border-zinc-800 flex flex-col items-center justify-center text-center p-6">
          <p className="text-sm font-medium text-zinc-300">
            Sem dados reconciliados para este filtro
          </p>
          <p className="text-xs text-zinc-500 mt-1 max-w-md">
            Reconcilia um relatório DSP manualmente ou importa um ficheiro CSV em lote abaixo para visualizar gráficos por loja, território e mês.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 h-72 w-full">
            {view === 'dsp' && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dspSeries}
                  margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#27272a"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={58}
                    tickFormatter={(v) => formatCompactValue(Number(v))}
                  />
                  <Tooltip content={<AnalyticsTooltip />} />
                  <Bar
                    dataKey={metric}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={44}
                  >
                    {dspSeries.map((entry, idx) => (
                      <Cell
                        key={entry.label}
                        fill={BAR_PALETTE[idx % BAR_PALETTE.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}

            {view === 'territory' && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={territorySeries}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#27272a"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatCompactValue(Number(v))}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={136}
                    stroke="#71717a"
                    tick={{ fill: '#d4d4d8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip content={<AnalyticsTooltip />} />
                  <Bar
                    dataKey={metric}
                    radius={[0, 5, 5, 0]}
                    maxBarSize={28}
                  >
                    {territorySeries.map((entry, idx) => (
                      <Cell
                        key={entry.label}
                        fill={BAR_PALETTE[idx % BAR_PALETTE.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}

            {view === 'timeline' && (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={timelineSeries}
                  margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="emkRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#27272a"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    stroke="#71717a"
                    tick={{ fill: '#f59e0b', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    stroke="#71717a"
                    tick={{ fill: '#10b981', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                    tickFormatter={(v) =>
                      Number(v) >= 1000
                        ? `${(Number(v) / 1000).toFixed(0)}k`
                        : String(v)
                    }
                  />
                  <Tooltip content={<AnalyticsTooltip />} />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="revenue"
                    name="Receita USD"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    fill="url(#emkRevGrad)"
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="streams"
                    name="Streams"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#10b981', strokeWidth: 0 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Ranking Breakdown Side Table */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-zinc-800 pt-4 lg:pt-0 lg:pl-5 space-y-2.5">
            <p className="text-xs font-semibold text-zinc-200">
              {view === 'dsp'
                ? 'Ranking por Loja DSP'
                : view === 'territory'
                  ? 'Ranking por Território'
                  : 'Resumo por Período'}
            </p>
            <div className="divide-y divide-zinc-800/70 text-xs max-h-60 overflow-y-auto pr-1">
              {(view === 'dsp'
                ? dspSeries
                : view === 'territory'
                  ? territorySeries
                  : timelineSeries
              ).map((item, idx) => (
                <div
                  key={item.label}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-200 truncate">
                      <span className="font-mono text-zinc-500 mr-1.5">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      {item.label}
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                      {formatNumber(item.streams)} streams · RPM {formatUsd(item.rpm)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-semibold text-amber-400 tabular-nums">
                      {formatUsd(item.revenue)}
                    </p>
                    {'sharePct' in item && typeof item.sharePct === 'number' && (
                      <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
                        {item.sharePct.toFixed(1)}%
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
