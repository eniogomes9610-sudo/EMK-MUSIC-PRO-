'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  RefreshCw,
  RotateCcw,
  ArrowRight,
  Copy,
  Check,
  Globe,
} from 'lucide-react';
import { EMK_PLANS, formatUsd, type PlanDefinition } from '@/lib/emk-types';
import {
  DEFAULT_EXCHANGE_RATES,
  EMK_FIXED_IBANS,
  convertCurrencyToAoa,
  convertUsdToCurrency,
  formatAoa,
  formatByCurrency,
  formatEur,
  type EmkIbanAccount,
  type EmkIbanId,
  type ExchangeRates,
} from '@/lib/payment-config';

interface RealtimeCurrencyWidgetProps {
  rates: ExchangeRates;
  onRatesChange: (next: ExchangeRates) => void;
  selectedPlan: PlanDefinition;
  selectedIban: EmkIbanAccount;
  onSelectPlan: (planCode: string) => void;
  onSelectIban: (ibanId: EmkIbanId) => void;
  onApplyConversion: (payload: {
    sourceCurrency: 'USD' | 'EUR';
    sourceAmount: number;
    convertedAoa: number;
  }) => void;
}

interface FxApiResponse {
  usdToAoa?: number;
  eurToAoa?: number;
  source?: string;
  live?: boolean;
  updatedAt?: string;
}

const PAID_PLANS = EMK_PLANS.filter((p) => p.priceUsd > 0);

export function RealtimeCurrencyWidget({
  rates,
  onRatesChange,
  selectedPlan,
  selectedIban,
  onSelectPlan,
  onSelectIban,
  onApplyConversion,
}: RealtimeCurrencyWidgetProps) {
  const [sourceCurrency, setSourceCurrency] = useState<'USD' | 'EUR'>('USD');
  const [direction, setDirection] = useState<'to_aoa' | 'from_aoa'>('to_aoa');
  const [inputValue, setInputValue] = useState<string>(() =>
    String(selectedPlan.priceUsd > 0 ? selectedPlan.priceUsd : 9.99)
  );
  const [fetchingRates, setFetchingRates] = useState(false);
  const [rateSource, setRateSource] = useState<string>(
    'Referência Oficial EMK Business'
  );
  const [isLiveRate, setIsLiveRate] = useState(false);
  const [copiedId, setCopiedId] = useState<EmkIbanId | null>(null);

  const syncLiveRates = useCallback(async () => {
    setFetchingRates(true);
    try {
      const res = await fetch('/api/fx-rates', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as FxApiResponse;
      if (
        typeof data.usdToAoa === 'number' &&
        typeof data.eurToAoa === 'number' &&
        data.usdToAoa > 0 &&
        data.eurToAoa > 0
      ) {
        onRatesChange({
          usdToAoa: Math.round(data.usdToAoa),
          eurToAoa: Math.round(data.eurToAoa),
        });
        setRateSource(data.source || 'Referência Oficial EMK Business');
        setIsLiveRate(Boolean(data.live));
      }
    } catch {
      // Keep current rates silently on transient offline state
    } finally {
      setFetchingRates(false);
    }
  }, [onRatesChange]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/fx-rates', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as FxApiResponse;
        if (
          !cancelled &&
          typeof data.usdToAoa === 'number' &&
          typeof data.eurToAoa === 'number' &&
          data.usdToAoa > 0 &&
          data.eurToAoa > 0
        ) {
          onRatesChange({
            usdToAoa: Math.round(data.usdToAoa),
            eurToAoa: Math.round(data.eurToAoa),
          });
          setRateSource(data.source || 'Referência Oficial EMK Business');
          setIsLiveRate(Boolean(data.live));
        }
      } catch {
        // Keep default EMK reference rates on transient offline state
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const numericInput = Math.max(0, Number(inputValue) || 0);
  const activeRate =
    sourceCurrency === 'USD' ? rates.usdToAoa : rates.eurToAoa;

  const aoaAmount =
    direction === 'to_aoa'
      ? convertCurrencyToAoa(numericInput, sourceCurrency, rates)
      : Math.round(numericInput);

  const usdEquivalent =
    direction === 'to_aoa'
      ? sourceCurrency === 'USD'
        ? numericInput
        : Number((aoaAmount / Math.max(1, rates.usdToAoa)).toFixed(2))
      : Number((aoaAmount / Math.max(1, rates.usdToAoa)).toFixed(2));

  const eurEquivalent =
    direction === 'to_aoa'
      ? sourceCurrency === 'EUR'
        ? numericInput
        : Number((aoaAmount / Math.max(1, rates.eurToAoa)).toFixed(2))
      : Number((aoaAmount / Math.max(1, rates.eurToAoa)).toFixed(2));

  const handleToggleDirection = () => {
    if (direction === 'to_aoa') {
      setDirection('from_aoa');
      setInputValue(String(aoaAmount));
    } else {
      setDirection('to_aoa');
      setInputValue(
        String(sourceCurrency === 'USD' ? usdEquivalent : eurEquivalent)
      );
    }
  };

  const handleSelectPlanPreset = (plan: PlanDefinition) => {
    onSelectPlan(plan.code);
    setDirection('to_aoa');
    const converted = convertUsdToCurrency(plan.priceUsd, sourceCurrency, rates);
    setInputValue(String(converted));
  };

  const handleCopyIban = async (acc: EmkIbanAccount) => {
    try {
      await navigator.clipboard.writeText(acc.iban);
      setCopiedId(acc.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  return (
    <section
      aria-label="Widget de conversão USD e EUR para Kwanzas em tempo real"
      className="p-5 rounded-xl bg-zinc-900 border border-amber-500/35 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-50 truncate">
              Calculadora Cambial em Tempo Real · USD / EUR → Kwanzas (AOA)
            </h3>
            <p className="text-[11px] text-zinc-400 truncate">
              {rateSource} ·{' '}
              <span className="font-mono tabular-nums text-zinc-300">
                1 USD = {rates.usdToAoa} Kz · 1 EUR = {rates.eurToAoa} Kz
              </span>
              {isLiveRate ? ' · Atualizado' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={fetchingRates}
            onClick={() => void syncLiveRates()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-amber-300 bg-zinc-950 border border-amber-500/40 rounded-lg hover:bg-amber-500/10 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3 h-3 ${fetchingRates ? 'animate-spin' : ''}`}
            />
            Atualizar Câmbio
          </button>
          <button
            type="button"
            onClick={() => {
              onRatesChange(DEFAULT_EXCHANGE_RATES);
              setRateSource('Referência Oficial EMK Business');
              setIsLiveRate(false);
            }}
            title="Repor taxas de referência EMK"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 bg-zinc-950 border border-zinc-800 rounded-lg hover:text-zinc-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Ref. EMK
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-zinc-500">Atalhos de plano:</span>
        {PAID_PLANS.map((plan) => {
          const priceInSrc = convertUsdToCurrency(
            plan.priceUsd,
            sourceCurrency,
            rates
          );
          const isCurrentPlan = selectedPlan.code === plan.code;
          return (
            <button
              key={plan.code}
              type="button"
              onClick={() => handleSelectPlanPreset(plan)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                isCurrentPlan
                  ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {plan.name} ·{' '}
              <span className="font-mono tabular-nums">
                {formatByCurrency(priceInSrc, sourceCurrency)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
        <div className="md:col-span-3 space-y-1">
          <label className="text-[11px] text-zinc-400">Moeda Estrangeira</label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSourceCurrency('USD');
                if (direction === 'to_aoa' && selectedPlan.priceUsd > 0) {
                  setInputValue(String(selectedPlan.priceUsd));
                }
              }}
              className={`py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                sourceCurrency === 'USD'
                  ? 'bg-amber-500 text-zinc-950 border-amber-500'
                  : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              USD ($)
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceCurrency('EUR');
                if (direction === 'to_aoa' && selectedPlan.priceUsd > 0) {
                  setInputValue(
                    String(
                      convertUsdToCurrency(selectedPlan.priceUsd, 'EUR', rates)
                    )
                  );
                }
              }}
              className={`py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                sourceCurrency === 'EUR'
                  ? 'bg-amber-500 text-zinc-950 border-amber-500'
                  : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              EUR (€)
            </button>
          </div>
        </div>

        <div className="md:col-span-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] text-zinc-400">
              {direction === 'to_aoa'
                ? `Valor em ${sourceCurrency}`
                : 'Valor em Kwanzas (AOA)'}
            </label>
            <button
              type="button"
              onClick={handleToggleDirection}
              className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <ArrowRightLeft className="w-3 h-3" />
              Inverter
            </button>
          </div>
          <input
            type="number"
            min={0}
            step={direction === 'to_aoa' ? 0.01 : 100}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
          />
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="text-[11px] text-zinc-400">
            Taxa (1 {sourceCurrency})
          </label>
          <input
            type="number"
            min={1}
            step={1}
            value={activeRate}
            onChange={(e) => {
              const val = Math.max(1, Number(e.target.value) || 1);
              onRatesChange(
                sourceCurrency === 'USD'
                  ? { ...rates, usdToAoa: val }
                  : { ...rates, eurToAoa: val }
              );
              setRateSource('Taxa Personalizada Manualmente');
              setIsLiveRate(false);
            }}
            className="w-full px-3 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
          />
        </div>

        <div className="md:col-span-3">
          <button
            type="button"
            onClick={() =>
              onApplyConversion({
                sourceCurrency,
                sourceAmount:
                  sourceCurrency === 'USD' ? usdEquivalent : eurEquivalent,
                convertedAoa: aoaAmount,
              })
            }
            className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            Aplicar no {selectedIban.slotLabel}
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-zinc-800/80 items-center">
        <div className="lg:col-span-7 grid grid-cols-3 gap-2.5">
          <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
            <p className="text-[10px] text-zinc-500">Dólar (USD)</p>
            <p className="text-sm font-bold font-mono text-zinc-100 tabular-nums mt-0.5">
              {formatUsd(usdEquivalent)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
            <p className="text-[10px] text-zinc-500">Euro (EUR)</p>
            <p className="text-sm font-bold font-mono text-zinc-100 tabular-nums mt-0.5">
              {formatEur(eurEquivalent)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-zinc-950 border border-amber-500/40">
            <p className="text-[10px] text-amber-400/90">Kwanzas (AOA)</p>
            <p className="text-sm font-bold font-mono text-amber-400 tabular-nums mt-0.5">
              {formatAoa(aoaAmount)}
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-1.5">
          {EMK_FIXED_IBANS.map((acc) => {
            const active = selectedIban.id === acc.id;
            return (
              <div
                key={acc.id}
                onClick={() => onSelectIban(acc.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectIban(acc.id);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500/10 border-amber-500/60 text-zinc-100'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                <span className="truncate font-mono tabular-nums">
                  <strong className="font-sans text-zinc-200">
                    {acc.slotLabel}:
                  </strong>{' '}
                  {acc.iban}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopyIban(acc);
                  }}
                  aria-label={`Copiar ${acc.slotLabel}`}
                  className="text-amber-400 hover:text-amber-300 shrink-0 cursor-pointer"
                >
                  {copiedId === acc.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
