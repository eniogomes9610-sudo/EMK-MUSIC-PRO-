import { NextResponse } from 'next/server';
import { DEFAULT_EXCHANGE_RATES } from '@/lib/payment-config';

interface ErApiResponse {
  result?: string;
  time_last_update_utc?: string;
  rates?: Record<string, number>;
}

export async function GET() {
  const fallbackPayload = {
    usdToAoa: DEFAULT_EXCHANGE_RATES.usdToAoa,
    eurToAoa: DEFAULT_EXCHANGE_RATES.eurToAoa,
    source: 'Referência Oficial EMK Business',
    live: false,
    updatedAt: new Date().toISOString(),
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(fallbackPayload);
    }

    const data = (await res.json()) as ErApiResponse;
    const aoaPerUsd = data?.rates?.AOA;
    const eurPerUsd = data?.rates?.EUR;

    if (
      typeof aoaPerUsd !== 'number' ||
      !Number.isFinite(aoaPerUsd) ||
      aoaPerUsd < 100 ||
      typeof eurPerUsd !== 'number' ||
      !Number.isFinite(eurPerUsd) ||
      eurPerUsd <= 0
    ) {
      return NextResponse.json(fallbackPayload);
    }

    const usdToAoa = Math.round(aoaPerUsd);
    const eurToAoa = Math.round(aoaPerUsd / eurPerUsd);

    return NextResponse.json({
      usdToAoa,
      eurToAoa,
      source: 'Mercado Cambial em Tempo Real (ER-API)',
      live: true,
      updatedAt: data.time_last_update_utc || new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(fallbackPayload);
  }
}
