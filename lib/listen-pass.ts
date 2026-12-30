import type { LedgerEntryDoc, TrackPlayDoc, TransactionDoc } from '@/lib/emk-types';
import { LISTEN_PRICE_USD } from '@/lib/emk-types';

export const DIRECT_LISTEN_LEDGER_DSP = 'EMK Vitrine ($1/ouvida)';

export type ListenPaymentChannel =
  | 'sandbox_test'
  | 'angola_local_pending'
  | 'international_pending';

export interface ListenWalletSummary {
  totalTopUpsUsd: number;
  totalSpentOnListensUsd: number;
  creditBalanceUsd: number;
  paidListensCount: number;
  remainingListensFromCredits: number;
}

export interface DirectListenRevenueSummary {
  totalPlays: number;
  paidPlaysCount: number;
  adminFreePlaysCount: number;
  totalDirectRevenueUsd: number;
}

export interface UnsettledDirectListenSummary {
  totalEarnedUsd: number;
  alreadySettledUsd: number;
  unsettledUsd: number;
  paidPlaysCount: number;
}

export const LISTEN_TOPUP_PACKS = [
  {
    amountUsd: 5,
    listens: 5,
    label: 'Pack Descoberta',
    detail: '5 ouvidas completas',
  },
  {
    amountUsd: 10,
    listens: 10,
    label: 'Pack Estúdio',
    detail: '10 ouvidas completas',
  },
  {
    amountUsd: 25,
    listens: 25,
    label: 'Pack VIP EMK',
    detail: '25 ouvidas completas',
  },
] as const;

export const LISTEN_PAYMENT_CHANNELS: Array<{
  id: ListenPaymentChannel;
  label: string;
  helper: string;
}> = [
  {
    id: 'sandbox_test',
    label: 'Créditos EMK / Simulação ($1.00)',
    helper: 'Débito instantâneo no ambiente de validação EMK',
  },
  {
    id: 'angola_local_pending',
    label: 'Multicaixa Express (AOA -> $1.00)',
    helper: 'Referência Multicaixa Express / Banco BAI (Modo Sandbox)',
  },
  {
    id: 'international_pending',
    label: 'Cartão Visa / Mastercard ($1.00)',
    helper: 'Checkout internacional em USD (Modo Sandbox)',
  },
];

export const FREE_PREVIEW_SECONDS = 15;

export function computeListenWalletSummary(
  transactions: TransactionDoc[]
): ListenWalletSummary {
  let totalTopUpsUsd = 0;
  let totalSpentOnListensUsd = 0;
  let paidListensCount = 0;

  for (const tx of transactions) {
    if (tx.status === 'refunded') continue;
    if (tx.transactionType === 'stream_wallet_topup') {
      totalTopUpsUsd += Math.max(0, tx.amountUsd);
    } else if (tx.transactionType === 'stream_listen_fee') {
      totalSpentOnListensUsd += Math.max(0, tx.amountUsd);
      paidListensCount += 1;
    }
  }

  const creditBalanceUsd = Number(
    Math.max(0, totalTopUpsUsd - totalSpentOnListensUsd).toFixed(2)
  );

  return {
    totalTopUpsUsd: Number(totalTopUpsUsd.toFixed(2)),
    totalSpentOnListensUsd: Number(totalSpentOnListensUsd.toFixed(2)),
    creditBalanceUsd,
    paidListensCount,
    remainingListensFromCredits: Math.floor(creditBalanceUsd / LISTEN_PRICE_USD),
  };
}

export function computeDirectListenRevenue(
  plays: TrackPlayDoc[]
): DirectListenRevenueSummary {
  let paidPlaysCount = 0;
  let adminFreePlaysCount = 0;
  let totalDirectRevenueUsd = 0;

  for (const p of plays) {
    const cost = typeof p.costUsd === 'number' ? p.costUsd : 0;
    if (p.billingStatus === 'admin_free' || cost <= 0) {
      adminFreePlaysCount += 1;
    } else {
      paidPlaysCount += 1;
      totalDirectRevenueUsd += cost;
    }
  }

  return {
    totalPlays: plays.length,
    paidPlaysCount,
    adminFreePlaysCount,
    totalDirectRevenueUsd: Number(totalDirectRevenueUsd.toFixed(2)),
  };
}

export function computeUnsettledDirectListenEarnings(
  plays: TrackPlayDoc[],
  ledger: LedgerEntryDoc[],
  ownerUid: string
): UnsettledDirectListenSummary {
  let totalEarnedUsd = 0;
  let paidPlaysCount = 0;

  for (const p of plays) {
    if (p.ownerId !== ownerUid) continue;
    const cost = typeof p.costUsd === 'number' ? p.costUsd : 0;
    if (p.billingStatus !== 'admin_free' && cost > 0) {
      totalEarnedUsd += cost;
      paidPlaysCount += 1;
    }
  }

  let alreadySettledUsd = 0;
  for (const entry of ledger) {
    if (
      entry.entryType === 'royalty_credit' &&
      entry.dsp === DIRECT_LISTEN_LEDGER_DSP
    ) {
      alreadySettledUsd += Math.max(0, entry.amountUsd);
    }
  }

  const unsettledUsd = Number(
    Math.max(0, totalEarnedUsd - alreadySettledUsd).toFixed(2)
  );

  return {
    totalEarnedUsd: Number(totalEarnedUsd.toFixed(2)),
    alreadySettledUsd: Number(alreadySettledUsd.toFixed(2)),
    unsettledUsd,
    paidPlaysCount,
  };
}

