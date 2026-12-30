import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { EMK_FIXED_IBANS } from '@/lib/payment-config';
import { EMK_PLANS } from '@/lib/emk-types';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

interface KeilaRequestBody {
  message: string;
  history?: ChatMessageInput[];
  context?: {
    planName?: string;
    planPriceUsd?: number;
    originCurrency?: string;
    originAmount?: number;
    convertedAoa?: number;
    usdToAoaRate?: number;
    eurToAoaRate?: number;
    selectedIbanSlot?: string;
    selectedIbanNumber?: string;
    enteredAoaAmount?: number;
    transferRef?: string;
    payerName?: string;
  };
}

function buildSystemInstruction(context?: KeilaRequestBody['context']): string {
  const plansSummary = EMK_PLANS.map(
    (p) => `- ${p.name}: ${p.priceLabel} (${p.royaltySharePct}% royalties)`
  ).join('\n');

  const ibansSummary = EMK_FIXED_IBANS.map(
    (i) => `- ${i.slotLabel} (${i.title}): ${i.iban}`
  ).join('\n');

  const liveContext = context
    ? `
Estado atual do ecrã do cliente:
- Plano selecionado: ${context.planName || 'Nenhum plano pago selecionado ainda'} (${typeof context.planPriceUsd === 'number' ? `$${context.planPriceUsd.toFixed(2)}` : 'N/A'})
- Moeda escolhida pelo cliente: ${context.originCurrency || 'AOA'}
- Valor na moeda de origem: ${typeof context.originAmount === 'number' ? context.originAmount : 0} ${context.originCurrency || 'AOA'}
- Valor convertido em Kwanzas (AOA): ${typeof context.convertedAoa === 'number' ? Math.round(context.convertedAoa).toLocaleString('pt-PT') : 0} Kz
- Câmbio aplicado no conversor: 1 USD = ${context.usdToAoaRate || 915} Kz | 1 EUR = ${context.eurToAoaRate || 995} Kz
- IBAN fixado selecionado: ${context.selectedIbanSlot || 'IBAN 1'} (${context.selectedIbanNumber || EMK_FIXED_IBANS[0].iban})
- Valor inserido pelo cliente no formulário IBAN: ${typeof context.enteredAoaAmount === 'number' ? Math.round(context.enteredAoaAmount).toLocaleString('pt-PT') : 0} Kz
- Nome do pagador preenchido: ${context.payerName || 'Ainda não preenchido'}
- Referência de transferência preenchida: ${context.transferRef || 'Ainda não preenchida'}`
    : '';

  return `És a Keila, a assistente virtual oficial de pagamentos, câmbio e ativação de planos da EMK MUSIC PRO (EMK Business).

Regras obrigatórias da Keila:
1. Apresenta-te sempre de forma calorosa, clara, profissional e objetiva em Português (ou no idioma que o utilizador usar, caso escreva em Inglês/Francês/Espanhol).
2. Os ÚNICOS IBANs oficiais fixados para ativação de planos EMK são:
${ibansSummary}
Nunca inventes, alteres ou mistures os dígitos destes dois IBANs.
3. Planos EMK disponíveis:
${plansSummary}
4. Clientes em Angola pagam diretamente em Kwanzas (AOA) para o IBAN 1 ou IBAN 2. Clientes noutros países podem escolher Dólares (USD) ou Euros (EUR), converter o valor exato para Kwanzas no Conversor da plataforma e inserir o valor convertido junto com o comprovativo/referência no IBAN 1 ou IBAN 2 fixado.
5. Ajuda o utilizador a conferir se o valor inserido em Kwanzas corresponde ao valor convertido do plano, orienta passo a passo sobre como preencher o nome do titular pagador e o número da referência bancária, e explica que após submeter o pedido a equipa financeira EMK valida no Painel ADM para ativar o plano.
6. Mantém respostas curtas, organizadas e fáceis de ler (máximo 4 a 6 linhas ou passos numerados curtos). Nunca menciones detalhes técnicos internos de programação.
${liveContext}`;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'A chave da API Gemini não está configurada no servidor. Configure GEMINI_API_KEY nas definições do projeto.',
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as KeilaRequestBody;
    const message = (body.message || '').trim();
    if (!message || message.length > 1200) {
      return NextResponse.json(
        { error: 'Por favor escreve uma mensagem válida (máx. 1200 caracteres).' },
        { status: 400 }
      );
    }

    const recentHistory = Array.isArray(body.history)
      ? body.history.slice(-6)
      : [];

    const conversationPrompt =
      recentHistory.length > 0
        ? `${recentHistory
            .map((m) =>
              m.role === 'user' ? `Utilizador: ${m.text}` : `Keila: ${m.text}`
            )
            .join('\n')}\nUtilizador: ${message}`
        : message;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: conversationPrompt,
      system_instruction: buildSystemInstruction(body.context),
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return NextResponse.json(
        { error: 'A Keila não conseguiu gerar resposta neste momento. Tenta novamente.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ reply });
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
            ? 'Limite temporário atingido pela assistente Keila. Aguarda alguns segundos e tenta novamente.'
            : 'Não foi possível contactar a assistente Keila agora. Verifica a ligação e tenta novamente.',
      },
      { status }
    );
  }
}
