export type PaymentCurrency = 'AOA' | 'USD' | 'EUR';
export type EmkIbanId = 'iban_1' | 'iban_2';

export interface EmkIbanAccount {
  id: EmkIbanId;
  slotLabel: string;
  title: string;
  iban: string;
  formattedIban: string;
  holderName: string;
  country: string;
  currencyNote: string;
}

export const EMK_FIXED_IBANS: ReadonlyArray<EmkIbanAccount> = [
  {
    id: 'iban_1',
    slotLabel: 'IBAN 1',
    title: 'Conta Oficial EMK 1 (Principal)',
    iban: '000600005006704430197',
    formattedIban: '0006 0000 5006 7044 3019 7',
    holderName: 'EMK Business — EMK MUSIC PRO',
    country: 'Angola (AOA)',
    currencyNote: 'Transferência bancária nacional, Multicaixa Express ou depósito direto em Kwanzas',
  },
  {
    id: 'iban_2',
    slotLabel: 'IBAN 2',
    title: 'Conta Oficial EMK 2 (Alternativa)',
    iban: '005900000165438410130',
    formattedIban: '0059 0000 0165 4384 1013 0',
    holderName: 'EMK Business — EMK MUSIC PRO',
    country: 'Angola (AOA)',
    currencyNote: 'Conta alternativa para ativações de planos e transferências convertidas para Kwanzas',
  },
];

export interface ExchangeRates {
  usdToAoa: number;
  eurToAoa: number;
}

export const DEFAULT_EXCHANGE_RATES: ExchangeRates = {
  usdToAoa: 915,
  eurToAoa: 995,
};

export const EMK_BUSINESS_EMAIL = 'emkbusiness039@gmail.com';
export const EMK_ADMIN_EMAIL = 'eniogomes9610@gmail.com';
export const EMK_NOTIFICATION_RECIPIENTS: ReadonlyArray<string> = [
  EMK_BUSINESS_EMAIL,
  EMK_ADMIN_EMAIL,
];

export interface EmkRedotPayTreasuryConfig {
  providerName: string;
  accountUid: string;
  cardLast4: string;
  cardMasked: string;
  settlementDelayHours: number;
  currency: 'USD';
  holderLabel: string;
}

export const EMK_REDOTPAY_TREASURY: EmkRedotPayTreasuryConfig = {
  providerName: 'RedotPay',
  accountUid: '1650782095',
  cardLast4: '4543',
  cardMasked: '4937 •••• •••• 4543',
  settlementDelayHours: 24,
  currency: 'USD',
  holderLabel: 'Tesouraria Oficial EMK MUSIC PRO',
};

export function getIbanById(id: EmkIbanId): EmkIbanAccount {
  return EMK_FIXED_IBANS.find((item) => item.id === id) || EMK_FIXED_IBANS[0];
}

export function convertUsdToCurrency(
  usdAmount: number,
  target: PaymentCurrency,
  rates: ExchangeRates = DEFAULT_EXCHANGE_RATES
): number {
  const safeUsd = Math.max(0, Number.isFinite(usdAmount) ? usdAmount : 0);
  if (target === 'USD') return Number(safeUsd.toFixed(2));
  if (target === 'EUR') {
    const eurPerUsd = rates.usdToAoa / Math.max(1, rates.eurToAoa);
    return Number((safeUsd * eurPerUsd).toFixed(2));
  }
  return Math.round(safeUsd * Math.max(1, rates.usdToAoa));
}

export function convertCurrencyToAoa(
  amount: number,
  currency: PaymentCurrency,
  rates: ExchangeRates = DEFAULT_EXCHANGE_RATES
): number {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 0);
  if (currency === 'AOA') return Math.round(safeAmount);
  if (currency === 'USD') return Math.round(safeAmount * Math.max(1, rates.usdToAoa));
  return Math.round(safeAmount * Math.max(1, rates.eurToAoa));
}

export function convertCurrencyToUsd(
  amount: number,
  currency: PaymentCurrency,
  rates: ExchangeRates = DEFAULT_EXCHANGE_RATES
): number {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 0);
  if (currency === 'USD') return Number(safeAmount.toFixed(2));
  if (currency === 'AOA') {
    return Number((safeAmount / Math.max(1, rates.usdToAoa)).toFixed(2));
  }
  const aoa = safeAmount * Math.max(1, rates.eurToAoa);
  return Number((aoa / Math.max(1, rates.usdToAoa)).toFixed(2));
}

export function formatAoa(value: number): string {
  return `${new Intl.NumberFormat('pt-PT', {
    maximumFractionDigits: 0,
  }).format(Math.round(Math.max(0, value)))} Kz`;
}

export function formatEur(value: number): string {
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.max(0, value));
}

export function formatByCurrency(
  value: number,
  currency: PaymentCurrency
): string {
  if (currency === 'AOA') return formatAoa(value);
  if (currency === 'EUR') return formatEur(value);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.max(0, value));
}
