'use client';

import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Scale,
  Percent,
  FileSpreadsheet,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Download,
  Printer,
  FileSignature,
  Calculator,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { GLOBAL_DSPS, formatNumber, formatUsd } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  createRoyaltySplit,
  deleteEntityDocument,
  deleteRoyaltySplit,
  ingestAndReconcileStoreReport,
  updateRoyaltySplit,
} from '@/lib/emk-store';
import { exportStoreReportsCsv } from '@/lib/accounting-export';
import { printSplitSheetPdf } from '@/lib/industry-exports';
import { ArtistStatementModal } from './ArtistStatementModal';
import { ArtistWorksEarningsPanel } from './ArtistWorksEarningsPanel';
import { RoyaltyAnalyticsCharts } from './RoyaltyAnalyticsCharts';
import { StoreReportCsvImporter } from './StoreReportCsvImporter';

const DSP_SIMULATOR_RATES: ReadonlyArray<{ label: string; rateUsd: number }> = [
  { label: 'Spotify', rateUsd: 0.004 },
  { label: 'Apple Music', rateUsd: 0.0078 },
  { label: 'YouTube Music', rateUsd: 0.002 },
  { label: 'Boomplay / Audiomack', rateUsd: 0.0018 },
  { label: 'TikTok', rateUsd: 0.0005 },
];

interface RoyaltiesModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onNavigate?: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

export function RoyaltiesModule({
  user,
  isAdmin = false,
  data,
  onNavigate,
  onRefresh,
}: RoyaltiesModuleProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showStatementModal, setShowStatementModal] = useState(false);

  // Split contract form
  const [splitReleaseId, setSplitReleaseId] = useState(data.releases[0]?.id || '');
  const [collabName, setCollabName] = useState('');
  const [collabEmail, setCollabEmail] = useState('');
  const [collabRole, setCollabRole] = useState('Produtor Musical');
  const [collabPct, setCollabPct] = useState(0);
  const [editingSplitId, setEditingSplitId] = useState<string | null>(null);
  const [editSplitRole, setEditSplitRole] = useState('');
  const [editSplitPct, setEditSplitPct] = useState(10);
  const [editSplitStatus, setEditSplitStatus] = useState<
    'proposed' | 'accepted' | 'locked'
  >('accepted');

  // Store report ingestion form
  const [repReleaseId, setRepReleaseId] = useState(data.releases[0]?.id || '');
  const [repDsp, setRepDsp] = useState<string>('Spotify');
  const [repPeriod, setRepPeriod] = useState('2026-12');
  const [repTerritory, setRepTerritory] = useState('Angola / Portugal / Global');
  const [repStreams, setRepStreams] = useState(0);
  const [repGrossUsd, setRepGrossUsd] = useState(0);

  // Real split simulator state (zeroed by default)
  const [simStreams, setSimStreams] = useState(0);
  const [simDspLabel, setSimDspLabel] = useState<string>('Spotify');

  const activeSub = data.subscriptions[0];
  const commissionPct = isAdmin
    ? 0
    : activeSub
      ? Math.max(0, 100 - activeSub.royaltySharePct)
      : 15;

  const targetSplitRelease = useMemo(
    () =>
      data.releases.find((r) => r.id === splitReleaseId) ||
      data.releases[0] ||
      null,
    [data.releases, splitReleaseId]
  );

  const currentReleaseSplits = useMemo(
    () =>
      targetSplitRelease
        ? data.splits.filter((s) => s.releaseId === targetSplitRelease.id)
        : [],
    [data.splits, targetSplitRelease]
  );

  const allocatedPct = useMemo(
    () => currentReleaseSplits.reduce((sum, s) => sum + s.percentage, 0),
    [currentReleaseSplits]
  );

  const ownerRemainingPct = Math.max(0, Number((100 - allocatedPct).toFixed(2)));
  const selectedSimRate =
    DSP_SIMULATOR_RATES.find((d) => d.label === simDspLabel)?.rateUsd ?? 0.004;
  const simGrossUsd = Number((Math.max(0, simStreams) * selectedSimRate).toFixed(2));
  const simCommissionUsd = Number(((simGrossUsd * commissionPct) / 100).toFixed(2));
  const simNetPoolUsd = Math.max(
    0,
    Number((simGrossUsd - simCommissionUsd).toFixed(2))
  );
  const simOwnerNetUsd = Number(
    ((simNetPoolUsd * ownerRemainingPct) / 100).toFixed(2)
  );

  const handlePrintSplitSheet = () => {
    if (!targetSplitRelease) return;
    const relTracks = data.tracks
      .filter((t) => t.releaseId === targetSplitRelease.id)
      .sort((a, b) => a.trackNumber - b.trackNumber);
    const relContributors = data.contributors.filter(
      (c) => c.releaseId === targetSplitRelease.id
    );
    printSplitSheetPdf({
      release: targetSplitRelease,
      tracks: relTracks,
      contributors: relContributors,
      splits: currentReleaseSplits,
      primaryOwnerName:
        targetSplitRelease.artistName || user.displayName || 'Titular EMK',
      primaryOwnerEmail: user.email || '',
    });
  };

  const handleAddSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!targetSplitRelease) return;
    if (allocatedPct + collabPct > 100) {
      setErrorMsg(
        `Soma das divisões ultrapassaria 100% (atualmente ${allocatedPct}% alocado a colaboradores).`
      );
      return;
    }
    setBusy(true);
    try {
      await createRoyaltySplit(user, {
        releaseId: targetSplitRelease.id,
        releaseTitle: targetSplitRelease.title,
        collaboratorName: collabName,
        collaboratorEmail: collabEmail,
        role: collabRole,
        percentage: collabPct,
      });
      setCollabName('');
      setCollabEmail('');
      await onRefresh();
      setFeedback('Contrato de divisão de royalties registado com sucesso.');
    } finally {
      setBusy(false);
    }
  };

  const handleReconcileReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    const rel =
      data.releases.find((r) => r.id === repReleaseId) || data.releases[0];
    if (!rel) return;
    setBusy(true);
    try {
      const matchingSplits = data.splits.filter((s) => s.releaseId === rel.id);
      await ingestAndReconcileStoreReport(user, {
        dsp: repDsp,
        periodMonth: repPeriod,
        territory: repTerritory,
        releaseId: rel.id,
        releaseTitle: rel.title,
        streamsCount: repStreams,
        grossAmountUsd: repGrossUsd,
        commissionPct,
        splits: matchingSplits,
      });
      await onRefresh();
      setFeedback(
        `Relatório ${repDsp} (${repPeriod}) reconciliado e lançado no Ledger Imutável.`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {showStatementModal && (
        <ArtistStatementModal
          data={data}
          accountEmail={user.email || ''}
          onClose={() => setShowStatementModal(false)}
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">Royalty Manager</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Contratos de divisão percentual, ingestão de relatórios DSP e reconciliação contabilística automática para o ledger imutável.
            {isAdmin && (
              <span className="text-emerald-400 font-medium">
                {' '}· Isenção Admin ativa: 0% comissão (100% dos royalties).
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={data.storeReports.length === 0}
            onClick={() =>
              exportStoreReportsCsv(
                data.storeReports,
                data.artists[0]?.name || 'conta_emk'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            CSV Lojas
          </button>
          <button
            type="button"
            onClick={() => setShowStatementModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Extrato PDF por Artista
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-lg bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Full Per-Work Artist Earnings Breakdown */}
      <ArtistWorksEarningsPanel
        data={data}
        isAdmin={isAdmin}
        onNavigate={onNavigate}
      />

      {/* Interactive Financial Analytics Charts (Recharts: DSP, Territory & Monthly) */}
      <RoyaltyAnalyticsCharts
        storeReports={data.storeReports}
        releases={data.releases}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Royalty Splits Panel */}
        <div className="lg:col-span-6 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2">
              <Percent className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Contratos de Divisão (royalty_splits)
              </h3>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-zinc-400 tabular-nums">
                Titular: {ownerRemainingPct}%
              </span>
              {targetSplitRelease && (
                <button
                  type="button"
                  onClick={handlePrintSplitSheet}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 bg-zinc-950 border border-amber-500/40 rounded-lg hover:bg-amber-500/10 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  Split-Sheet PDF
                </button>
              )}
            </div>
          </div>

          {data.releases.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Cria um lançamento no Estúdio para configurar divisões de royalties.
            </p>
          ) : (
            <>
              <form onSubmit={handleAddSplit} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Lançamento</label>
                  <select
                    value={targetSplitRelease?.id || ''}
                    onChange={(e) => setSplitReleaseId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={collabName}
                    onChange={(e) => setCollabName(e.target.value)}
                    placeholder="Nome do colaborador"
                    className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                  <input
                    type="email"
                    required
                    maxLength={200}
                    value={collabEmail}
                    onChange={(e) => setCollabEmail(e.target.value)}
                    placeholder="Email do titular"
                    className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={collabRole}
                    onChange={(e) => setCollabRole(e.target.value)}
                    placeholder="Função (ex: Produtor)"
                    className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                  <div className="relative">
                    <input
                      type="number"
                      required
                      min={1}
                      max={100}
                      step={0.5}
                      value={collabPct}
                      onChange={(e) => setCollabPct(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
                    />
                    <span className="absolute right-3 top-2 text-xs text-zinc-500">
                      %
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  Registar Divisão Contratual
                </button>
              </form>

              <div className="pt-3 border-t border-zinc-800 space-y-2">
                <div className="flex items-center justify-between text-xs py-1.5">
                  <span className="text-zinc-300 font-medium">
                    Titular Principal (Quota Remanescente)
                  </span>
                  <span className="font-mono font-semibold text-amber-400 tabular-nums">
                    {Math.max(0, 100 - allocatedPct).toFixed(1)}%
                  </span>
                </div>
                {currentReleaseSplits.map((sp) => {
                  const isEditing = editingSplitId === sp.id;
                  if (isEditing) {
                    return (
                      <div
                        key={sp.id}
                        className="py-3 border-t border-zinc-800/60 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            maxLength={60}
                            value={editSplitRole}
                            onChange={(e) => setEditSplitRole(e.target.value)}
                            className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-cyan-500/40 rounded-lg text-zinc-100"
                          />
                          <input
                            type="number"
                            min={0.5}
                            max={100}
                            step={0.5}
                            value={editSplitPct}
                            onChange={(e) =>
                              setEditSplitPct(Number(e.target.value))
                            }
                            className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
                          />
                          <select
                            value={editSplitStatus}
                            onChange={(e) =>
                              setEditSplitStatus(
                                e.target.value as
                                  | 'proposed'
                                  | 'accepted'
                                  | 'locked'
                              )
                            }
                            className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          >
                            <option value="proposed">Proposto</option>
                            <option value="accepted">Aceite</option>
                            <option value="locked">Bloqueado</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setErrorMsg(null);
                              const otherPct = allocatedPct - sp.percentage;
                              if (otherPct + editSplitPct > 100) {
                                setErrorMsg(
                                  `Soma das divisões ultrapassaria 100% (outras divisões somam ${otherPct}%).`
                                );
                                return;
                              }
                              setBusy(true);
                              try {
                                await updateRoyaltySplit(user, sp.id, {
                                  role: editSplitRole,
                                  percentage: editSplitPct,
                                  status: editSplitStatus,
                                });
                                setEditingSplitId(null);
                                await onRefresh();
                                setFeedback(
                                  `Divisão de "${sp.collaboratorName}" atualizada.`
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold emk-cta-primary rounded-md cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3 h-3" />
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSplitId(null)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            Cancelar
                          </button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={sp.id}
                      className="flex items-center justify-between text-xs py-2 border-t border-zinc-800/60"
                    >
                      <div>
                        <p className="font-medium text-zinc-100">
                          {sp.collaboratorName}
                        </p>
                        <p className="text-zinc-500">
                          {sp.role} · {sp.collaboratorEmail} ·{' '}
                          {sp.status === 'locked'
                            ? 'Bloqueado'
                            : sp.status === 'proposed'
                              ? 'Proposto'
                              : 'Aceite'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                          {sp.percentage}%
                        </span>
                        {(sp.status !== 'locked' || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSplitId(sp.id);
                              setEditSplitRole(sp.role);
                              setEditSplitPct(sp.percentage);
                              setEditSplitStatus(sp.status);
                            }}
                            aria-label={`Editar divisão de ${sp.collaboratorName}`}
                            className="text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            setBusy(true);
                            await deleteRoyaltySplit(sp.id);
                            await onRefresh();
                            setFeedback(
                              `Divisão de "${sp.collaboratorName}" removida.`
                            );
                            setBusy(false);
                          }}
                          aria-label="Remover divisão"
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Store Report Reconciliation Panel */}
        <div className="lg:col-span-6 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Importar & Reconciliar Relatório DSP
              </h3>
            </div>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              Comissão EMK: {commissionPct}%
            </span>
          </div>

          {data.releases.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Cria primeiro um lançamento para importar relatórios de receitas das lojas.
            </p>
          ) : (
            <form onSubmit={handleReconcileReport} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <label className="text-xs text-zinc-400">Lançamento</label>
                  <select
                    value={repReleaseId || data.releases[0]?.id}
                    onChange={(e) => setRepReleaseId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Loja DSP</label>
                  <select
                    value={repDsp}
                    onChange={(e) => setRepDsp(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {GLOBAL_DSPS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Período (AAAA-MM)</label>
                  <input
                    type="text"
                    required
                    pattern="[0-9]{4}-[0-9]{2}"
                    value={repPeriod}
                    onChange={(e) => setRepPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Total Streams</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={repStreams}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setRepStreams(val);
                      setRepGrossUsd(Number((val * 0.004).toFixed(2)));
                    }}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Receita Bruta (USD)</label>
                  <input
                    type="number"
                    required
                    min={0.5}
                    step={0.01}
                    value={repGrossUsd}
                    onChange={(e) => setRepGrossUsd(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
                  />
                </div>

                <div className="col-span-2 space-y-1">
                  <label className="text-xs text-zinc-400">Território</label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={repTerritory}
                    onChange={(e) => setRepTerritory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                </div>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Ao reconciliar, o motor lança atomicamente no <span className="font-mono text-zinc-300">royalty_ledger</span> o crédito bruto, a comissão EMK ({commissionPct}%) e todas as alocações contratuais dos colaboradores.
              </p>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 text-xs font-semibold bg-zinc-100 text-zinc-950 rounded-lg hover:bg-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                {busy
                  ? 'A reconciliar movimentos...'
                  : 'Reconciliar Relatório no Ledger Imutável'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Real Net Royalty Split Simulator */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Simulador Real de Repartição Líquida
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Calcula receitas líquidas com base na comissão do teu plano ({commissionPct}%) e nas divisões contratuais registadas para{' '}
                <span className="text-zinc-200 font-medium">
                  {targetSplitRelease ? targetSplitRelease.title : 'o lançamento selecionado'}
                </span>
                .
              </p>
            </div>
          </div>
          {targetSplitRelease && (
            <button
              type="button"
              onClick={handlePrintSplitSheet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              <FileSignature className="w-3.5 h-3.5 text-amber-400" />
              Imprimir Folha de Divisão
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Streams a Projetar</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={simStreams}
                onChange={(e) => setSimStreams(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Loja DSP (Taxa Ref.)</label>
              <select
                value={simDspLabel}
                onChange={(e) => setSimDspLabel(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
              >
                {DSP_SIMULATOR_RATES.map((preset) => (
                  <option key={preset.label} value={preset.label}>
                    {preset.label} (${preset.rateUsd.toFixed(4)}/stream)
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 grid grid-cols-3 gap-2.5 pt-2 border-t border-zinc-800/80">
              <div>
                <p className="text-[11px] text-zinc-500">Receita Bruta</p>
                <p className="text-sm font-semibold font-mono text-zinc-100 tabular-nums mt-0.5">
                  {formatUsd(simGrossUsd)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">Comissão EMK ({commissionPct}%)</p>
                <p className="text-sm font-semibold font-mono text-zinc-400 tabular-nums mt-0.5">
                  -{formatUsd(simCommissionUsd)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-500">Líquido a Repartir</p>
                <p className="text-sm font-semibold font-mono text-emerald-400 tabular-nums mt-0.5">
                  {formatUsd(simNetPoolUsd)}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2 pr-4 font-medium">Titular / Beneficiário</th>
                  <th className="py-2 pr-4 font-medium">Função</th>
                  <th className="py-2 pr-4 text-right font-medium">Quota</th>
                  <th className="py-2 text-right font-medium">Líquido Estimado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-zinc-100">
                    {targetSplitRelease?.artistName || user.displayName || 'Titular Principal'}
                  </td>
                  <td className="py-2.5 pr-4 text-zinc-400">Titular Principal</td>
                  <td className="py-2.5 pr-4 text-right font-mono text-amber-400 tabular-nums">
                    {ownerRemainingPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                    {formatUsd(simOwnerNetUsd)}
                  </td>
                </tr>
                {currentReleaseSplits.map((sp) => {
                  const shareUsd = Number(
                    ((simNetPoolUsd * sp.percentage) / 100).toFixed(2)
                  );
                  return (
                    <tr key={sp.id}>
                      <td className="py-2.5 pr-4 font-medium text-zinc-200">
                        {sp.collaboratorName}
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-400">{sp.role}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-zinc-300 tabular-nums">
                        {sp.percentage.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-zinc-100 tabular-nums">
                        {formatUsd(shareUsd)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Batch CSV Store Report Importer */}
      <StoreReportCsvImporter
        user={user}
        releases={data.releases}
        splits={data.splits}
        commissionPct={commissionPct}
        onComplete={async (msg) => {
          await onRefresh();
          setFeedback(msg);
        }}
      />

      {/* Store Reports History */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-zinc-100">
            Relatórios Recebidos das Lojas (store_reports — {data.storeReports.length})
          </h3>
        </div>

        {data.storeReports.length === 0 ? (
          <p className="text-xs text-zinc-500 py-8 text-center">
            Nenhum relatório DSP importado até ao momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2.5 pr-4 font-medium">Período</th>
                  <th className="py-2.5 pr-4 font-medium">DSP</th>
                  <th className="py-2.5 pr-4 font-medium">Lançamento</th>
                  <th className="py-2.5 pr-4 font-medium">Território</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Streams</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Bruto (USD)</th>
                  <th className="py-2.5 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {data.storeReports.map((r) => (
                  <tr key={r.id} className="hover:bg-zinc-800/30">
                    <td className="py-3 pr-4 font-mono text-zinc-300 tabular-nums">
                      {r.periodMonth}
                    </td>
                    <td className="py-3 pr-4 font-medium text-zinc-100">{r.dsp}</td>
                    <td className="py-3 pr-4 text-zinc-300">{r.releaseTitle}</td>
                    <td className="py-3 pr-4 text-zinc-400">{r.territory}</td>
                    <td className="py-3 pr-4 text-right font-mono text-zinc-300 tabular-nums">
                      {formatNumber(r.streamsCount)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                      {formatUsd(r.grossAmountUsd)}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Excluir relatório ${r.dsp}`}
                        title="Excluir relatório"
                        onClick={async () => {
                          setBusy(true);
                          await deleteEntityDocument('store_reports', r.id);
                          await onRefresh();
                          setFeedback(`Relatório ${r.dsp} (${r.periodMonth}) excluído.`);
                          setBusy(false);
                        }}
                        className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
