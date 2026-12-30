'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Wallet,
  Play,
  ShieldCheck,
  CreditCard,
  Globe2,
  CheckCircle2,
  Sparkles,
  Plus,
} from 'lucide-react';
import { formatUsd, LISTEN_PRICE_USD } from '@/lib/emk-types';
import {
  LISTEN_PAYMENT_CHANNELS,
  LISTEN_TOPUP_PACKS,
  type ListenPaymentChannel,
  type ListenWalletSummary,
} from '@/lib/listen-pass';
import { countryCodeToFlag, type CountryInfo } from '@/lib/listener-countries';
import { DEFAULT_EXCHANGE_RATES } from '@/lib/payment-config';

export interface ListenCheckoutTarget {
  releaseId: string;
  ownerId: string;
  releaseTitle: string;
  artistName: string;
  trackId: string;
  trackTitle: string;
  audioFormat: string;
  priceUsd: number;
}

interface ListenCheckoutModalProps {
  open: boolean;
  initialMode: 'pay_listen' | 'topup';
  target: ListenCheckoutTarget | null;
  wallet: ListenWalletSummary;
  listenerCountry: CountryInfo;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirmListen: (channel: ListenPaymentChannel) => Promise<void>;
  onConfirmTopUp: (
    amountUsd: number,
    channel: ListenPaymentChannel
  ) => Promise<void>;
}

export function ListenCheckoutModal({
  open,
  initialMode,
  target,
  wallet,
  listenerCountry,
  busy,
  error,
  onClose,
  onConfirmListen,
  onConfirmTopUp,
}: ListenCheckoutModalProps) {
  const modeKey = `${open ? '1' : '0'}:${initialMode}`;
  const [modeState, setModeState] = useState<{
    key: string;
    value: 'pay_listen' | 'topup';
  }>({ key: modeKey, value: initialMode });
  const mode = modeState.key === modeKey ? modeState.value : initialMode;
  const setMode = (value: 'pay_listen' | 'topup') =>
    setModeState({ key: modeKey, value });
  const [channel, setChannel] = useState<ListenPaymentChannel>('sandbox_test');
  const [selectedPackUsd, setSelectedPackUsd] = useState<number>(10);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const listenCost = target?.priceUsd ?? LISTEN_PRICE_USD;
  const approxAoa = Math.round(listenCost * DEFAULT_EXCHANGE_RATES.usdToAoa);
  const hasCredits = wallet.creditBalanceUsd >= listenCost;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-zinc-950/80 backdrop-blur-md"
        onClick={() => {
          if (!busy) onClose();
        }}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Checkout de Audição EMK MUSIC PRO"
        className="relative z-10 w-full max-w-lg emk-glass rounded-2xl border border-cyan-500/25 shadow-[0_24px_70px_rgba(3,10,28,0.85)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800/80 flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
              EMK Pay-Per-Listen · $1.00 / Ouvida
            </p>
            <h3 className="text-base font-bold text-zinc-50 mt-0.5">
              {mode === 'pay_listen'
                ? 'Desbloquear Ouvida Completa'
                : 'Carregar Créditos de Audição EMK'}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Fechar checkout"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-900 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        {target && (
          <div className="px-6 pt-4">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-950/90 border border-zinc-800">
              <button
                type="button"
                onClick={() => setMode('pay_listen')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'pay_listen'
                    ? 'bg-cyan-400 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Pagar Ouvida ({formatUsd(listenCost)})
              </button>
              <button
                type="button"
                onClick={() => setMode('topup')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'topup'
                    ? 'bg-cyan-400 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Carregar Créditos EMK
              </button>
            </div>
          </div>
        )}

        <div className="p-6 space-y-5">
          {/* Wallet Summary Bar */}
          <div className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <p className="text-[11px] text-zinc-400">
                  Saldo de Créditos de Audição
                </p>
                <p className="text-sm font-bold font-mono tabular-nums text-amber-400">
                  {formatUsd(wallet.creditBalanceUsd)}{' '}
                  <span className="text-[11px] font-normal text-zinc-500">
                    ({wallet.remainingListensFromCredits} ouvida
                    {wallet.remainingListensFromCredits === 1 ? '' : 's'})
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-300">
              <Globe2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {countryCodeToFlag(listenerCountry.countryCode)}{' '}
                {listenerCountry.countryName}
              </span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
              {error}
            </div>
          )}

          {mode === 'pay_listen' && target ? (
            <>
              {/* Track Receipt Preview */}
              <div className="p-4 rounded-xl bg-zinc-900/70 border border-cyan-500/20 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-cyan-400">
                      {target.audioFormat} · Reprodução Completa
                    </p>
                    <p className="text-sm font-bold text-zinc-50 truncate mt-0.5">
                      {target.trackTitle}
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {target.artistName} · {target.releaseTitle}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold font-mono tabular-nums text-amber-400">
                      {formatUsd(listenCost)}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                      ≈ {approxAoa.toLocaleString('pt-PT')} Kz
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    100% contabilizado para os ganhos da obra e mapa de países
                  </span>
                </div>
              </div>

              {/* Payment Channel Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-300">
                  Método de Pagamento da Ouvida ($1.00 USD)
                </label>
                <div className="space-y-2">
                  {LISTEN_PAYMENT_CHANNELS.map((item) => {
                    const active = channel === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setChannel(item.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                          active
                            ? 'bg-cyan-500/10 border-cyan-400/60'
                            : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CreditCard
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-cyan-400' : 'text-zinc-500'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-zinc-100 truncate">
                              {item.label}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {item.id === 'sandbox_test' && hasCredits
                                ? `Usa $1.00 do teu saldo EMK (${formatUsd(wallet.creditBalanceUsd)})`
                                : item.helper}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                            active
                              ? 'border-cyan-400 bg-cyan-400'
                              : 'border-zinc-700'
                          }`}
                        >
                          {active && (
                            <span className="w-1.5 h-1.5 rounded-full bg-zinc-950" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="w-full sm:w-auto px-4 py-2.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 border border-zinc-800 rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirmListen(channel)}
                  className="w-full sm:flex-1 emk-cta-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {busy
                      ? 'A autorizar e gravar recibo...'
                      : `Confirmar ${formatUsd(listenCost)} e Tocar Agora`}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Credit Top-Up Packs */}
              <div className="space-y-2.5">
                <p className="text-xs text-zinc-400">
                  Escolhe um pacote de créditos EMK para ouvir qualquer música publicada com 1 clique ($1.00 USD por ouvida):
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {LISTEN_TOPUP_PACKS.map((pack) => {
                    const active = selectedPackUsd === pack.amountUsd;
                    return (
                      <button
                        key={pack.amountUsd}
                        type="button"
                        onClick={() => setSelectedPackUsd(pack.amountUsd)}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-cyan-500/15 border-cyan-400/70'
                            : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <p className="text-[11px] font-medium text-cyan-400">
                          {pack.label}
                        </p>
                        <p className="text-lg font-bold font-mono tabular-nums text-zinc-50 mt-1">
                          {formatUsd(pack.amountUsd)}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          {pack.detail}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Channel for Top-Up */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-300">
                  Canal de Recarga
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {LISTEN_PAYMENT_CHANNELS.map((item) => {
                    const active = channel === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setChannel(item.id)}
                        className={`p-2.5 rounded-lg border text-left text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          active
                            ? 'bg-cyan-500/10 border-cyan-400/60 text-zinc-100'
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span>{item.label}</span>
                        {active && (
                          <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="w-full sm:w-auto px-4 py-2.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 border border-zinc-800 rounded-lg transition-colors cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onConfirmTopUp(selectedPackUsd, channel)}
                  className="w-full sm:flex-1 emk-cta-gold inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {busy
                      ? 'A creditar saldo...'
                      : `Carregar ${formatUsd(selectedPackUsd)} (${selectedPackUsd} ouvidas)`}
                  </span>
                </button>
              </div>
            </>
          )}

          <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 pt-2 border-t border-zinc-800/70">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Administradores EMK têm Passe Livre ($0,00). Transações registadas em modo Sandbox com recibo auditável.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
