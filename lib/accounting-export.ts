'use client';

import type {
  LedgerEntryDoc,
  PayoutRequestDoc,
  RoyaltySplitDoc,
  StoreReportDoc,
} from './emk-types';
import { computeLedgerSummary, formatNumber, formatUsd } from './emk-types';

const ENTRY_TYPE_LABELS: Record<string, string> = {
  royalty_credit: 'Crédito Royalty',
  platform_commission: 'Comissão EMK',
  split_allocation: 'Divisão Colaborador',
  adjustment: 'Ajuste Contabilístico',
  payout_debit: 'Reserva Levantamento',
  payout_reversal: 'Estorno Levantamento',
};

function csvEscape(val: string | number | boolean | null | undefined): string {
  const str = String(val ?? '');
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDocDate(
  ts: { toDate?: () => Date } | null | undefined,
  fallback = '—'
): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString().slice(0, 10);
  }
  return fallback;
}

function triggerCsvDownload(csvBody: string, fileName: string) {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportLedgerCsv(
  entries: LedgerEntryDoc[],
  artistSlug = 'geral'
) {
  const headers = [
    'ID',
    'Data',
    'Tipo',
    'Direcao',
    'Valor_Assinado_USD',
    'Valor_Absoluto_USD',
    'Referencia',
    'DSP',
    'Periodo',
    'Reconciliado',
    'Descricao',
  ];
  const rows = entries.map((e) => {
    const signed = e.direction === 'credit' ? e.amountUsd : -e.amountUsd;
    return [
      e.id,
      formatDocDate(e.createdAt, e.periodMonth || ''),
      ENTRY_TYPE_LABELS[e.entryType] || e.entryType,
      e.direction === 'credit' ? 'Credito' : 'Debito',
      signed.toFixed(2),
      e.amountUsd.toFixed(2),
      e.referenceId,
      e.dsp || '',
      e.periodMonth || '',
      e.reconciled ? 'Sim' : 'Nao',
      e.description,
    ]
      .map(csvEscape)
      .join(',');
  });

  const safeSlug = artistSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  const datePart = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(
    [headers.join(','), ...rows].join('\n'),
    `emk_ledger_${safeSlug || 'geral'}_${datePart}.csv`
  );
}

export function exportStoreReportsCsv(
  reports: StoreReportDoc[],
  artistSlug = 'geral'
) {
  const headers = [
    'ID',
    'Periodo',
    'DSP',
    'Lancamento',
    'Territorio',
    'Streams',
    'Receita_Bruta_USD',
    'Moeda',
    'Reconciliado',
  ];
  const rows = reports.map((r) =>
    [
      r.id,
      r.periodMonth,
      r.dsp,
      r.releaseTitle,
      r.territory,
      r.streamsCount,
      r.grossAmountUsd.toFixed(2),
      r.currency,
      r.reconciled ? 'Sim' : 'Nao',
    ]
      .map(csvEscape)
      .join(',')
  );

  const safeSlug = artistSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  const datePart = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(
    [headers.join(','), ...rows].join('\n'),
    `emk_relatorios_dsp_${safeSlug || 'geral'}_${datePart}.csv`
  );
}

export interface ArtistStatementPayload {
  artistName: string;
  accountEmail: string;
  country: string;
  periodLabel: string;
  ledger: LedgerEntryDoc[];
  storeReports: StoreReportDoc[];
  splits: RoyaltySplitDoc[];
  payouts: PayoutRequestDoc[];
}

export function buildArtistStatementHtml(payload: ArtistStatementPayload): string {
  const summary = computeLedgerSummary(payload.ledger);
  const totalStreams = payload.storeReports.reduce(
    (acc, r) => acc + r.streamsCount,
    0
  );
  const issuedAt = new Date().toLocaleDateString('pt-PT', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const reportsRows =
    payload.storeReports.length === 0
      ? `<tr><td colspan="6" style="padding:12px;color:#71717a;text-align:center;">Sem relatórios DSP neste filtro.</td></tr>`
      : payload.storeReports
          .map(
            (r) => `
          <tr>
            <td>${escapeHtml(r.periodMonth)}</td>
            <td><strong>${escapeHtml(r.dsp)}</strong></td>
            <td>${escapeHtml(r.releaseTitle)}</td>
            <td>${escapeHtml(r.territory)}</td>
            <td class="num">${escapeHtml(formatNumber(r.streamsCount))}</td>
            <td class="num pos">${escapeHtml(formatUsd(r.grossAmountUsd))}</td>
          </tr>`
          )
          .join('');

  const ledgerRows =
    payload.ledger.length === 0
      ? `<tr><td colspan="5" style="padding:12px;color:#71717a;text-align:center;">Sem movimentos contabilísticos neste período.</td></tr>`
      : payload.ledger
          .map((e) => {
            const sign = e.direction === 'credit' ? '+' : '-';
            const cls = e.direction === 'credit' ? 'pos' : 'neg';
            return `
          <tr>
            <td class="mono">${escapeHtml(formatDocDate(e.createdAt, e.periodMonth || '—'))}</td>
            <td>${escapeHtml(ENTRY_TYPE_LABELS[e.entryType] || e.entryType)}</td>
            <td>${escapeHtml(e.description)}</td>
            <td class="mono">${escapeHtml(e.referenceId)}</td>
            <td class="num ${cls}">${sign}${escapeHtml(formatUsd(e.amountUsd))}</td>
          </tr>`;
          })
          .join('');

  const splitsRows =
    payload.splits.length === 0
      ? ''
      : `
      <h2>Contratos de Divisão Ativos (${payload.splits.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Lançamento</th>
            <th>Colaborador</th>
            <th>Função</th>
            <th>Email</th>
            <th class="num">Quota</th>
          </tr>
        </thead>
        <tbody>
          ${payload.splits
            .map(
              (s) => `
            <tr>
              <td>${escapeHtml(s.releaseTitle)}</td>
              <td>${escapeHtml(s.collaboratorName)}</td>
              <td>${escapeHtml(s.role)}</td>
              <td class="mono">${escapeHtml(s.collaboratorEmail)}</td>
              <td class="num">${s.percentage.toFixed(1)}%</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

  return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <title>Extrato Contabilístico EMK MUSIC PRO — ${escapeHtml(payload.artistName)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.45;
      margin: 0;
      padding: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #18181b;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
    .sub { color: #52525b; font-size: 10px; margin-top: 2px; }
    .meta { text-align: right; font-size: 10px; color: #3f3f46; }
    .meta strong { color: #18181b; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #d4d4d8;
      border-radius: 6px;
      padding: 10px;
    }
    .kpi.highlight { border-color: #b45309; background: #fffbeb; }
    .kpi-label { font-size: 9px; color: #52525b; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-value { font-size: 15px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, monospace; margin-top: 4px; }
    h2 {
      font-size: 12px;
      font-weight: 700;
      margin: 18px 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1px solid #e4e4e7;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th {
      text-align: left;
      font-weight: 600;
      color: #52525b;
      border-bottom: 1px solid #d4d4d8;
      padding: 6px 6px 6px 0;
    }
    td {
      border-bottom: 1px solid #f4f4f5;
      padding: 6px 6px 6px 0;
      vertical-align: top;
    }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    .pos { color: #047857; font-weight: 600; }
    .neg { color: #be123c; font-weight: 600; }
    .footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #d4d4d8;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #71717a;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">EMK MUSIC PRO</div>
      <div class="sub">EMK Business · Extrato Contabilístico de Royalties & Ledger Imutável</div>
    </div>
    <div class="meta">
      <div><strong>Titular / Artista:</strong> ${escapeHtml(payload.artistName)}</div>
      <div><strong>Conta:</strong> ${escapeHtml(payload.accountEmail)} · ${escapeHtml(payload.country)}</div>
      <div><strong>Período:</strong> ${escapeHtml(payload.periodLabel)} · <strong>Emitido:</strong> ${escapeHtml(issuedAt)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi highlight">
      <div class="kpi-label">Saldo Disponível (Ledger)</div>
      <div class="kpi-value">${escapeHtml(formatUsd(summary.availableBalance))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Créditos Brutos</div>
      <div class="kpi-value">${escapeHtml(formatUsd(summary.grossCredits))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Comissões + Divisões</div>
      <div class="kpi-value">${escapeHtml(formatUsd(summary.totalCommissions + summary.splitOutflows))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Streams Reconciliados</div>
      <div class="kpi-value">${escapeHtml(formatNumber(totalStreams))}</div>
    </div>
  </div>

  <h2>Relatórios DSP Reconciliados (${payload.storeReports.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Período</th>
        <th>Loja DSP</th>
        <th>Lançamento</th>
        <th>Território</th>
        <th class="num">Streams</th>
        <th class="num">Bruto (USD)</th>
      </tr>
    </thead>
    <tbody>${reportsRows}</tbody>
  </table>

  ${splitsRows}

  <h2>Movimentos do Ledger Financeiro (${payload.ledger.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Data</th>
        <th>Tipo</th>
        <th>Descrição Contabilística</th>
        <th>Referência</th>
        <th class="num">Montante (USD)</th>
      </tr>
    </thead>
    <tbody>${ledgerRows}</tbody>
  </table>

  <div class="footer">
    <span>Documento gerado a partir do ledger contabilístico imutável (royalty_ledger) · EMK Business</span>
    <span>Levantamentos registados: ${payload.payouts.length} · Total reservado/pago: ${escapeHtml(formatUsd(summary.pendingPayouts))}</span>
  </div>
</body>
</html>`;
}

export function printArtistStatementPdf(payload: ArtistStatementPayload) {
  const html = buildArtistStatementHtml(payload);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
    }
  }, 250);
}
