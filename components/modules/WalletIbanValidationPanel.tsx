'use client';

import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Landmark,
  Copy,
  Check,
  Upload,
  FileText,
  X,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Bot,
  Send,
  RefreshCw,
} from 'lucide-react';
import {
  EMK_PLANS,
  formatUsd,
  type PlanDefinition,
  type SubscriptionDoc,
} from '@/lib/emk-types';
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
import {
  recordKeilaReceiptConfirmation,
  type WorkspaceSnapshot,
} from '@/lib/emk-store';
import { dispatchKeilaPaymentNotification } from '@/lib/payment-notifications';

interface WalletIbanValidationPanelProps {
  user: User;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}

interface ReceiptCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

interface KeilaValidationResult {
  verdict: 'confirmed' | 'needs_review' | 'rejected';
  matchedIbanSlot: 'IBAN 1' | 'IBAN 2' | 'none';
  detectedIban: string;
  ibanMatchesOfficial: boolean;
  detectedAmountAoa: number;
  amountMatchesExpected: boolean;
  detectedReference: string;
  detectedPayer: string;
  checks: ReceiptCheckItem[];
  keilaSummary: string;
  recommendedAction: string;
}

const PAID_PLANS: PlanDefinition[] = EMK_PLANS.filter((p) => p.priceUsd > 0);

const MAX_FILE_BYTES = 3_300_000;
const ACCEPTED_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
];

function detectIbanIdFromNote(note?: string): EmkIbanId {
  if (note && note.includes(EMK_FIXED_IBANS[1].iban)) return 'iban_2';
  return 'iban_1';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function WalletIbanValidationPanel({
  user,
  data,
  onRefresh,
}: WalletIbanValidationPanelProps) {
  const pendingSubs = data.subscriptions.filter(
    (s) => s.status === 'pending_approval'
  );

  const [linkedSubId, setLinkedSubId] = useState<string>(
    pendingSubs[0]?.id || 'new'
  );
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    pendingSubs[0]?.planCode || PAID_PLANS[1]?.code || 'artist_pro'
  );
  const [selectedIbanId, setSelectedIbanId] = useState<EmkIbanId>(() =>
    detectIbanIdFromNote(pendingSubs[0]?.gatewayNote)
  );
  const [originCurrency, setOriginCurrency] = useState<PaymentCurrency>('AOA');
  const [declaredAoa, setDeclaredAoa] = useState<number>(() => {
    const initialPlan =
      EMK_PLANS.find(
        (p) => p.code === (pendingSubs[0]?.planCode || 'artist_pro')
      ) || PAID_PLANS[1];
    return convertUsdToCurrency(
      initialPlan.priceUsd,
      'AOA',
      DEFAULT_EXCHANGE_RATES
    );
  });
  const [payerName, setPayerName] = useState<string>(user.displayName || '');
  const [transferRef, setTransferRef] = useState<string>('');
  const [receiptText, setReceiptText] = useState<string>('');

  // Uploaded file state
  const [fileName, setFileName] = useState<string>('');
  const [fileSize, setFileSize] = useState<number>(0);
  const [fileMimeType, setFileMimeType] = useState<string>('');
  const [fileBase64, setFileBase64] = useState<string>('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [copiedIbanId, setCopiedIbanId] = useState<EmkIbanId | null>(null);
  const [validating, setValidating] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [validationResult, setValidationResult] =
    useState<KeilaValidationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const linkedSub: SubscriptionDoc | null =
    linkedSubId !== 'new'
      ? data.subscriptions.find((s) => s.id === linkedSubId) || null
      : null;

  const activePlan: PlanDefinition =
    EMK_PLANS.find(
      (p) => p.code === (linkedSub ? linkedSub.planCode : selectedPlanCode)
    ) || PAID_PLANS[1];

  const selectedIban = getIbanById(selectedIbanId);

  const originAmount = convertUsdToCurrency(
    activePlan.priceUsd,
    originCurrency,
    DEFAULT_EXCHANGE_RATES
  );
  const expectedAoa = convertCurrencyToAoa(
    originAmount,
    originCurrency,
    DEFAULT_EXCHANGE_RATES
  );

  const handleCopyIban = async (ibanId: EmkIbanId, iban: string) => {
    try {
      await navigator.clipboard.writeText(iban);
      setCopiedIbanId(ibanId);
      setTimeout(() => setCopiedIbanId(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleSelectLinkedTarget = (targetId: string) => {
    setLinkedSubId(targetId);
    setValidationResult(null);
    setErrorMsg(null);
    setFeedback(null);

    if (targetId !== 'new') {
      const sub = data.subscriptions.find((s) => s.id === targetId);
      if (sub) {
        setSelectedPlanCode(sub.planCode);
        setSelectedIbanId(detectIbanIdFromNote(sub.gatewayNote));
        const plan = EMK_PLANS.find((p) => p.code === sub.planCode);
        if (plan) {
          setDeclaredAoa(
            convertUsdToCurrency(plan.priceUsd, 'AOA', DEFAULT_EXCHANGE_RATES)
          );
        }
      }
    }
  };

  const handlePlanChange = (code: string) => {
    setSelectedPlanCode(code);
    const plan = EMK_PLANS.find((p) => p.code === code);
    if (plan) {
      const nextOrigin = convertUsdToCurrency(
        plan.priceUsd,
        originCurrency,
        DEFAULT_EXCHANGE_RATES
      );
      setDeclaredAoa(
        convertCurrencyToAoa(nextOrigin, originCurrency, DEFAULT_EXCHANGE_RATES)
      );
    }
    setValidationResult(null);
  };

  const processReceiptFile = (file: File) => {
    setErrorMsg(null);
    setValidationResult(null);

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setErrorMsg(
        'Formato não suportado. Anexa uma imagem (PNG, JPG, WEBP) ou documento PDF do comprovativo bancário.'
      );
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(
        'O ficheiro excede o limite de 3,3 MB. Envia uma captura de ecrã ou PDF mais compacto.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        setErrorMsg('Não foi possível ler o ficheiro selecionado.');
        return;
      }
      const rawBase64 = dataUrl.slice(commaIdx + 1);
      setFileName(file.name);
      setFileSize(file.size);
      setFileMimeType(file.type);
      setFileBase64(rawBase64);
      setImagePreviewUrl(file.type.startsWith('image/') ? dataUrl : '');
    };
    reader.onerror = () => {
      setErrorMsg('Erro ao ler o comprovativo selecionado.');
    };
    reader.readAsDataURL(file);
  };

  const handleClearFile = () => {
    setFileName('');
    setFileSize(0);
    setFileMimeType('');
    setFileBase64('');
    setImagePreviewUrl('');
    setValidationResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleValidateWithKeila = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    if (
      !fileBase64 &&
      !receiptText.trim() &&
      (!transferRef.trim() || declaredAoa <= 0)
    ) {
      setErrorMsg(
        'Anexa o comprovativo (imagem/PDF), cola o texto do comprovativo bancário ou preenche a referência e o montante em Kwanzas.'
      );
      return;
    }

    setValidating(true);
    try {
      const res = await fetch('/api/keila/validate-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planName: activePlan.name,
          targetIbanSlot: selectedIban.slotLabel,
          targetIbanNumber: selectedIban.iban,
          originCurrency,
          originAmount,
          expectedAoa,
          declaredAoa,
          payerName: payerName.trim(),
          transferRef: transferRef.trim(),
          receiptText: receiptText.trim(),
          fileName: fileName || undefined,
          fileMimeType: fileMimeType || undefined,
          fileBase64: fileBase64 || undefined,
        }),
      });

      const payload = (await res.json()) as {
        validation?: KeilaValidationResult;
        error?: string;
      };

      if (!res.ok || !payload.validation) {
        setErrorMsg(
          payload.error ||
            'A Keila não conseguiu concluir a validação agora. Tenta novamente.'
        );
        return;
      }

      const v = payload.validation;
      setValidationResult(v);

      if (
        !transferRef.trim() &&
        v.detectedReference &&
        v.detectedReference !== 'Não identificado'
      ) {
        setTransferRef(v.detectedReference.slice(0, 60));
      }
      if (
        !payerName.trim() &&
        v.detectedPayer &&
        v.detectedPayer !== 'Não identificado'
      ) {
        setPayerName(v.detectedPayer.slice(0, 80));
      }
      if (v.detectedAmountAoa > 0 && declaredAoa === 0) {
        setDeclaredAoa(v.detectedAmountAoa);
      }
      if (v.matchedIbanSlot === 'IBAN 1') setSelectedIbanId('iban_1');
      if (v.matchedIbanSlot === 'IBAN 2') setSelectedIbanId('iban_2');
    } catch {
      setErrorMsg(
        'Falha de ligação ao serviço de validação da Keila. Verifica a internet e tenta novamente.'
      );
    } finally {
      setValidating(false);
    }
  };

  const handlePersistConfirmation = async () => {
    if (!validationResult) return;
    setErrorMsg(null);
    setFeedback(null);

    const finalRef =
      transferRef.trim() ||
      (validationResult.detectedReference &&
      validationResult.detectedReference !== 'Não identificado'
        ? validationResult.detectedReference
        : 'COMPROVATIVO-IBAN');
    const finalPayer =
      payerName.trim() ||
      (validationResult.detectedPayer &&
      validationResult.detectedPayer !== 'Não identificado'
        ? validationResult.detectedPayer
        : user.displayName || 'Titular EMK');
    const finalAoa =
      declaredAoa > 0
        ? declaredAoa
        : validationResult.detectedAmountAoa > 0
          ? validationResult.detectedAmountAoa
          : expectedAoa;

    setSaving(true);
    try {
      const saved = await recordKeilaReceiptConfirmation(user, {
        subscription: linkedSub,
        plan: linkedSub ? undefined : activePlan,
        ibanSlot: selectedIban.slotLabel,
        ibanNumber: selectedIban.iban,
        originCurrency,
        originAmount,
        amountAoa: finalAoa,
        payerName: finalPayer,
        transferRef: finalRef,
        keilaVerdict: validationResult.verdict,
        keilaSummary: validationResult.keilaSummary,
      });
      const notif = await dispatchKeilaPaymentNotification(user, {
        eventType: 'receipt_validated',
        planName: activePlan.name,
        ibanSlot: selectedIban.slotLabel,
        ibanNumber: selectedIban.iban,
        originCurrency,
        originAmount,
        amountAoa: finalAoa,
        payerName: finalPayer,
        transferRef: finalRef,
        keilaVerdict:
          validationResult.verdict === 'confirmed'
            ? 'Confirmado por Keila'
            : 'Revisão manual recomendada',
        subscriptionId: saved?.subscriptionId || linkedSub?.id,
        extraNote: validationResult.keilaSummary,
      });
      await onRefresh();
      setFeedback(
        `${
          linkedSub
            ? `Confirmação da Keila associada ao plano "${activePlan.name}" (${selectedIban.slotLabel}).`
            : `Comprovativo validado por Keila e submetido para "${activePlan.name}" (${formatAoa(finalAoa)}).`
        } ${notif.deliveryNote}`
      );
    } finally {
      setSaving(false);
    }
  };

  const ibanSubscriptions = data.subscriptions.filter(
    (s) => s.priceUsd > 0 || (s.gatewayNote || '').includes('IBAN')
  );

  return (
    <div className="space-y-6">
      {/* Official EMK Business IBANs Reference Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
              className={`p-4 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                active
                  ? 'bg-zinc-900 border-amber-500'
                  : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Landmark className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs font-semibold text-zinc-100 truncate">
                    {acc.slotLabel} · {acc.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopyIban(acc.id, acc.iban);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-300 bg-zinc-950 border border-zinc-700 rounded-md hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                {acc.holderName} · {acc.country}
              </p>
            </div>
          );
        })}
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

      {/* Main Validation Split: Left Form & Upload | Right Keila Verification Verdict */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleValidateWithKeila}
          className="xl:col-span-7 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-50">
                Submeter Comprovativo Bancário (EMK Business)
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Carrega a imagem/PDF da transferência ou cola o texto do comprovativo Multicaixa Express para validação imediata pela Keila.
              </p>
            </div>
            <span className="text-[11px] font-mono text-amber-400 whitespace-nowrap shrink-0">
              Destino: {selectedIban.slotLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Associar a Pedido de Ativação
              </label>
              <select
                value={linkedSubId}
                onChange={(e) => handleSelectLinkedTarget(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
              >
                {pendingSubs.map((s) => (
                  <option key={s.id} value={s.id}>
                    Pendente · {s.planCode} ({formatUsd(s.priceUsd)})
                  </option>
                ))}
                <option value="new">Nova Ativação de Plano EMK</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Plano EMK Referência
              </label>
              <select
                value={activePlan.code}
                disabled={Boolean(linkedSub)}
                onChange={(e) => handlePlanChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 disabled:opacity-60 focus:outline-none focus:border-amber-500/70"
              >
                {PAID_PLANS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} — {formatUsd(p.priceUsd)} (
                    {formatAoa(
                      convertUsdToCurrency(
                        p.priceUsd,
                        'AOA',
                        DEFAULT_EXCHANGE_RATES
                      )
                    )}
                    )
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Upload Zone (Image or PDF) */}
          <div className="space-y-2">
            <label className="text-xs text-zinc-400">
              Ficheiro do Comprovativo (PNG, JPG, WEBP ou PDF · máx. 3,3 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processReceiptFile(file);
              }}
            />

            {!fileBase64 ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) processReceiptFile(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`p-5 rounded-xl border border-dashed text-center transition-colors cursor-pointer space-y-2 ${
                  isDragging
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-zinc-700 bg-zinc-950/70 hover:border-amber-500/60'
                }`}
              >
                <Upload className="w-5 h-5 text-amber-400 mx-auto" />
                <p className="text-xs font-medium text-zinc-200">
                  Clica para carregar ou arrasta o comprovativo bancário aqui
                </p>
                <p className="text-[11px] text-zinc-500">
                  A Keila lê automaticamente o IBAN de destino, o valor em Kwanzas, o titular e a referência da operação.
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-zinc-950 border border-amber-500/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {imagePreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imagePreviewUrl}
                      alt="Pré-visualização do comprovativo"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-cover border border-zinc-800 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-amber-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-100 truncate">
                      {fileName}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
                      {fileMimeType} · {formatFileSize(fileSize)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearFile}
                  aria-label="Remover ficheiro"
                  className="p-1.5 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Moeda de Origem do Pagamento
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['AOA', 'USD', 'EUR'] as PaymentCurrency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => {
                      setOriginCurrency(cur);
                      const nextOrigin = convertUsdToCurrency(
                        activePlan.priceUsd,
                        cur,
                        DEFAULT_EXCHANGE_RATES
                      );
                      setDeclaredAoa(
                        convertCurrencyToAoa(
                          nextOrigin,
                          cur,
                          DEFAULT_EXCHANGE_RATES
                        )
                      );
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      originCurrency === cur
                        ? 'bg-amber-500 text-zinc-950 border-amber-500'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400 flex items-center justify-between gap-2">
                <span>Montante Transferido (AOA)</span>
                <button
                  type="button"
                  onClick={() => setDeclaredAoa(expectedAoa)}
                  className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                >
                  Ref: {formatAoa(expectedAoa)}
                </button>
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={declaredAoa}
                onChange={(e) =>
                  setDeclaredAoa(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Titular / Ordenante da Conta
              </label>
              <input
                type="text"
                maxLength={80}
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="Nome que consta no talão bancário"
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Referência / Nº Operação Bancária
              </label>
              <input
                type="text"
                maxLength={60}
                value={transferRef}
                onChange={(e) => setTransferRef(e.target.value)}
                placeholder="Ex: MCX-928471 / BAI-2026-884"
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-amber-500/70"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-zinc-400">
              Texto do Comprovativo / SMS Multicaixa Express (Opcional)
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={receiptText}
              onChange={(e) => setReceiptText(e.target.value)}
              placeholder="Cola aqui o texto do SMS bancário ou recibo se preferires validar sem ficheiro..."
              className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70 resize-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-800">
            <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
              Plano: {formatByCurrency(originAmount, originCurrency)} · Esperado:{' '}
              <span className="text-amber-400">{formatAoa(expectedAoa)}</span>
            </p>
            <button
              type="submit"
              disabled={validating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {validating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Keila a auditar comprovativo...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Validar Comprovativo com Keila
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right Panel: Keila Audit Verdict & Confirmation */}
        <div className="xl:col-span-5 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-50">
                  Confirmação da Keila
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Auditoria automática de IBANs EMK Business
                </p>
              </div>
            </div>
            {validationResult && (
              <button
                type="button"
                onClick={() => setValidationResult(null)}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Nova leitura
              </button>
            )}
          </div>

          {!validationResult ? (
            <div className="py-8 text-center space-y-3">
              <ShieldCheck className="w-8 h-8 text-zinc-700 mx-auto" />
              <div className="space-y-1 max-w-xs mx-auto">
                <p className="text-xs font-semibold text-zinc-200">
                  Aguardando comprovativo para auditoria
                </p>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Submete uma imagem/PDF ou os dados da transferência à esquerda. A Keila verifica os 21 dígitos do IBAN 1 ou IBAN 2, o montante convertido em Kwanzas e a referência bancária.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className={`p-4 rounded-xl border space-y-1.5 ${
                  validationResult.verdict === 'confirmed'
                    ? 'bg-emerald-950/35 border-emerald-700/60'
                    : validationResult.verdict === 'needs_review'
                      ? 'bg-amber-950/35 border-amber-600/50'
                      : 'bg-rose-950/35 border-rose-700/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  {validationResult.verdict === 'confirmed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : validationResult.verdict === 'needs_review' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span
                    className={`text-xs font-bold ${
                      validationResult.verdict === 'confirmed'
                        ? 'text-emerald-300'
                        : validationResult.verdict === 'needs_review'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {validationResult.verdict === 'confirmed'
                      ? 'Comprovativo Confirmado por Keila'
                      : validationResult.verdict === 'needs_review'
                        ? 'Validado com Ressalva · Revisão EMK'
                        : 'Comprovativo Recusado por Keila'}
                  </span>
                </div>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  {validationResult.keilaSummary}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <p className="text-[11px] text-zinc-500">IBAN Detetado</p>
                  <p className="font-mono text-zinc-100 tabular-nums mt-0.5 truncate">
                    {validationResult.matchedIbanSlot !== 'none'
                      ? `${validationResult.matchedIbanSlot} EMK`
                      : validationResult.detectedIban || 'Não identificado'}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <p className="text-[11px] text-zinc-500">Valor em Kwanzas</p>
                  <p className="font-mono font-semibold text-amber-400 tabular-nums mt-0.5">
                    {validationResult.detectedAmountAoa > 0
                      ? formatAoa(validationResult.detectedAmountAoa)
                      : 'Não detetado'}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <p className="text-[11px] text-zinc-500">Referência</p>
                  <p className="font-mono text-zinc-200 mt-0.5 truncate">
                    {validationResult.detectedReference || 'Não identificada'}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <p className="text-[11px] text-zinc-500">Ordenante</p>
                  <p className="text-zinc-200 mt-0.5 truncate">
                    {validationResult.detectedPayer || 'Não identificado'}
                  </p>
                </div>
              </div>

              {validationResult.checks.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-zinc-800">
                  <p className="text-[11px] font-semibold text-zinc-400">
                    Critérios Auditados
                  </p>
                  <div className="divide-y divide-zinc-800/70">
                    {validationResult.checks.map((chk, idx) => (
                      <div
                        key={`${chk.label}-${idx}`}
                        className="py-2 flex items-start gap-2.5 text-xs"
                      >
                        {chk.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-zinc-200">
                            {chk.label}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {chk.detail}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-zinc-400 pt-1">
                Próximo passo: {validationResult.recommendedAction}
              </p>

              {validationResult.verdict !== 'rejected' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handlePersistConfirmation}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      A gravar confirmação...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      {linkedSub
                        ? 'Registar Confirmação da Keila na Ativação'
                        : 'Submeter Ativação Confirmada por Keila'}
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Persisted IBAN Activations & Keila Verification History */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Comprovativos & Ativações IBAN Registados ({ibanSubscriptions.length})
            </h3>
          </div>
          <span className="text-xs text-zinc-500">
            Sincronizado com o Painel ADM EMK
          </span>
        </div>

        {ibanSubscriptions.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">
            Nenhum comprovativo de transferência IBAN submetido ainda. Utiliza o formulário acima para validar o teu primeiro comprovativo com a Keila.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/80 text-xs">
            {ibanSubscriptions.map((sub) => {
              const note = sub.gatewayNote || '';
              const keilaConfirmed = note.includes('[Keila Confirmado]');
              const keilaReview = note.includes('[Keila Revisão]');
              return (
                <div
                  key={sub.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-zinc-100">
                      {sub.planCode} ·{' '}
                      <span className="font-mono tabular-nums text-amber-400">
                        {formatUsd(sub.priceUsd)}
                      </span>{' '}
                      · {sub.royaltySharePct}% Royalties
                    </p>
                    <p className="text-[11px] font-mono text-zinc-400 break-all">
                      {note || 'Sem detalhes de IBAN anexados.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-right">
                    <span
                      className={`font-medium whitespace-nowrap ${
                        keilaConfirmed
                          ? 'text-emerald-400'
                          : keilaReview
                            ? 'text-amber-300'
                            : 'text-zinc-500'
                      }`}
                    >
                      {keilaConfirmed
                        ? 'Keila: Confirmado'
                        : keilaReview
                          ? 'Keila: Em Revisão'
                          : 'Sem leitura Keila'}
                    </span>
                    <span className="text-zinc-700" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`font-semibold whitespace-nowrap ${
                        sub.status === 'active_sandbox'
                          ? 'text-emerald-400'
                          : sub.status === 'pending_approval'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {sub.status === 'active_sandbox'
                        ? 'Plano Ativo'
                        : sub.status === 'pending_approval'
                          ? 'Aguarda ADM'
                          : 'Cancelado'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
