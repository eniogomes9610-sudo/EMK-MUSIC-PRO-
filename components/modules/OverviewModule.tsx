'use client';

import React, { useMemo, useState } from 'react';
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
  Globe,
  Wallet,
  Scale,
  Plus,
  ArrowUpRight,
  Lock,
  Trash2,
  CheckCircle2,
  Circle,
  ShieldCheck,
  Database,
  Headphones,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ProfileDoc } from '@/lib/emk-types';
import { deleteReleaseCascade, type WorkspaceSnapshot } from '@/lib/emk-store';
import {
  computeLedgerSummary,
  COVER_THEMES,
  formatNumber,
  formatUsd,
} from '@/lib/emk-types';
import { computeArtistWorkEarnings } from '@/lib/work-earnings';
import { ArtistWorksEarningsPanel } from './ArtistWorksEarningsPanel';

interface OverviewModuleProps {
  user: User;
  profile: ProfileDoc | null;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  seeding: boolean;
  onSeedSandbox: () => Promise<void>;
  onNavigate: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

const RELEASE_STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Rascunho', tone: 'text-zinc-400' },
  validating: { label: 'Em validação', tone: 'text-amber-400' },
  ready: { label: 'Pronto a enviar', tone: 'text-sky-400' },
  delivered_sandbox: { label: 'Entregue (Sandbox)', tone: 'text-emerald-400' },
  takedown_requested: { label: 'Retirada pedida', tone: 'text-amber-400' },
  taken_down: { label: 'Retirado', tone: 'text-rose-400' },
};

export function OverviewModule({
  user,
  profile,
  isAdmin = false,
  data,
  onNavigate,
  onRefresh,
}: OverviewModuleProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const ledgerSummary = useMemo(
    () => computeLedgerSummary(data.ledger),
    [data.ledger]
  );

  const totalStreams = useMemo(
    () => data.storeReports.reduce((acc, r) => acc + r.streamsCount, 0),
    [data.storeReports]
  );

  const workEarnings = useMemo(
    () => computeArtistWorkEarnings(data, isAdmin),
    [data, isAdmin]
  );

  const dspChartData = useMemo(() => {
    const map = new Map<string, { dsp: string; revenue: number; streams: number }>();
    for (const r of data.storeReports) {
      const existing = map.get(r.dsp) || { dsp: r.dsp, revenue: 0, streams: 0 };
      existing.revenue = Number((existing.revenue + r.grossAmountUsd).toFixed(2));
      existing.streams += r.streamsCount;
      map.set(r.dsp, existing);
    }
    return Array.from(map.values());
  }, [data.storeReports]);

  const isEmpty = data.releases.length === 0 && data.artists.length === 0;

  const readinessSteps = useMemo(
    () => [
      {
        id: 'artist',
        label: 'Artista / Editora',
        done: data.artists.length > 0,
        tab: 'accounts',
        action: 'Registar',
      },
      {
        id: 'release',
        label: 'Lançamento & Master',
        done: data.releases.length > 0 && data.tracks.length > 0,
        tab: 'studio',
        action: 'Criar',
      },
      {
        id: 'rights',
        label: 'Créditos & Divisões',
        done: data.contributors.length > 0 || data.splits.length > 0,
        tab: 'royalties',
        action: 'Configurar',
      },
      {
        id: 'delivery',
        label: 'Entrega DSP (Sandbox)',
        done: data.deliveries.length > 0,
        tab: 'distribution',
        action: 'Enviar',
      },
      {
        id: 'kyc',
        label: 'Verificação KYC',
        done:
          profile?.verificationStatus === 'pending' ||
          profile?.verificationStatus === 'verified',
        tab: 'accounts',
        action: 'Submeter',
      },
    ],
    [
      data.artists.length,
      data.releases.length,
      data.tracks.length,
      data.contributors.length,
      data.splits.length,
      data.deliveries.length,
      profile?.verificationStatus,
    ]
  );

  const completedReadinessCount = readinessSteps.filter((s) => s.done).length;

  return (
    <div className="space-y-8">
      {isAdmin && (
        <div className="px-5 py-3.5 rounded-xl bg-emerald-950/30 border border-emerald-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              <strong className="text-emerald-300">Conta Administrador EMK:</strong>{' '}
              Distribuição musical gratuita e ilimitada ($0 · 0% comissão · 100% royalties).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('distribution')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            Distribuir Gratuitamente
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Empty State Onboarding */}
      {isEmpty && (
        <div className="p-8 rounded-xl emk-glass flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-cyan-400">
              Ambiente de Construção Tecnológica ($0)
            </p>
            <h2 className="text-xl font-bold text-zinc-50">
              Bem-vindo à EMK MUSIC PRO, {profile?.displayName || 'Artista'}
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Todos os contadores começam em zero. Cria o teu primeiro artista e lançamento real no Estúdio ou gere qualquer registo pelo Gestor CRUD.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="emk-cta-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Criar Primeiro Lançamento
            </button>
            <button
              type="button"
              onClick={() => onNavigate('crud')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-cyan-300 border border-cyan-500/30 bg-cyan-500/10 rounded-lg hover:bg-cyan-500/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Database className="w-4 h-4" />
              Abrir Gestor CRUD
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip — Tabular Numerals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl emk-glass space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Saldo Disponível (Ledger)</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-400">
            {formatUsd(ledgerSummary.availableBalance)}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums">
            Bruto: {formatUsd(ledgerSummary.grossCredits)} · {data.ledger.length} mov.
          </p>
        </div>

        <div className="p-5 rounded-xl emk-glass space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Catálogo & Faixas</span>
            <Disc3 className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-zinc-50">
            {data.releases.length}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums">
            {data.tracks.length} faixas · {data.artists.length} artista(s)
          </p>
        </div>

        <div className="p-5 rounded-xl emk-glass space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Entregas DSP (Sandbox)</span>
            <Globe className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-zinc-50">
            {data.deliveries.length}
          </p>
          <p className="text-xs text-zinc-500">
            {data.deliveries.filter((d) => d.status === 'delivered_sandbox').length} entregues · modo teste
          </p>
        </div>

        <div className="p-5 rounded-xl emk-glass space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Streams Reconciliados</span>
            <Scale className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-cyan-300">
            {formatNumber(totalStreams)}
          </p>
          <p className="text-xs text-zinc-500">
            {data.storeReports.length} relatório(s) · {data.splits.length} divisão(ões)
          </p>
        </div>
      </div>

      {/* Quick Command Center Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('crud')}
          className="p-4 rounded-xl emk-glass hover:border-cyan-400/50 transition-colors text-left flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Database className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-100 truncate">Gestor CRUD Completo</p>
              <p className="text-[11px] text-zinc-400 truncate">Criar, editar e excluir 9 tabelas</p>
            </div>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('released')}
          className="p-4 rounded-xl emk-glass hover:border-cyan-400/50 transition-colors text-left flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Headphones className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-100 truncate">Músicas Lançadas</p>
              <p className="text-[11px] text-zinc-400 truncate">Player real e mapa de países</p>
            </div>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="p-4 rounded-xl emk-glass hover:border-cyan-400/50 transition-colors text-left flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Disc3 className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-100 truncate">Estúdio de Artista</p>
              <p className="text-[11px] text-zinc-400 truncate">Upload WAV/FLAC/MP3 e ISRC</p>
            </div>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('distribution')}
          className="p-4 rounded-xl emk-glass hover:border-cyan-400/50 transition-colors text-left flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Globe className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-100 truncate">Motor de Distribuição</p>
              <p className="text-[11px] text-zinc-400 truncate">Validar checklist e enviar DSPs</p>
            </div>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </button>
      </div>

      {/* Per-Work Artist Earnings Breakdown */}
      <ArtistWorksEarningsPanel
        data={data}
        isAdmin={isAdmin}
        onNavigate={onNavigate}
        compact
      />

      {/* Operational Launch Readiness Checklist (Real Workspace State) */}
      <div className="p-5 rounded-xl emk-glass space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Prontidão Operacional da Conta EMK
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Etapas técnicas reais para preparar o catálogo antes da ativação comercial.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-cyan-400 tabular-nums">
            {completedReadinessCount} / {readinessSteps.length} concluídas
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {readinessSteps.map((step) => (
            <button
              key={step.id}
              type="button"
              onClick={() => onNavigate(step.tab)}
              className={`p-3 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                step.done
                  ? 'bg-emerald-950/25 border-emerald-800/60 text-zinc-200 hover:border-emerald-600'
                  : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-cyan-400/60'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {step.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-zinc-600 shrink-0" />
                )}
                <span className="text-xs font-medium truncate">{step.label}</span>
              </span>
              {!step.done && (
                <span className="text-[11px] font-medium text-cyan-400 shrink-0">
                  {step.action}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Analytics + Recent Catalog Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-xl emk-glass space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-zinc-100">
                Receitas Reconciliadas por Plataforma DSP
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Valores brutos importados de store_reports (USD)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('royalties')}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <span>Abrir Royalties</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {dspChartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-zinc-800 rounded-lg p-6">
              <p className="text-sm font-medium text-zinc-300">
                Ainda sem relatórios de lojas reconciliados
              </p>
              <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                Importa um relatório de teste no Royalty Manager para ver a distribuição de receita por DSP e os créditos no ledger.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('royalties')}
                className="mt-4 px-3.5 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 transition-colors cursor-pointer"
              >
                Importar Relatório DSP
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dspChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1d2f4d" vertical={false} />
                  <XAxis dataKey="dsp" stroke="#8597b6" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#8597b6"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1122',
                      borderColor: '#24385c',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [formatUsd(Number(value)), 'Receita Bruta']}
                  />
                  <Bar dataKey="revenue" fill="#22d3ee" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Recent Releases */}
        <div className="lg:col-span-5 p-6 rounded-xl emk-glass flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-100">
                Lançamentos Recentes
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                Ver Catálogo
              </button>
            </div>

            {data.releases.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                Nenhum lançamento registado ainda.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/80">
                {data.releases.slice(0, 5).map((rel) => {
                  const theme =
                    COVER_THEMES[rel.coverTheme] || COVER_THEMES.obsidian_gold;
                  const st =
                    RELEASE_STATUS_LABEL[rel.status] || RELEASE_STATUS_LABEL.draft;
                  const workStats = workEarnings.byReleaseId.get(rel.id);
                  const isConfirming = confirmDeleteId === rel.id;
                  return (
                    <div
                      key={rel.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-lg bg-gradient-to-br ${theme.gradient} border border-zinc-700/80 flex items-center justify-center shrink-0`}
                        >
                          <Disc3 className={`w-4 h-4 ${theme.accent}`} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-100 truncate">
                            {rel.title}
                          </p>
                          <p className="text-xs text-zinc-500 truncate">
                            {rel.artistName} · {rel.releaseType.toUpperCase()} · {rel.releaseDate}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <p
                            className={`text-xs font-semibold font-mono tabular-nums ${
                              (workStats?.artistNetUsd || 0) > 0
                                ? 'text-emerald-400'
                                : 'text-zinc-400'
                            }`}
                          >
                            {formatUsd(workStats?.artistNetUsd || 0)}
                          </p>
                          <p className={`text-[11px] font-medium ${st.tone}`}>
                            {st.label}
                          </p>
                        </div>
                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === rel.id}
                              onClick={async () => {
                                setDeletingId(rel.id);
                                try {
                                  await deleteReleaseCascade(user, rel.id, {
                                    trackIds: data.tracks
                                      .filter((t) => t.releaseId === rel.id)
                                      .map((t) => t.id),
                                    contributorIds: data.contributors
                                      .filter((c) => c.releaseId === rel.id)
                                      .map((c) => c.id),
                                    splitIds: data.splits
                                      .filter((s) => s.releaseId === rel.id)
                                      .map((s) => s.id),
                                    deliveryIds: data.deliveries
                                      .filter((d) => d.releaseId === rel.id)
                                      .map((d) => d.id),
                                  });
                                  setConfirmDeleteId(null);
                                  await onRefresh();
                                } finally {
                                  setDeletingId(null);
                                }
                              }}
                              className="px-2 py-1 text-[11px] font-semibold bg-rose-500 text-zinc-950 rounded hover:bg-rose-400 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === rel.id ? '...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Excluir lançamento ${rel.title}`}
                            title="Excluir lançamento e dependências"
                            onClick={() => setConfirmDeleteId(rel.id)}
                            className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-zinc-800 flex items-center gap-2 text-xs text-zinc-400">
            <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Distribuição comercial e gateways pagos permanecem inativos até aprovação formal.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
