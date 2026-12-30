'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Disc3,
  Search,
  ChevronDown,
  ChevronRight,
  ArrowUpRight,
  Music2,
  Globe,
  Percent,
  Calendar,
  TrendingUp,
  Wallet,
  Plus,
} from 'lucide-react';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  COVER_THEMES,
  RELEASE_STATUS_META,
  formatNumber,
  formatUsd,
} from '@/lib/emk-types';
import { DEFAULT_EXCHANGE_RATES, formatAoa } from '@/lib/payment-config';
import {
  computeArtistWorkEarnings,
  type WorkEarningsItem,
} from '@/lib/work-earnings';

type SortKey = 'earnings' | 'streams' | 'recent' | 'title';
type CurrencyView = 'both' | 'usd' | 'aoa';

interface ArtistWorksEarningsPanelProps {
  data: WorkspaceSnapshot;
  isAdmin?: boolean;
  onNavigate?: (tab: string) => void;
  compact?: boolean;
}

const RELEASE_TYPE_LABEL: Record<string, string> = {
  single: 'Single',
  ep: 'EP',
  album: 'Álbum',
};

export function ArtistWorksEarningsPanel({
  data,
  isAdmin = false,
  onNavigate,
  compact = false,
}: ArtistWorksEarningsPanelProps) {
  const [usdToAoaRate, setUsdToAoaRate] = useState<number>(
    DEFAULT_EXCHANGE_RATES.usdToAoa
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('earnings');
  const [currencyView, setCurrencyView] = useState<CurrencyView>('both');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAllCompact, setShowAllCompact] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/fx-rates');
        if (!res.ok) return;
        const json = (await res.json()) as { usdToAoa?: number };
        if (
          !cancelled &&
          typeof json.usdToAoa === 'number' &&
          Number.isFinite(json.usdToAoa) &&
          json.usdToAoa > 0
        ) {
          setUsdToAoaRate(json.usdToAoa);
        }
      } catch {
        // Fallback to DEFAULT_EXCHANGE_RATES.usdToAoa silently
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const summary = useMemo(
    () => computeArtistWorkEarnings(data, isAdmin, usdToAoaRate),
    [data, isAdmin, usdToAoaRate]
  );

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = summary.works.filter((w) => {
      if (!q) return true;
      const haystacks = [
        w.title,
        w.artistName,
        w.upc,
        w.genre,
        ...w.tracks.flatMap((t) => [t.title, t.isrc]),
      ];
      return haystacks.some((h) => h.toLowerCase().includes(q));
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'earnings') {
        if (b.artistNetUsd !== a.artistNetUsd) return b.artistNetUsd - a.artistNetUsd;
        if (b.streams !== a.streams) return b.streams - a.streams;
        return a.title.localeCompare(b.title, 'pt');
      }
      if (sortBy === 'streams') {
        if (b.streams !== a.streams) return b.streams - a.streams;
        return b.artistNetUsd - a.artistNetUsd;
      }
      if (sortBy === 'recent') {
        return (b.releaseDate || '').localeCompare(a.releaseDate || '');
      }
      return a.title.localeCompare(b.title, 'pt');
    });

    return sorted;
  }, [summary.works, searchQuery, sortBy]);

  const visibleWorks = useMemo(() => {
    if (!compact || showAllCompact) return filteredAndSorted;
    return filteredAndSorted.slice(0, 5);
  }, [compact, showAllCompact, filteredAndSorted]);

  const chartData = useMemo(() => {
    return [...summary.works]
      .filter((w) => w.grossUsd > 0 || w.artistNetUsd > 0)
      .sort((a, b) => b.artistNetUsd - a.artistNetUsd)
      .slice(0, 8)
      .map((w) => ({
        name: w.title.length > 18 ? `${w.title.slice(0, 17)}…` : w.title,
        fullTitle: w.title,
        artistNetUsd: w.artistNetUsd,
        grossUsd: w.grossUsd,
        streams: w.streams,
      }));
  }, [summary.works]);

  const formatMoneyPair = (usd: number, aoa: number) => {
    if (currencyView === 'usd') {
      return { primary: formatUsd(usd), secondary: null };
    }
    if (currencyView === 'aoa') {
      return { primary: formatAoa(aoa), secondary: null };
    }
    return { primary: formatUsd(usd), secondary: formatAoa(aoa) };
  };

  const totalNetDisplay = formatMoneyPair(
    summary.totalArtistNetUsd,
    summary.totalArtistNetAoa
  );
  const totalDeductionsUsd = Number(
    (summary.totalPlatformCommissionUsd + summary.totalCollaboratorsUsd).toFixed(2)
  );

  const toggleExpand = (releaseId: string) => {
    setExpandedId((prev) => (prev === releaseId ? null : releaseId));
  };

  return (
    <section className="rounded-xl bg-zinc-900/80 border border-zinc-800 overflow-hidden">
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-base font-semibold text-zinc-50">
              Ganhos por Obra
            </h3>
          </div>
          <p className="text-xs text-zinc-400">
            Rendimento líquido de cada lançamento após comissão da plataforma (
            <span className="font-mono tabular-nums text-zinc-300">
              {summary.commissionPct}%
            </span>
            {isAdmin ? ' · isenção Admin' : ''}) e divisões com colaboradores · Câmbio ref.{' '}
            <span className="font-mono tabular-nums text-zinc-300">
              1 USD = {formatNumber(Math.round(usdToAoaRate))} Kz
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Currency display toggle */}
          <div
            role="group"
            aria-label="Moeda de exibição"
            className="inline-flex items-center rounded-lg bg-zinc-950 border border-zinc-800 p-0.5 text-xs"
          >
            {(
              [
                { id: 'both', label: 'USD + Kz' },
                { id: 'usd', label: 'USD' },
                { id: 'aoa', label: 'Kwanzas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCurrencyView(opt.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  currencyView === opt.id
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {compact && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('royalties')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-400 border border-zinc-800 bg-zinc-950 rounded-lg hover:border-amber-500/50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Relatórios & Splits</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Flat KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800 border-b border-zinc-800 bg-zinc-950/40">
        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
            Ganho Líquido do Artista
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-400">
            {totalNetDisplay.primary}
          </p>
          <p className="text-xs text-zinc-400 font-mono tabular-nums">
            {totalNetDisplay.secondary
              ? `${totalNetDisplay.secondary} · `
              : ''}
            {summary.earningWorksCount}/{summary.totalWorks} obra(s) com receita
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
            Receita Bruta (Lojas DSP)
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-100">
            {formatUsd(summary.totalGrossUsd)}
          </p>
          <p className="text-xs text-zinc-400 font-mono tabular-nums">
            {formatNumber(summary.totalStreams)} streams reconciliados
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
            Deduções (Comissão + Splits)
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-100">
            {formatUsd(totalDeductionsUsd)}
          </p>
          <p className="text-xs text-zinc-400 font-mono tabular-nums">
            EMK {formatUsd(summary.totalPlatformCommissionUsd)} · Colabs{' '}
            {formatUsd(summary.totalCollaboratorsUsd)}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
            Obra Mais Rentável
          </p>
          {summary.topWork ? (
            <>
              <p
                className="text-base font-bold text-amber-400 truncate"
                title={summary.topWork.title}
              >
                {summary.topWork.title}
              </p>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">
                {formatUsd(summary.topWork.artistNetUsd)} ·{' '}
                {formatNumber(summary.topWork.streams)} streams
              </p>
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-zinc-500">—</p>
              <p className="text-xs text-zinc-500">
                Aguarda relatórios de lojas DSP
              </p>
            </>
          )}
        </div>
      </div>

      {/* Comparison Bar Chart across Works (when non-compact and revenue exists) */}
      {!compact && chartData.length > 0 && (
        <div className="p-5 sm:p-6 border-b border-zinc-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-zinc-200">
                Comparativo de Rendimento por Obra (Top {chartData.length})
              </h4>
              <p className="text-xs text-zinc-500">
                Receita bruta das lojas vs. ganho líquido final do artista em USD
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-zinc-600 inline-block" />
                Bruto DSP
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                Líquido Artista
              </span>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#27272a"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: '#3f3f46',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatUsd(Number(value)),
                    name === 'artistNetUsd'
                      ? 'Ganho Líquido Artista'
                      : 'Receita Bruta DSP',
                  ]}
                />
                <Bar
                  dataKey="grossUsd"
                  fill="#52525b"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="artistNetUsd"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Body: Empty State or Filter + Expandable Works Table */}
      {summary.works.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-zinc-950 border border-zinc-800 mx-auto flex items-center justify-center">
            <Disc3 className="w-5 h-5 text-amber-400" />
          </div>
          <p className="text-sm font-semibold text-zinc-200">
            Ainda não tens obras registadas no catálogo
          </p>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Cria o teu primeiro Single, EP ou Álbum no Estúdio para acompanhar streams, divisões de colaboradores e ganhos líquidos em USD e Kwanzas por cada música.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar Primeira Obra
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Search & Sort Toolbar */}
          <div className="px-5 py-3.5 border-b border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar obra, artista, UPC ou faixa..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-zinc-500 mr-1 hidden md:inline">
                Ordenar:
              </span>
              {(
                [
                  { id: 'earnings', label: 'Mais Rentável' },
                  { id: 'streams', label: 'Mais Streams' },
                  { id: 'recent', label: 'Mais Recente' },
                  { id: 'title', label: 'A–Z' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    sortBy === opt.id
                      ? 'bg-zinc-800 border-amber-500/60 text-amber-400'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Info strip when releases exist but no store reports imported yet */}
          {summary.totalGrossUsd === 0 && (
            <div className="px-5 py-3 bg-amber-950/15 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <p className="text-zinc-400">
                As tuas obras estão registadas com saldo inicial de{' '}
                <span className="font-mono text-zinc-200">$0.00</span>. Os ganhos aparecem automaticamente assim que relatórios das plataformas DSP forem reconciliados.
              </p>
              {onNavigate && compact && (
                <button
                  type="button"
                  onClick={() => onNavigate('royalties')}
                  className="text-amber-400 hover:text-amber-300 font-medium whitespace-nowrap cursor-pointer text-left sm:text-right"
                >
                  Importar Relatório DSP →
                </button>
              )}
            </div>
          )}

          {/* Table Header (Desktop) */}
          <div className="hidden md:grid md:grid-cols-12 gap-3 px-5 py-2.5 text-[11px] uppercase tracking-wider text-zinc-500 font-medium border-b border-zinc-800/80 bg-zinc-950/30">
            <div className="col-span-4">Obra / Lançamento</div>
            <div className="col-span-2 text-right">Streams / RPM</div>
            <div className="col-span-2 text-right">Bruto DSP</div>
            <div className="col-span-2 text-right">Comissão & Splits</div>
            <div className="col-span-2 text-right">Ganho Líquido</div>
          </div>

          {/* Rows */}
          {visibleWorks.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              Nenhuma obra corresponde à pesquisa &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {visibleWorks.map((work) => (
                <WorkEarningsRow
                  key={work.releaseId}
                  work={work}
                  expanded={expandedId === work.releaseId}
                  onToggle={() => toggleExpand(work.releaseId)}
                  currencyView={currencyView}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          )}

          {/* Compact footer toggle when > 5 works */}
          {compact && filteredAndSorted.length > 5 && (
            <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950/30 flex items-center justify-between text-xs">
              <span className="text-zinc-500 font-mono tabular-nums">
                A mostrar {visibleWorks.length} de {filteredAndSorted.length}{' '}
                obra(s)
              </span>
              <button
                type="button"
                onClick={() => setShowAllCompact((v) => !v)}
                className="font-medium text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                {showAllCompact
                  ? 'Mostrar resumo (Top 5)'
                  : `Ver todas as ${filteredAndSorted.length} obras`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

interface WorkEarningsRowProps {
  work: WorkEarningsItem;
  expanded: boolean;
  onToggle: () => void;
  currencyView: CurrencyView;
  onNavigate?: (tab: string) => void;
}

function WorkEarningsRow({
  work,
  expanded,
  onToggle,
  currencyView,
  onNavigate,
}: WorkEarningsRowProps) {
  const theme = COVER_THEMES[work.coverTheme] || COVER_THEMES.obsidian_gold;
  const statusMeta =
    RELEASE_STATUS_META[work.status] || RELEASE_STATUS_META.draft;
  const deductionsUsd = Number(
    (work.platformCommissionUsd + work.collaboratorsUsd).toFixed(2)
  );

  const primaryNet =
    currencyView === 'aoa'
      ? formatAoa(work.artistNetAoa)
      : formatUsd(work.artistNetUsd);
  const secondaryNet =
    currencyView === 'both' ? formatAoa(work.artistNetAoa) : null;

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full text-left px-5 py-3.5 hover:bg-zinc-800/35 transition-colors grid grid-cols-1 md:grid-cols-12 gap-3 items-center cursor-pointer"
      >
        {/* Work identity */}
        <div className="md:col-span-4 flex items-center gap-3 min-w-0">
          <span className="text-zinc-500 shrink-0">
            {expanded ? (
              <ChevronDown className="w-4 h-4 text-amber-400" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </span>
          <div
            className={`w-10 h-10 rounded-lg bg-gradient-to-br ${theme.gradient} border border-zinc-700/80 flex items-center justify-center shrink-0`}
          >
            <Disc3 className={`w-4 h-4 ${theme.accent}`} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-zinc-100 truncate">
              {work.title}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {work.artistName} ·{' '}
              {RELEASE_TYPE_LABEL[work.releaseType] || work.releaseType} ·{' '}
              {work.trackCount} faixa{work.trackCount === 1 ? '' : 's'}
            </p>
            <p className="text-[11px] text-zinc-500 truncate font-mono tabular-nums">
              <span className={statusMeta.tone}>
                {work.isArchived ? 'Obra removida' : statusMeta.label}
              </span>
              {' · '}
              <span>{work.releaseDate}</span>
            </p>
          </div>
        </div>

        {/* Mobile summary metrics row / Desktop columns */}
        <div className="md:col-span-2 flex md:block items-center justify-between md:text-right">
          <span className="text-[11px] text-zinc-500 md:hidden">Streams</span>
          <div>
            <p className="text-xs font-semibold font-mono tabular-nums text-zinc-200">
              {formatNumber(work.streams)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-zinc-500">
              {work.streams > 0
                ? `${formatUsd(work.rpmUsd)} / 1k`
                : 'Sem streams'}
            </p>
          </div>
        </div>

        <div className="md:col-span-2 flex md:block items-center justify-between md:text-right">
          <span className="text-[11px] text-zinc-500 md:hidden">Bruto DSP</span>
          <div>
            <p className="text-xs font-medium font-mono tabular-nums text-zinc-200">
              {formatUsd(work.grossUsd)}
            </p>
            <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {work.reportsCount} relatório{work.reportsCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="md:col-span-2 flex md:block items-center justify-between md:text-right">
          <span className="text-[11px] text-zinc-500 md:hidden">Deduções</span>
          <div>
            <p className="text-xs font-mono tabular-nums text-zinc-300">
              {deductionsUsd > 0 ? `−${formatUsd(deductionsUsd)}` : '$0.00'}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-zinc-500">
              EMK {work.commissionPct}% · Splits {work.collaboratorPct}%
            </p>
          </div>
        </div>

        <div className="md:col-span-2 flex md:block items-center justify-between md:text-right">
          <span className="text-[11px] text-zinc-500 md:hidden">
            Ganho Líquido
          </span>
          <div>
            <p
              className={`text-sm font-bold font-mono tabular-nums ${
                work.artistNetUsd > 0 ? 'text-emerald-400' : 'text-zinc-400'
              }`}
            >
              {primaryNet}
            </p>
            {secondaryNet && (
              <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                {secondaryNet}
              </p>
            )}
          </div>
        </div>
      </button>

      {/* Expandable Inline Breakdown Drawer */}
      {expanded && (
        <div className="px-5 py-5 bg-zinc-950/75 border-t border-zinc-800/80 space-y-5">
          {/* Transparent Financial Formula Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 border-b border-zinc-800/80 text-xs">
            <div>
              <p className="text-[11px] text-zinc-500">Receita Bruta</p>
              <p className="font-mono tabular-nums font-semibold text-zinc-100 mt-0.5">
                {formatUsd(work.grossUsd)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">
                Comissão EMK ({work.commissionPct}%)
              </p>
              <p className="font-mono tabular-nums font-semibold text-zinc-300 mt-0.5">
                −{formatUsd(work.platformCommissionUsd)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">
                Colaboradores ({work.collaboratorPct}%)
              </p>
              <p className="font-mono tabular-nums font-semibold text-zinc-300 mt-0.5">
                −{formatUsd(work.collaboratorsUsd)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">
                Sua Parte Líquida ({work.artistSharePct}%)
              </p>
              <p className="font-mono tabular-nums font-bold text-emerald-400 mt-0.5">
                {formatUsd(work.artistNetUsd)} · {formatAoa(work.artistNetAoa)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Column 1: DSP Breakdown */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span>Ganhos por Plataforma DSP</span>
              </div>
              {work.dspBreakdown.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Sem relatórios DSP reconciliados para esta obra.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {work.dspBreakdown.map((dsp) => (
                    <div key={dsp.dsp} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-zinc-200 font-medium truncate">
                          {dsp.dsp}
                        </span>
                        <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                          {formatUsd(dsp.artistNetUsd)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full"
                          style={{
                            width: `${Math.max(4, Math.min(100, dsp.sharePct))}%`,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500">
                        <span>
                          {formatNumber(dsp.streams)} streams · {dsp.sharePct}%
                        </span>
                        <span>Bruto {formatUsd(dsp.grossUsd)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Column 2: Territories & Periods */}
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  <span>Histórico por Período</span>
                </div>
                {work.periodBreakdown.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Ainda sem períodos mensais registados.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-800/70">
                    {work.periodBreakdown.slice(0, 5).map((p) => (
                      <div
                        key={p.periodMonth}
                        className="py-1.5 flex items-center justify-between text-xs font-mono tabular-nums"
                      >
                        <span className="text-zinc-300">{p.periodMonth}</span>
                        <span className="text-zinc-500">
                          {formatNumber(p.streams)} str.
                        </span>
                        <span className="text-emerald-400 font-medium">
                          {formatUsd(p.artistNetUsd)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {work.territoryBreakdown.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-zinc-800/70">
                  <p className="text-xs font-semibold text-zinc-200">
                    Territórios Principais
                  </p>
                  <div className="divide-y divide-zinc-800/70">
                    {work.territoryBreakdown.slice(0, 4).map((t) => (
                      <div
                        key={t.territory}
                        className="py-1.5 flex items-center justify-between text-xs gap-2"
                      >
                        <span className="text-zinc-300 truncate">
                          {t.territory}
                        </span>
                        <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                          {formatUsd(t.grossUsd)} ({t.sharePct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Column 3: Splits & Tracks */}
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <Percent className="w-3.5 h-3.5 text-amber-400" />
                  <span>Divisão de Royalties</span>
                </div>
                <div className="divide-y divide-zinc-800/70 text-xs">
                  <div className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-200 font-medium truncate">
                      {work.artistName} (Titular)
                    </span>
                    <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                      {work.artistSharePct}% · {formatUsd(work.artistNetUsd)}
                    </span>
                  </div>
                  {work.splitsBreakdown.map((s) => (
                    <div
                      key={s.id}
                      className="py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-zinc-400 truncate">
                        {s.collaboratorName} · {s.role}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-300 shrink-0">
                        {s.percentage}% · {formatUsd(s.amountUsd)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {work.tracks.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-zinc-800/70">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Music2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Faixas da Obra ({work.tracks.length}) · UPC {work.upc}
                    </span>
                  </div>
                  <div className="divide-y divide-zinc-800/70 text-xs">
                    {work.tracks.map((trk) => (
                      <div
                        key={trk.id}
                        className="py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="text-zinc-300 truncate">
                          {String(trk.trackNumber).padStart(2, '0')}. {trk.title}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                          {trk.isrc}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Actions Footer */}
          {onNavigate && (
            <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="px-3 py-1.5 text-xs font-medium text-zinc-300 border border-zinc-800 rounded-lg hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                Gerir no Estúdio
              </button>
              <button
                type="button"
                onClick={() => onNavigate('royalties')}
                className="px-3 py-1.5 text-xs font-medium text-amber-400 border border-zinc-800 rounded-lg hover:border-amber-500/50 transition-colors cursor-pointer"
              >
                Relatórios & Splits
              </button>
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                Levantar Ganhos
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
