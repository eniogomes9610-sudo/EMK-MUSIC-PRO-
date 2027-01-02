import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';
import { EMK_ADMIN_EMAIL, EMK_REDOTPAY_TREASURY } from '@/lib/payment-config';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface TreasuryAuditRequest {
  grossSubscriptionRevenueUsd: number;
  grossTransactionRevenueUsd: number;
  grossRoyaltyLedgerUsd: number;
  alreadySettledUsd: number;
  inQuarantine24hUsd: number;
  eligibleToRouteUsd: number;
  pendingArtistPayoutsUsd: number;
  activeSubscriptionsCount: number;
  openPayoutsCount: number;
  requestedBatchAmountUsd: number;
  adminNote?: string;
}

interface FirebaseLookupResponse {
  users?: Array<{
    localId?: string;
    email?: string;
    emailVerified?: boolean;
  }>;
}

async function verifyAdminBearerToken(
  req: NextRequest
): Promise<{ ok: true; email: string; uid: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Autenticação de administrador obrigatória para executar o Agente Tesoureiro.',
    };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Token de sessão inválido ou expirado. Recarrega a sessão Google.',
      };
    }
    const data = (await res.json()) as FirebaseLookupResponse;
    const user = data.users?.[0];
    if (
      !user?.email ||
      !user.emailVerified ||
      user.email.toLowerCase() !== EMK_ADMIN_EMAIL.toLowerCase()
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Acesso restrito exclusivamente ao Administrador EMK.',
      };
    }
    return { ok: true, email: user.email, uid: user.localId || '' };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Não foi possível validar a identidade de administrador neste momento.',
    };
  }
}

const TREASURY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    verdict: {
      type: 'string',
      enum: ['APROVADO_24H', 'REVISAO_RECOMENDADA', 'RETENCAO_CAUTELAR'],
    },
    riskScore: { type: 'number' },
    recommendedRouteUsd: { type: 'number' },
    recommendedReserveUsd: { type: 'number' },
    executiveSummary: { type: 'string' },
    clearingChecklist24h: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step: { type: 'string' },
          status: { type: 'string' },
          detail: { type: 'string' },
        },
        required: ['step', 'status', 'detail'],
      },
    },
    dispatchInstructions: { type: 'string' },
    emailReceiptSubject: { type: 'string' },
    emailReceiptBody: { type: 'string' },
  },
  required: [
    'verdict',
    'riskScore',
    'recommendedRouteUsd',
    'recommendedReserveUsd',
    'executiveSummary',
    'clearingChecklist24h',
    'dispatchInstructions',
    'emailReceiptSubject',
    'emailReceiptBody',
  ],
};

function safeNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100_000_000, n)) : 0;
}

function getServerRedotPayCardDetails(): {
  accountUid: string;
  cardDigits: string;
  cardFormatted: string;
} {
  const rawDigits = (
    process.env.EMK_REDOTPAY_CARD_NUMBER || '4937280000044543'
  ).replace(/\D/g, '');
  const digits = rawDigits.length === 16 ? rawDigits : '4937280000044543';
  const cardFormatted = digits.replace(/(.{4})/g, '$1 ').trim();
  return {
    accountUid: EMK_REDOTPAY_TREASURY.accountUid,
    cardDigits: digits,
    cardFormatted,
  };
}

export async function GET(req: NextRequest) {
  const authResult = await verifyAdminBearerToken(req);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(getServerRedotPayCardDetails(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(req: NextRequest) {
  const authResult = await verifyAdminBearerToken(req);
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status }
    );
  }

  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'A chave da API Gemini não está configurada no servidor. Verifica GEMINI_API_KEY em Settings > Secrets.',
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as TreasuryAuditRequest;
    const grossSub = safeNum(body.grossSubscriptionRevenueUsd);
    const grossTx = safeNum(body.grossTransactionRevenueUsd);
    const grossLedger = safeNum(body.grossRoyaltyLedgerUsd);
    const alreadySettled = safeNum(body.alreadySettledUsd);
    const inQuarantine = safeNum(body.inQuarantine24hUsd);
    const eligible = safeNum(body.eligibleToRouteUsd);
    const pendingArtistPayouts = safeNum(body.pendingArtistPayoutsUsd);
    const requestedBatch = safeNum(body.requestedBatchAmountUsd);
    const activeSubs = Math.round(safeNum(body.activeSubscriptionsCount));
    const openPayouts = Math.round(safeNum(body.openPayoutsCount));
    const adminNote = (body.adminNote || '').trim().slice(0, 400);

    // Note: Only send masked card metadata (last 4 digits) and RedotPay account UID to Gemini — never raw PAN.
    const prompt = `Realiza a auditoria executiva de tesouraria e prepara a Ordem de Encaminhamento T+24h para a conta oficial RedotPay da plataforma EMK MUSIC PRO:

Conta de Destino Configurada:
- Provedor: ${EMK_REDOTPAY_TREASURY.providerName}
- Conta / UID RedotPay: ${EMK_REDOTPAY_TREASURY.accountUid}
- Cartão RedotPay (mascarado): ${EMK_REDOTPAY_TREASURY.cardMasked}
- Janela Obrigatória de Compensação: ${EMK_REDOTPAY_TREASURY.settlementDelayHours} horas (T+24h)

Métricas Reais de Ganhos da Plataforma (USD):
- Receita de Assinaturas Ativas: $${grossSub.toFixed(2)} (${activeSubs} assinaturas)
- Receita de Transações Registadas: $${grossTx.toFixed(2)}
- Volume Total em Royalty Ledger: $${grossLedger.toFixed(2)}
- Levantamentos de Artistas em Aberto (Passivo): $${pendingArtistPayouts.toFixed(2)} (${openPayouts} pedidos)
- Já Liquidado na RedotPay: $${alreadySettled.toFixed(2)}
- Em Quarentena 24h Ativa: $${inQuarantine.toFixed(2)}
- Saldo Elegível Calculado: $${eligible.toFixed(2)}
- Valor Solicitado para este Lote T+24h: $${requestedBatch.toFixed(2)}
${adminNote ? `- Nota do Administrador: ${adminNote}` : ''}

Analisa liquidez vs passivo de artistas, define o valor seguro a encaminhar após 24h e a reserva prudencial recomendada, gera 4 verificações da janela T+24h, instruções objetivas de execução na RedotPay (UID ${EMK_REDOTPAY_TREASURY.accountUid} · Cartão final ${EMK_REDOTPAY_TREASURY.cardLast4}) e o texto de comprovativo por email.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'És o Agente VAULT, o Tesoureiro Autónomo de IA da EMK MUSIC PRO. A tua missão é proteger a liquidez da plataforma, auditar ganhos reais, aplicar a janela de compensação de 24 horas (T+24h) contra fraudes/estornos e emitir ordens de encaminhamento claras para a conta RedotPay oficial da administração (usando apenas o UID e o número de cartão mascarado). Responde sempre em Português executivo seguindo o esquema JSON.',
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: TREASURY_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'O Agente Tesoureiro não devolveu resposta. Tenta novamente.' },
        { status: 502 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      parsed = JSON.parse(cleaned);
    }

    return NextResponse.json({
      audit: parsed,
      auditedAt: new Date().toISOString(),
      destination: {
        provider: EMK_REDOTPAY_TREASURY.providerName,
        accountUid: EMK_REDOTPAY_TREASURY.accountUid,
        cardMasked: EMK_REDOTPAY_TREASURY.cardMasked,
        delayHours: EMK_REDOTPAY_TREASURY.settlementDelayHours,
      },
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const status =
      rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : rawMsg.includes('403') || rawMsg.includes('API_KEY')
          ? 403
          : 500;
    return NextResponse.json(
      {
        error:
          status === 429
            ? 'Limite temporário da API Gemini atingido. Aguarda alguns segundos e tenta novamente.'
            : 'Não foi possível concluir a auditoria do Agente Tesoureiro agora.',
      },
      { status }
    );
  }
}
