'use client';

import React, { useMemo, useState } from 'react';
import { X, Printer, Download, FileSpreadsheet, FileText } from 'lucide-react';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import { computeLedgerSummary, formatNumber, formatUsd } from '@/lib/emk-types';
import {
  exportLedgerCsv,
  exportStoreReportsCsv,
  printArtistStatementPdf,
} from '@/lib/accounting-export';

interface ArtistStatementModalProps {
  data: WorkspaceSnapshot;
  accountEmail: string;
  defaultCountry?: string;
  onClose: () => void;
}

export function ArtistStatementModal({
  data,
  accountEmail,
  defaultCountry = 'Angola',
  onClose,
}: ArtistStatementModalProps) {
  const [selectedArtistId, setSelectedArtistId] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.storeReports) {
      if (r.periodMonth) set.add(r.periodMonth);
    }
    for (const l of data.ledger) {
      if (l.periodMonth) set.add(l.periodMonth);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data.storeReports, data.ledger]);

  const selectedArtist = useMemo(
    () => data.artists.find((a) => a.id === selectedArtistId) || null,
    [data.artists, selectedArtistId]
  );

  const artistReleaseIds = useMemo(() => {
    if (!selectedArtist) return null;
    return new Set(
      data.releases
        .filter((r) => r.artistId === selectedArtist.id)
        .map((r) => r.id)
    );
  }, [data.releases, selectedArtist]);

  const filteredReports = useMemo(() => {
    return data.storeReports.filter((r) => {
      if (artistReleaseIds && !artistReleaseIds.has(r.releaseId)) return false;
      if (selectedPeriod !== 'all' && r.periodMonth !== selectedPeriod)
        return false;
      return true;
    });
  }, [data.storeReports, artistReleaseIds, selectedPeriod]);

  const matchingReportIds = useMemo(
    () => new Set(filteredReports.map((r) => r.id)),
    [filteredReports]
  );

  const filteredSplits = useMemo(() => {
    return data.splits.filter((s) =>
      artistReleaseIds ? artistReleaseIds.has(s.releaseId) : true
    );
  }, [data.splits, artistReleaseIds]);

  const filteredPayouts = useMemo(() => {
    return data.payouts.filter((p) => {
      if (
        selectedArtist &&
        p.artistName.trim().toLowerCase() !==
          selectedArtist.name.trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [data.payouts, selectedArtist]);

  const matchingPayoutIds = useMemo(
    () => new Set(filteredPayouts.map((p) => p.id)),
    [filteredPayouts]
  );

  const filteredLedger = useMemo(() => {
    return data.ledger.filter((entry) => {
      if (selectedPeriod !== 'all') {
        const entryPeriod =
          entry.periodMonth ||
          (entry.createdAt && typeof entry.createdAt.toDate === 'function'
            ? entry.createdAt.toDate().toISOString().slice(0, 7)
            : '');
        if (entryPeriod && entryPeriod !== selectedPeriod) return false;
      }
      if (selectedArtist) {
        if (
          matchingReportIds.has(entry.referenceId) ||
          matchingPayoutIds.has(entry.referenceId)
        ) {
          return true;
        }
        const desc = entry.description.toLowerCase();
        if (desc.includes(selectedArtist.name.toLowerCase())) return true;
        const artistReleaseTitles = data.releases
          .filter((r) => r.artistId === selectedArtist.id)
          .map((r) => r.title.toLowerCase());
        return artistReleaseTitles.some((t) => t && desc.includes(t));
      }
      return true;
    });
  }, [
    data.ledger,
    data.releases,
    selectedArtist,
    selectedPeriod,
    matchingReportIds,
    matchingPayoutIds,
  ]);

  const summary = useMemo(
    () => computeLedgerSummary(filteredLedger),
    [filteredLedger]
  );

  const totalStreams = useMemo(
    () => filteredReports.reduce((acc, r) => acc + r.streamsCount, 0),
    [filteredReports]
  );

  const artistLabel = selectedArtist
    ? selectedArtist.name
    : 'Todos os Artistas da Conta';
  const periodLabel =
    selectedPeriod === 'all' ? 'Histórico Completo' : selectedPeriod;

  const handlePrintPdf = () => {
    printArtistStatementPdf({
      artistName: artistLabel,
      accountEmail,
      country: selectedArtist?.country || defaultCountry,
      periodLabel,
      ledger: filteredLedger,
      storeReports: filteredReports,
      splits: filteredSplits,
      payouts: filteredPayouts,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Extrato Contabilístico de Royalties"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-4xl rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden my-6">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between gap-4 bg-zinc-900/70">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Extrato Contabilístico Oficial (PDF / CSV por Artista)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar extrato"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter & Export Controls */}
        <div className="p-6 border-b border-zinc-800 bg-zinc-900/40 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] text-zinc-400">Artista / Catálogo</label>
            <select
              value={selectedArtistId}
              onChange={(e) => setSelectedArtistId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
            >
              <option value="all">Todos os artistas ({data.artists.length})</option>
              {data.artists.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.country})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] text-zinc-400">Período Contabilístico</label>
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
            >
              <option value="all">Todos os períodos</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={filteredLedger.length === 0}
              onClick={() => exportLedgerCsv(filteredLedger, artistLabel)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-700 rounded-lg hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              CSV Ledger
            </button>
            <button
              type="button"
              disabled={filteredReports.length === 0}
              onClick={() => exportStoreReportsCsv(filteredReports, artistLabel)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-700 rounded-lg hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
              CSV Lojas
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / Guardar PDF
            </button>
          </div>
        </div>

        {/* Live Statement Preview */}
        <div className="p-6 space-y-6 max-h-[65vh] overflow-y-auto">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-zinc-900 border border-amber-500/40">
              <p className="text-[11px] text-zinc-400">Saldo Disponível</p>
              <p className="text-lg font-bold font-mono text-amber-400 tabular-nums mt-1">
                {formatUsd(summary.availableBalance)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800">
              <p className="text-[11px] text-zinc-400">Créditos Brutos</p>
              <p className="text-lg font-bold font-mono text-emerald-400 tabular-nums mt-1">
                {formatUsd(summary.grossCredits)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800">
              <p className="text-[11px] text-zinc-400">Comissões + Divisões</p>
              <p className="text-lg font-bold font-mono text-zinc-200 tabular-nums mt-1">
                {formatUsd(summary.totalCommissions + summary.splitOutflows)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800">
              <p className="text-[11px] text-zinc-400">Streams Reconciliados</p>
              <p className="text-lg font-bold font-mono text-zinc-200 tabular-nums mt-1">
                {formatNumber(totalStreams)}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-zinc-200">
              Pré-visualização do Ledger ({filteredLedger.length} movimentos) · {artistLabel} · {periodLabel}
            </h4>
            {filteredLedger.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center border border-dashed border-zinc-800 rounded-lg">
                Sem movimentos contabilísticos para este artista/período.
              </p>
            ) : (
              <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-500">
                      <th className="py-2.5 px-3 font-medium">Tipo</th>
                      <th className="py-2.5 px-3 font-medium">Descrição</th>
                      <th className="py-2.5 px-3 font-medium">Período</th>
                      <th className="py-2.5 px-3 text-right font-medium">Valor (USD)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {filteredLedger.slice(0, 30).map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 px-3 font-medium text-zinc-200 whitespace-nowrap">
                          {entry.entryType}
                        </td>
                        <td className="py-2.5 px-3 text-zinc-400">
                          {entry.description}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-zinc-500 whitespace-nowrap">
                          {entry.periodMonth || '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            entry.direction === 'credit'
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {entry.direction === 'credit' ? '+' : '-'}
                          {formatUsd(entry.amountUsd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
