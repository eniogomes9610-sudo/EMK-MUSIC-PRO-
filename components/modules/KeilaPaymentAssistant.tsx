'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  Loader2,
  AlertTriangle,
  Copy,
  Check,
  Wand2,
} from 'lucide-react';
import {
  formatAoa,
  formatByCurrency,
  type EmkIbanAccount,
  type ExchangeRates,
  type PaymentCurrency,
} from '@/lib/payment-config';
import type { PlanDefinition } from '@/lib/emk-types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface KeilaPaymentAssistantProps {
  selectedPlan: PlanDefinition;
  originCurrency: PaymentCurrency;
  originAmount: number;
  convertedAoa: number;
  rates: ExchangeRates;
  selectedIban: EmkIbanAccount;
  enteredAoaAmount: number;
  payerName: string;
  transferRef: string;
  onApplyExactAoa: () => void;
  onOpenConverter: () => void;
}

const QUICK_PROMPTS = [
  'Quanto devo transferir em Kwanzas agora?',
  'Estou fora de Angola, como pagar em USD ou EUR?',
  'Conferir os meus dados antes de confirmar no IBAN',
  'Qual IBAN devo escolher (IBAN 1 ou IBAN 2)?',
];

export function KeilaPaymentAssistant({
  selectedPlan,
  originCurrency,
  originAmount,
  convertedAoa,
  rates,
  selectedIban,
  enteredAoaAmount,
  payerName,
  transferRef,
  onApplyExactAoa,
  onOpenConverter,
}: KeilaPaymentAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Olá! Sou a Keila, a tua assistente de pagamentos da EMK MUSIC PRO. Posso ajudar-te a converter Dólares ou Euros para Kwanzas e guiar passo a passo o depósito no ${selectedIban.slotLabel} (${selectedIban.iban}) para ativar o teu plano.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedIban, setCopiedIban] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const msgCounterRef = useRef(1);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    msgCounterRef.current += 1;
    const userMsg: ChatMessage = {
      id: `u_${msgCounterRef.current}`,
      role: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setErrorMsg(null);
    setLoading(true);

    try {
      const response = await fetch('/api/keila', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages
            .filter((m) => m.id !== 'welcome')
            .slice(-6)
            .map((m) => ({ role: m.role, text: m.text })),
          context: {
            planName: selectedPlan.name,
            planPriceUsd: selectedPlan.priceUsd,
            originCurrency,
            originAmount,
            convertedAoa,
            usdToAoaRate: rates.usdToAoa,
            eurToAoaRate: rates.eurToAoa,
            selectedIbanSlot: selectedIban.slotLabel,
            selectedIbanNumber: selectedIban.iban,
            enteredAoaAmount,
            payerName,
            transferRef,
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
      const assistantId = `k_${msgCounterRef.current}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          text: data.reply || '',
        },
      ]);
    } catch {
      setErrorMsg(
        'Falha de ligação ao contactar a assistente Keila. Tenta novamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyActiveIban = async () => {
    try {
      await navigator.clipboard.writeText(selectedIban.iban);
      setCopiedIban(true);
      setTimeout(() => setCopiedIban(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  return (
    <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Keila · Assistente IA EMK
            </h3>
            <p className="text-[11px] text-zinc-400">
              Apoio ao câmbio e ativação por IBAN 1 e 2
            </p>
          </div>
        </div>
      </div>

      {/* Live Context Summary */}
      <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-zinc-400">Plano em foco</span>
          <span className="font-medium text-zinc-100 truncate">
            {selectedPlan.name}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-zinc-400">Valor convertido</span>
          <span className="font-mono font-semibold text-amber-400 tabular-nums">
            {formatAoa(convertedAoa)}{' '}
            <span className="text-zinc-500 font-normal">
              ({formatByCurrency(originAmount, originCurrency)})
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/80">
          <span className="text-zinc-400">{selectedIban.slotLabel}</span>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] text-zinc-200 tabular-nums">
              {selectedIban.iban}
            </span>
            <button
              type="button"
              onClick={handleCopyActiveIban}
              aria-label={`Copiar ${selectedIban.slotLabel}`}
              className="p-1 text-zinc-400 hover:text-amber-400 transition-colors cursor-pointer"
            >
              {copiedIban ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onApplyExactAoa}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded hover:bg-amber-500/20 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            Preencher {formatAoa(convertedAoa)}
          </button>
          <button
            type="button"
            onClick={onOpenConverter}
            className="px-2.5 py-1 text-[11px] font-medium text-zinc-300 bg-zinc-900 border border-zinc-700 rounded hover:text-zinc-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            Abrir Conversor
          </button>
        </div>
      </div>

      {/* Chat Messages */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-[240px] max-h-[360px] overflow-y-auto space-y-2.5 pr-1"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`p-3 rounded-lg text-xs leading-relaxed whitespace-pre-line ${
              msg.role === 'user'
                ? 'bg-amber-500/15 border border-amber-500/30 text-zinc-100 ml-6'
                : 'bg-zinc-950 border border-zinc-800 text-zinc-300 mr-2'
            }`}
          >
            <p className="text-[10px] font-semibold mb-1 text-zinc-400">
              {msg.role === 'user' ? 'Tu' : 'Keila (EMK)'}
            </p>
            <p>{msg.text}</p>
          </div>
        ))}

        {loading && (
          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 flex items-center gap-2 mr-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            <span>A Keila está a verificar os dados...</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/60 text-[11px] text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => sendMessage(q)}
            className="text-left px-2.5 py-1.5 text-[11px] text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-md hover:border-amber-500/50 hover:text-amber-300 transition-colors disabled:opacity-40 cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="flex items-center gap-2 pt-2 border-t border-zinc-800"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pergunta à Keila sobre IBAN ou câmbio..."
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
    </div>
  );
}
