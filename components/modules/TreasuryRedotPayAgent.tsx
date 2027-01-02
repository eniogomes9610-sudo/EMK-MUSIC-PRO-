'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bot,
  Clock,
  CreditCard,
  ShieldCheck,
  Eye,
  EyeOff,
  Copy,
  Check,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Download,
  RefreshCw,
  DollarSign,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import {
  logAuditEvent,
  makeSafeId,
  type AdminOverviewData,
} from '@/lib/emk-store';
import { formatUsd } from '@/lib/emk-types';
import { EMK_REDOTPAY_TREASURY } from '@/lib/payment-config';

interface TreasuryRedotPayAgentProps {
  user: User;
  adminData: AdminOverviewData;
  onRefreshAdmin: () => Promise<void>;
}

interface TreasuryAiAudit {
  verdict: 'APROVADO_24H' | 'REVISAO_RECOMENDADA' | 'RETENCAO_CAUTELAR';
  riskScore: number;
  recommendedRouteUsd: number;
  recommendedReserveUsd: number;
  executiveSummary: string;
  clearingChecklist24h: {
    step: string;
    status: string;
    detail: string;
  }[];
  dispatchInstructions: string;
  emailReceiptSubject: string;
  emailReceiptBody: string;
}

interface ParsedRedotPayBatch {
  batchId: string;
  amountUsd: number;
  scheduledAtMs: number;
  releaseAtMs: number;
  status: 'quarantine_24h' | 'ready_to_settle' | 'settled';
  settledAtMs?: number;
  settledRef?: string;
  verdict?: string;
}

function parseSummaryFields(summary: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of summary.split('|')) {
    const idx = part.indexOf(':');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00h 00m 00s';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function parseAuditTimestamp(raw: unknown): number {
  if (!raw) return Date.now();
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const secs = Number((raw as { seconds?: number }).seconds || 0);
    return secs * 1000;
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export function TreasuryRedotPayAgent({
  user,
  adminData,
  onRefreshAdmin,
}: TreasuryRedotPayAgentProps) {
  const [revealedCard, setRevealedCard] = useState<{
    cardFormatted: string;
    cardDigits: string;
  } | null>(null);
  const [loadingCard, setLoadingCard] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [adminNote, setAdminNote] = useState('');
  const [auditing, setAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<TreasuryAiAudit | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [scheduling, setScheduling] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [settlingBatch, setSettlingBatch] = useState<ParsedRedotPayBatch | null>(
    null
  );
  const [settlementRef, setSettlementRef] = useState('');
  const [confirmingSettle, setConfirmingSettle] = useState(false);

  // Live 1-second ticker for T+24h countdowns
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Reconstruct immutable 24h RedotPay batches directly from Firestore audit_logs
  const batches = useMemo<ParsedRedotPayBatch[]>(() => {
    const settledMap = new Map<string, { settledAtMs: number; ref: string }>();
    for (const log of adminData.auditLogs) {
      if (log.action === 'TREASURY_REDOTPAY_SETTLED') {
        const fields = parseSummaryFields(log.summary || '');
        const id = fields.SETTLED || log.entityId;
        settledMap.set(id, {
          settledAtMs: parseAuditTimestamp(log.createdAt),
          ref: fields.REF || 'CONFIRMED',
        });
      }
    }

    const list: ParsedRedotPayBatch[] = [];
    for (const log of adminData.auditLogs) {
      if (log.action === 'TREASURY_REDOTPAY_SCHEDULED') {
        const fields = parseSummaryFields(log.summary || '');
        const batchId = fields.BATCH || log.entityId;
        const amountUsd = Number(fields.USD || 0);
        const scheduledAtMs = parseAuditTimestamp(log.createdAt);
        const parsedRel = fields.REL ? Date.parse(fields.REL) : NaN;
        const releaseAtMs = Number.isFinite(parsedRel)
          ? parsedRel
          : scheduledAtMs + EMK_REDOTPAY_TREASURY.settlementDelayHours * 3600 * 1000;

        const settledInfo = settledMap.get(batchId);
        const status: ParsedRedotPayBatch['status'] = settledInfo
          ? 'settled'
          : nowMs >= releaseAtMs
            ? 'ready_to_settle'
            : 'quarantine_24h';

        list.push({
          batchId,
          amountUsd: Number.isFinite(amountUsd) ? amountUsd : 0,
          scheduledAtMs,
          releaseAtMs,
          status,
          settledAtMs: settledInfo?.settledAtMs,
          settledRef: settledInfo?.ref,
          verdict: fields.VERDICT,
        });
      }
    }

    return list.sort((a, b) => b.scheduledAtMs - a.scheduledAtMs);
  }, [adminData.auditLogs, nowMs]);

  // Live Platform Financial Aggregates from Firestore
  const financials = useMemo(() => {
    const activeSubs = adminData.subscriptions.filter(
      (s) => s.status === 'active_sandbox'
    );
    const grossSubscriptionRevenueUsd = activeSubs.reduce(
      (sum, s) => sum + (Number(s.priceUsd) || 0),
      0
    );

    const grossTransactionRevenueUsd = adminData.transactions
      .filter((t) => t.status === 'simulated_paid')
      .reduce((sum, t) => sum + (Number(t.amountUsd) || 0), 0);

    const grossRoyaltyLedgerUsd = adminData.ledger
      .filter((e) => Number(e.amountUsd) > 0)
      .reduce((sum, e) => sum + Number(e.amountUsd), 0);

    const openPayouts = adminData.payouts.filter(
      (p) =>
        p.status === 'requested' ||
        p.status === 'under_review' ||
        p.status === 'approved'
    );
    const pendingArtistPayoutsUsd = openPayouts.reduce(
      (sum, p) => sum + (Number(p.amountUsd) || 0),
      0
    );

    const alreadySettledUsd = batches
      .filter((b) => b.status === 'settled')
      .reduce((sum, b) => sum + b.amountUsd, 0);

    const inQuarantine24hUsd = batches
      .filter((b) => b.status !== 'settled')
      .reduce((sum, b) => sum + b.amountUsd, 0);

    const totalPlatformGrossUsd =
      grossSubscriptionRevenueUsd +
      grossTransactionRevenueUsd +
      grossRoyaltyLedgerUsd;

    const eligibleToRouteUsd = Math.max(
      0,
      Number(
        (
          totalPlatformGrossUsd -
          pendingArtistPayoutsUsd -
          alreadySettledUsd -
          inQuarantine24hUsd
        ).toFixed(2)
      )
    );

    return {
      activeSubscriptionsCount: activeSubs.length,
      openPayoutsCount: openPayouts.length,
      grossSubscriptionRevenueUsd,
      grossTransactionRevenueUsd,
      grossRoyaltyLedgerUsd,
      totalPlatformGrossUsd,
      pendingArtistPayoutsUsd,
      alreadySettledUsd,
      inQuarantine24hUsd,
      eligibleToRouteUsd,
    };
  }, [adminData, batches]);

  const [batchAmountInput, setBatchAmountInput] = useState<string>(() =>
    financials.eligibleToRouteUsd > 0
      ? financials.eligibleToRouteUsd.toFixed(2)
      : '100.00'
  );

  const copyValue = useCallback(async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(
        () => setCopiedKey((curr) => (curr === key ? null : curr)),
        1800
      );
    } catch {
      // Clipboard blocked
    }
  }, []);

  const handleRunVaultAudit = async () => {
    setAuditing(true);
    setAuditError(null);
    setActionNotice(null);

    try {
      const idToken = await user.getIdToken();
      const requestedBatchAmountUsd = Math.max(
        0,
        Number(batchAmountInput) || financials.eligibleToRouteUsd
      );

      const res = await fetch('/api/treasury-agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          grossSubscriptionRevenueUsd: financials.grossSubscriptionRevenueUsd,
          grossTransactionRevenueUsd: financials.grossTransactionRevenueUsd,
          grossRoyaltyLedgerUsd: financials.grossRoyaltyLedgerUsd,
          alreadySettledUsd: financials.alreadySettledUsd,
          inQuarantine24hUsd: financials.inQuarantine24hUsd,
          eligibleToRouteUsd: financials.eligibleToRouteUsd,
          pendingArtistPayoutsUsd: financials.pendingArtistPayoutsUsd,
          activeSubscriptionsCount: financials.activeSubscriptionsCount,
          openPayoutsCount: financials.openPayoutsCount,
          requestedBatchAmountUsd,
          adminNote,
        }),
      });

      const payload = (await res.json()) as {
        audit?: TreasuryAiAudit;
        error?: string;
      };
      if (!res.ok || !payload.audit) {
        setAuditError(
          payload.error || 'Não foi possível concluir a auditoria do Agente VAULT.'
        );
        return;
      }

      setAuditResult(payload.audit);
      if (payload.audit.recommendedRouteUsd > 0) {
        setBatchAmountInput(payload.audit.recommendedRouteUsd.toFixed(2));
      }
    } catch {
      setAuditError('Erro de ligação ao contactar o Agente Tesoureiro VAULT.');
    } finally {
      setAuditing(false);
    }
  };

  const handleSchedule24hBatch = async () => {
    const amount = Number(batchAmountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setAuditError('Indica um valor em USD superior a $0.00 para agendar o lote T+24h.');
      return;
    }

    setScheduling(true);
    setAuditError(null);
    setActionNotice(null);

    try {
      const batchId = makeSafeId('rdp');
      const releaseAtIso = new Date(
        Date.now() + EMK_REDOTPAY_TREASURY.settlementDelayHours * 3600 * 1000
      ).toISOString();
      const verdictTag = auditResult?.verdict || 'MANUAL_ADMIN';

      // Log strictly masked card metadata (last 4 digits) + RedotPay UID into Firestore audit_logs
      const summary = `BATCH:${batchId}|USD:${amount.toFixed(2)}|UID:${EMK_REDOTPAY_TREASURY.accountUid}|CARD:****${EMK_REDOTPAY_TREASURY.cardLast4}|REL:${releaseAtIso}|VERDICT:${verdictTag}`;

      await logAuditEvent({
        user,
        action: 'TREASURY_REDOTPAY_SCHEDULED',
        entityType: 'redotpay_batch',
        entityId: batchId,
        summary,
        severity: 'info',
      });

      await onRefreshAdmin();
      setActionNotice(
        `Lote ${batchId} (${formatUsd(amount)}) agendado com sucesso para encaminhamento após 24h na conta RedotPay ${EMK_REDOTPAY_TREASURY.accountUid} (Cartão ${EMK_REDOTPAY_TREASURY.cardMasked}).`
      );
    } catch {
      setAuditError(
        'Não foi possível gravar o agendamento T+24h no registo imutável da plataforma.'
      );
    } finally {
      setScheduling(false);
    }
  };

  const handleConfirmSettlement = async () => {
    if (!settlingBatch) return;
    setConfirmingSettle(true);
    setAuditError(null);
    setActionNotice(null);

    try {
      const cleanRef =
        settlementRef.trim().replace(/[|]/g, '-').slice(0, 60) ||
        `RDP-${Date.now().toString().slice(-6)}`;
      const summary = `SETTLED:${settlingBatch.batchId}|USD:${settlingBatch.amountUsd.toFixed(2)}|UID:${EMK_REDOTPAY_TREASURY.accountUid}|CARD:****${EMK_REDOTPAY_TREASURY.cardLast4}|REF:${cleanRef}`;

      await logAuditEvent({
        user,
        action: 'TREASURY_REDOTPAY_SETTLED',
        entityType: 'redotpay_batch',
        entityId: settlingBatch.batchId,
        summary,
        severity: 'info',
      });

      setSettlingBatch(null);
      setSettlementRef('');
      await onRefreshAdmin();
      setActionNotice(
        `Liquidação confirmada na RedotPay (${EMK_REDOTPAY_TREASURY.accountUid}) · Referência ${cleanRef}.`
      );
    } catch {
      setAuditError('Falha ao registar confirmação de liquidação RedotPay.');
    } finally {
      setConfirmingSettle(false);
    }
  };

  const handleExportBatchOrder = (batch: ParsedRedotPayBatch) => {
    const payload = {
      platform: 'EMK MUSIC PRO — Agente VAULT Tesoureiro',
      batchId: batch.batchId,
      amountUsd: batch.amountUsd,
      destination: {
        provider: EMK_REDOTPAY_TREASURY.providerName,
        accountUid: EMK_REDOTPAY_TREASURY.accountUid,
        cardMasked: EMK_REDOTPAY_TREASURY.cardMasked,
      },
      scheduledAt: new Date(batch.scheduledAtMs).toISOString(),
      releaseAfter24hAt: new Date(batch.releaseAtMs).toISOString(),
      status: batch.status,
      settledRef: batch.settledRef || null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ordem-redotpay-${batch.batchId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fetchAdminRedotPayCard = useCallback(async () => {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/treasury-agent', {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error('Não foi possível obter os dados protegidos do cartão.');
    }
    return (await res.json()) as {
      accountUid: string;
      cardFormatted: string;
      cardDigits: string;
    };
  }, [user]);

  const handleToggleRevealCard = async () => {
    if (revealedCard) {
      setRevealedCard(null);
      return;
    }
    setLoadingCard(true);
    setAuditError(null);
    try {
      const data = await fetchAdminRedotPayCard();
      setRevealedCard({
        cardFormatted: data.cardFormatted,
        cardDigits: data.cardDigits,
      });
    } catch {
      setAuditError(
        'Não foi possível revelar os dígitos completos do cartão RedotPay.'
      );
    } finally {
      setLoadingCard(false);
    }
  };

  const handleCopyCardDigits = async () => {
    setLoadingCard(true);
    setAuditError(null);
    try {
      const digits =
        revealedCard?.cardDigits || (await fetchAdminRedotPayCard()).cardDigits;
      await copyValue('card', digits);
    } catch {
      setAuditError(
        'Não foi possível copiar o número do cartão RedotPay.'
      );
    } finally {
      setLoadingCard(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Agent VAULT Hero & RedotPay Destination Vault Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 emk-glass rounded-2xl border border-cyan-500/30 p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center shadow-[0_0_24px_-6px_rgba(34,211,238,0.6)]">
                <Bot className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <p className="text-[11px] font-mono text-cyan-300">
                  AGENTE TESOUREIRO AUTÓNOMO · VAULT T+24H
                </p>
                <h3 className="text-lg font-bold text-slate-50">
                  Gestão de Ganhos &amp; Encaminhamento RedotPay (24h)
                </h3>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-mono text-emerald-300">
              <Lock className="w-3 h-3" />
              EXCLUSIVO ADMIN
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            O <strong className="text-cyan-300">Agente VAULT</strong> audita automaticamente os ganhos reais da plataforma (assinaturas, transações e royalties), aplica a quarentena obrigatória de <strong className="text-amber-300">24 horas (T+24h)</strong> contra estornos e prepara ordens imutáveis de encaminhamento direto para a tua conta oficial <strong className="text-slate-100">RedotPay</strong>.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <p className="text-[10px] font-mono text-slate-500">GANHOS BRUTOS</p>
              <p className="text-sm font-bold font-mono text-slate-100 mt-0.5 tabular-nums">
                {formatUsd(financials.totalPlatformGrossUsd)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <p className="text-[10px] font-mono text-amber-400">FILA T+24H</p>
              <p className="text-sm font-bold font-mono text-amber-300 mt-0.5 tabular-nums">
                {formatUsd(financials.inQuarantine24hUsd)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <p className="text-[10px] font-mono text-emerald-400">LIQUIDADO</p>
              <p className="text-sm font-bold font-mono text-emerald-300 mt-0.5 tabular-nums">
                {formatUsd(financials.alreadySettledUsd)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/35">
              <p className="text-[10px] font-mono text-cyan-300">ELEGÍVEL AGORA</p>
              <p className="text-sm font-bold font-mono text-cyan-200 mt-0.5 tabular-nums">
                {formatUsd(financials.eligibleToRouteUsd)}
              </p>
            </div>
          </div>
        </div>

        {/* Protected RedotPay Destination Card */}
        <div className="lg:col-span-5 rounded-2xl border border-amber-500/35 bg-gradient-to-br from-slate-900 via-slate-950 to-black p-6 flex flex-col justify-between space-y-4 shadow-[0_20px_50px_rgba(3,10,28,0.85)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-amber-400" />
              <span className="text-xs font-bold tracking-wide text-amber-300 uppercase">
                {EMK_REDOTPAY_TREASURY.providerName} · Conta de Destino
              </span>
            </div>
            <span className="text-[10px] font-mono text-cyan-300 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              T+{EMK_REDOTPAY_TREASURY.settlementDelayHours}H
            </span>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-mono text-slate-500">
                  CONTA / UID REDOTPAY
                </p>
                <p className="text-base font-bold font-mono text-slate-50 tracking-wider">
                  {EMK_REDOTPAY_TREASURY.accountUid}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void copyValue('uid', EMK_REDOTPAY_TREASURY.accountUid)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded-lg hover:border-cyan-500/40 cursor-pointer"
              >
                {copiedKey === 'uid' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copiar UID
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-mono text-slate-500">
                  CARTÃO REDOTPAY VINCULADO
                </p>
                <p className="text-sm font-bold font-mono text-amber-200 tracking-widest mt-0.5">
                  {revealedCard
                    ? revealedCard.cardFormatted
                    : EMK_REDOTPAY_TREASURY.cardMasked}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={loadingCard}
                  onClick={() => void handleToggleRevealCard()}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
                  title={
                    revealedCard
                      ? 'Ocultar número do cartão'
                      : 'Revelar cartão (Admin)'
                  }
                >
                  {loadingCard ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : revealedCard ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={loadingCard}
                  onClick={() => void handleCopyCardDigits()}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-amber-300 cursor-pointer disabled:opacity-50"
                  title="Copiar número do cartão"
                >
                  {copiedKey === 'card' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Os dados completos do cartão ficam visíveis apenas na sessão autenticada do Administrador e são mascarados automaticamente nos registos de auditoria e nas análises de IA.
          </p>
        </div>
      </div>

      {/* Notices & Errors */}
      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/60 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {actionNotice}
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-300 hover:text-emerald-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {auditError && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            {auditError}
          </span>
          <button
            type="button"
            onClick={() => setAuditError(null)}
            className="text-rose-300 hover:text-rose-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* AI Audit + Schedule 24h Batch Controls */}
      <div className="emk-glass rounded-2xl border border-slate-800/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              Auditoria IA &amp; Agendamento de Encaminhamento T+24h
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Executa o Agente VAULT para validar liquidez, passivo de artistas ({formatUsd(financials.pendingArtistPayoutsUsd)}) e gerar o lote de repasse RedotPay com janela de 24h.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshAdmin()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:border-cyan-500/40 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
            Sincronizar Saldos
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Valor do Lote a Encaminhar (USD)
            </label>
            <div className="relative">
              <DollarSign className="w-3.5 h-3.5 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                min="0"
                step="0.01"
                value={batchAmountInput}
                onChange={(e) => setBatchAmountInput(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-500/50"
              />
            </div>
          </div>

          <div className="md:col-span-5">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Instrução / Nota para o Agente VAULT (opcional)
            </label>
            <input
              type="text"
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Ex: Reservar 20% para pagamentos de artistas desta semana..."
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div className="md:col-span-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={auditing}
              onClick={() => void handleRunVaultAudit()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-cyan-200 bg-slate-900 border border-cyan-500/40 rounded-lg hover:bg-cyan-500/15 cursor-pointer disabled:opacity-50"
            >
              {auditing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bot className="w-3.5 h-3.5" />
              )}
              {auditing ? 'A Auditar...' : 'Auditar com IA'}
            </button>

            <button
              type="button"
              disabled={scheduling}
              onClick={() => void handleSchedule24hBatch()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold emk-cta-primary rounded-lg cursor-pointer disabled:opacity-50"
            >
              {scheduling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              Agendar T+24h
            </button>
          </div>
        </div>

        {/* AI Audit Output Panel */}
        {auditResult && (
          <div className="mt-4 pt-4 border-t border-slate-800/80 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-cyan-500/30 space-y-1">
                <p className="text-[10px] font-mono text-slate-500">
                  VEREDITO AGENTE VAULT
                </p>
                <p
                  className={`text-sm font-bold font-mono ${
                    auditResult.verdict === 'APROVADO_24H'
                      ? 'text-emerald-300'
                      : auditResult.verdict === 'REVISAO_RECOMENDADA'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {auditResult.verdict} · Risco {auditResult.riskScore}/100
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-emerald-500/30 space-y-1">
                <p className="text-[10px] font-mono text-slate-500">
                  RECOMENDADO ENCAMINHAR (24H)
                </p>
                <p className="text-sm font-bold font-mono text-emerald-300">
                  {formatUsd(auditResult.recommendedRouteUsd)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-amber-500/30 space-y-1">
                <p className="text-[10px] font-mono text-slate-500">
                  RESERVA PRUDENCIAL EMK
                </p>
                <p className="text-sm font-bold font-mono text-amber-300">
                  {formatUsd(auditResult.recommendedReserveUsd)}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
              <p className="text-xs font-bold text-slate-100">
                Parecer Executivo do Tesoureiro IA
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                {auditResult.executiveSummary}
              </p>
              <p className="text-[11px] text-cyan-200 pt-1">
                <strong>Instruções de Execução RedotPay:</strong>{' '}
                {auditResult.dispatchInstructions}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {auditResult.clearingChecklist24h.map((chk, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">
                      {chk.step}
                    </span>
                    <span className="text-[10px] font-mono text-cyan-300">
                      {chk.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{chk.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Live 24-Hour Clearing & Settlement Queue (Persisted in Firestore) */}
      <div className="emk-glass rounded-2xl border border-slate-800/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Fila de Encaminhamento RedotPay (Janela Obrigatória de 24h)
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Cada lote fica em quarentena automática de 24h; ao zerar a contagem, fica pronto para confirmação e liquidação final na conta RedotPay {EMK_REDOTPAY_TREASURY.accountUid}.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {batches.length} lote(s) registados
          </span>
        </div>

        {batches.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">
              Nenhum lote T+24h agendado ainda
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Clica em &ldquo;Auditar com IA&rdquo; e depois em &ldquo;Agendar T+24h&rdquo; para iniciar o primeiro encaminhamento de ganhos para a conta RedotPay {EMK_REDOTPAY_TREASURY.accountUid}.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {batches.map((batch) => {
              const remainingMs = Math.max(0, batch.releaseAtMs - nowMs);
              return (
                <div
                  key={batch.batchId}
                  className="p-4 rounded-xl bg-slate-950/85 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold font-mono text-slate-100">
                        {batch.batchId}
                      </span>
                      <span className="text-sm font-bold font-mono text-emerald-300">
                        {formatUsd(batch.amountUsd)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          batch.status === 'settled'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                            : batch.status === 'ready_to_settle'
                              ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                        }`}
                      >
                        {batch.status === 'settled'
                          ? `LIQUIDADO · REF ${batch.settledRef}`
                          : batch.status === 'ready_to_settle'
                            ? '24H CONCLUÍDAS — PRONTO REDOTPAY'
                            : `QUARENTENA 24H · ${formatCountdown(remainingMs)}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Destino: RedotPay UID {EMK_REDOTPAY_TREASURY.accountUid} · Cartão{' '}
                      {EMK_REDOTPAY_TREASURY.cardMasked} · Liberação:{' '}
                      {new Date(batch.releaseAtMs).toLocaleString('pt-PT')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportBatchOrder(batch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-700 rounded-lg hover:border-cyan-500/40 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Ordem
                    </button>

                    {batch.status !== 'settled' && (
                      <button
                        type="button"
                        disabled={batch.status === 'quarantine_24h'}
                        onClick={() => {
                          setSettlingBatch(batch);
                          setSettlementRef('');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                          batch.status === 'ready_to_settle'
                            ? 'emk-cta-primary cursor-pointer'
                            : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                        title={
                          batch.status === 'quarantine_24h'
                            ? 'Disponível assim que a contagem de 24 horas terminar'
                            : 'Confirmar transferência concluída na RedotPay'
                        }
                      >
                        <Send className="w-3.5 h-3.5" />
                        {batch.status === 'ready_to_settle'
                          ? 'Confirmar Liquidação RedotPay'
                          : 'Aguardando 24h'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirm RedotPay Settlement Modal */}
      {settlingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/85 backdrop-blur-md"
            onClick={() => !confirmingSettle && setSettlingBatch(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar Liquidação RedotPay"
            className="relative z-10 w-full max-w-md emk-glass rounded-2xl border border-cyan-500/35 p-6 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-50">
                Confirmar Encaminhamento RedotPay Concluído
              </h3>
              <p className="text-xs text-slate-400">
                Regista a referência da transferência concluída para o lote{' '}
                <strong className="text-slate-100">{settlingBatch.batchId}</strong> (
                {formatUsd(settlingBatch.amountUsd)}) na conta RedotPay{' '}
                {EMK_REDOTPAY_TREASURY.accountUid}.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Referência / ID da Transação RedotPay
              </label>
              <input
                type="text"
                value={settlementRef}
                onChange={(e) => setSettlementRef(e.target.value)}
                placeholder="Ex: RDP-2027-88412"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-500/50"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={confirmingSettle}
                onClick={() => setSettlingBatch(null)}
                className="px-3.5 py-2 text-xs text-slate-300 bg-slate-900 border border-slate-700 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={confirmingSettle}
                onClick={() => void handleConfirmSettlement()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer disabled:opacity-50"
              >
                {confirmingSettle && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Registar Liquidação
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
