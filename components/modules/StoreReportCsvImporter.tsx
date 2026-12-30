'use client';

import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import type { ReleaseDoc, RoyaltySplitDoc } from '@/lib/emk-types';
import { formatNumber, formatUsd } from '@/lib/emk-types';
import { ingestAndReconcileStoreReport } from '@/lib/emk-store';

interface StoreReportCsvImporterProps {
  user: User;
  releases: ReleaseDoc[];
  splits: RoyaltySplitDoc[];
  commissionPct: number;
  onComplete: (message: string) => Promise<void>;
}

interface ParsedCsvRow {
  lineNumber: number;
  dsp: string;
  periodMonth: string;
  territory: string;
  releaseId: string;
  releaseTitle: string;
  streamsCount: number;
  grossAmountUsd: number;
  error?: string;
}

const MAX_BATCH_ROWS = 25;

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function downloadCsvTemplate(sampleReleaseTitle: string) {
  const safeTitle = sampleReleaseTitle.replace(/"/g, '""');
  const csv = [
    'dsp,period_month,territory,release_title,streams,gross_usd',
    `Spotify,2026-11,Angola,"${safeTitle}",12500,50.00`,
    `Apple Music,2026-11,Portugal,"${safeTitle}",6400,49.92`,
    `Boomplay,2026-11,Angola,"${safeTitle}",18200,32.76`,
    `TikTok,2026-11,Brasil,"${safeTitle}",42000,21.00`,
  ].join('\n');

  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'emk_modelo_relatorio_dsp.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StoreReportCsvImporter({
  user,
  releases,
  splits,
  commissionPct,
  onComplete,
}: StoreReportCsvImporterProps) {
  const [defaultReleaseId, setDefaultReleaseId] = useState(releases[0]?.id || '');
  const [parsedRows, setParsedRows] = useState<ParsedCsvRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const fallbackRelease =
    releases.find((r) => r.id === defaultReleaseId) || releases[0] || null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParseError(null);
    setFileName(file.name);

    try {
      const rawText = await file.text();
      const cleaned = rawText.replace(/^\uFEFF/, '');
      const lines = cleaned
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length < 2) {
        setParsedRows([]);
        setParseError(
          'O ficheiro CSV precisa de conter o cabeçalho e pelo menos uma linha de dados.'
        );
        return;
      }

      const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
      const headers = splitCsvLine(lines[0], delimiter).map((h) =>
        h.toLowerCase().replace(/[^a-z0-9_]/g, '')
      );

      const idxDsp = headers.findIndex((h) => ['dsp', 'loja', 'store', 'plataforma'].includes(h));
      const idxPeriod = headers.findIndex((h) =>
        ['period_month', 'period', 'periodo', 'mes', 'month'].includes(h)
      );
      const idxTerritory = headers.findIndex((h) =>
        ['territory', 'territorio', 'pais', 'country'].includes(h)
      );
      const idxTitle = headers.findIndex((h) =>
        ['release_title', 'release', 'lancamento', 'titulo', 'title'].includes(h)
      );
      const idxStreams = headers.findIndex((h) =>
        ['streams', 'streams_count', 'stream', 'reproducoes'].includes(h)
      );
      const idxGross = headers.findIndex((h) =>
        ['gross_usd', 'gross_amount_usd', 'usd', 'receita', 'valor_usd', 'amount'].includes(h)
      );

      if (idxDsp === -1 || idxStreams === -1 || idxGross === -1) {
        setParsedRows([]);
        setParseError(
          'Cabeçalhos obrigatórios em falta. Usa as colunas: dsp, period_month, territory, release_title, streams, gross_usd (ou descarrega o modelo).'
        );
        return;
      }

      const dataLines = lines.slice(1, 1 + MAX_BATCH_ROWS);
      const rows: ParsedCsvRow[] = dataLines.map((line, i) => {
        const cols = splitCsvLine(line, delimiter);
        const dsp = (cols[idxDsp] || '').trim().slice(0, 60);
        const periodRaw =
          idxPeriod >= 0 ? (cols[idxPeriod] || '').trim() : new Date().toISOString().slice(0, 7);
        const territory =
          idxTerritory >= 0 && cols[idxTerritory]
            ? cols[idxTerritory].trim().slice(0, 60)
            : 'Global';
        const csvTitle = idxTitle >= 0 ? (cols[idxTitle] || '').trim() : '';
        const matchedRelease =
          releases.find(
            (r) =>
              csvTitle &&
              r.title.trim().toLowerCase() === csvTitle.toLowerCase()
          ) || fallbackRelease;

        const streamsCount = Math.round(
          Number((cols[idxStreams] || '0').replace(/[^0-9.-]/g, ''))
        );
        const grossAmountUsd = Number(
          Number((cols[idxGross] || '0').replace(',', '.').replace(/[^0-9.-]/g, '')).toFixed(2)
        );

        let error: string | undefined;
        if (!dsp) error = 'DSP em falta';
        else if (!/^\d{4}-\d{2}$/.test(periodRaw)) error = 'Período inválido (usar AAAA-MM)';
        else if (!matchedRelease) error = 'Cria um lançamento antes de importar';
        else if (!Number.isFinite(streamsCount) || streamsCount <= 0)
          error = 'Streams devem ser > 0';
        else if (!Number.isFinite(grossAmountUsd) || grossAmountUsd <= 0)
          error = 'Valor USD deve ser > 0';

        return {
          lineNumber: i + 2,
          dsp,
          periodMonth: periodRaw,
          territory,
          releaseId: matchedRelease?.id || '',
          releaseTitle: matchedRelease?.title || csvTitle || '—',
          streamsCount: Number.isFinite(streamsCount) ? streamsCount : 0,
          grossAmountUsd: Number.isFinite(grossAmountUsd) ? grossAmountUsd : 0,
          error,
        };
      });

      setParsedRows(rows);
      if (lines.length - 1 > MAX_BATCH_ROWS) {
        setParseError(
          `Mostradas as primeiras ${MAX_BATCH_ROWS} linhas do ficheiro para manter a reconciliação segura por lote.`
        );
      }
    } catch {
      setParseError('Não foi possível ler o ficheiro CSV selecionado.');
    }
  };

  const validRows = parsedRows.filter((r) => !r.error);
  const totalBatchUsd = validRows.reduce((acc, r) => acc + r.grossAmountUsd, 0);
  const totalBatchStreams = validRows.reduce((acc, r) => acc + r.streamsCount, 0);

  const handleConfirmBatchImport = async () => {
    if (validRows.length === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      let importedCount = 0;
      for (const row of validRows) {
        const matchingSplits = splits.filter((s) => s.releaseId === row.releaseId);
        await ingestAndReconcileStoreReport(user, {
          dsp: row.dsp,
          periodMonth: row.periodMonth,
          territory: row.territory,
          releaseId: row.releaseId,
          releaseTitle: row.releaseTitle,
          streamsCount: row.streamsCount,
          grossAmountUsd: row.grossAmountUsd,
          commissionPct,
          splits: matchingSplits,
        });
        importedCount++;
      }
      setParsedRows([]);
      setFileName(null);
      await onComplete(
        `${importedCount} relatório(s) DSP importados por CSV e reconciliados no Ledger Imutável (${formatUsd(totalBatchUsd)}).`
      );
    } catch {
      setParseError(
        'Ocorreu um erro durante a reconciliação do lote CSV. Verifica os dados e tenta novamente.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="flex items-start gap-2.5">
          <FileSpreadsheet className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Importação em Lote via CSV (Relatórios DSP)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Carrega extratos CSV de várias lojas e territórios de uma só vez e lança automaticamente no ledger contabilístico.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadCsvTemplate(releases[0]?.title || 'Meu Lançamento EMK')
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          Descarregar Modelo CSV
        </button>
      </div>

      {releases.length === 0 ? (
        <p className="text-xs text-zinc-500">
          Cria primeiro pelo menos um lançamento no Estúdio de Artista para associar relatórios CSV.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5 space-y-1">
            <label className="text-xs text-zinc-400">
              Lançamento padrão (quando o título não coincidir)
            </label>
            <select
              value={fallbackRelease?.id || ''}
              onChange={(e) => setDefaultReleaseId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
            >
              {releases.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} — {r.artistName}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-7 flex flex-wrap items-center gap-2">
            <label className="flex-1 min-w-[200px] inline-flex items-center justify-between gap-2 px-3.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 cursor-pointer">
              <span className="flex items-center gap-2 text-zinc-200 truncate">
                <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">
                  {fileName || 'Selecionar ficheiro .csv de lojas DSP...'}
                </span>
              </span>
              <span className="font-mono text-amber-400 shrink-0">Carregar</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {parsedRows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setParsedRows([]);
                  setFileName(null);
                  setParseError(null);
                }}
                aria-label="Limpar pré-visualização CSV"
                className="p-2 text-zinc-400 hover:text-zinc-100 border border-zinc-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {parseError && (
        <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{parseError}</span>
        </div>
      )}

      {parsedRows.length > 0 && (
        <div className="space-y-4 pt-2 border-t border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <p className="text-zinc-300 font-mono tabular-nums">
              {validRows.length} / {parsedRows.length} linha(s) válidas ·{' '}
              {formatNumber(totalBatchStreams)} streams ·{' '}
              <span className="text-amber-400 font-semibold">
                {formatUsd(totalBatchUsd)}
              </span>
            </p>
            <button
              type="button"
              disabled={importing || validRows.length === 0}
              onClick={handleConfirmBatchImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {importing
                ? 'A reconciliar lote no Ledger...'
                : `Reconciliar ${validRows.length} Relatório(s)`}
            </button>
          </div>

          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Linha</th>
                  <th className="py-2 pr-3 font-medium">DSP</th>
                  <th className="py-2 pr-3 font-medium">Período</th>
                  <th className="py-2 pr-3 font-medium">Território</th>
                  <th className="py-2 pr-3 font-medium">Lançamento</th>
                  <th className="py-2 pr-3 text-right font-medium">Streams</th>
                  <th className="py-2 pr-3 text-right font-medium">Bruto (USD)</th>
                  <th className="py-2 text-right font-medium">Validação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {parsedRows.map((row) => (
                  <tr key={row.lineNumber}>
                    <td className="py-2 pr-3 font-mono text-zinc-500 tabular-nums">
                      #{row.lineNumber}
                    </td>
                    <td className="py-2 pr-3 font-medium text-zinc-100">
                      {row.dsp || '—'}
                    </td>
                    <td className="py-2 pr-3 font-mono text-zinc-300 tabular-nums">
                      {row.periodMonth}
                    </td>
                    <td className="py-2 pr-3 text-zinc-400">{row.territory}</td>
                    <td className="py-2 pr-3 text-zinc-300">{row.releaseTitle}</td>
                    <td className="py-2 pr-3 text-right font-mono text-zinc-300 tabular-nums">
                      {formatNumber(row.streamsCount)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-emerald-400 tabular-nums">
                      {formatUsd(row.grossAmountUsd)}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {row.error ? (
                        <span className="text-rose-400 font-medium">{row.error}</span>
                      ) : (
                        <span className="text-emerald-400 font-medium">Pronto</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
