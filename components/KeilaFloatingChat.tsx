'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bot,
  X,
  Send,
  Loader2,
  AlertTriangle,
  Copy,
  Check,
  ArrowRightLeft,
  MessageSquare,
  ArrowUpRight,
} from 'lucide-react';
import {
  DEFAULT_EXCHANGE_RATES,
  EMK_FIXED_IBANS,
  convertCurrencyToAoa,
  convertUsdToCurrency,
  formatAoa,
  formatByCurrency,
  getIbanById,
  type EmkIbanId,
  type PaymentCurrency,
} from '@/lib/payment-config';
import { EMK_PLANS } from '@/lib/emk-types';

interface FloatingMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface KeilaFloatingChatProps {
  onOpenSubscriptions?: () => void;
  defaultOpen?: boolean;
}

const FLOATING_QUICK_PROMPTS = [
  'Quais são os IBANs oficiais para ativar?',
  'Quanto custa o Artist Pro ($9,99) em Kwanzas?',
  'Como pagar em Dólares ou Euros fora de Angola?',
];

export function KeilaFloatingChat({
  onOpenSubscriptions,
  defaultOpen = false,
}: KeilaFloatingChatProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [panelTab, setPanelTab] = useState<'chat' | 'tools'>('chat');

  // Quick converter & IBAN context inside the floating widget
  const [planCode, setPlanCode] = useState<string>('artist_pro');
  const [currency, setCurrency] = useState<PaymentCurrency>('USD');
  const [amountInput, setAmountInput] = useState<number>(9.99);
  const [ibanId, setIbanId] = useState<EmkIbanId>('iban_1');
  const [copiedId, setCopiedId] = useState<EmkIbanId | null>(null);

  // Chat state
  const [messages, setMessages] = useState<FloatingMessage[]>([
    {
      id: 'k_welcome',
      role: 'assistant',
      text: 'Olá! Sou a Keila, assistente de pagamentos da EMK MUSIC PRO. Como posso ajudar-te hoje com a conversão de Dólares/Euros para Kwanzas ou com os nossos IBANs fixados (IBAN 1 e IBAN 2)?',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const msgCounterRef = useRef(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const selectedPlan =
    EMK_PLANS.find((p) => p.code === planCode) || EMK_PLANS[2];
  const selectedIban = getIbanById(ibanId);
  const convertedAoa = convertCurrencyToAoa(
    amountInput,
    currency,
    DEFAULT_EXCHANGE_RATES
  );

  useEffect(() => {
    if (open && panelTab === 'chat' && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open, panelTab]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    msgCounterRef.current += 1;
    const userMsg: FloatingMessage = {
      id: `fu_${msgCounterRef.current}`,
      role: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setErrorMsg(null);
    setLoading(true);
    if (panelTab !== 'chat') {
      setPanelTab('chat');
    }

    try {
      const response = await fetch('/api/keila', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages
            .filter((m) => m.id !== 'k_welcome')
            .slice(-6)
            .map((m) => ({ role: m.role, text: m.text })),
          context: {
            planName: selectedPlan.name,
            planPriceUsd: selectedPlan.priceUsd,
            originCurrency: currency,
            originAmount: amountInput,
            convertedAoa,
            usdToAoaRate: DEFAULT_EXCHANGE_RATES.usdToAoa,
            eurToAoaRate: DEFAULT_EXCHANGE_RATES.eurToAoa,
            selectedIbanSlot: selectedIban.slotLabel,
            selectedIbanNumber: selectedIban.iban,
            enteredAoaAmount: convertedAoa,
          },
        }),
      });

      const data = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) {
        setErrorMsg(
          data.error || 'A Keila não pôde responder agora. Tenta novamente.'
        );
        return;
      }

      msgCounterRef.current += 1;
      const replyId = `fk_${msgCounterRef.current}`;
      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          text: data.reply || '',
        },
      ]);
    } catch {
      setErrorMsg(
        'Não foi possível contactar a Keila. Verifica a ligação e tenta novamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyIban = async (id: EmkIbanId, number: string) => {
    try {
      await navigator.clipboard.writeText(number);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  return (
    <>
      {/* Floating Chat Drawer */}
      <AnimatePresence>
        {open && (
          <motion.section
            key="keila-floating-panel"
            aria-label="Chat flutuante com a assistente Keila"
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-20 right-4 sm:right-5 z-50 w-[min(390px,calc(100vw-2rem))] rounded-xl bg-zinc-950 border border-zinc-800 shadow-2xl shadow-black/70 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-amber-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-100 truncate">
                    Keila · Assistente EMK
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    Câmbio USD/EUR → Kz & IBANs 1 e 2
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar chat da Keila"
                className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher inside Floating Widget */}
            <div className="px-4 py-2 bg-zinc-950 border-b border-zinc-800/80 flex items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPanelTab('chat')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    panelTab === 'chat'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <MessageSquare className="w-3 h-3" />
                  Chat Keila
                </button>
                <button
                  type="button"
                  onClick={() => setPanelTab('tools')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    panelTab === 'tools'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  Câmbio & IBANs
                </button>
              </div>

              {onOpenSubscriptions && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenSubscriptions();
                    setOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap cursor-pointer"
                >
                  Ativar Plano
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {panelTab === 'chat' ? (
              <>
                {/* Messages */}
                <div
                  ref={scrollRef}
                  className="p-4 space-y-2.5 h-72 overflow-y-auto bg-zinc-950"
                >
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-lg text-xs leading-relaxed whitespace-pre-line ${
                        m.role === 'user'
                          ? 'bg-amber-500/15 border border-amber-500/30 text-zinc-100 ml-7'
                          : 'bg-zinc-900 border border-zinc-800 text-zinc-200 mr-3'
                      }`}
                    >
                      <p className="text-[10px] font-semibold text-zinc-400 mb-1">
                        {m.role === 'user' ? 'Tu' : 'Keila'}
                      </p>
                      <p>{m.text}</p>
                    </div>
                  ))}

                  {loading && (
                    <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-400 flex items-center gap-2 mr-3">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                      <span>A Keila está a responder...</span>
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <div className="mx-4 mb-2 p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/60 text-[11px] text-rose-300 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Quick Prompt Buttons */}
                <div className="px-4 pb-2 flex flex-wrap gap-1.5">
                  {FLOATING_QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => sendMessage(prompt)}
                      className="text-left px-2.5 py-1 text-[11px] text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-md hover:border-amber-500/50 hover:text-amber-300 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                {/* Input Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage(input);
                  }}
                  className="p-3 bg-zinc-900/70 border-t border-zinc-800 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Escreve a tua dúvida à Keila..."
                    maxLength={400}
                    className="flex-1 min-w-0 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
                  />
                  <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    aria-label="Enviar mensagem à Keila"
                    className="p-2 bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors disabled:opacity-40 shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              /* Mini Currency Converter & Fixed IBANs 1 & 2 Panel */
              <div className="p-4 space-y-4 bg-zinc-950 max-h-[410px] overflow-y-auto">
                <div className="space-y-2">
                  <label className="text-[11px] font-medium text-zinc-400">
                    Plano & Conversão Rápida para Kwanzas (AOA)
                  </label>
                  <select
                    value={planCode}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setPlanCode(nextCode);
                      const nextPlan =
                        EMK_PLANS.find((p) => p.code === nextCode) || EMK_PLANS[2];
                      setAmountInput(
                        convertUsdToCurrency(
                          nextPlan.priceUsd,
                          currency,
                          DEFAULT_EXCHANGE_RATES
                        )
                      );
                    }}
                    className="w-full px-3 py-2 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {EMK_PLANS.filter((p) => p.priceUsd > 0).map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} — {p.priceLabel}
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['USD', 'EUR', 'AOA'] as PaymentCurrency[]).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => {
                          setCurrency(cur);
                          setAmountInput(
                            convertUsdToCurrency(
                              selectedPlan.priceUsd,
                              cur,
                              DEFAULT_EXCHANGE_RATES
                            )
                          );
                        }}
                        className={`py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          currency === cur
                            ? 'bg-amber-500 text-zinc-950 border-amber-500'
                            : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-zinc-900 border border-amber-500/40">
                    <div>
                      <p className="text-[11px] text-zinc-400">
                        {formatByCurrency(amountInput, currency)} em Kwanzas
                      </p>
                      <p className="text-lg font-bold font-mono text-amber-400 tabular-nums">
                        {formatAoa(convertedAoa)}
                      </p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      step={currency === 'AOA' ? 100 : 0.01}
                      value={amountInput}
                      aria-label={`Valor em ${currency}`}
                      onChange={(e) =>
                        setAmountInput(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-24 px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100 font-mono tabular-nums text-right"
                    />
                  </div>
                </div>

                {/* Fixed IBAN 1 & IBAN 2 Copy Cards */}
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-zinc-400">
                    IBANs Oficiais Fixados EMK (Clica para copiar)
                  </p>
                  {EMK_FIXED_IBANS.map((acc) => {
                    const active = ibanId === acc.id;
                    return (
                      <div
                        key={acc.id}
                        onClick={() => setIbanId(acc.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setIbanId(acc.id);
                          }
                        }}
                        className={`p-3 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                          active
                            ? 'bg-amber-500/10 border-amber-500'
                            : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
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
                            {copiedId === acc.id ? (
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
                        <p className="text-xs font-mono font-bold text-amber-400 tabular-nums select-all">
                          {acc.iban}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      sendMessage(
                        `Quero ativar o plano ${selectedPlan.name} pagando ${formatByCurrency(amountInput, currency)} (${formatAoa(convertedAoa)}) no ${selectedIban.slotLabel}. Quais são os próximos passos?`
                      )
                    }
                    className="flex-1 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer"
                  >
                    Confirmar com a Keila
                  </button>
                  {onOpenSubscriptions && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSubscriptions();
                        setOpen(false);
                      }}
                      className="px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-700 rounded-lg hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
                    >
                      Ir para IBAN
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          open
            ? 'Fechar chat flutuante da assistente Keila'
            : 'Abrir chat flutuante com a assistente Keila'
        }
        className="fixed bottom-4 right-4 sm:right-5 z-50 h-11 px-4 rounded-full bg-amber-500 text-zinc-950 hover:bg-amber-400 shadow-lg shadow-black/50 inline-flex items-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {open ? (
          <>
            <X className="w-4 h-4 shrink-0" />
            <span>Fechar Keila</span>
          </>
        ) : (
          <>
            <Bot className="w-4 h-4 shrink-0" />
            <span>Assistente Keila</span>
          </>
        )}
      </button>
    </>
  );
}
