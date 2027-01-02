'use client';

import React, { useEffect, useState, useCallback } from 'react';
import type { User } from 'firebase/auth';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  FileSearch,
  RefreshCw,
  Trash2,
  TrendingUp,
  ClipboardCheck,
  Landmark,
  Mail,
  Send,
  ExternalLink,
  Bot,
  Zap,
  Disc3,
} from 'lucide-react';
import {
  adminProcessPayout,
  adminReviewIbanActivation,
  adminUpdateKycStatus,
  adminUpdateReleaseStatus,
  cleanupAdminQuickDistributionTest,
  deleteEntityDocument,
  fetchAdminOverview,
  runAdminQuickDistributionTest,
  type AdminOverviewData,
  type AdminQuickTestResult,
} from '@/lib/emk-store';
import { formatUsd, type SubscriptionDoc } from '@/lib/emk-types';
import {
  DEFAULT_EXCHANGE_RATES,
  EMK_ADMIN_EMAIL,
  EMK_BUSINESS_EMAIL,
  EMK_FIXED_IBANS,
  convertUsdToCurrency,
} from '@/lib/payment-config';
import {
  buildNotificationMailtoHref,
  dispatchKeilaPaymentNotification,
} from '@/lib/payment-notifications';
import { AdminEarningsDashboard } from './AdminEarningsDashboard';
import { TreasuryRedotPayAgent } from './TreasuryRedotPayAgent';

interface AdminModuleProps {
  user: User;
  onRefreshParent: () => Promise<void>;
}

export function AdminModule({ user, onRefreshParent }: AdminModuleProps) {
  const [adminData, setAdminData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [adminView, setAdminView] = useState<'earnings' | 'treasury' | 'operations'>('earnings');
  const [testTrackCount, setTestTrackCount] = useState<1 | 3 | 5>(1);
  const [testingFlow, setTestingFlow] = useState(false);
  const [lastQuickTest, setLastQuickTest] = useState<AdminQuickTestResult | null>(null);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminOverview();
      setAdminData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchAdminOverview();
        if (!cancelled) {
          setAdminData(res);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading || !adminData) {
    return (
      <div className="p-8 rounded-xl bg-zinc-900/80 border border-zinc-800 text-sm text-zinc-400">
        A carregar consola global de administração EMK Business...
      </div>
    );
  }

  const pendingKyc = adminData.profiles.filter(
    (p) => p.verificationStatus === 'pending'
  );
  const openPayouts = adminData.payouts.filter(
    (p) => p.status === 'requested' || p.status === 'under_review' || p.status === 'approved'
  );
  const pendingIbanSubs = adminData.subscriptions.filter(
    (s) => s.status === 'pending_approval'
  );
  const keilaPaymentNotifications = adminData.auditLogs.filter(
    (log) => log.action === 'KEILA_PAYMENT_NOTIFICATION'
  );
  const totalPendingOps =
    pendingKyc.length + openPayouts.length + pendingIbanSubs.length;

  function buildSubNotificationPayload(
    sub: SubscriptionDoc,
    eventType: 'admin_decision' | 'manual_resend',
    verdict: string,
    extraNote?: string
  ) {
    const note = sub.gatewayNote || '';
    const matchedIban =
      EMK_FIXED_IBANS.find(
        (acc) => note.includes(acc.iban) || note.includes(acc.slotLabel)
      ) || EMK_FIXED_IBANS[0];
    const ownerProfile = adminData?.profiles.find((p) => p.id === sub.ownerId);
    const refMatch = note.match(/Ref:\s*([^|·]+)/i);
    const transferRef = refMatch?.[1]?.trim() || sub.id;
    const amountAoa = convertUsdToCurrency(
      sub.priceUsd,
      'AOA',
      DEFAULT_EXCHANGE_RATES
    );

    return {
      eventType,
      planName: `Plano ${sub.planCode}`,
      ibanSlot: matchedIban.slotLabel,
      ibanNumber: matchedIban.iban,
      originCurrency: 'USD' as const,
      originAmount: sub.priceUsd,
      amountAoa,
      payerName: ownerProfile?.displayName || ownerProfile?.email || sub.ownerId,
      transferRef,
      keilaVerdict: verdict,
      subscriptionId: sub.id,
      extraNote: extraNote || note.slice(0, 220),
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">
            Controle de Administração EMK Business
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Gestão global, aprovações KYC, controlo financeiro de levantamentos, moderação de catálogo e auditoria imutável (audit_logs).
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdmin}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
          Atualizar Consola
        </button>
      </div>

      {/* Quick End-to-End Distribution Test Card ($0 Admin Free Flow) */}
      <div className="p-5 rounded-xl bg-zinc-900/90 border border-emerald-800/50 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Zap className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-zinc-100">
                Teste Rápido de Distribuição Completa ($0 · Sem Custos)
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Executa todo o fluxo ponta a ponta numa só ação: cria artista, lançamento com UPC, faixas WAV 24-bit com ISRC, créditos e entrega nas 8 lojas parceiras com custo $0.00.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Quantidade de faixas para o teste"
              className="inline-flex items-center p-1 bg-zinc-950 border border-zinc-800 rounded-lg"
            >
              {([1, 3, 5] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  disabled={testingFlow || busy}
                  onClick={() => setTestTrackCount(cnt)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    testTrackCount === cnt
                      ? 'bg-zinc-800 text-emerald-400 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {cnt === 1 ? '1 Faixa' : cnt === 3 ? '3 Faixas (EP)' : '5 Faixas (Álbum)'}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={testingFlow || busy}
              onClick={async () => {
                setTestingFlow(true);
                setFeedback(null);
                try {
                  const res = await runAdminQuickDistributionTest(user, {
                    trackCount: testTrackCount,
                  });
                  if (res) {
                    setLastQuickTest(res);
                    await Promise.all([loadAdmin(), onRefreshParent()]);
                    setFeedback(
                      `Fluxo completo concluído sem custos ($0.00): "${res.releaseTitle}" (${res.tracks.length} faixa(s), UPC ${res.upc}) distribuído em ${res.dsps.length} lojas DSP.`
                    );
                  }
                } finally {
                  setTestingFlow(false);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Zap className="w-3.5 h-3.5" />
              {testingFlow
                ? 'A executar fluxo...'
                : `Testar Fluxo (${testTrackCount} ${testTrackCount === 1 ? 'Faixa' : 'Faixas'} · $0)`}
            </button>
          </div>
        </div>

        {lastQuickTest && (
          <div className="p-4 rounded-lg bg-zinc-950 border border-zinc-800 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-800">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <Disc3 className="w-4 h-4 shrink-0" />
                <span>{lastQuickTest.releaseTitle}</span>
                <span className="font-mono text-zinc-400 font-normal">
                  · UPC {lastQuickTest.upc} · Custo: $0.00
                </span>
              </div>
              <button
                type="button"
                disabled={busy || testingFlow}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await cleanupAdminQuickDistributionTest(lastQuickTest);
                    setLastQuickTest(null);
                    await Promise.all([loadAdmin(), onRefreshParent()]);
                    setFeedback('Registos do teste rápido removidos com sucesso.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-rose-300 bg-rose-950/50 border border-rose-900/60 rounded-md hover:bg-rose-900/50 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                Limpar Dados deste Teste
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-zinc-400">
                  Faixas Validadas (WAV 48kHz / 24-bit · {lastQuickTest.tracks.length})
                </p>
                {lastQuickTest.tracks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 text-zinc-200 font-mono text-[11px]"
                  >
                    <span className="truncate font-sans">
                      #{String(t.trackNumber).padStart(2, '0')} · {t.title}
                    </span>
                    <span className="text-amber-400 shrink-0">{t.isrc}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-zinc-400">
                  Lojas DSP Entregues ({lastQuickTest.dsps.length} · 0% Comissão Admin)
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  {lastQuickTest.dsps.join(' · ')}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-navigation between Executive Earnings Dashboard and Operations/Governance */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="inline-flex items-center p-1 bg-zinc-900 border border-zinc-800 rounded-lg">
          <button
            type="button"
            onClick={() => setAdminView('earnings')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              adminView === 'earnings'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Dashboard de Ganhos
          </button>
          <button
            type="button"
            onClick={() => setAdminView('treasury')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              adminView === 'treasury'
                ? 'bg-cyan-400 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Agente IA RedotPay (24h)
          </button>
          <button
            type="button"
            onClick={() => setAdminView('operations')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              adminView === 'operations'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Operações, KYC & Auditoria
            {totalPendingOps > 0 && (
              <span className="font-mono tabular-nums opacity-80">
                ({totalPendingOps})
              </span>
            )}
          </button>
        </div>
        <span className="text-xs text-zinc-500 font-mono tabular-nums">
          {adminData.profiles.length} contas · {adminData.releases.length} lançamentos · {adminData.auditLogs.length} eventos
        </span>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {adminView === 'earnings' ? (
        <AdminEarningsDashboard adminData={adminData} />
      ) : adminView === 'treasury' ? (
        <TreasuryRedotPayAgent
          user={user}
          adminData={adminData}
          onRefreshAdmin={async () => {
            await Promise.all([loadAdmin(), onRefreshParent()]);
          }}
        />
      ) : (
        <>
          {/* Global Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">Contas Registadas</p>
          <p className="text-2xl font-bold font-mono text-zinc-100 tabular-nums mt-1">
            {adminData.profiles.length}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">KYC Pendentes</p>
          <p className="text-2xl font-bold font-mono text-amber-400 tabular-nums mt-1">
            {pendingKyc.length}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">Levantamentos em Aberto</p>
          <p className="text-2xl font-bold font-mono text-amber-400 tabular-nums mt-1">
            {openPayouts.length}
          </p>
        </div>
        <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800">
          <p className="text-xs text-zinc-400">Registos de Auditoria</p>
          <p className="text-2xl font-bold font-mono text-zinc-100 tabular-nums mt-1">
            {adminData.auditLogs.length}
          </p>
        </div>
      </div>

      {/* Keila Payment Email Notifications Inbox */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Notificações de Pagamento por Email — Keila IA ({keilaPaymentNotifications.length})
            </h3>
          </div>
          <span className="text-xs font-mono text-amber-400">
            {EMK_BUSINESS_EMAIL} · {EMK_ADMIN_EMAIL}
          </span>
        </div>

        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-400">
          <Bot className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p>
            Após cada pagamento IBAN ou validação de comprovativo, a Keila redige e envia automaticamente o alerta para{' '}
            <span className="text-zinc-200 font-mono">{EMK_BUSINESS_EMAIL}</span> e para o administrador{' '}
            <span className="text-zinc-200 font-mono">{EMK_ADMIN_EMAIL}</span>. Para envio externo em segundo plano para a caixa de entrada, configura{' '}
            <span className="text-zinc-300 font-mono">SMTP_USER</span> + <span className="text-zinc-300 font-mono">SMTP_PASS</span> (ou{' '}
            <span className="text-zinc-300 font-mono">RESEND_API_KEY</span>) nas variáveis do servidor.
          </p>
        </div>

        {keilaPaymentNotifications.length === 0 ? (
          <p className="text-xs text-zinc-500 py-3">
            Ainda não existem notificações de pagamento emitidas pela Keila. Assim que um artista submeter um pagamento IBAN ou validar um comprovativo, o alerta aparecerá aqui e será enviado por email.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800 text-xs">
            {keilaPaymentNotifications.slice(0, 15).map((notif) => {
              const isEmailSent = notif.summary.startsWith('[Email Enviado]');
              const cleanSummary = notif.summary
                .replace(/^\[Email Enviado\]\s*/i, '')
                .replace(/^\[Painel ADM · Configurar SMTP\/Resend\]\s*/i, '');
              const mailtoHref = buildNotificationMailtoHref({
                subject: `[EMK Pagamento] Alerta Keila · ${notif.entityId}`,
                body: `Notificação de pagamento EMK MUSIC PRO\n\nRegistado por: ${notif.actorEmail}\nResumo Keila: ${cleanSummary}`,
              });

              return (
                <div
                  key={notif.id}
                  className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-semibold ${
                          isEmailSent ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {isEmailSent
                          ? 'Email Enviado (EMK + ADM)'
                          : 'Alerta no Painel ADM (aguarda SMTP/Resend)'}
                      </span>
                      <span className="text-zinc-500">·</span>
                      <span className="text-zinc-300 font-mono">{notif.actorEmail}</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed break-words">
                      {cleanSummary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={mailtoHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                      Abrir no Email
                    </a>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Excluir notificação de pagamento"
                      title="Excluir notificação"
                      onClick={async () => {
                        setBusy(true);
                        await deleteEntityDocument('audit_logs', notif.id);
                        await loadAdmin();
                        setFeedback('Notificação de pagamento removida.');
                        setBusy(false);
                      }}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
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

      {/* IBAN Plan Activation Approvals */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Ativações de Planos via IBAN ({pendingIbanSubs.length} pendente(s) · {adminData.subscriptions.length} total)
            </h3>
          </div>
          <span className="text-xs font-mono text-zinc-500">
            IBAN 1 / IBAN 2 EMK
          </span>
        </div>

        {adminData.subscriptions.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4">
            Nenhum pedido de ativação de plano submetido globalmente.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800 text-xs">
            {adminData.subscriptions.map((sub) => {
              const matchingTx = adminData.transactions.find(
                (t) =>
                  t.ownerId === sub.ownerId &&
                  t.amountUsd === sub.priceUsd &&
                  t.status === 'pending_gateway'
              );
              return (
                <div
                  key={sub.id}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-zinc-100">
                      {sub.planCode} · {formatUsd(sub.priceUsd)} ({sub.royaltySharePct}% royalties) ·{' '}
                      <span
                        className={
                          sub.status === 'active_sandbox'
                            ? 'text-emerald-400'
                            : sub.status === 'pending_approval'
                              ? 'text-amber-400'
                              : 'text-rose-400'
                        }
                      >
                        {sub.status === 'active_sandbox'
                          ? 'Ativo'
                          : sub.status === 'pending_approval'
                            ? 'Aguarda Confirmação IBAN'
                            : 'Recusado'}
                      </span>
                    </p>
                    <p className="text-zinc-400 font-mono text-[11px] break-all">
                      {sub.gatewayNote || 'Sem nota de transferência registada'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {sub.status === 'pending_approval' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            await adminReviewIbanActivation(
                              user,
                              sub,
                              'approve',
                              matchingTx?.id
                            );
                            const notifRes = await dispatchKeilaPaymentNotification(
                              user,
                              buildSubNotificationPayload(
                                sub,
                                'admin_decision',
                                'Pagamento IBAN confirmado e plano ativado pelo ADM'
                              )
                            );
                            await loadAdmin();
                            await onRefreshParent();
                            setFeedback(
                              `Pagamento IBAN confirmado e plano ${sub.planCode} ativado. ${notifRes.deliveryNote}`
                            );
                            setBusy(false);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg hover:bg-emerald-400 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmar IBAN & Ativar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            await adminReviewIbanActivation(
                              user,
                              sub,
                              'reject',
                              matchingTx?.id
                            );
                            const notifRes = await dispatchKeilaPaymentNotification(
                              user,
                              buildSubNotificationPayload(
                                sub,
                                'admin_decision',
                                'Pedido de ativação IBAN recusado pelo ADM'
                              )
                            );
                            await loadAdmin();
                            await onRefreshParent();
                            setFeedback(
                              `Pedido de ativação IBAN (${sub.id}) recusado. ${notifRes.deliveryNote}`
                            );
                            setBusy(false);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-rose-950 text-rose-200 border border-rose-800 rounded-lg hover:bg-rose-900 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Recusar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        const notifRes = await dispatchKeilaPaymentNotification(
                          user,
                          buildSubNotificationPayload(
                            sub,
                            'manual_resend',
                            sub.status === 'active_sandbox'
                              ? 'Plano ativo (reenvio ADM)'
                              : sub.status === 'pending_approval'
                                ? 'Aguarda confirmação IBAN (reenvio ADM)'
                                : 'Recusado (reenvio ADM)'
                          )
                        );
                        await loadAdmin();
                        setFeedback(notifRes.deliveryNote);
                        setBusy(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-300 border border-amber-500/40 rounded-lg hover:bg-amber-500/10 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Notificar Email
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Excluir subscrição"
                      title="Excluir subscrição"
                      onClick={async () => {
                        setBusy(true);
                        await deleteEntityDocument('subscriptions', sub.id);
                        await loadAdmin();
                        await onRefreshParent();
                        setFeedback(`Subscrição ${sub.id} excluída.`);
                        setBusy(false);
                      }}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Financial Payouts Control */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <h3 className="text-sm font-semibold text-zinc-100">
          Controlo Financeiro — Pedidos de Levantamento ({adminData.payouts.length})
        </h3>
        {adminData.payouts.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4">
            Nenhum pedido de levantamento submetido globalmente.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800 text-xs">
            {adminData.payouts.map((p) => (
              <div
                key={p.id}
                className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-zinc-100">
                    {p.artistName} · {formatUsd(p.amountUsd)} ({p.method})
                  </p>
                  <p className="text-zinc-400">
                    {p.destinationLabel} · <span className="font-mono">{p.destinationAccount}</span> · Estado: <span className="text-amber-400">{p.status}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {p.status !== 'paid' && p.status !== 'rejected' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          await adminProcessPayout(
                            user,
                            p,
                            'paid',
                            'Liquidado e reconciliado pelo controlo financeiro EMK.'
                          );
                          await loadAdmin();
                          await onRefreshParent();
                          setFeedback(`Levantamento ${p.id} marcado como pago.`);
                          setBusy(false);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg hover:bg-emerald-400 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Marcar Pago
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          await adminProcessPayout(
                            user,
                            p,
                            'rejected',
                            'Rejeitado em auditoria — valor estornado no ledger.'
                          );
                          await loadAdmin();
                          await onRefreshParent();
                          setFeedback(
                            `Levantamento ${p.id} rejeitado e crédito de estorno lançado no ledger imutável.`
                          );
                          setBusy(false);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-rose-950 text-rose-200 border border-rose-800 rounded-lg hover:bg-rose-900 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Rejeitar + Estornar
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Excluir pedido de levantamento"
                    title="Excluir levantamento"
                    onClick={async () => {
                      setBusy(true);
                      await deleteEntityDocument('payout_requests', p.id);
                      await loadAdmin();
                      await onRefreshParent();
                      setFeedback(`Levantamento ${p.id} excluído.`);
                      setBusy(false);
                    }}
                    className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* KYC & Accounts Moderation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Verificações KYC & Contas ({adminData.profiles.length})
            </h3>
          </div>
          <div className="divide-y divide-zinc-800 text-xs">
            {adminData.profiles.map((prof) => (
              <div
                key={prof.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-100 truncate">
                    {prof.displayName} ({prof.role})
                  </p>
                  <p className="text-zinc-500 truncate">
                    {prof.email} · KYC: {prof.verificationStatus}
                    {prof.kycDocumentRef ? ` · ${prof.kycDocumentRef}` : ''}
                  </p>
                </div>
                {prof.verificationStatus === 'pending' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await adminUpdateKycStatus(user, prof.id, 'verified');
                        await loadAdmin();
                        await onRefreshParent();
                        setFeedback(`KYC de ${prof.displayName} aprovado.`);
                        setBusy(false);
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500 text-zinc-950 rounded cursor-pointer"
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await adminUpdateKycStatus(user, prof.id, 'rejected');
                        await loadAdmin();
                        await onRefreshParent();
                        setFeedback(`KYC de ${prof.displayName} rejeitado.`);
                        setBusy(false);
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-rose-950 text-rose-200 border border-rose-800 rounded cursor-pointer"
                    >
                      Rejeitar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Global Catalog Moderation */}
        <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-100">
            Moderação Global de Lançamentos ({adminData.releases.length})
          </h3>
          <div className="divide-y divide-zinc-800 text-xs">
            {adminData.releases.map((rel) => (
              <div
                key={rel.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-100 truncate">
                    {rel.title}
                  </p>
                  <p className="text-zinc-500 truncate">
                    {rel.artistName} · UPC {rel.upc} · {rel.status}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {rel.status !== 'taken_down' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await adminUpdateReleaseStatus(user, rel, 'taken_down');
                        await loadAdmin();
                        await onRefreshParent();
                        setFeedback(`Lançamento "${rel.title}" retirado por ação administrativa.`);
                        setBusy(false);
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-rose-300 bg-rose-950/70 border border-rose-800/70 rounded shrink-0 cursor-pointer"
                    >
                      Retirada Admin
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Excluir lançamento ${rel.title}`}
                    title="Excluir lançamento"
                    onClick={async () => {
                      setBusy(true);
                      await deleteEntityDocument('releases', rel.id);
                      await loadAdmin();
                      await onRefreshParent();
                      setFeedback(`Lançamento "${rel.title}" excluído.`);
                      setBusy(false);
                    }}
                    className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex items-center gap-2">
          <FileSearch className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-zinc-100">
            Registo Imutável de Auditoria (audit_logs)
          </h3>
        </div>

        {adminData.auditLogs.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4">Sem eventos registados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2 pr-4 font-medium">Ação</th>
                  <th className="py-2 pr-4 font-medium">Ator</th>
                  <th className="py-2 pr-4 font-medium">Entidade</th>
                  <th className="py-2 pr-4 font-medium">Resumo</th>
                  <th className="py-2 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {adminData.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono text-amber-400 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 pr-4 text-zinc-300 whitespace-nowrap">
                      {log.actorEmail}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-500 whitespace-nowrap">
                      {log.entityType}
                    </td>
                    <td className="py-2.5 pr-4 text-zinc-400">{log.summary}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Excluir registo de auditoria"
                        title="Excluir registo"
                        onClick={async () => {
                          setBusy(true);
                          await deleteEntityDocument('audit_logs', log.id);
                          await loadAdmin();
                          setFeedback('Registo de auditoria excluído.');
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
