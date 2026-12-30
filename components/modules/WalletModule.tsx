'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Wallet,
  Download,
  ArrowUpRight,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Printer,
  Landmark,
  ShieldCheck,
  Headphones,
  Sparkles,
} from 'lucide-react';
import type { PayoutMethod } from '@/lib/emk-types';
import { computeLedgerSummary, formatUsd, EMK_PLANS } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  createAtomicPayoutRequest,
  deleteEntityDocument,
  settleDirectListensToLedger,
} from '@/lib/emk-store';
import { computeUnsettledDirectListenEarnings } from '@/lib/listen-pass';
import { exportLedgerCsv } from '@/lib/accounting-export';
import { DEFAULT_EXCHANGE_RATES, formatAoa } from '@/lib/payment-config';
import { ArtistStatementModal } from './ArtistStatementModal';
import { WalletIbanValidationPanel } from './WalletIbanValidationPanel';

interface WalletModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}

const ENTRY_TYPE_LABELS: Record<string, string> = {
  royalty_credit: 'Crédito Royalty',
  platform_commission: 'Comissão EMK',
  split_allocation: 'Divisão Colaborador',
  adjustment: 'Ajuste Contabilístico',
  payout_debit: 'Reserva Levantamento',
  payout_reversal: 'Estorno Levantamento',
};

const PAYOUT_STATUS_META: Record<string, { label: string; tone: string }> = {
  requested: { label: 'Solicitado', tone: 'text-amber-400' },
  under_review: { label: 'Em Revisão', tone: 'text-sky-400' },
  approved: { label: 'Aprovado', tone: 'text-emerald-400' },
  paid: { label: 'Pago', tone: 'text-emerald-400' },
  rejected: { label: 'Rejeitado (Estornado)', tone: 'text-rose-400' },
};

export function WalletModule({
  user,
  isAdmin = false,
  data,
  onRefresh,
}: WalletModuleProps) {
  const summary = useMemo(() => computeLedgerSummary(data.ledger), [data.ledger]);
  const unsettledListens = useMemo(
    () =>
      computeUnsettledDirectListenEarnings(
        data.trackPlays,
        data.ledger,
        user.uid
      ),
    [data.trackPlays, data.ledger, user.uid]
  );

  const activeCommissionPct = useMemo(() => {
    if (isAdmin) return 0;
    const activeSub = data.subscriptions.find(
      (s) => s.status === 'active_sandbox'
    );
    const plan = EMK_PLANS.find((p) => p.code === activeSub?.planCode);
    const share = activeSub?.royaltySharePct ?? plan?.royaltySharePct ?? 85;
    return Math.max(0, 100 - share);
  }, [isAdmin, data.subscriptions]);

  const [walletTab, setWalletTab] = useState<'ledger' | 'iban_validation'>('ledger');
  const [amountUsd, setAmountUsd] = useState(0);
  const [method, setMethod] = useState<PayoutMethod>('bank_transfer_iban');
  const [destinationLabel, setDestinationLabel] = useState('Banco BAI — Luanda');
  const [destinationAccount, setDestinationAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [settlingListens, setSettlingListens] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showStatementModal, setShowStatementModal] = useState(false);
  const [usdToAoaRate, setUsdToAoaRate] = useState<number>(
    DEFAULT_EXCHANGE_RATES.usdToAoa
  );

  useEffect(() => {
    let active = true;
    fetch('/api/fx-rates')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (active && payload && typeof payload.usdToAoa === 'number' && payload.usdToAoa > 0) {
          setUsdToAoaRate(payload.usdToAoa);
        }
      })
      .catch(() => {
        // Keep fallback rate silently
      });
    return () => {
      active = false;
    };
  }, []);

  const pendingIbanCount = data.subscriptions.filter(
    (s) => s.status === 'pending_approval'
  ).length;

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (amountUsd < 10) {
      setErrorMsg('O montante mínimo para levantamento é $10.00 USD.');
      return;
    }
    if (amountUsd > summary.availableBalance) {
      setErrorMsg(
        `Saldo insuficiente no ledger imutável (disponível: ${formatUsd(summary.availableBalance)}).`
      );
      return;
    }
    setBusy(true);
    try {
      await createAtomicPayoutRequest(user, {
        artistName: data.artists[0]?.name || user.displayName || 'Artista EMK',
        amountUsd,
        method,
        destinationLabel,
        destinationAccount,
      });
      setDestinationAccount('');
      await onRefresh();
      setFeedback(
        `Pedido de levantamento de ${formatUsd(amountUsd)} submetido com movimento de débito atómico no ledger.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    exportLedgerCsv(data.ledger, data.artists[0]?.name || 'conta_emk');
  };

  const handleSettleDirectListens = async () => {
    if (unsettledListens.unsettledUsd <= 0) return;
    setSettlingListens(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await settleDirectListensToLedger(user, {
        unsettledUsd: unsettledListens.unsettledUsd,
        paidPlaysCount: unsettledListens.paidPlaysCount,
        commissionPct: activeCommissionPct,
      });
      if (res) {
        await onRefresh();
        setFeedback(
          `Liquidação concluída: ${formatUsd(res.grossUsd)} USD de audições ($1/ouvida) transferidos para o ledger imutável (saldo líquido creditado: ${formatUsd(res.netUsd)}).`
        );
      }
    } finally {
      setSettlingListens(false);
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
          <h2 className="text-xl font-bold text-zinc-50">Carteira EMK</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Saldo apurado exclusivamente a partir do ledger financeiro imutável (royalty_ledger · payout_requests).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={data.ledger.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => setShowStatementModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Extrato PDF por Artista
          </button>
        </div>
      </div>

      {/* Wallet Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="inline-flex flex-wrap items-center p-1 bg-zinc-900 border border-zinc-800 rounded-lg gap-1">
          <button
            type="button"
            onClick={() => setWalletTab('ledger')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              walletTab === 'ledger'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Levantamentos & Ledger
          </button>
          <button
            type="button"
            onClick={() => setWalletTab('iban_validation')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              walletTab === 'iban_validation'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Validação de Comprovativos IBAN
            {pendingIbanCount > 0 ? ` (${pendingIbanCount})` : ''}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-400 whitespace-nowrap">
          <Landmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>IBANs EMK Business · Confirmação Keila</span>
        </div>
      </div>

      {walletTab === 'iban_validation' ? (
        <WalletIbanValidationPanel
          user={user}
          data={data}
          onRefresh={onRefresh}
        />
      ) : (
        <>
          {unsettledListens.unsettledUsd > 0 && (
            <div className="p-5 rounded-xl emk-glass border border-cyan-500/35 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center shrink-0">
                  <Headphones className="w-5 h-5 text-cyan-300" />
                </span>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Receitas de Ouvidas Diretas ($1.00/ouvida) Prontas para Transferir
                  </p>
                  <p className="text-sm font-bold text-zinc-100 font-mono tabular-nums">
                    {formatUsd(unsettledListens.unsettledUsd)} USD disponíveis para liquidação
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {unsettledListens.paidPlaysCount} audições pagas acumuladas · Já liquidado: {formatUsd(unsettledListens.alreadySettledUsd)} · Comissão aplicada: {activeCommissionPct}%
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={settlingListens}
                onClick={() => void handleSettleDirectListens()}
                className="emk-cta-primary px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {settlingListens
                  ? 'A liquidar no ledger...'
                  : `Transferir ${formatUsd(unsettledListens.unsettledUsd)} para Carteira EMK`}
              </button>
            </div>
          )}

          {/* Accounting Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-zinc-900 border border-amber-500/40">
          <p className="text-xs text-zinc-400">Saldo Disponível Reconciliado</p>
          <p className="text-2xl font-bold font-mono text-amber-400 tabular-nums mt-1">
            {formatUsd(summary.availableBalance)}
          </p>
          <p className="text-[11px] font-mono text-zinc-400 tabular-nums mt-1">
            ≈ {formatAoa(Math.round(summary.availableBalance * usdToAoaRate))} (1$ = {usdToAoaRate} Kz)
          </p>
        </div>
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">Total Créditos (Lojas + Estornos)</p>
          <p className="text-2xl font-bold font-mono text-emerald-400 tabular-nums mt-1">
            {formatUsd(summary.grossCredits)}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">Divisões + Comissões</p>
          <p className="text-2xl font-bold font-mono text-zinc-200 tabular-nums mt-1">
            {formatUsd(summary.splitOutflows + summary.totalCommissions)}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">Levantamentos Reservados/Pagos</p>
          <p className="text-2xl font-bold font-mono text-zinc-200 tabular-nums mt-1">
            {formatUsd(summary.pendingPayouts)}
          </p>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Request Payout Form */}
        <form
          onSubmit={handleRequestPayout}
          className="lg:col-span-5 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Pedir Levantamento
              </h3>
            </div>
            <span className="text-xs font-mono text-zinc-500">Min $10.00</span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-400 flex items-center justify-between gap-2">
              <span>Montante (USD)</span>
              {summary.availableBalance >= 10 && (
                <button
                  type="button"
                  onClick={() => setAmountUsd(summary.availableBalance)}
                  className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                >
                  Usar máximo ({formatUsd(summary.availableBalance)})
                </button>
              )}
            </label>
            <input
              type="number"
              required
              min={10}
              step={0.01}
              value={amountUsd}
              onChange={(e) => setAmountUsd(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
            />
            {amountUsd > 0 && (
              <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                Estimativa em Kwanzas:{' '}
                <span className="text-emerald-400 font-semibold">
                  {formatAoa(Math.round(amountUsd * usdToAoaRate))}
                </span>{' '}
                (taxa ref. {usdToAoaRate} Kz/USD)
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-400">Canal de Recebimento</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PayoutMethod)}
              className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
            >
              <option value="bank_transfer_iban">Transferência Bancária (IBAN Angola / SEPA)</option>
              <option value="multicaixa_express">Multicaixa Express (Angola)</option>
              <option value="wise_international">Wise Internacional</option>
              <option value="payoneer">Payoneer Global</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-400">Instituição / Beneficiário</label>
            <input
              type="text"
              required
              maxLength={120}
              value={destinationLabel}
              onChange={(e) => setDestinationLabel(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-400">IBAN / Telefone / Email de Destino</label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={120}
              value={destinationAccount}
              onChange={(e) => setDestinationAccount(e.target.value)}
              placeholder="Ex: AO06 0040 0000 ..."
              className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={busy || summary.availableBalance < 10}
            className="w-full py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors disabled:opacity-40 cursor-pointer"
          >
            {busy ? 'A registar débito atómico...' : 'Submeter Pedido de Levantamento'}
          </button>
        </form>

        {/* Payout Requests History */}
        <div className="lg:col-span-7 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Pedidos de Levantamento ({data.payouts.length})
            </h3>
          </div>

          {data.payouts.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">
              Ainda não submeteste nenhum pedido de levantamento.
            </p>
          ) : (
            <div className="divide-y divide-zinc-800/80 text-xs">
              {data.payouts.map((p) => {
                const st =
                  PAYOUT_STATUS_META[p.status] || PAYOUT_STATUS_META.requested;
                return (
                  <div
                    key={p.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-zinc-100">
                        {p.destinationLabel} · <span className="font-mono">{p.destinationAccount}</span>
                      </p>
                      <p className="text-zinc-500 mt-0.5">
                        {p.method} · Ref Ledger: <span className="font-mono">{p.ledgerEntryId}</span>
                      </p>
                      {p.adminNote && (
                        <p className="text-amber-300/90 mt-1">Nota Admin: {p.adminNote}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="font-mono font-bold text-sm text-zinc-100 tabular-nums">
                          {formatUsd(p.amountUsd)}
                        </p>
                        <p className={`font-medium ${st.tone}`}>{st.label}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Excluir pedido de levantamento"
                        title="Excluir pedido"
                        onClick={async () => {
                          setBusy(true);
                          await deleteEntityDocument('payout_requests', p.id);
                          await onRefresh();
                          setFeedback('Pedido de levantamento excluído.');
                          setBusy(false);
                        }}
                        className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Immutable Ledger Table */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Ledger Financeiro Imutável (royalty_ledger — {data.ledger.length} registos)
            </h3>
          </div>
          <span className="text-xs text-zinc-500">
            Somente adição · Sem edição nem eliminação
          </span>
        </div>

        {data.ledger.length === 0 ? (
          <p className="text-xs text-zinc-500 py-8 text-center">
            O ledger contabilístico será preenchido assim que reconciliares o primeiro relatório DSP.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2.5 pr-4 font-medium">Tipo Movimento</th>
                  <th className="py-2.5 pr-4 font-medium">Descrição Contabilística</th>
                  <th className="py-2.5 pr-4 font-medium">Referência</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Valor (USD)</th>
                  <th className="py-2.5 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {data.ledger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-zinc-800/30">
                    <td className="py-3 pr-4 font-medium text-zinc-200 whitespace-nowrap">
                      {ENTRY_TYPE_LABELS[entry.entryType] || entry.entryType}
                    </td>
                    <td className="py-3 pr-4 text-zinc-400">
                      {entry.description}
                    </td>
                    <td className="py-3 pr-4 font-mono text-zinc-500 whitespace-nowrap">
                      {entry.referenceId}
                    </td>
                    <td
                      className={`py-3 pr-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        entry.direction === 'credit'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {entry.direction === 'credit' ? '+' : '-'}
                      {formatUsd(entry.amountUsd)}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Excluir movimento do ledger"
                        title="Excluir movimento"
                        onClick={async () => {
                          setBusy(true);
                          await deleteEntityDocument('royalty_ledger', entry.id);
                          await onRefresh();
                          setFeedback('Movimento removido do ledger.');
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
        </>
      )}
    </div>
  );
}
