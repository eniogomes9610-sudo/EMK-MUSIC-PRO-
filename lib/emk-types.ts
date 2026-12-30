import type { Timestamp } from 'firebase/firestore/lite';

export type AccountType = 'artist' | 'label';
export type UserRole = 'artist' | 'label' | 'admin';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type ReleaseType = 'single' | 'ep' | 'album';
export type ReleaseStatus =
  | 'draft'
  | 'validating'
  | 'ready'
  | 'delivered_sandbox'
  | 'takedown_requested'
  | 'taken_down';
export type DistributionMode = 'sandbox' | 'commercial_hold';
export type AudioFormat = 'WAV' | 'FLAC' | 'MP3';
export type ContributorRole =
  | 'composer'
  | 'producer'
  | 'performer'
  | 'lyricist'
  | 'mixing'
  | 'mastering';
export type SplitStatus = 'proposed' | 'accepted' | 'locked';
export type DspName =
  | 'Spotify'
  | 'Apple Music'
  | 'YouTube Music'
  | 'TikTok'
  | 'Deezer'
  | 'Amazon Music'
  | 'Boomplay'
  | 'Audiomack';
export type DeliveryStatus =
  | 'queued'
  | 'validating'
  | 'delivered_sandbox'
  | 'update_sent'
  | 'takedown_sent';
export type LedgerEntryType =
  | 'royalty_credit'
  | 'platform_commission'
  | 'split_allocation'
  | 'adjustment'
  | 'payout_debit'
  | 'payout_reversal';
export type PayoutMethod =
  | 'bank_transfer_iban'
  | 'multicaixa_express'
  | 'wise_international'
  | 'payoneer';
export type PayoutStatus =
  | 'requested'
  | 'under_review'
  | 'approved'
  | 'paid'
  | 'rejected';
export type PlanCode =
  | 'starter_free'
  | 'artist_pro'
  | 'label_global'
  | 'pay_per_release';

export interface ProfileDoc {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  stageName?: string;
  accountType: AccountType;
  role: UserRole;
  country: string;
  bio?: string;
  verificationStatus: VerificationStatus;
  kycDocumentRef?: string;
  sandboxSeeded?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ArtistDoc {
  id: string;
  ownerId: string;
  name: string;
  primaryGenre: string;
  country: string;
  labelId?: string;
  spotifyUri?: string;
  appleArtistId?: string;
  status: 'active' | 'archived';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LabelDoc {
  id: string;
  ownerId: string;
  name: string;
  taxCountry: string;
  registrationCode?: string;
  status: 'active' | 'archived';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ArtistMemberDoc {
  id: string;
  ownerId: string;
  artistId: string;
  artistName: string;
  memberName: string;
  memberEmail: string;
  role: 'manager' | 'producer' | 'accountant' | 'viewer';
  status: 'invited' | 'active' | 'revoked';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ReleaseDoc {
  id: string;
  ownerId: string;
  artistId: string;
  artistName: string;
  labelName?: string;
  title: string;
  releaseType: ReleaseType;
  upc: string;
  genre: string;
  language: string;
  releaseDate: string;
  coverTheme: string;
  coverFileName?: string;
  metadataValidated: boolean;
  distributionMode: DistributionMode;
  status: ReleaseStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TrackDoc {
  id: string;
  ownerId: string;
  releaseId: string;
  title: string;
  trackNumber: number;
  isrc: string;
  durationSec: number;
  explicit: boolean;
  audioFileName: string;
  audioFormat: AudioFormat;
  sampleRateHz: number;
  bitDepth: number;
  createdAt?: Timestamp | null;
}

export interface ContributorDoc {
  id: string;
  ownerId: string;
  releaseId: string;
  fullName: string;
  role: ContributorRole;
  ipiNumber?: string;
  email?: string;
  createdAt?: Timestamp | null;
}

export interface RoyaltySplitDoc {
  id: string;
  ownerId: string;
  releaseId: string;
  releaseTitle: string;
  collaboratorName: string;
  collaboratorEmail: string;
  role: string;
  percentage: number;
  status: SplitStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DeliveryDoc {
  id: string;
  ownerId: string;
  releaseId: string;
  releaseTitle: string;
  dsp: DspName;
  territoryScope: string;
  aggregatorMode: 'sandbox_labelgrid' | 'pending_agreement';
  status: DeliveryStatus;
  externalRef: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StoreReportDoc {
  id: string;
  ownerId: string;
  dsp: string;
  periodMonth: string;
  territory: string;
  releaseId: string;
  releaseTitle: string;
  streamsCount: number;
  grossAmountUsd: number;
  currency: string;
  reconciled: boolean;
  sourceMode: 'sandbox_statement' | 'manual_import';
  createdAt?: Timestamp | null;
}

export interface LedgerEntryDoc {
  id: string;
  ownerId: string;
  entryType: LedgerEntryType;
  direction: 'credit' | 'debit';
  amountUsd: number;
  referenceId: string;
  description: string;
  dsp?: string;
  periodMonth?: string;
  reconciled: boolean;
  createdAt?: Timestamp | null;
}

export interface PayoutRequestDoc {
  id: string;
  ownerId: string;
  artistName: string;
  amountUsd: number;
  method: PayoutMethod;
  destinationLabel: string;
  destinationAccount: string;
  status: PayoutStatus;
  ledgerEntryId: string;
  adminNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SubscriptionDoc {
  id: string;
  ownerId: string;
  planCode: PlanCode;
  billingCycle: 'monthly' | 'annual' | 'per_release';
  priceUsd: number;
  status: 'active_sandbox' | 'pending_approval' | 'cancelled';
  releasesQuota: number;
  royaltySharePct: number;
  gatewayNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TransactionDoc {
  id: string;
  ownerId: string;
  transactionType:
    | 'subscription_charge'
    | 'release_fee'
    | 'refund'
    | 'stream_listen_fee'
    | 'stream_wallet_topup';
  planOrReleaseRef: string;
  amountUsd: number;
  currency: string;
  paymentChannel: 'sandbox_test' | 'angola_local_pending' | 'international_pending';
  status: 'simulated_paid' | 'pending_gateway' | 'refunded';
  createdAt?: Timestamp | null;
}

export interface AuditLogDoc {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt?: Timestamp | null;
}

export const LISTEN_PRICE_USD = 1;

export interface PublishedReleaseDoc {
  id: string;
  ownerId: string;
  releaseId: string;
  title: string;
  artistName: string;
  labelName?: string;
  releaseType: ReleaseType;
  genre: string;
  language: string;
  releaseDate: string;
  upc: string;
  coverTheme: string;
  primaryTrackId: string;
  primaryTrackTitle: string;
  primaryAudioFormat: AudioFormat;
  primaryDurationSec: number;
  trackCount: number;
  dsps: string[];
  pricePerListenUsd?: number;
  status: 'ready' | 'delivered_sandbox';
  publishedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TrackPlayDoc {
  id: string;
  ownerId: string;
  listenerUid: string;
  releaseId: string;
  releaseTitle: string;
  trackId: string;
  trackTitle: string;
  countryCode: string;
  countryName: string;
  source: 'released_player' | 'studio_player' | 'public_portal';
  costUsd?: number;
  billingStatus?: 'paid_usd' | 'admin_free';
  transactionId?: string;
  playedAt?: Timestamp | null;
}

export type AffiliateReferralType =
  | 'artist_signup'
  | 'plan_subscription'
  | 'stream_pack';

export type AffiliateReferralStatus =
  | 'pending'
  | 'approved'
  | 'settled'
  | 'rejected';

export interface AffiliateCodeDoc {
  id: string;
  code: string;
  ownerId: string;
  displayName: string;
  commissionRatePct: number;
  status: 'active' | 'paused';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AffiliateReferralDoc {
  id: string;
  affiliateUid: string;
  affiliateCode: string;
  referredUid: string;
  referredName: string;
  referralType: AffiliateReferralType;
  grossAmountUsd: number;
  commissionRatePct: number;
  commissionUsd: number;
  status: AffiliateReferralStatus;
  ledgerEntryId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const AFFILIATE_TIERS = [
  {
    id: 'bronze',
    name: 'Parceiro Bronze',
    minReferrals: 0,
    commissionRatePct: 15,
    perk: '15% de comissão sobre planos & packs de audição',
  },
  {
    id: 'silver',
    name: 'Parceiro Prata',
    minReferrals: 5,
    commissionRatePct: 20,
    perk: '20% de comissão recorrente + Smart Links de músicas',
  },
  {
    id: 'gold',
    name: 'Embaixador Ouro',
    minReferrals: 15,
    commissionRatePct: 25,
    perk: '25% de comissão VIP + prioridade de liquidação IBAN',
  },
] as const;

export const GLOBAL_DSPS: DspName[] = [
  'Spotify',
  'Apple Music',
  'YouTube Music',
  'TikTok',
  'Deezer',
  'Amazon Music',
  'Boomplay',
  'Audiomack',
];

export const MUSIC_GENRES: string[] = [
  'Afrobeat / Afro-House',
  'Amapiano',
  'Kizomba',
  'Semba',
  'Kuduro',
  'Hip-Hop / Rap',
  'R&B / Soul',
  'Pop',
  'Gospel',
  'Eletrónica',
  'MPB / Funk',
  'Reggae / Dancehall',
  'Jazz',
  'Rock',
];

export const RELEASE_STATUS_META: Record<
  ReleaseStatus,
  { label: string; tone: string }
> = {
  draft: { label: 'Rascunho', tone: 'text-zinc-400' },
  validating: { label: 'Em validação', tone: 'text-amber-400' },
  ready: { label: 'Pronto a enviar', tone: 'text-sky-400' },
  delivered_sandbox: { label: 'Entregue (Sandbox)', tone: 'text-emerald-400' },
  takedown_requested: { label: 'Retirada pedida', tone: 'text-amber-400' },
  taken_down: { label: 'Retirado', tone: 'text-rose-400' },
};

export const COVER_THEMES: Record<
  string,
  { name: string; gradient: string; accent: string }
> = {
  obsidian_gold: {
    name: 'Obsidiana & Ouro',
    gradient: 'from-zinc-950 via-zinc-900 to-amber-950/70',
    accent: 'text-amber-400',
  },
  luanda_amber: {
    name: 'Âmbar Atlântico',
    gradient: 'from-stone-950 via-amber-950/50 to-zinc-900',
    accent: 'text-amber-300',
  },
  titanium_night: {
    name: 'Titânio Noturno',
    gradient: 'from-slate-950 via-zinc-900 to-slate-800',
    accent: 'text-zinc-200',
  },
  emerald_vinyl: {
    name: 'Esmeralda Studio',
    gradient: 'from-zinc-950 via-emerald-950/50 to-zinc-900',
    accent: 'text-emerald-400',
  },
  crimson_master: {
    name: 'Master Carmesim',
    gradient: 'from-zinc-950 via-rose-950/50 to-zinc-900',
    accent: 'text-rose-400',
  },
};

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  audience: string;
  billingCycle: 'monthly' | 'annual' | 'per_release';
  priceUsd: number;
  priceLabel: string;
  releasesQuota: number;
  royaltySharePct: number;
  limits: string[];
}

export const EMK_PLANS: PlanDefinition[] = [
  {
    code: 'starter_free',
    name: 'EMK Construção (Sandbox)',
    audience: 'Para artistas em fase de registo e validação',
    billingCycle: 'monthly',
    priceUsd: 0,
    priceLabel: '$0 / mês',
    releasesQuota: 5,
    royaltySharePct: 85,
    limits: [
      'Até 5 lançamentos em ambiente de validação',
      '85% de royalties líquidos para o artista',
      'Ledger contabilístico imutável e extratos CSV',
      'Sem custos de subscrição nem cartão obrigatório',
    ],
  },
  {
    code: 'pay_per_release',
    name: 'Pagamento por Lançamento',
    audience: 'Para singles ou álbuns avulsos sem mensalidade',
    billingCycle: 'per_release',
    priceUsd: 14.99,
    priceLabel: '$14,99 / lançamento',
    releasesQuota: 1,
    royaltySharePct: 95,
    limits: [
      '1 lançamento completo (Single, EP ou Álbum)',
      '95% de royalties líquidos retidos pelo titular',
      'Códigos ISRC e UPC atribuídos pela EMK',
      'Divisão automática de royalties entre produtores',
    ],
  },
  {
    code: 'artist_pro',
    name: 'Artist Pro Global',
    audience: 'Para artistas independentes com catálogo ativo',
    billingCycle: 'monthly',
    priceUsd: 9.99,
    priceLabel: '$9,99 / mês',
    releasesQuota: 100,
    royaltySharePct: 100,
    limits: [
      'Lançamentos ilimitados para 1 artista principal',
      '100% de royalties líquidos das lojas digitais',
      'Reconciliação mensal DSP e contratos de divisão',
      'Prioridade de validação e pedidos de levantamento',
    ],
  },
  {
    code: 'label_global',
    name: 'Editora & Gravadora',
    audience: 'Para selos, gestores de carreira e catálogos multi-artista',
    billingCycle: 'monthly',
    priceUsd: 39.0,
    priceLabel: '$39,00 / mês',
    releasesQuota: 1000,
    royaltySharePct: 100,
    limits: [
      'Até 25 artistas e equipas com controlo de permissões',
      '100% de royalties + reconciliação multi-editora',
      'Gestão centralizada de contratos e IPI/ISRC',
      'Relatórios contabilísticos consolidados para auditoria',
    ],
  },
];

export function generateUpc(): string {
  const digits = Array.from({ length: 12 }, () =>
    Math.floor(Math.random() * 10)
  ).join('');
  return `789${digits.slice(0, 10)}`;
}

export function generateIsrc(trackNumber: number): string {
  const year = new Date().getFullYear().toString().slice(-2);
  const seq = String(Math.floor(10000 + Math.random() * 89999)).slice(0, 4);
  const idx = String(trackNumber).padStart(2, '0');
  return `AOEMK${year}${seq}${idx}`;
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-PT').format(value);
}

export function computeLedgerSummary(entries: LedgerEntryDoc[]) {
  let grossCredits = 0;
  let totalDebits = 0;
  let pendingPayouts = 0;
  let totalCommissions = 0;
  let splitOutflows = 0;

  for (const e of entries) {
    if (e.direction === 'credit') {
      grossCredits += e.amountUsd;
    } else {
      totalDebits += e.amountUsd;
      if (e.entryType === 'payout_debit') pendingPayouts += e.amountUsd;
      if (e.entryType === 'platform_commission') totalCommissions += e.amountUsd;
      if (e.entryType === 'split_allocation') splitOutflows += e.amountUsd;
    }
  }

  return {
    grossCredits: Number(grossCredits.toFixed(2)),
    totalDebits: Number(totalDebits.toFixed(2)),
    availableBalance: Number(Math.max(0, grossCredits - totalDebits).toFixed(2)),
    pendingPayouts: Number(pendingPayouts.toFixed(2)),
    totalCommissions: Number(totalCommissions.toFixed(2)),
    splitOutflows: Number(splitOutflows.toFixed(2)),
  };
}
