import {
  AFFILIATE_TIERS,
  type AffiliateReferralDoc,
  type AffiliateReferralStatus,
  type AffiliateReferralType,
} from '@/lib/emk-types';

export const PENDING_REF_STORAGE_KEY = 'emk_pending_ref_code';
export const AFFILIATE_LEDGER_DSP = 'Programa de Afiliados EMK';

export const AFFILIATE_REFERRAL_TYPE_LABELS: Record<
  AffiliateReferralType,
  string
> = {
  artist_signup: 'Registo de Artista / Conta',
  plan_subscription: 'Subscrição de Plano EMK',
  stream_pack: 'Pack de Audição ($1/ouvida)',
};

export const AFFILIATE_STATUS_META: Record<
  AffiliateReferralStatus,
  { label: string; tone: string }
> = {
  pending: { label: 'Em Validação', tone: 'text-amber-400' },
  approved: { label: 'Aprovado (Pronto a Transferir)', tone: 'text-cyan-300' },
  settled: { label: 'Liquidado na Carteira', tone: 'text-emerald-400' },
  rejected: { label: 'Recusado', tone: 'text-rose-400' },
};

export function sanitizeAffiliateCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

export function generateDefaultAffiliateCode(
  displayName: string,
  uid: string
): string {
  const base = displayName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  const suffix = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
  return sanitizeAffiliateCode(`EMK-${base || 'PRO'}${suffix || '26'}`);
}

export function captureAffiliateRefFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref') || params.get('aff');
    if (!raw) return null;
    const code = sanitizeAffiliateCode(raw);
    if (code.length < 4 || code.length > 24) return null;
    window.localStorage.setItem(PENDING_REF_STORAGE_KEY, code);
    return code;
  } catch {
    return null;
  }
}

export function getPendingAffiliateRef(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PENDING_REF_STORAGE_KEY);
    if (!raw) return null;
    const code = sanitizeAffiliateCode(raw);
    return code.length >= 4 && code.length <= 24 ? code : null;
  } catch {
    return null;
  }
}

export function clearPendingAffiliateRef(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_REF_STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export interface AffiliateStatsSummary {
  totalReferrals: number;
  activeQualifiedReferrals: number;
  pendingCount: number;
  approvedCount: number;
  settledCount: number;
  pendingUsd: number;
  approvedUsd: number;
  settledUsd: number;
  totalEarnedUsd: number;
  activeRatePct: number;
  tier: (typeof AFFILIATE_TIERS)[number];
  nextTier: (typeof AFFILIATE_TIERS)[number] | null;
  referralsToNextTier: number;
}

export function computeAffiliateStats(
  referrals: AffiliateReferralDoc[],
  baseRatePct = 15
): AffiliateStatsSummary {
  let pendingCount = 0;
  let approvedCount = 0;
  let settledCount = 0;
  let pendingUsd = 0;
  let approvedUsd = 0;
  let settledUsd = 0;

  for (const r of referrals) {
    if (r.status === 'pending') {
      pendingCount += 1;
      pendingUsd += r.commissionUsd;
    } else if (r.status === 'approved') {
      approvedCount += 1;
      approvedUsd += r.commissionUsd;
    } else if (r.status === 'settled') {
      settledCount += 1;
      settledUsd += r.commissionUsd;
    }
  }

  const activeQualifiedReferrals = approvedCount + settledCount;
  let tier: (typeof AFFILIATE_TIERS)[number] = AFFILIATE_TIERS[0];
  let nextTier: (typeof AFFILIATE_TIERS)[number] | null = AFFILIATE_TIERS[1];

  if (activeQualifiedReferrals >= AFFILIATE_TIERS[2].minReferrals) {
    tier = AFFILIATE_TIERS[2];
    nextTier = null;
  } else if (activeQualifiedReferrals >= AFFILIATE_TIERS[1].minReferrals) {
    tier = AFFILIATE_TIERS[1];
    nextTier = AFFILIATE_TIERS[2];
  }

  const referralsToNextTier = nextTier
    ? Math.max(0, nextTier.minReferrals - activeQualifiedReferrals)
    : 0;

  const activeRatePct = Math.max(baseRatePct, tier.commissionRatePct);

  return {
    totalReferrals: referrals.length,
    activeQualifiedReferrals,
    pendingCount,
    approvedCount,
    settledCount,
    pendingUsd: Number(pendingUsd.toFixed(2)),
    approvedUsd: Number(approvedUsd.toFixed(2)),
    settledUsd: Number(settledUsd.toFixed(2)),
    totalEarnedUsd: Number((approvedUsd + settledUsd).toFixed(2)),
    activeRatePct,
    tier,
    nextTier,
    referralsToNextTier,
  };
}
