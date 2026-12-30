'use client';

import React from 'react';
import {
  Search,
  SlidersHorizontal,
  Calendar,
  RotateCcw,
  X,
  ArrowUpDown,
} from 'lucide-react';
import type { ReleaseStatus, ReleaseType } from '@/lib/emk-types';
import { RELEASE_STATUS_META } from '@/lib/emk-types';

export type CatalogDatePreset =
  | 'all'
  | 'last_30_days'
  | 'last_90_days'
  | 'this_year'
  | 'upcoming'
  | 'custom';

export type CatalogSortOption =
  | 'date_desc'
  | 'date_asc'
  | 'title_asc'
  | 'status';

export interface CatalogFilterState {
  query: string;
  genre: string;
  status: 'all' | ReleaseStatus;
  releaseType: 'all' | ReleaseType;
  datePreset: CatalogDatePreset;
  dateFrom: string;
  dateTo: string;
  sortBy: CatalogSortOption;
}

export const INITIAL_CATALOG_FILTERS: CatalogFilterState = {
  query: '',
  genre: 'all',
  status: 'all',
  releaseType: 'all',
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  sortBy: 'date_desc',
};

const DATE_PRESET_OPTIONS: { value: CatalogDatePreset; label: string }[] = [
  { value: 'all', label: 'Todas as datas' },
  { value: 'last_30_days', label: 'Últimos 30 dias' },
  { value: 'last_90_days', label: 'Últimos 90 dias' },
  { value: 'this_year', label: 'Este ano' },
  { value: 'upcoming', label: 'Agendados (futuros)' },
  { value: 'custom', label: 'Intervalo personalizado' },
];

const STATUS_TABS: { value: 'all' | ReleaseStatus; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'draft', label: RELEASE_STATUS_META.draft.label },
  { value: 'validating', label: RELEASE_STATUS_META.validating.label },
  { value: 'ready', label: RELEASE_STATUS_META.ready.label },
  { value: 'delivered_sandbox', label: RELEASE_STATUS_META.delivered_sandbox.label },
  { value: 'takedown_requested', label: RELEASE_STATUS_META.takedown_requested.label },
  { value: 'taken_down', label: RELEASE_STATUS_META.taken_down.label },
];

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function resolveDateBounds(
  preset: CatalogDatePreset,
  customFrom: string,
  customTo: string
): { from: string; to: string } {
  const today = new Date();
  const todayIso = toIsoDate(today);

  if (preset === 'all') {
    return { from: '', to: '' };
  }
  if (preset === 'last_30_days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 30);
    return { from: toIsoDate(start), to: todayIso };
  }
  if (preset === 'last_90_days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 90);
    return { from: toIsoDate(start), to: todayIso };
  }
  if (preset === 'this_year') {
    return {
      from: `${today.getFullYear()}-01-01`,
      to: `${today.getFullYear()}-12-31`,
    };
  }
  if (preset === 'upcoming') {
    return { from: todayIso, to: '' };
  }
  return { from: customFrom, to: customTo };
}

export function countActiveCatalogFilters(filters: CatalogFilterState): number {
  let count = 0;
  if (filters.query.trim()) count += 1;
  if (filters.genre !== 'all') count += 1;
  if (filters.status !== 'all') count += 1;
  if (filters.releaseType !== 'all') count += 1;
  if (filters.datePreset !== 'all' || filters.dateFrom || filters.dateTo) {
    count += 1;
  }
  return count;
}

interface CatalogFilterBarProps {
  filters: CatalogFilterState;
  onChange: (next: CatalogFilterState) => void;
  onReset: () => void;
  availableGenres: { genre: string; count: number }[];
  statusCounts: Record<string, number>;
  totalCount: number;
  filteredCount: number;
}

export function CatalogFilterBar({
  filters,
  onChange,
  onReset,
  availableGenres,
  statusCounts,
  totalCount,
  filteredCount,
}: CatalogFilterBarProps) {
  const activeFilterCount = countActiveCatalogFilters(filters);

  const handleDatePresetChange = (preset: CatalogDatePreset) => {
    if (preset === 'custom') {
      onChange({ ...filters, datePreset: 'custom' });
      return;
    }
    const bounds = resolveDateBounds(preset, '', '');
    onChange({
      ...filters,
      datePreset: preset,
      dateFrom: bounds.from,
      dateTo: bounds.to,
    });
  };

  return (
    <section
      aria-label="Filtros avançados do catálogo musical"
      className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4"
    >
      {/* Row 1: Primary Search + Genre + Format + Sort */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 relative">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => onChange({ ...filters, query: e.target.value })}
            placeholder="Pesquisar título, artista, UPC, ISRC ou faixa..."
            aria-label="Pesquisar no catálogo musical"
            className="w-full pl-10 pr-9 py-2 text-xs sm:text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70 transition-colors"
          />
          {filters.query && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, query: '' })}
              aria-label="Limpar pesquisa textual"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="md:col-span-3">
          <select
            value={filters.genre}
            onChange={(e) => onChange({ ...filters, genre: e.target.value })}
            aria-label="Filtrar por género musical"
            className="w-full px-3 py-2 text-xs sm:text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70 transition-colors"
          >
            <option value="all">Todos os géneros</option>
            {availableGenres.map(({ genre, count }) => (
              <option key={genre} value={genre}>
                {count > 0 ? `${genre} (${count})` : genre}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={filters.releaseType}
            onChange={(e) =>
              onChange({
                ...filters,
                releaseType: e.target.value as 'all' | ReleaseType,
              })
            }
            aria-label="Filtrar por formato"
            className="w-full px-3 py-2 text-xs sm:text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70 transition-colors"
          >
            <option value="all">Todos os formatos</option>
            <option value="single">Single</option>
            <option value="ep">EP</option>
            <option value="album">Álbum</option>
          </select>
        </div>

        <div className="md:col-span-2 relative">
          <ArrowUpDown
            aria-hidden="true"
            className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <select
            value={filters.sortBy}
            onChange={(e) =>
              onChange({
                ...filters,
                sortBy: e.target.value as CatalogSortOption,
              })
            }
            aria-label="Ordenar catálogo"
            className="w-full pl-8 pr-3 py-2 text-xs sm:text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70 transition-colors"
          >
            <option value="date_desc">Data: mais recente</option>
            <option value="date_asc">Data: mais antiga</option>
            <option value="title_asc">Título: A–Z</option>
            <option value="status">Estado de distribuição</option>
          </select>
        </div>
      </div>

      {/* Row 2: Segmented Distribution Status Filter */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Estado de distribuição</span>
        </div>
        <div
          role="group"
          aria-label="Filtrar por estado de distribuição"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-950 border border-zinc-800 rounded-lg"
        >
          {STATUS_TABS.map((tab) => {
            const active = filters.status === tab.value;
            const count =
              tab.value === 'all'
                ? totalCount
                : statusCounts[tab.value] || 0;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => onChange({ ...filters, status: tab.value })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 font-mono text-[11px] opacity-75">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 3: Date Range & Preset Filters */}
      <div className="pt-3 border-t border-zinc-800/80 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4 space-y-1">
          <label className="text-[11px] text-zinc-400 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-amber-400" />
            <span>Período de lançamento</span>
          </label>
          <select
            value={filters.datePreset}
            onChange={(e) =>
              handleDatePresetChange(e.target.value as CatalogDatePreset)
            }
            aria-label="Selecionar período de data"
            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70 transition-colors"
          >
            {DATE_PRESET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 space-y-1">
          <label className="text-[11px] text-zinc-400 block">
            Data inicial
          </label>
          <input
            type="date"
            value={filters.dateFrom}
            onChange={(e) =>
              onChange({
                ...filters,
                datePreset: e.target.value || filters.dateTo ? 'custom' : 'all',
                dateFrom: e.target.value,
              })
            }
            aria-label="Data inicial de lançamento"
            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70 transition-colors"
          />
        </div>

        <div className="md:col-span-3 space-y-1">
          <label className="text-[11px] text-zinc-400 block">Data final</label>
          <input
            type="date"
            value={filters.dateTo}
            onChange={(e) =>
              onChange({
                ...filters,
                datePreset: filters.dateFrom || e.target.value ? 'custom' : 'all',
                dateTo: e.target.value,
              })
            }
            aria-label="Data final de lançamento"
            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70 transition-colors"
          />
        </div>

        <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-3 py-1.5">
          {activeFilterCount > 0 ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          ) : (
            <span className="text-[11px] text-zinc-500 whitespace-nowrap">
              Sem filtros ativos
            </span>
          )}
        </div>
      </div>

      {/* Results Metadata Line (Zero-pill clean inline typography) */}
      <div className="pt-2 border-t border-zinc-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <p className="tabular-nums">
          A mostrar{' '}
          <span className="font-mono font-semibold text-zinc-100">
            {filteredCount}
          </span>{' '}
          de{' '}
          <span className="font-mono font-semibold text-zinc-100">
            {totalCount}
          </span>{' '}
          lançamento(s) no catálogo
          {activeFilterCount > 0 && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="text-amber-400 font-medium">
                {activeFilterCount} filtro(s) ativo(s)
              </span>
            </>
          )}
        </p>

        {(filters.dateFrom || filters.dateTo) && (
          <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
            Intervalo: {filters.dateFrom || 'Início'} → {filters.dateTo || 'Sem limite'}
          </p>
        )}
      </div>
    </section>
  );
}
