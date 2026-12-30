'use client';

import React, { useState, useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  Layers,
  Check,
  CreditCard,
  CheckCircle2,
  Trash2,
  Landmark,
  ArrowRightLeft,
  Copy,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { EMK_PLANS, formatUsd, type PlanDefinition } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  activateAdminFreePass,
  deleteEntityDocument,
  requestIbanPlanActivation,
} from '@/lib/emk-store';
import {
  DEFAULT_EXCHANGE_RATES,
  EMK_FIXED_IBANS,
  convertCurrencyToAoa,
  convertUsdToCurrency,
  formatAoa,
  formatByCurrency,
  formatEur,
  getIbanById,
  type EmkIbanId,
  type ExchangeRates,
  type PaymentCurrency,
} from '@/lib/payment-config';
import { KeilaPaymentAssistant } from './KeilaPaymentAssistant';
import { RealtimeCurrencyWidget } from './RealtimeCurrencyWidget';
import { dispatchKeilaPaymentNotification } from '@/lib/payment-notifications';

interface SubscriptionsModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}

type BillingTab = 'plans' | 'converter' | 'history';

export function SubscriptionsModule({
  user,
  isAdmin = false,
  data,
  onRefresh,
}: SubscriptionsModuleProps) {
  const [activeTab, setActiveTab] = useState<BillingTab>('plans');
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>('artist_pro');
  const [originCurrency, setOriginCurrency] = useState<PaymentCurrency>('AOA');
  const [rates, setRates] = useState<ExchangeRates>(DEFAULT_EXCHANGE_RATES);

  // Converter tab state (for international USD / EUR -> AOA conversion)
  const [convCurrency, setConvCurrency] = useState<'USD' | 'EUR'>('USD');
  const [convAmount, setConvAmount] = useState<number>(9.99);

  // Fixed IBAN activation form state
  const [selectedIbanId, setSelectedIbanId] = useState<EmkIbanId>('iban_1');
  const [enteredAoaAmount, setEnteredAoaAmount] = useState<number>(() =>
    convertUsdToCurrency(9.99, 'AOA', DEFAULT_EXCHANGE_RATES)
  );
  const [payerName, setPayerName] = useState<string>(user.displayName || '');
  const [transferRef, setTransferRef] = useState<string>('');
  const [copiedIbanId, setCopiedIbanId] = useState<EmkIbanId | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activationFormRef = useRef<HTMLDivElement | null>(null);

  const activeSub = data.subscriptions[0] || null;
  const selectedPlan: PlanDefinition =
    EMK_PLANS.find((p) => p.code === selectedPlanCode) || EMK_PLANS[2];
  const selectedIban = getIbanById(selectedIbanId);

  // Exact plan price in chosen origin currency and in AOA Kwanzas
  const planOriginAmount = convertUsdToCurrency(
    selectedPlan.priceUsd,
    originCurrency,
    rates
  );
  const planRequiredAoa = convertCurrencyToAoa(
    planOriginAmount,
    originCurrency,
    rates
  );

  // Converter live output
  const converterOutputAoa = convertCurrencyToAoa(
    convAmount,
    convCurrency,
    rates
  );

  const aoaDifference = Math.round(enteredAoaAmount - planRequiredAoa);
  const hasAoaVariance =
    selectedPlan.priceUsd > 0 && Math.abs(aoaDifference) > 5;

  const handleSelectPlanForActivation = (plan: PlanDefinition) => {
    setSelectedPlanCode(plan.code);
    setFeedback(null);
    setErrorMsg(null);
    const nextOrigin = convertUsdToCurrency(plan.priceUsd, originCurrency, rates);
    const nextAoa = convertCurrencyToAoa(nextOrigin, originCurrency, rates);
    setEnteredAoaAmount(nextAoa);
    if (plan.priceUsd > 0) {
      setConvAmount(
        convertUsdToCurrency(plan.priceUsd, convCurrency, rates)
      );
      setTimeout(() => {
        activationFormRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    }
  };

  const handleCurrencySwitch = (nextCurrency: PaymentCurrency) => {
    setOriginCurrency(nextCurrency);
    const nextOrigin = convertUsdToCurrency(
      selectedPlan.priceUsd,
      nextCurrency,
      rates
    );
    const nextAoa = convertCurrencyToAoa(nextOrigin, nextCurrency, rates);
    setEnteredAoaAmount(nextAoa);
    if (nextCurrency === 'USD' || nextCurrency === 'EUR') {
      setConvCurrency(nextCurrency);
      setConvAmount(nextOrigin);
    }
  };

  const handleCopyIban = async (ibanId: EmkIbanId, ibanNumber: string) => {
    try {
      await navigator.clipboard.writeText(ibanNumber);
      setCopiedIbanId(ibanId);
      setTimeout(() => setCopiedIbanId(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleProceedFromConverter = () => {
    setOriginCurrency(convCurrency);
    setEnteredAoaAmount(converterOutputAoa);
    setActiveTab('plans');
    setFeedback(
      `Conversão aplicada: ${formatByCurrency(convAmount, convCurrency)} = ${formatAoa(converterOutputAoa)} prontos para inserir no ${selectedIban.slotLabel} (${selectedIban.iban}).`
    );
    setTimeout(() => {
      activationFormRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
  };

  const handleActivateFreePlan = async (plan: PlanDefinition) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await requestIbanPlanActivation(user, {
        plan,
        ibanSlot: selectedIban.slotLabel,
        ibanNumber: selectedIban.iban,
        originCurrency: 'AOA',
        originAmount: 0,
        amountAoa: 0,
        payerName: user.displayName || 'Titular EMK',
        transferRef: 'PLANO-GRATUITO',
      });
      await onRefresh();
      setFeedback(`Plano "${plan.name}" ativado sem custos.`);
    } finally {
      setBusy(false);
    }
  };

  const hasAdminFreePass = data.subscriptions.some(
    (s) => s.status === 'active_sandbox' && s.priceUsd === 0 && s.royaltySharePct === 100
  );

  const handleActivateAdminPass = async (plan?: PlanDefinition) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await activateAdminFreePass(user, plan);
      await onRefresh();
      setFeedback(
        `Passe Livre de Administrador ativado ($0 · 0 Kz · 100% Royalties · Lançamentos Ilimitados)${plan ? ` — ${plan.name}` : ''}. Não é necessário efetuar qualquer pagamento.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitIbanActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    if (selectedPlan.priceUsd === 0) {
      await handleActivateFreePlan(selectedPlan);
      return;
    }

    if (enteredAoaAmount <= 0) {
      setErrorMsg(
        'Insere o valor transferido em Kwanzas (AOA) para o IBAN selecionado.'
      );
      return;
    }

    if (payerName.trim().length < 2) {
      setErrorMsg('Indica o nome do titular da conta que realizou o pagamento.');
      return;
    }

    if (transferRef.trim().length < 3) {
      setErrorMsg(
        'Indica a referência ou número do comprovativo da transferência bancária.'
      );
      return;
    }

    setBusy(true);
    try {
      const created = await requestIbanPlanActivation(user, {
        plan: selectedPlan,
        ibanSlot: selectedIban.slotLabel,
        ibanNumber: selectedIban.iban,
        originCurrency,
        originAmount: planOriginAmount,
        amountAoa: enteredAoaAmount,
        payerName: payerName.trim(),
        transferRef: transferRef.trim(),
      });
      const notif = await dispatchKeilaPaymentNotification(user, {
        eventType: 'plan_activation',
        planName: selectedPlan.name,
        ibanSlot: selectedIban.slotLabel,
        ibanNumber: selectedIban.iban,
        originCurrency,
        originAmount: planOriginAmount,
        amountAoa: enteredAoaAmount,
        payerName: payerName.trim(),
        transferRef: transferRef.trim(),
        keilaVerdict: 'Aguarda validação ADM',
        subscriptionId: created?.subId,
      });
      setTransferRef('');
      await onRefresh();
      setFeedback(
        `Pedido de ativação "${selectedPlan.name}" registado via ${selectedIban.slotLabel} (${formatAoa(enteredAoaAmount)}). ${notif.deliveryNote}`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">
            Planos, Câmbio & Ativação por IBAN
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Ativação oficial por transferência para IBAN 1 ou IBAN 2, pagamento internacional em Dólares (USD) ou Euros (EUR) com conversão para Kwanzas (AOA) e apoio da assistente IA Keila.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-amber-400 font-medium whitespace-nowrap shrink-0">
          <Landmark className="w-3.5 h-3.5 shrink-0" />
          <span>2 IBANs Oficiais EMK Ativos</span>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="inline-flex flex-wrap items-center p-1 bg-zinc-900 border border-zinc-800 rounded-lg gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'plans'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Planos & Ativação IBAN
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('converter')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'converter'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Conversor USD / EUR → Kwanzas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            Histórico ({data.transactions.length})
          </button>
        </div>

        <span className="text-xs text-zinc-500 font-mono tabular-nums">
          Câmbio ref.: 1 USD = {rates.usdToAoa} Kz · 1 EUR = {rates.eurToAoa} Kz
        </span>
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

      {/* Admin Free Pass Banner (Zero Cost / Zero Commission) */}
      {isAdmin && (
        <div className="p-5 rounded-xl bg-emerald-950/35 border border-emerald-700/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-emerald-300">
                Passe Livre de Administrador EMK — Custo $0 / 0 Kz
              </p>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Como administrador, tens isenção total de pagamento: distribuições ilimitadas em todas as lojas parceiras e <strong className="text-emerald-300">100% dos royalties (0% comissão)</strong> sem precisar de transferência IBAN nem aprovação.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleActivateAdminPass()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {hasAdminFreePass
              ? 'Passe Livre Admin Ativo ($0)'
              : 'Ativar Acesso Admin Ilimitado ($0)'}
          </button>
        </div>
      )}

      {/* Main Split: Left (8 cols) Active Billing View | Right (4 cols) Keila AI Assistant */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {activeTab === 'plans' && (
            <>
              {/* Real-Time USD / EUR -> Kwanzas (AOA) Conversion Widget */}
              <RealtimeCurrencyWidget
                rates={rates}
                onRatesChange={setRates}
                selectedPlan={selectedPlan}
                selectedIban={selectedIban}
                onSelectPlan={(code) => {
                  const found = EMK_PLANS.find((p) => p.code === code);
                  if (found) handleSelectPlanForActivation(found);
                }}
                onSelectIban={(id) => setSelectedIbanId(id)}
                onApplyConversion={({
                  sourceCurrency,
                  sourceAmount,
                  convertedAoa,
                }) => {
                  setOriginCurrency(sourceCurrency);
                  setConvCurrency(sourceCurrency);
                  setConvAmount(sourceAmount);
                  setEnteredAoaAmount(convertedAoa);
                  setFeedback(
                    `Conversão em tempo real aplicada: ${formatByCurrency(sourceAmount, sourceCurrency)} = ${formatAoa(convertedAoa)} prontos para o ${selectedIban.slotLabel} (${selectedIban.iban}).`
                  );
                  setTimeout(() => {
                    activationFormRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }, 60);
                }}
              />

              {/* Plans Selection Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {EMK_PLANS.map((plan) => {
                  const isCurrent = activeSub?.planCode === plan.code;
                  const isSelected = selectedPlan.code === plan.code;
                  const planEur = convertUsdToCurrency(plan.priceUsd, 'EUR', rates);
                  const planAoa = convertUsdToCurrency(plan.priceUsd, 'AOA', rates);

                  return (
                    <div
                      key={plan.code}
                      className={`p-5 rounded-xl border flex flex-col justify-between gap-4 transition-colors ${
                        isSelected
                          ? 'bg-zinc-900 border-amber-500'
                          : 'bg-zinc-900/70 border-zinc-800'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-zinc-100">
                            {plan.name}
                          </h3>
                          <span className="text-[11px] font-medium text-amber-400 whitespace-nowrap">
                            {isCurrent
                              ? activeSub.status === 'pending_approval'
                                ? 'Aguarda IBAN'
                                : 'Plano Atual'
                              : `${plan.royaltySharePct}% Royalties`}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400">{plan.audience}</p>
                        <div className="space-y-0.5">
                          <p className="text-xl font-bold font-mono text-zinc-50 tabular-nums">
                            {isAdmin
                              ? 'Gratuito p/ Admin ($0)'
                              : plan.priceUsd === 0
                                ? 'Gratuito ($0)'
                                : formatAoa(planAoa)}
                          </p>
                          {plan.priceUsd > 0 && (
                            <p className="text-xs font-mono text-zinc-400 tabular-nums">
                              {isAdmin
                                ? `Público: ${formatUsd(plan.priceUsd)} · ${formatAoa(planAoa)} (Isento p/ Admin)`
                                : `${formatUsd(plan.priceUsd)} · ${formatEur(planEur)}${
                                    plan.billingCycle === 'monthly'
                                      ? ' / mês'
                                      : ' / lançamento'
                                  }`}
                            </p>
                          )}
                        </div>
                        <ul className="space-y-1.5 pt-2 border-t border-zinc-800">
                          {plan.limits.map((lim) => (
                            <li
                              key={lim}
                              className="flex items-start gap-2 text-xs text-zinc-300"
                            >
                              <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                              <span>{lim}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {isAdmin ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleActivateAdminPass(plan)}
                          className="w-full py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Ativar Gratuitamente (Admin · $0)
                        </button>
                      ) : plan.priceUsd === 0 ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleActivateFreePlan(plan)}
                          className="w-full py-2.5 text-xs font-semibold rounded-lg bg-zinc-800 text-zinc-100 hover:bg-zinc-700 transition-colors cursor-pointer"
                        >
                          Ativar Plano Gratuito
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectPlanForActivation(plan)}
                          className={`w-full py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                              : 'bg-zinc-950 text-amber-300 border border-amber-500/40 hover:bg-amber-500/10'
                          }`}
                        >
                          {isSelected
                            ? 'IBAN Solicitado Abaixo'
                            : 'Solicitar IBAN para Ativar'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Guided 3-Step IBAN Activation Panel */}
              <div
                ref={activationFormRef}
                className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-zinc-50">
                      Ativação por Transferência IBAN — {selectedPlan.name}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Escolhe a tua moeda, copia o IBAN 1 ou IBAN 2 fixado da EMK e insere o valor transferido em Kwanzas para ativação.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('converter')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-300 bg-zinc-950 border border-amber-500/40 rounded-lg hover:bg-amber-500/10 transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Abrir Conversor Kz
                  </button>
                </div>

                {/* Step 1: Country / Payment Currency */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-200">
                    1. Moeda de Pagamento (Angola ou Outros Países)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          code: 'AOA' as PaymentCurrency,
                          label: 'Angola · Kwanzas (AOA)',
                          sub: formatAoa(
                            convertUsdToCurrency(selectedPlan.priceUsd, 'AOA', rates)
                          ),
                        },
                        {
                          code: 'USD' as PaymentCurrency,
                          label: 'Outros Países · Dólar (USD)',
                          sub: `${formatUsd(selectedPlan.priceUsd)} → ${formatAoa(
                            convertCurrencyToAoa(selectedPlan.priceUsd, 'USD', rates)
                          )}`,
                        },
                        {
                          code: 'EUR' as PaymentCurrency,
                          label: 'Europa / Outros · Euro (EUR)',
                          sub: `${formatEur(
                            convertUsdToCurrency(selectedPlan.priceUsd, 'EUR', rates)
                          )} → ${formatAoa(
                            convertCurrencyToAoa(
                              convertUsdToCurrency(selectedPlan.priceUsd, 'EUR', rates),
                              'EUR',
                              rates
                            )
                          )}`,
                        },
                      ]
                    ).map((item) => {
                      const active = originCurrency === item.code;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => handleCurrencySwitch(item.code)}
                          className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 border-amber-500 text-zinc-100'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <p className="text-xs font-semibold">{item.label}</p>
                          <p className="text-[11px] font-mono tabular-nums mt-1 text-amber-400">
                            {item.sub}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Select Fixed IBAN 1 or IBAN 2 */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-200">
                    2. Seleciona um dos IBANs Oficiais Fixados EMK
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {EMK_FIXED_IBANS.map((acc) => {
                      const active = selectedIbanId === acc.id;
                      return (
                        <div
                          key={acc.id}
                          onClick={() => setSelectedIbanId(acc.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedIbanId(acc.id);
                            }
                          }}
                          className={`p-4 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                            active
                              ? 'bg-amber-500/10 border-amber-500'
                              : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-zinc-100">
                              {acc.slotLabel} · {acc.title}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyIban(acc.id, acc.iban);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-300 bg-zinc-900 border border-zinc-700 rounded hover:border-amber-500/60 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              {copiedIbanId === acc.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copiar IBAN
                                </>
                              )}
                            </button>
                          </div>
                          <p className="text-sm font-mono font-bold tracking-wider text-amber-400 tabular-nums select-all">
                            {acc.iban}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {acc.holderName} · {acc.currencyNote}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Step 3: Enter Transfer Values into Fixed IBAN */}
                <form
                  onSubmit={handleSubmitIbanActivation}
                  className="space-y-4 pt-3 border-t border-zinc-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-zinc-200">
                      3. Inserir Valores Transferidos no {selectedIban.slotLabel} Fixado
                    </p>
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">
                      IBAN bloqueado: {selectedIban.iban}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-400">
                        IBAN Destino (Fixado)
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={`${selectedIban.slotLabel} — ${selectedIban.iban}`}
                        className="w-full px-3 py-2 text-xs bg-zinc-950/70 border border-zinc-800 rounded-lg text-amber-400 font-mono tabular-nums cursor-not-allowed"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-zinc-400 flex items-center justify-between">
                        <span>Valor Transferido em Kwanzas (AOA)</span>
                        <button
                          type="button"
                          onClick={() => setEnteredAoaAmount(planRequiredAoa)}
                          className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                        >
                          Usar {formatAoa(planRequiredAoa)}
                        </button>
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        step={1}
                        value={enteredAoaAmount}
                        onChange={(e) =>
                          setEnteredAoaAmount(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-zinc-400">
                        Nome do Titular da Conta Pagadora
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={payerName}
                        onChange={(e) => setPayerName(e.target.value)}
                        placeholder="Ex: Nome completo no comprovativo"
                        className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs text-zinc-400">
                        Referência / Nº do Comprovativo Bancário
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={transferRef}
                        onChange={(e) => setTransferRef(e.target.value)}
                        placeholder="Ex: MCX-849201 / TRF-2026-01"
                        className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-amber-500/70"
                      />
                    </div>
                  </div>

                  {hasAoaVariance && (
                    <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex items-center justify-between gap-3">
                      <span>
                        Diferença detetada de{' '}
                        <strong className="font-mono tabular-nums">
                          {aoaDifference > 0 ? '+' : ''}
                          {formatAoa(Math.abs(aoaDifference))}
                        </strong>{' '}
                        face ao valor convertido do plano ({formatAoa(planRequiredAoa)}).
                      </span>
                      <button
                        type="button"
                        onClick={() => setEnteredAoaAmount(planRequiredAoa)}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-amber-500 text-zinc-950 rounded hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                      >
                        Corrigir
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                    <p className="text-[11px] text-zinc-400">
                      Equivalente origem:{' '}
                      <span className="font-mono text-zinc-200 tabular-nums">
                        {formatByCurrency(planOriginAmount, originCurrency)}
                      </span>{' '}
                      →{' '}
                      <span className="font-mono text-amber-400 tabular-nums">
                        {formatAoa(enteredAoaAmount)}
                      </span>
                    </p>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {busy
                        ? 'A registar pagamento...'
                        : 'Confirmar Transferência & Solicitar Ativação'}
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}

          {activeTab === 'converter' && (
            <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-amber-400" />
                  <div>
                    <h3 className="text-base font-bold text-zinc-50">
                      Conversor Internacional (USD / EUR → Kwanzas AOA)
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Para artistas e editoras fora de Angola: converte o valor de Dólares ou Euros para Kwanzas e segue diretamente para o IBAN 1 ou IBAN 2 fixado.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRates(DEFAULT_EXCHANGE_RATES)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-zinc-950 border border-zinc-700 rounded-lg hover:text-amber-300 whitespace-nowrap self-start sm:self-auto cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Repor Câmbio
                </button>
              </div>

              {/* Quick Plan Price Shortcuts */}
              <div className="space-y-2">
                <p className="text-xs text-zinc-400">
                  Atalhos rápidos dos planos EMK:
                </p>
                <div className="flex flex-wrap gap-2">
                  {EMK_PLANS.filter((p) => p.priceUsd > 0).map((plan) => {
                    const priceInConv = convertUsdToCurrency(
                      plan.priceUsd,
                      convCurrency,
                      rates
                    );
                    return (
                      <button
                        key={plan.code}
                        type="button"
                        onClick={() => {
                          setSelectedPlanCode(plan.code);
                          setConvAmount(priceInConv);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors cursor-pointer"
                      >
                        {plan.name} ({formatByCurrency(priceInConv, convCurrency)})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Converter Inputs */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-4 space-y-1.5">
                  <label className="text-xs text-zinc-400">Moeda de Origem</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConvCurrency('USD');
                        setConvAmount(selectedPlan.priceUsd || 9.99);
                      }}
                      className={`py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        convCurrency === 'USD'
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      Dólar (USD)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConvCurrency('EUR');
                        setConvAmount(
                          convertUsdToCurrency(
                            selectedPlan.priceUsd || 9.99,
                            'EUR',
                            rates
                          )
                        );
                      }}
                      className={`py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        convCurrency === 'EUR'
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      Euro (EUR)
                    </button>
                  </div>
                </div>

                <div className="md:col-span-4 space-y-1.5">
                  <label className="text-xs text-zinc-400">
                    Valor em {convCurrency}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={convAmount}
                    onChange={(e) =>
                      setConvAmount(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
                  />
                </div>

                <div className="md:col-span-4 space-y-1.5">
                  <label className="text-xs text-zinc-400">
                    Taxa de Câmbio (1 {convCurrency} em Kz)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={convCurrency === 'USD' ? rates.usdToAoa : rates.eurToAoa}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setRates((prev) =>
                        convCurrency === 'USD'
                          ? { ...prev, usdToAoa: val }
                          : { ...prev, eurToAoa: val }
                      );
                    }}
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
                  />
                </div>
              </div>

              {/* Converted Result Box */}
              <div className="p-5 rounded-xl bg-zinc-950 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-zinc-400">
                    Total Convertido para Transferir em Kwanzas (AOA)
                  </p>
                  <p className="text-3xl font-bold font-mono text-amber-400 tabular-nums mt-1">
                    {formatAoa(converterOutputAoa)}
                  </p>
                  <p className="text-xs text-zinc-500 font-mono tabular-nums mt-1">
                    {formatByCurrency(convAmount, convCurrency)} ×{' '}
                    {convCurrency === 'USD' ? rates.usdToAoa : rates.eurToAoa} Kz
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleProceedFromConverter}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Inserir Valor no {selectedIban.slotLabel}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Choose Fixed IBAN 1 or 2 directly inside Converter */}
              <div className="space-y-2.5 pt-2 border-t border-zinc-800">
                <p className="text-xs font-semibold text-zinc-200">
                  Escolher IBAN Fixado de Destino (IBAN 1 ou IBAN 2)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {EMK_FIXED_IBANS.map((acc) => {
                    const active = selectedIbanId === acc.id;
                    return (
                      <div
                        key={acc.id}
                        onClick={() => setSelectedIbanId(acc.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedIbanId(acc.id);
                          }
                        }}
                        className={`p-3.5 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                          active
                            ? 'bg-amber-500/10 border-amber-500'
                            : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-100">
                            {acc.slotLabel}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyIban(acc.id, acc.iban);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
                          >
                            {copiedIbanId === acc.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copiar
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                          {acc.iban}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6">
              {/* Transactions History */}
              <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Pedidos de Ativação & Transações IBAN ({data.transactions.length})
                  </h3>
                </div>

                {data.transactions.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    Nenhuma transação registada até ao momento.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 text-zinc-500">
                          <th className="py-2.5 pr-4 font-medium">
                            Referência / IBAN
                          </th>
                          <th className="py-2.5 pr-4 font-medium">Moeda</th>
                          <th className="py-2.5 pr-4 font-medium">Estado</th>
                          <th className="py-2.5 pr-4 text-right font-medium">
                            Valor (USD)
                          </th>
                          <th className="py-2.5 text-right font-medium">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {data.transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-3 pr-4 font-medium text-zinc-100">
                              {tx.planOrReleaseRef}
                            </td>
                            <td className="py-3 pr-4 font-mono text-zinc-400">
                              {tx.currency}
                            </td>
                            <td
                              className={`py-3 pr-4 font-medium ${
                                tx.status === 'simulated_paid'
                                  ? 'text-emerald-400'
                                  : tx.status === 'pending_gateway'
                                    ? 'text-amber-400'
                                    : 'text-rose-400'
                              }`}
                            >
                              {tx.status === 'simulated_paid'
                                ? 'Confirmado & Ativo'
                                : tx.status === 'pending_gateway'
                                  ? 'Aguarda Validação IBAN'
                                  : 'Recusado / Reembolsado'}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono text-zinc-200 tabular-nums">
                              {formatUsd(tx.amountUsd)}
                            </td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                disabled={busy}
                                aria-label="Excluir transação"
                                title="Excluir transação"
                                onClick={async () => {
                                  setBusy(true);
                                  await deleteEntityDocument('transactions', tx.id);
                                  await onRefresh();
                                  setFeedback('Transação excluída.');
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

              {/* Subscriptions History */}
              {data.subscriptions.length > 0 && (
                <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Subscrições Registadas ({data.subscriptions.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-zinc-800/70 text-xs">
                    {data.subscriptions.map((s) => (
                      <div
                        key={s.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <p className="font-semibold text-zinc-100">
                            {s.planCode} · {s.royaltySharePct}% royalties · quota{' '}
                            {s.releasesQuota} lançamentos
                          </p>
                          {s.gatewayNote && (
                            <p className="text-[11px] text-zinc-400 font-mono">
                              {s.gatewayNote}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`font-medium ${
                              s.status === 'active_sandbox'
                                ? 'text-emerald-400'
                                : s.status === 'pending_approval'
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                            }`}
                          >
                            {s.status === 'active_sandbox'
                              ? 'Ativo'
                              : s.status === 'pending_approval'
                                ? 'Aguarda Confirmação IBAN'
                                : 'Cancelado'}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label="Excluir subscrição"
                            title="Excluir subscrição"
                            onClick={async () => {
                              setBusy(true);
                              await deleteEntityDocument('subscriptions', s.id);
                              await onRefresh();
                              setFeedback('Subscrição excluída.');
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
              )}
            </div>
          )}
        </div>

        {/* Right Column: Keila AI Assistant (Always reachable during activation & conversion) */}
        <div className="xl:col-span-4 xl:sticky xl:top-6">
          <KeilaPaymentAssistant
            selectedPlan={selectedPlan}
            originCurrency={originCurrency}
            originAmount={planOriginAmount}
            convertedAoa={
              activeTab === 'converter' ? converterOutputAoa : planRequiredAoa
            }
            rates={rates}
            selectedIban={selectedIban}
            enteredAoaAmount={enteredAoaAmount}
            payerName={payerName}
            transferRef={transferRef}
            onApplyExactAoa={() => {
              const target =
                activeTab === 'converter' ? converterOutputAoa : planRequiredAoa;
              setEnteredAoaAmount(target);
              if (activeTab !== 'plans') {
                setActiveTab('plans');
              }
              setFeedback(
                `Keila preencheu o valor exato de ${formatAoa(target)} para o ${selectedIban.slotLabel}.`
              );
            }}
            onOpenConverter={() => setActiveTab('converter')}
          />
        </div>
      </div>
    </div>
  );
}
