'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { User } from 'firebase/auth';
import {
  Share2,
  Copy,
  Check,
  Award,
  Wallet,
  Users,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Plus,
  ExternalLink,
  Trash2,
  ShieldCheck,
  PauseCircle,
  PlayCircle,
  TrendingUp,
  Music2,
  XCircle,
} from 'lucide-react';
import {
  AFFILIATE_TIERS,
  formatUsd,
  type AffiliateCodeDoc,
  type AffiliateReferralDoc,
  type AffiliateReferralStatus,
  type AffiliateReferralType,
  type ProfileDoc,
} from '@/lib/emk-types';
import {
  adminUpdateAffiliateReferralStatus,
  createAffiliateCode,
  deleteEntityDocument,
  fetchAffiliateWorkspace,
  recordAffiliateReferralConversion,
  settleApprovedAffiliateCommissionsToLedger,
  toggleAffiliateCodeStatus,
  type WorkspaceSnapshot,
} from '@/lib/emk-store';
import {
  AFFILIATE_REFERRAL_TYPE_LABELS,
  AFFILIATE_STATUS_META,
  computeAffiliateStats,
  generateDefaultAffiliateCode,
  sanitizeAffiliateCode,
} from '@/lib/affiliates';
import { DEFAULT_EXCHANGE_RATES, formatAoa } from '@/lib/payment-config';

interface AffiliatesModuleProps {
  user: User;
  profile: ProfileDoc | null;
  isAdmin: boolean;
  data: WorkspaceSnapshot;
  onNavigate: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

export function AffiliatesModule({
  user,
  profile,
  isAdmin,
  data,
  onNavigate,
  onRefresh,
}: AffiliatesModuleProps) {
  const [loading, setLoading] = useState(true);
  const [myCodes, setMyCodes] = useState<AffiliateCodeDoc[]>([]);
  const [myReferrals, setMyReferrals] = useState<AffiliateReferralDoc[]>([]);
  const [allReferrals, setAllReferrals] = useState<AffiliateReferralDoc[]>([]);

  const [codeDraft, setCodeDraft] = useState(() =>
    generateDefaultAffiliateCode(
      profile?.displayName || user.displayName || 'EMK',
      user.uid
    )
  );
  const [partnerNameDraft, setPartnerNameDraft] = useState(
    profile?.stageName || profile?.displayName || user.displayName || 'Parceiro EMK'
  );
  const [adminRateDraft, setAdminRateDraft] = useState<number>(20);

  // Manual / tracked referral form
  const [referredName, setReferredName] = useState('');
  const [referralType, setReferralType] =
    useState<AffiliateReferralType>('plan_subscription');
  const [grossAmountUsd, setGrossAmountUsd] = useState<number>(39);

  // Smart link release selector
  const publishedOrAllReleases = useMemo(() => {
    const published = data.releases.filter(
      (r) => r.status === 'delivered_sandbox' || r.status === 'ready'
    );
    return published.length > 0 ? published : data.releases;
  }, [data.releases]);
  const [selectedReleaseId, setSelectedReleaseId] = useState<string>(
    publishedOrAllReleases[0]?.id || ''
  );

  // Earnings simulator sliders
  const [simArtists, setSimArtists] = useState<number>(12);
  const [simAvgSpendUsd, setSimAvgSpendUsd] = useState<number>(25);

  // Table filter & view tab
  const [statusFilter, setStatusFilter] = useState<
    'all' | AffiliateReferralStatus
  >('all');
  const [viewScope, setViewScope] = useState<'mine' | 'admin_queue'>('mine');

  // Action states
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAffiliateData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAffiliateWorkspace(user.uid, isAdmin);
      setMyCodes(res.myCodes);
      setMyReferrals(res.myReferrals);
      setAllReferrals(res.allReferrals);
    } finally {
      setLoading(false);
    }
  }, [user.uid, isAdmin]);

  useEffect(() => {
    let cancelled = false;
    fetchAffiliateWorkspace(user.uid, isAdmin).then((res) => {
      if (cancelled) return;
      setMyCodes(res.myCodes);
      setMyReferrals(res.myReferrals);
      setAllReferrals(res.allReferrals);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user.uid, isAdmin]);

  const primaryCode = myCodes[0] || null;

  const stats = useMemo(
    () =>
      computeAffiliateStats(
        myReferrals,
        primaryCode?.commissionRatePct ?? 15
      ),
    [myReferrals, primaryCode?.commissionRatePct]
  );

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://emk-music-pro.app';

  const inviteUrl = primaryCode ? `${origin}/?ref=${primaryCode.code}` : '';
  const activeReleaseId =
    selectedReleaseId || publishedOrAllReleases[0]?.id || '';
  const releaseAffiliateUrl =
    primaryCode && activeReleaseId
      ? `${origin}/release/${activeReleaseId}?ref=${primaryCode.code}`
      : '';

  const approvedMyReferrals = useMemo(
    () => myReferrals.filter((r) => r.status === 'approved'),
    [myReferrals]
  );

  const pendingAdminQueueCount = useMemo(
    () => allReferrals.filter((r) => r.status === 'pending').length,
    [allReferrals]
  );

  const visibleReferrals = useMemo(() => {
    const base =
      isAdmin && viewScope === 'admin_queue' ? allReferrals : myReferrals;
    if (statusFilter === 'all') return base;
    return base.filter((r) => r.status === statusFilter);
  }, [isAdmin, viewScope, allReferrals, myReferrals, statusFilter]);

  const simMonthlyUsd = Number(
    ((simArtists * simAvgSpendUsd * stats.activeRatePct) / 100).toFixed(2)
  );
  const simAnnualUsd = Number((simMonthlyUsd * 12).toFixed(2));
  const usdToAoa = DEFAULT_EXCHANGE_RATES.usdToAoa;

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setFeedback(`Link pronto: ${text}`);
    }
  };

  const handleActivateAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    const cleaned = sanitizeAffiliateCode(codeDraft);
    if (cleaned.length < 4) {
      setErrorMsg('O código precisa de pelo menos 4 caracteres (letras ou números).');
      return;
    }
    setBusy(true);
    try {
      const created = await createAffiliateCode(user, {
        code: cleaned,
        displayName: partnerNameDraft,
        isAdmin,
        commissionRatePct: isAdmin ? adminRateDraft : 15,
      });
      setMyCodes((prev) => [created, ...prev]);
      setFeedback(
        `Conta de Afiliado EMK ativada! O teu código oficial é ${created.code} (${created.commissionRatePct}% de comissão).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar o código de afiliado.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCodeStatus = async () => {
    if (!primaryCode) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const next = primaryCode.status === 'active' ? 'paused' : 'active';
      await toggleAffiliateCodeStatus(user, primaryCode, next);
      await loadAffiliateData();
      setFeedback(
        next === 'active'
          ? `Código ${primaryCode.code} reativado para novas indicações.`
          : `Código ${primaryCode.code} pausado temporariamente.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRecordConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryCode) return;
    setErrorMsg(null);
    setFeedback(null);
    if (!referredName.trim()) {
      setErrorMsg('Indica o nome do artista ou cliente convidado.');
      return;
    }
    setBusy(true);
    try {
      const rec = await recordAffiliateReferralConversion(user, {
        affiliateCode: primaryCode,
        referredName,
        referralType,
        grossAmountUsd,
        isAdmin,
      });
      setReferredName('');
      await loadAffiliateData();
      setFeedback(
        `Indicação de "${rec.referredName}" registada! Comissão apurada: ${formatUsd(rec.commissionUsd)} (${rec.status === 'approved' ? 'aprovada e pronta a transferir' : 'aguarda aprovação admin'}).`
      );
    } catch {
      setErrorMsg('Não foi possível registar a conversão de afiliado.');
    } finally {
      setBusy(false);
    }
  };

  const handleSettleToWallet = async () => {
    if (approvedMyReferrals.length === 0) return;
    setSettling(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await settleApprovedAffiliateCommissionsToLedger(
        user,
        approvedMyReferrals
      );
      if (res) {
        await Promise.all([loadAffiliateData(), onRefresh()]);
        setFeedback(
          `Liquidação atómica concluída: ${formatUsd(res.totalUsd)} USD (${res.count} indicações) transferidos para a Carteira EMK!`
        );
      }
    } catch {
      setErrorMsg('Erro ao transferir comissões aprovadas para a Carteira EMK.');
    } finally {
      setSettling(false);
    }
  };

  const handleAdminDecision = async (
    referral: AffiliateReferralDoc,
    decision: 'approved' | 'rejected'
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await adminUpdateAffiliateReferralStatus(user, referral, decision);
      await loadAffiliateData();
      setFeedback(
        decision === 'approved'
          ? `Comissão de ${formatUsd(referral.commissionUsd)} (${referral.referredName}) aprovada.`
          : `Indicação de ${referral.referredName} marcada como recusada.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReferral = async (referralId: string) => {
    setBusy(true);
    try {
      await deleteEntityDocument('affiliate_referrals', referralId);
      await loadAffiliateData();
      setFeedback('Registo de indicação removido.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-zinc-900/80 border border-zinc-800" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 rounded-xl bg-zinc-900/80 border border-zinc-800"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50 flex items-center gap-2">
            <Share2 className="w-5 h-5 text-cyan-400" />
            Programa de Afiliados EMK
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Convida artistas, editoras e ouvintes com o teu link exclusivo e ganha comissões recorrentes de 15% a 25% transferíveis direto para a Carteira EMK.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {primaryCode && approvedMyReferrals.length > 0 && (
            <button
              type="button"
              disabled={settling}
              onClick={() => void handleSettleToWallet()}
              className="emk-cta-gold inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              {settling
                ? 'A transferir...'
                : `Transferir ${formatUsd(stats.approvedUsd)} p/ Carteira`}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5 text-amber-400" />
            Abrir Carteira EMK
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/60 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-700/60 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Onboarding if user hasn't activated an affiliate code yet */}
      {!primaryCode ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleActivateAffiliate}
            className="lg:col-span-7 emk-glass rounded-2xl border border-cyan-500/25 p-6 space-y-5"
          >
            <div className="space-y-1">
              <p className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                Ativação Instantânea · Sem Custos
              </p>
              <h3 className="text-lg font-bold text-zinc-50">
                Cria o Teu Código de Parceiro Afiliado EMK
              </h3>
              <p className="text-xs text-zinc-400">
                Assim que ativares o teu código, recebes um link único rastreável (`?ref=`) e Smart Links para promover músicas lançadas na vitrine.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300 font-medium">
                  Código de Afiliado Único
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={24}
                  value={codeDraft}
                  onChange={(e) =>
                    setCodeDraft(sanitizeAffiliateCode(e.target.value))
                  }
                  placeholder="EX: EMK-LUANDA26"
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-cyan-300 font-mono uppercase focus:outline-none focus:border-cyan-400/60"
                />
                <p className="text-[11px] text-zinc-500">
                  4 a 24 caracteres (letras maiúsculas, números ou hífen).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300 font-medium">
                  Nome Público do Parceiro
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={partnerNameDraft}
                  onChange={(e) => setPartnerNameDraft(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400/60"
                />
              </div>
            </div>

            {isAdmin && (
              <div className="space-y-1.5">
                <label className="text-xs text-emerald-300 font-medium flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Taxa de Comissão Inicial (Privilégio Admin: 5% a 35%)
                </label>
                <input
                  type="number"
                  min={5}
                  max={35}
                  value={adminRateDraft}
                  onChange={(e) => setAdminRateDraft(Number(e.target.value))}
                  className="w-36 px-3 py-2 text-sm bg-zinc-950 border border-emerald-700/60 rounded-lg text-emerald-300 font-mono tabular-nums"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="emk-cta-primary inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {busy ? 'A ativar código...' : 'Ativar Programa de Afiliados Agora'}
            </button>
          </form>

          {/* Tiers Overview */}
          <div className="lg:col-span-5 emk-glass rounded-2xl border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold text-zinc-100">
                Escalões de Comissão EMK
              </h3>
            </div>
            <div className="space-y-3">
              {AFFILIATE_TIERS.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-zinc-100">{t.name}</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{t.perk}</p>
                    <p className="text-[10px] font-mono text-zinc-500 mt-1">
                      A partir de {t.minReferrals} indicações aprovadas
                    </p>
                  </div>
                  <span className="text-lg font-extrabold font-mono text-amber-400 tabular-nums shrink-0">
                    {t.commissionRatePct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 4 Financial KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl emk-glass border border-cyan-500/35">
              <p className="text-xs text-zinc-400">Pronto a Transferir (Aprovado)</p>
              <p className="text-2xl font-bold font-mono text-cyan-300 tabular-nums mt-1">
                {formatUsd(stats.approvedUsd)}
              </p>
              <p className="text-[11px] font-mono text-zinc-400 tabular-nums mt-1">
                ≈ {formatAoa(Math.round(stats.approvedUsd * usdToAoa))} · {stats.approvedCount} indicação(ões)
              </p>
            </div>

            <div className="p-5 rounded-xl emk-glass border border-zinc-800">
              <p className="text-xs text-zinc-400">Total Ganho em Comissões</p>
              <p className="text-2xl font-bold font-mono text-emerald-400 tabular-nums mt-1">
                {formatUsd(stats.totalEarnedUsd)}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 tabular-nums mt-1">
                Já liquidado: {formatUsd(stats.settledUsd)}
              </p>
            </div>

            <div className="p-5 rounded-xl emk-glass border border-zinc-800">
              <p className="text-xs text-zinc-400">Em Validação (Pendente)</p>
              <p className="text-2xl font-bold font-mono text-amber-400 tabular-nums mt-1">
                {formatUsd(stats.pendingUsd)}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 tabular-nums mt-1">
                {stats.pendingCount} conversão(ões) a aguardar aprovação
              </p>
            </div>

            <div className="p-5 rounded-xl emk-glass border border-amber-500/30">
              <p className="text-xs text-zinc-400 flex items-center justify-between">
                <span>Escalão Atual</span>
                <span className="font-mono text-amber-400 font-bold">
                  {stats.activeRatePct}%
                </span>
              </p>
              <p className="text-lg font-bold text-zinc-50 mt-1">
                {stats.tier.name}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                {stats.nextTier
                  ? `Faltam ${stats.referralsToNextTier} indicações para ${stats.nextTier.name} (${stats.nextTier.commissionRatePct}%)`
                  : 'Nível máximo Embaixador VIP atingido'}
              </p>
            </div>
          </div>

          {/* Invite Links Hub + Earnings Simulator */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Links & Smart Links Kit */}
            <div className="lg:col-span-7 emk-glass rounded-2xl border border-zinc-800 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                    Código Oficial · {primaryCode.status === 'active' ? 'Ativo' : 'Pausado'}
                  </p>
                  <p className="text-xl font-extrabold font-mono text-zinc-50 tracking-wider mt-0.5">
                    {primaryCode.code}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleCodeStatus()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-700 text-zinc-300 hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    {primaryCode.status === 'active' ? (
                      <>
                        <PauseCircle className="w-3.5 h-3.5 text-amber-400" />
                        Pausar Link
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
                        Reativar Link
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Primary Portal Invite Link */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-200">
                  Link Direto de Convite EMK MUSIC PRO
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    className="flex-1 px-3.5 py-2.5 text-xs font-mono bg-zinc-950 border border-zinc-800 rounded-lg text-cyan-300"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy(inviteUrl, 'portal')}
                    className="emk-cta-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === 'portal' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Link
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Distribui a tua música para Spotify, Apple Music, TikTok e Boomplay com a EMK MUSIC PRO! Usa o meu convite oficial: ${inviteUrl}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Partilhar no WhatsApp
                  </a>
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                      inviteUrl
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:border-sky-500/50 hover:text-sky-300 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Partilhar no Facebook
                  </a>
                </div>
              </div>

              {/* Release Smart Link Affiliate Generator */}
              {publishedOrAllReleases.length > 0 && (
                <div className="pt-4 border-t border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Music2 className="w-3.5 h-3.5 text-amber-400" />
                      Smart Link de Música com Rastreio de Afiliado
                    </label>
                    {activeReleaseId && (
                      <Link
                        href={`/release/${activeReleaseId}?ref=${primaryCode.code}`}
                        className="text-[11px] text-cyan-300 hover:underline inline-flex items-center gap-1"
                      >
                        Abrir Página
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </div>

                  <select
                    value={activeReleaseId}
                    onChange={(e) => setSelectedReleaseId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {publishedOrAllReleases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} — {r.artistName} ({r.releaseType.toUpperCase()})
                      </option>
                    ))}
                  </select>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      value={releaseAffiliateUrl}
                      className="flex-1 px-3 py-2 text-[11px] font-mono bg-zinc-950 border border-zinc-800 rounded-lg text-amber-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(releaseAffiliateUrl, 'release')
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 whitespace-nowrap cursor-pointer"
                    >
                      {copiedKey === 'release' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar Smart Link
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Commission Calculator */}
            <div className="lg:col-span-5 emk-glass rounded-2xl border border-zinc-800 p-6 space-y-5">
              <div className="flex items-center gap-2 border-b border-zinc-800 pb-3.5">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-zinc-100">
                  Simulador de Rendimento Mensal
                </h3>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Artistas / Clientes Ativos</span>
                    <span className="font-mono font-bold text-cyan-300 tabular-nums">
                      {simArtists}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={simArtists}
                    onChange={(e) => setSimArtists(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Gasto Médio Mensal / Artista</span>
                    <span className="font-mono font-bold text-amber-400 tabular-nums">
                      {formatUsd(simAvgSpendUsd)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={simAvgSpendUsd}
                    onChange={(e) => setSimAvgSpendUsd(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>

                <div className="p-4 rounded-xl bg-zinc-950/80 border border-emerald-500/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-400">
                      Comissão Mensal ({stats.activeRatePct}%)
                    </span>
                    <span className="text-xl font-extrabold font-mono text-emerald-400 tabular-nums">
                      {formatUsd(simMonthlyUsd)}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    ≈ {formatAoa(Math.round(simMonthlyUsd * usdToAoa))} / mês
                  </p>
                  <div className="pt-2 border-t border-zinc-800 flex items-center justify-between text-xs">
                    <span className="text-zinc-500">Projeção Anual (12 meses)</span>
                    <span className="font-mono font-bold text-zinc-100 tabular-nums">
                      {formatUsd(simAnnualUsd)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Register Tracked Conversion + Referrals Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Register Referral Conversion Form */}
            <form
              onSubmit={handleRecordConversion}
              className="lg:col-span-4 emk-glass rounded-2xl border border-zinc-800 p-6 space-y-4 h-fit"
            >
              <div className="flex items-center gap-2 border-b border-zinc-800 pb-3.5">
                <Plus className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-zinc-100">
                  Registar Indicação / Teste
                </h3>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">
                  Nome do Artista / Cliente Convidado
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={referredName}
                  onChange={(e) => setReferredName(e.target.value)}
                  placeholder="Ex: DJ Kilamba / Studio Sul"
                  className="w-full px-3.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Tipo de Conversão</label>
                <select
                  value={referralType}
                  onChange={(e) =>
                    setReferralType(e.target.value as AffiliateReferralType)
                  }
                  className="w-full px-3.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  <option value="plan_subscription">
                    Subscrição de Plano EMK
                  </option>
                  <option value="stream_pack">
                    Pack de Audição ($1/ouvida)
                  </option>
                  <option value="artist_signup">
                    Registo de Artista / Conta
                  </option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">
                  Valor Bruto da Operação (USD)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={10000}
                  step={0.01}
                  value={grossAmountUsd}
                  onChange={(e) => setGrossAmountUsd(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-xs font-mono tabular-nums bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
                <p className="text-[11px] font-mono text-cyan-300 tabular-nums">
                  Comissão ({primaryCode.commissionRatePct}%):{' '}
                  {formatUsd(
                    Number(
                      (
                        (Math.max(0, grossAmountUsd) *
                          primaryCode.commissionRatePct) /
                        100
                      ).toFixed(2)
                    )
                  )}
                </p>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full emk-cta-primary py-2.5 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {busy
                  ? 'A registar...'
                  : isAdmin
                    ? 'Registar & Aprovar Comissão'
                    : 'Submeter Indicação para Validação'}
              </button>
            </form>

            {/* Referrals Ledger Table */}
            <div className="lg:col-span-8 emk-glass rounded-2xl border border-zinc-800 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-bold text-zinc-100">
                    Histórico de Indicações ({visibleReferrals.length})
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && (
                    <div className="inline-flex p-0.5 bg-zinc-950 border border-zinc-800 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setViewScope('mine')}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                          viewScope === 'mine'
                            ? 'bg-cyan-400 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                      >
                        Minhas
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewScope('admin_queue')}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                          viewScope === 'admin_queue'
                            ? 'bg-emerald-400 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                      >
                        Fila Admin ({pendingAdminQueueCount})
                      </button>
                    </div>
                  )}

                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value as 'all' | AffiliateReferralStatus
                      )
                    }
                    className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200"
                  >
                    <option value="all">Todos os Estados</option>
                    <option value="pending">Em Validação</option>
                    <option value="approved">Aprovados</option>
                    <option value="settled">Liquidados</option>
                    <option value="rejected">Recusados</option>
                  </select>
                </div>
              </div>

              {visibleReferrals.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Nenhuma indicação registada neste filtro ainda.
                  </p>
                  <p className="text-[11px] text-zinc-500 max-w-md mx-auto">
                    Partilha o teu link de convite (`?ref={primaryCode.code}`) ou regista uma conversão de teste ao lado para acompanhar o fluxo completo até à Carteira EMK.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-500">
                        <th className="py-2.5 pr-3 font-medium">Convidado</th>
                        <th className="py-2.5 pr-3 font-medium">Evento</th>
                        <th className="py-2.5 pr-3 text-right font-medium">
                          Bruto
                        </th>
                        <th className="py-2.5 pr-3 text-right font-medium">
                          Comissão
                        </th>
                        <th className="py-2.5 pr-3 font-medium">Estado</th>
                        <th className="py-2.5 text-right font-medium">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {visibleReferrals.map((refItem) => {
                        const meta =
                          AFFILIATE_STATUS_META[refItem.status] ||
                          AFFILIATE_STATUS_META.pending;
                        return (
                          <tr key={refItem.id} className="hover:bg-zinc-800/30">
                            <td className="py-3 pr-3">
                              <p className="font-semibold text-zinc-100">
                                {refItem.referredName}
                              </p>
                              <p className="text-[10px] font-mono text-zinc-500">
                                Código {refItem.affiliateCode}
                              </p>
                            </td>
                            <td className="py-3 pr-3 text-zinc-400">
                              {AFFILIATE_REFERRAL_TYPE_LABELS[
                                refItem.referralType
                              ] || refItem.referralType}
                            </td>
                            <td className="py-3 pr-3 text-right font-mono text-zinc-300 tabular-nums whitespace-nowrap">
                              {formatUsd(refItem.grossAmountUsd)}
                            </td>
                            <td className="py-3 pr-3 text-right font-mono font-bold text-emerald-400 tabular-nums whitespace-nowrap">
                              +{formatUsd(refItem.commissionUsd)}{' '}
                              <span className="text-[10px] text-zinc-500 font-normal">
                                ({refItem.commissionRatePct}%)
                              </span>
                            </td>
                            <td className={`py-3 pr-3 font-medium ${meta.tone}`}>
                              {meta.label}
                            </td>
                            <td className="py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {isAdmin && refItem.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleAdminDecision(
                                          refItem,
                                          'approved'
                                        )
                                      }
                                      title="Aprovar comissão"
                                      className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleAdminDecision(
                                          refItem,
                                          'rejected'
                                        )
                                      }
                                      title="Recusar comissão"
                                      className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                                    >
                                      <XCircle className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                                {refItem.status !== 'settled' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleDeleteReferral(refItem.id)
                                    }
                                    aria-label="Excluir indicação"
                                    title="Excluir indicação"
                                    className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
