'use client';

import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  Download,
  RotateCcw,
  SlidersHorizontal,
  DollarSign,
  Landmark,
  BarChart3,
  Layers,
} from 'lucide-react';
import type { AdminOverviewData } from '@/lib/emk-store';
import { EMK_PLANS, formatNumber, formatUsd } from '@/lib/emk-types';

interface AdminEarningsDashboardProps {
  adminData: AdminOverviewData;
}

type CurrencyMode = 'USD' | 'AOA';
type ScenarioKey = 'launch' | 'palop' | 'global' | 'zero' | 'custom';

interface EarningsAssumptions {
  artistProSubs: number;
  labelSubs: number;
  payPerReleaseMonthly: number;
  starterMonthlyStreams: number;
  starterCommissionPct: number;
  monthlyGrowthPct: number;
  monthlyOpsCostUsd: number;
  usdToAoaRate: number;
}

const PLAN_PRICE_ARTIST_PRO =
  EMK_PLANS.find((p) => p.code === 'artist_pro')?.priceUsd ?? 9.99;
const PLAN_PRICE_LABEL =
  EMK_PLANS.find((p) => p.code === 'label_global')?.priceUsd ?? 39.0;
const PLAN_PRICE_PPR =
  EMK_PLANS.find((p) => p.code === 'pay_per_release')?.priceUsd ?? 14.99;
const AVG_STREAM_RATE_USD = 0.004;

const SCENARIO_PRESETS: Record<
  Exclude<ScenarioKey, 'custom'>,
  { label: string; summary: string; values: EarningsAssumptions }
> = {
  launch: {
    label: 'Lançamento (Ano 1)',
    summary: 'Base inicial orgânica em Angola e diáspora com custos enxutos.',
    values: {
      artistProSubs: 40,
      labelSubs: 6,
      payPerReleaseMonthly: 18,
      starterMonthlyStreams: 750_000,
      starterCommissionPct: 15,
      monthlyGrowthPct: 7,
      monthlyOpsCostUsd: 180,
      usdToAoaRate: 915,
    },
  },
  palop: {
    label: 'Expansão PALOP (Ano 2)',
    summary: 'Consolidação em Angola, Cabo Verde, Moçambique, Portugal e Brasil.',
    values: {
      artistProSubs: 180,
      labelSubs: 24,
      payPerReleaseMonthly: 65,
      starterMonthlyStreams: 4_500_000,
      starterCommissionPct: 15,
      monthlyGrowthPct: 8,
      monthlyOpsCostUsd: 650,
      usdToAoaRate: 915,
    },
  },
  global: {
    label: 'Escala Global (Ano 3)',
    summary: 'Operação internacional multi-editora com catálogo de alto volume.',
    values: {
      artistProSubs: 600,
      labelSubs: 75,
      payPerReleaseMonthly: 180,
      starterMonthlyStreams: 18_000_000,
      starterCommissionPct: 15,
      monthlyGrowthPct: 9,
      monthlyOpsCostUsd: 2_200,
      usdToAoaRate: 915,
    },
  },
  zero: {
    label: 'Zerar (0)',
    summary: 'Todas as premissas zeradas para modelagem manual a partir do zero.',
    values: {
      artistProSubs: 0,
      labelSubs: 0,
      payPerReleaseMonthly: 0,
      starterMonthlyStreams: 0,
      starterCommissionPct: 15,
      monthlyGrowthPct: 0,
      monthlyOpsCostUsd: 0,
      usdToAoaRate: 915,
    },
  },
};

interface MonthProjection {
  monthIndex: number;
  label: string;
  artistProUsd: number;
  labelUsd: number;
  subscriptionsUsd: number;
  payPerReleaseUsd: number;
  commissionsUsd: number;
  grossRevenueUsd: number;
  opsCostUsd: number;
  netProfitUsd: number;
  cumulativeProfitUsd: number;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
  }>;
  currency: CurrencyMode;
  usdToAoaRate: number;
}

function formatMoney(
  usdValue: number,
  currency: CurrencyMode,
  usdToAoaRate: number,
  compact = false
): string {
  if (currency === 'AOA') {
    const aoa = usdValue * Math.max(1, usdToAoaRate);
    if (compact) {
      if (Math.abs(aoa) >= 1_000_000) {
        return `${(aoa / 1_000_000).toFixed(1)}M Kz`;
      }
      if (Math.abs(aoa) >= 1_000) {
        return `${(aoa / 1_000).toFixed(0)}k Kz`;
      }
    }
    return `${new Intl.NumberFormat('pt-PT', {
      maximumFractionDigits: 0,
    }).format(Math.round(aoa))} Kz`;
  }

  if (compact) {
    if (Math.abs(usdValue) >= 1_000_000) {
      return `$${(usdValue / 1_000_000).toFixed(1)}M`;
    }
    if (Math.abs(usdValue) >= 1_000) {
      return `$${(usdValue / 1_000).toFixed(1)}k`;
    }
    return `$${usdValue.toFixed(0)}`;
  }

  return formatUsd(usdValue);
}

function RevenueTooltip({
  active,
  label,
  payload,
  currency,
  usdToAoaRate,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-700 text-xs space-y-1.5 shadow-xl">
      <p className="font-semibold text-zinc-100 border-b border-zinc-800 pb-1">
        {label}
      </p>
      {payload.map((entry, idx) => (
        <div
          key={`${entry.name || idx}`}
          className="flex items-center justify-between gap-4"
        >
          <span className="text-zinc-400">{entry.name}</span>
          <span
            className="font-mono font-semibold tabular-nums"
            style={{ color: entry.color || '#f4f4f5' }}
          >
            {formatMoney(Number(entry.value || 0), currency, usdToAoaRate)}
          </span>
        </div>
      ))}
    </div>
  );
}

function downloadProjectionCsv(
  rows: MonthProjection[],
  scenarioLabel: string,
  usdToAoaRate: number
) {
  const headers = [
    'Mes',
    'Subscricoes Artist Pro (USD)',
    'Subscricoes Editora (USD)',
    'Pagamentos Avulsos (USD)',
    'Comissoes Streams EMK (USD)',
    'Receita Bruta (USD)',
    'Custos Operacionais (USD)',
    'Lucro Liquido (USD)',
    'Lucro Liquido Acumulado (USD)',
    'Lucro Liquido (AOA)',
  ];

  const lines = rows.map((r) =>
    [
      r.label,
      r.artistProUsd.toFixed(2),
      r.labelUsd.toFixed(2),
      r.payPerReleaseUsd.toFixed(2),
      r.commissionsUsd.toFixed(2),
      r.grossRevenueUsd.toFixed(2),
      r.opsCostUsd.toFixed(2),
      r.netProfitUsd.toFixed(2),
      r.cumulativeProfitUsd.toFixed(2),
      Math.round(r.netProfitUsd * usdToAoaRate),
    ].join(',')
  );

  const csv = `\uFEFF${headers.join(',')}\n${lines.join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = scenarioLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  anchor.href = url;
  anchor.download = `emk_projecao_ganhos_${safeName || 'cenario'}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminEarningsDashboard({
  adminData,
}: AdminEarningsDashboardProps) {
  const [scenario, setScenario] = useState<ScenarioKey>('launch');
  const [currency, setCurrency] = useState<CurrencyMode>('USD');
  const [assumptions, setAssumptions] = useState<EarningsAssumptions>(
    SCENARIO_PRESETS.launch.values
  );

  const applyPreset = (key: Exclude<ScenarioKey, 'custom'>) => {
    setScenario(key);
    setAssumptions(SCENARIO_PRESETS[key].values);
  };

  const updateField = <K extends keyof EarningsAssumptions>(
    field: K,
    rawValue: number
  ) => {
    const safeVal = Number.isFinite(rawValue) ? Math.max(0, rawValue) : 0;
    setScenario('custom');
    setAssumptions((prev) => ({ ...prev, [field]: safeVal }));
  };

  // -------------------------------------------------------------------------
  // 1. Live Real Financial Telemetry from Firestore (Never Simulated)
  // -------------------------------------------------------------------------
  const realCommissionsUsd = adminData.ledger
    .filter((e) => e.entryType === 'platform_commission')
    .reduce((sum, e) => sum + e.amountUsd, 0);

  const realRoyaltyGmvUsd = adminData.ledger
    .filter((e) => e.entryType === 'royalty_credit')
    .reduce((sum, e) => sum + e.amountUsd, 0);

  const realTransactionsUsd = adminData.transactions
    .filter((t) => t.transactionType !== 'refund' && t.status !== 'refunded')
    .reduce((sum, t) => sum + t.amountUsd, 0);

  const realActiveMrrUsd = adminData.subscriptions
    .filter((s) => s.status !== 'cancelled' && s.billingCycle === 'monthly')
    .reduce((sum, s) => sum + s.priceUsd, 0);

  const realPayoutsPaidUsd = adminData.payouts
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amountUsd, 0);

  const realPayoutsPendingUsd = adminData.payouts
    .filter(
      (p) =>
        p.status === 'requested' ||
        p.status === 'under_review' ||
        p.status === 'approved'
    )
    .reduce((sum, p) => sum + p.amountUsd, 0);

  const realTotalStreams = adminData.storeReports.reduce(
    (sum, r) => sum + r.streamsCount,
    0
  );

  // -------------------------------------------------------------------------
  // 2. 12-Month Idealized Earnings Projection Engine
  // -------------------------------------------------------------------------
  const projections: MonthProjection[] = [];
  let runningProfit = 0;
  const growthFactorBase = 1 + assumptions.monthlyGrowthPct / 100;

  for (let m = 1; m <= 12; m++) {
    const multiplier = Math.pow(growthFactorBase, m - 1);
    const artistProUsd = Number(
      (assumptions.artistProSubs * multiplier * PLAN_PRICE_ARTIST_PRO).toFixed(2)
    );
    const labelUsd = Number(
      (assumptions.labelSubs * multiplier * PLAN_PRICE_LABEL).toFixed(2)
    );
    const subscriptionsUsd = Number((artistProUsd + labelUsd).toFixed(2));
    const payPerReleaseUsd = Number(
      (assumptions.payPerReleaseMonthly * multiplier * PLAN_PRICE_PPR).toFixed(2)
    );
    const grossStarterRoyalties =
      assumptions.starterMonthlyStreams * multiplier * AVG_STREAM_RATE_USD;
    const commissionsUsd = Number(
      (
        (grossStarterRoyalties * Math.min(50, assumptions.starterCommissionPct)) /
        100
      ).toFixed(2)
    );

    const grossRevenueUsd = Number(
      (subscriptionsUsd + payPerReleaseUsd + commissionsUsd).toFixed(2)
    );
    // Operational costs scale gently (20% variable scaling with volume growth)
    const opsCostUsd = Number(
      (assumptions.monthlyOpsCostUsd * (1 + (multiplier - 1) * 0.25)).toFixed(2)
    );
    const netProfitUsd = Number((grossRevenueUsd - opsCostUsd).toFixed(2));
    runningProfit = Number((runningProfit + netProfitUsd).toFixed(2));

    projections.push({
      monthIndex: m,
      label: `Mês ${String(m).padStart(2, '0')}`,
      artistProUsd,
      labelUsd,
      subscriptionsUsd,
      payPerReleaseUsd,
      commissionsUsd,
      grossRevenueUsd,
      opsCostUsd,
      netProfitUsd,
      cumulativeProfitUsd: runningProfit,
    });
  }

  const month1 = projections[0];
  const month12 = projections[11];

  const annualArtistProUsd = projections.reduce((s, r) => s + r.artistProUsd, 0);
  const annualLabelUsd = projections.reduce((s, r) => s + r.labelUsd, 0);
  const annualPprUsd = projections.reduce((s, r) => s + r.payPerReleaseUsd, 0);
  const annualCommissionsUsd = projections.reduce(
    (s, r) => s + r.commissionsUsd,
    0
  );
  const annualGrossUsd = projections.reduce((s, r) => s + r.grossRevenueUsd, 0);
  const annualOpsUsd = projections.reduce((s, r) => s + r.opsCostUsd, 0);
  const annualNetUsd = projections.reduce((s, r) => s + r.netProfitUsd, 0);
  const annualMarginPct =
    annualGrossUsd > 0 ? (annualNetUsd / annualGrossUsd) * 100 : 0;

  const breakEvenMonth = projections.find((p) => p.netProfitUsd > 0);
  const activeScenarioLabel =
    scenario === 'custom'
      ? 'Cenário Personalizado'
      : SCENARIO_PRESETS[scenario].label;

  const revenueMixData = [
    {
      name: 'Artist Pro ($9,99)',
      usd: Number(annualArtistProUsd.toFixed(2)),
      sharePct:
        annualGrossUsd > 0 ? (annualArtistProUsd / annualGrossUsd) * 100 : 0,
      color: '#f59e0b',
    },
    {
      name: 'Editora Global ($39)',
      usd: Number(annualLabelUsd.toFixed(2)),
      sharePct: annualGrossUsd > 0 ? (annualLabelUsd / annualGrossUsd) * 100 : 0,
      color: '#38bdf8',
    },
    {
      name: 'Por Lançamento ($14,99)',
      usd: Number(annualPprUsd.toFixed(2)),
      sharePct: annualGrossUsd > 0 ? (annualPprUsd / annualGrossUsd) * 100 : 0,
      color: '#a78bfa',
    },
    {
      name: `Comissão Streams (${assumptions.starterCommissionPct}%)`,
      usd: Number(annualCommissionsUsd.toFixed(2)),
      sharePct:
        annualGrossUsd > 0 ? (annualCommissionsUsd / annualGrossUsd) * 100 : 0,
      color: '#10b981',
    },
  ];

  const fmt = (val: number, compact = false) =>
    formatMoney(val, currency, assumptions.usdToAoaRate, compact);

  return (
    <div className="space-y-6">
      {/* 1. Live Real Platform Revenue Strip (Firestore Ground Truth) */}
      <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Receita Real Registada na Plataforma (Dados Reais Firestore)
            </h3>
          </div>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {formatNumber(realTotalStreams)} streams auditados ·{' '}
            {adminData.subscriptions.length} subscrição(ões)
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Comissões EMK (Ledger)</p>
            <p className="text-xl font-bold font-mono text-amber-400 tabular-nums">
              {fmt(realCommissionsUsd)}
            </p>
            <p className="text-[11px] text-zinc-500">
              Retenção real sobre relatórios DSP
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Subscrições & Taxas</p>
            <p className="text-xl font-bold font-mono text-zinc-100 tabular-nums">
              {fmt(realTransactionsUsd)}
            </p>
            <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
              MRR ativo: {fmt(realActiveMrrUsd)}/mês
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">GMV Royalties Processados</p>
            <p className="text-xl font-bold font-mono text-emerald-400 tabular-nums">
              {fmt(realRoyaltyGmvUsd)}
            </p>
            <p className="text-[11px] text-zinc-500">
              Volume bruto creditado a artistas
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-zinc-400">Levantamentos (Pago / Aberto)</p>
            <p className="text-xl font-bold font-mono text-zinc-100 tabular-nums">
              {fmt(realPayoutsPaidUsd)}
            </p>
            <p className="text-[11px] text-amber-400/90 font-mono tabular-nums">
              Em aberto: {fmt(realPayoutsPendingUsd)}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Scenario Toolbar + Currency Toggle + CSV Export */}
      <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-zinc-50 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-400" />
              Idealização & Projeção de Ganhos EMK Business (12 Meses)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {scenario === 'custom'
                ? 'Projeção personalizada com base nos drivers financeiros ajustados manualmente abaixo.'
                : SCENARIO_PRESETS[scenario].summary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Currency Segmented Toggle */}
            <div className="inline-flex items-center p-0.5 bg-zinc-950 border border-zinc-800 rounded-lg">
              <button
                type="button"
                onClick={() => setCurrency('USD')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currency === 'USD'
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                USD ($)
              </button>
              <button
                type="button"
                onClick={() => setCurrency('AOA')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currency === 'AOA'
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                AOA (Kz)
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                downloadProjectionCsv(
                  projections,
                  activeScenarioLabel,
                  assumptions.usdToAoaRate
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              Exportar Projeção CSV
            </button>
          </div>
        </div>

        {/* Scenario Presets */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-800">
          {(
            ['launch', 'palop', 'global', 'zero'] as Array<
              Exclude<ScenarioKey, 'custom'>
            >
          ).map((key) => {
            const active = scenario === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                }`}
              >
                {key === 'zero' && <RotateCcw className="w-3 h-3" />}
                {SCENARIO_PRESETS[key].label}
              </button>
            );
          })}
          {scenario === 'custom' && (
            <span className="text-xs text-amber-400 font-medium pl-1">
              · Cenário personalizado ativo
            </span>
          )}
        </div>
      </div>

      {/* 3. Executive Projection KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1">
          <p className="text-xs text-zinc-400">Receita Mensal (Mês 1 → Mês 12)</p>
          <p className="text-2xl font-bold font-mono text-zinc-50 tabular-nums">
            {fmt(month12.grossRevenueUsd)}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums">
            Início Mês 1: {fmt(month1.grossRevenueUsd)}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1">
          <p className="text-xs text-zinc-400">Lucro Líquido Mensal (Mês 12)</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums ${
              month12.netProfitUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {fmt(month12.netProfitUsd)}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums">
            Custos Mês 12: {fmt(month12.opsCostUsd)}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1">
          <p className="text-xs text-zinc-400">Faturação Anual Acumulada</p>
          <p className="text-2xl font-bold font-mono text-amber-400 tabular-nums">
            {fmt(annualGrossUsd)}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums">
            Run-rate ARR Mês 12: {fmt(month12.grossRevenueUsd * 12)}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1">
          <p className="text-xs text-zinc-400">Lucro Líquido Anual (12 Meses)</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums ${
              annualNetUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {fmt(annualNetUsd)}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums">
            Margem {annualMarginPct.toFixed(1)}% ·{' '}
            {breakEvenMonth
              ? `Lucro desde ${breakEvenMonth.label}`
              : 'Sem ponto de equilíbrio'}
          </p>
        </div>
      </div>

      {/* 4. Visual Charts Grid (8 cols Growth Curve + 4 cols Revenue Mix) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Curva de Crescimento de Ganhos vs. Lucro Líquido (12 Meses)
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
              <span className="text-amber-400">Subscrições</span>
              <span aria-hidden="true">·</span>
              <span className="text-violet-400">Avulsos</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400">Comissões & Lucro</span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={projections}
                margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="emkSubsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="emkPprGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a78bfa" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#a78bfa" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="emkCommGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                  tickFormatter={(v) => fmt(Number(v), true)}
                />
                <Tooltip
                  content={
                    <RevenueTooltip
                      currency={currency}
                      usdToAoaRate={assumptions.usdToAoaRate}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="subscriptionsUsd"
                  name="Subscrições (Pro + Editora)"
                  stackId="rev"
                  stroke="#f59e0b"
                  strokeWidth={1.8}
                  fill="url(#emkSubsGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="payPerReleaseUsd"
                  name="Por Lançamento ($14,99)"
                  stackId="rev"
                  stroke="#a78bfa"
                  strokeWidth={1.6}
                  fill="url(#emkPprGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="commissionsUsd"
                  name="Comissões Streams EMK"
                  stackId="rev"
                  stroke="#38bdf8"
                  strokeWidth={1.6}
                  fill="url(#emkCommGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="netProfitUsd"
                  name="Lucro Líquido Mensal"
                  stroke="#10b981"
                  strokeWidth={2.4}
                  dot={{ r: 3, fill: '#10b981', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue Composition Breakdown */}
        <div className="lg:col-span-4 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Fontes de Receita (Anual)
            </h3>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={revenueMixData}
                layout="vertical"
                margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  hide
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={132}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#d4d4d8', fontSize: 11 }}
                />
                <Tooltip
                  content={
                    <RevenueTooltip
                      currency={currency}
                      usdToAoaRate={assumptions.usdToAoaRate}
                    />
                  }
                />
                <Bar dataKey="usd" name="Receita Anual" radius={[0, 4, 4, 0]}>
                  {revenueMixData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="divide-y divide-zinc-800/80 border-t border-zinc-800 pt-2 text-xs">
            {revenueMixData.map((item) => (
              <div
                key={item.name}
                className="py-2 flex items-center justify-between gap-2"
              >
                <span className="text-zinc-300 truncate">{item.name}</span>
                <span className="font-mono text-zinc-100 tabular-nums whitespace-nowrap">
                  {fmt(item.usd)}{' '}
                  <span className="text-zinc-500">
                    ({item.sharePct.toFixed(0)}%)
                  </span>
                </span>
              </div>
            ))}
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-zinc-400">Custos Operacionais (12m)</span>
              <span className="font-mono text-rose-400 tabular-nums whitespace-nowrap">
                -{fmt(annualOpsUsd)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Interactive Business Drivers Modeler */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Premissas de Monetização EMK Business (Ajuste em Tempo Real)
            </h3>
          </div>
          <span className="text-xs text-zinc-400">
            Altera qualquer número para simular metas reais de crescimento
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Assinantes Artist Pro</span>
              <span className="font-mono text-amber-400">$9,99/mês</span>
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={assumptions.artistProSubs}
              onChange={(e) =>
                updateField('artistProSubs', Number(e.target.value))
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Editoras & Gravadoras</span>
              <span className="font-mono text-sky-400">$39,00/mês</span>
            </label>
            <input
              type="number"
              min={0}
              max={50000}
              value={assumptions.labelSubs}
              onChange={(e) => updateField('labelSubs', Number(e.target.value))}
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Lançamentos Avulsos / mês</span>
              <span className="font-mono text-violet-400">$14,99/un</span>
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={assumptions.payPerReleaseMonthly}
              onChange={(e) =>
                updateField('payPerReleaseMonthly', Number(e.target.value))
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Streams/mês (Plano Starter)</span>
              <span className="font-mono text-emerald-400">$0,004/str</span>
            </label>
            <input
              type="number"
              min={0}
              step={50000}
              value={assumptions.starterMonthlyStreams}
              onChange={(e) =>
                updateField('starterMonthlyStreams', Number(e.target.value))
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Comissão EMK Starter (%)</span>
              <span className="font-mono text-zinc-400 tabular-nums">
                {assumptions.starterCommissionPct}%
              </span>
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={1}
              value={assumptions.starterCommissionPct}
              onChange={(e) =>
                updateField(
                  'starterCommissionPct',
                  Math.min(50, Number(e.target.value))
                )
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Crescimento Mensal (%)</span>
              <span className="font-mono text-emerald-400 tabular-nums">
                +{assumptions.monthlyGrowthPct}%/mês
              </span>
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={assumptions.monthlyGrowthPct}
              onChange={(e) =>
                updateField(
                  'monthlyGrowthPct',
                  Math.min(50, Number(e.target.value))
                )
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Custos Operacionais (USD/mês)</span>
              <span className="font-mono text-rose-400">Agregador/Infra</span>
            </label>
            <input
              type="number"
              min={0}
              step={25}
              value={assumptions.monthlyOpsCostUsd}
              onChange={(e) =>
                updateField('monthlyOpsCostUsd', Number(e.target.value))
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-300 flex items-center justify-between">
              <span>Câmbio USD → Kwanza</span>
              <span className="font-mono text-zinc-400 tabular-nums">
                1$ = {assumptions.usdToAoaRate} Kz
              </span>
            </label>
            <input
              type="number"
              min={1}
              step={5}
              value={assumptions.usdToAoaRate}
              onChange={(e) =>
                updateField('usdToAoaRate', Math.max(1, Number(e.target.value)))
              }
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
            />
          </div>
        </div>
      </div>

      {/* 6. 12-Month Detailed Cashflow Table */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Mapa Mensal de Fluxo de Caixa Projetado ({currency})
            </h3>
          </div>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {activeScenarioLabel} · Margem anual {annualMarginPct.toFixed(1)}%
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="py-2.5 pr-4 font-medium">Período</th>
                <th className="py-2.5 pr-4 text-right font-medium">Subscrições</th>
                <th className="py-2.5 pr-4 text-right font-medium">Avulsos</th>
                <th className="py-2.5 pr-4 text-right font-medium">Comissões</th>
                <th className="py-2.5 pr-4 text-right font-medium">Bruto</th>
                <th className="py-2.5 pr-4 text-right font-medium">Custos</th>
                <th className="py-2.5 pr-4 text-right font-medium">Lucro Líquido</th>
                <th className="py-2.5 text-right font-medium">Acumulado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {projections.map((row) => (
                <tr key={row.label} className="hover:bg-zinc-800/30">
                  <td className="py-2.5 pr-4 font-medium text-zinc-200 whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                    {fmt(row.subscriptionsUsd)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                    {fmt(row.payPerReleaseUsd)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                    {fmt(row.commissionsUsd)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono font-semibold text-zinc-100 tabular-nums whitespace-nowrap">
                    {fmt(row.grossRevenueUsd)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-rose-400/90 tabular-nums whitespace-nowrap">
                    -{fmt(row.opsCostUsd)}
                  </td>
                  <td
                    className={`py-2.5 pr-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                      row.netProfitUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {fmt(row.netProfitUsd)}
                  </td>
                  <td className="py-2.5 text-right font-mono text-amber-400 tabular-nums whitespace-nowrap">
                    {fmt(row.cumulativeProfitUsd)}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-zinc-700 bg-zinc-950/60 font-semibold">
                <td className="py-3 pr-4 text-zinc-100">Total 12 Meses</td>
                <td className="py-3 pr-4 text-right font-mono text-zinc-200 tabular-nums whitespace-nowrap">
                  {fmt(annualArtistProUsd + annualLabelUsd)}
                </td>
                <td className="py-3 pr-4 text-right font-mono text-zinc-200 tabular-nums whitespace-nowrap">
                  {fmt(annualPprUsd)}
                </td>
                <td className="py-3 pr-4 text-right font-mono text-zinc-200 tabular-nums whitespace-nowrap">
                  {fmt(annualCommissionsUsd)}
                </td>
                <td className="py-3 pr-4 text-right font-mono text-amber-400 tabular-nums whitespace-nowrap">
                  {fmt(annualGrossUsd)}
                </td>
                <td className="py-3 pr-4 text-right font-mono text-rose-400 tabular-nums whitespace-nowrap">
                  -{fmt(annualOpsUsd)}
                </td>
                <td
                  className={`py-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap ${
                    annualNetUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {fmt(annualNetUsd)}
                </td>
                <td className="py-3 text-right font-mono text-amber-400 tabular-nums whitespace-nowrap">
                  {fmt(month12.cumulativeProfitUsd)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
