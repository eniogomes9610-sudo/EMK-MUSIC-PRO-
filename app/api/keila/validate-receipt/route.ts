import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { EMK_FIXED_IBANS } from '@/lib/payment-config';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

// ~4.5 MB base64 cap (~3.3 MB raw binary file)
const MAX_BASE64_LENGTH = 4_800_000;

interface ValidateReceiptBody {
  planName?: string;
  targetIbanSlot?: string;
  targetIbanNumber?: string;
  originCurrency?: string;
  originAmount?: number;
  expectedAoa?: number;
  declaredAoa?: number;
  payerName?: string;
  transferRef?: string;
  receiptText?: string;
  fileName?: string;
  fileMimeType?: string;
  fileBase64?: string;
}

interface ReceiptCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

interface KeilaValidationOutput {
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

function normalizeDigits(raw: string): string {
  return (raw || '').replace(/\D/g, '');
}

function matchOfficialEmkIban(raw: string): 'IBAN 1' | 'IBAN 2' | 'none' {
  const digits = normalizeDigits(raw);
  if (!digits) return 'none';
  for (const acc of EMK_FIXED_IBANS) {
    if (digits.includes(acc.iban)) {
      return acc.id === 'iban_1' ? 'IBAN 1' : 'IBAN 2';
    }
  }
  return 'none';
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

    const body = (await req.json()) as ValidateReceiptBody;

    const targetIbanNumber = (
      body.targetIbanNumber || EMK_FIXED_IBANS[0].iban
    ).trim();
    const targetIbanSlot = (body.targetIbanSlot || 'IBAN 1')
      .trim()
      .slice(0, 20);
    const planName = (body.planName || 'Ativação EMK').trim().slice(0, 100);
    const originCurrency = (body.originCurrency || 'AOA').trim().slice(0, 10);
    const originAmount = Number.isFinite(Number(body.originAmount))
      ? Math.max(0, Number(body.originAmount))
      : 0;
    const expectedAoa = Number.isFinite(Number(body.expectedAoa))
      ? Math.max(0, Math.round(Number(body.expectedAoa)))
      : 0;
    const declaredAoa = Number.isFinite(Number(body.declaredAoa))
      ? Math.max(0, Math.round(Number(body.declaredAoa)))
      : 0;
    const payerName = (body.payerName || '').trim().slice(0, 120);
    const transferRef = (body.transferRef || '').trim().slice(0, 80);
    const receiptText = (body.receiptText || '').trim().slice(0, 2500);
    const fileName = (body.fileName || '').trim().slice(0, 160);
    const fileMimeType = (body.fileMimeType || '').trim();
    const fileBase64 = (body.fileBase64 || '').trim();

    if (!fileBase64 && !receiptText && (!transferRef || declaredAoa <= 0)) {
      return NextResponse.json(
        {
          error:
            'Carrega o ficheiro do comprovativo (imagem/PDF), cola o texto do comprovativo bancário ou preenche a referência e o valor em Kwanzas.',
        },
        { status: 400 }
      );
    }

    if (fileBase64) {
      if (!ALLOWED_MIME_TYPES.has(fileMimeType)) {
        return NextResponse.json(
          {
            error:
              'Formato de comprovativo não suportado. Usa PNG, JPG, WEBP ou PDF.',
          },
          { status: 400 }
        );
      }
      if (fileBase64.length > MAX_BASE64_LENGTH) {
        return NextResponse.json(
          {
            error:
              'O comprovativo excede o limite de 3,3 MB. Comprime a imagem ou envia um PDF mais leve.',
          },
          { status: 400 }
        );
      }
    }

    const officialIbansList = EMK_FIXED_IBANS.map(
      (i) =>
        `- ${i.slotLabel}: ${i.iban} (formatado: ${i.formattedIban}, titular: ${i.holderName})`
    ).join('\n');

    const systemInstruction = `És a Keila, auditora virtual de comprovativos bancários e pagamentos da EMK MUSIC PRO (EMK Business).
A tua função é validar com rigor e clareza comprovativos de transferência bancária destinados aos dois IBANs oficiais fixados da EMK Business:
${officialIbansList}

Critérios rigorosos de auditoria:
1. IBAN de destino: Só aceita se o IBAN no comprovativo (ou selecionado) corresponder exatamente a um dos dois IBANs oficiais EMK (000600005006704430197 ou 005900000165438410130), ignorando espaços ou prefixo "AO06" se os 21 dígitos finais baterem exatamente. Se o comprovativo mostrar um IBAN diferente, marca verdict = "rejected" e ibanMatchesOfficial = false.
2. Valor em Kwanzas (AOA): Compara o valor detetado/declarado com o valor esperado (${expectedAoa} Kz). Tolerância máxima de ±25 Kz por arredondamento cambial. Se o valor estiver abaixo do esperado ou ausente, marca amountMatchesExpected = false e verdict = "needs_review" ou "rejected".
3. Referência bancária & Titular: Extrai ou valida a referência da operação e o nome do ordenante/titular.
4. Evidência: Se houver imagem ou PDF anexado, lê cuidadosamente todos os campos visíveis (IBAN destino, montante, data/hora, referência, ordenante). Se o documento estiver ilegível, cortado ou não for um comprovativo bancário real, marca verdict = "rejected". Se não houver anexo nem texto completo mas os dados declarados forem coerentes com IBAN oficial, valor e referência, marca verdict = "needs_review" explicando que falta anexar a imagem/PDF para aprovação automática final.
5. Responde sempre em Português claro, conciso e profissional no formato JSON solicitado.`;

    const analysisPrompt = `Analisa e valida este comprovativo de transferência bancária EMK Business:
- Plano / Finalidade: ${planName}
- IBAN EMK escolhido pelo utilizador: ${targetIbanSlot} (${targetIbanNumber})
- Moeda de origem selecionada: ${originCurrency} (${originAmount.toFixed(2)})
- Valor esperado em Kwanzas (AOA): ${expectedAoa} Kz
- Valor declarado pelo utilizador: ${declaredAoa} Kz
- Nome do titular pagador declarado: ${payerName || 'Não indicado'}
- Referência bancária declarada: ${transferRef || 'Não indicada'}
- Ficheiro anexado: ${fileBase64 ? `${fileName || 'comprovativo'} (${fileMimeType})` : 'Nenhum ficheiro anexado'}
${receiptText ? `- Texto / SMS do comprovativo colado:\n"""\n${receiptText}\n"""` : ''}

Devolve um relatório estruturado com os 4 critérios de verificação:
1. IBAN Oficial EMK Business
2. Valor Transferido em Kwanzas (AOA)
3. Referência da Operação Bancária
4. Autenticidade e Legibilidade do Comprovativo`;

    type ContentBlock =
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
      | { type: 'text'; text: string };

    const inputBlocks: ContentBlock[] = [];
    if (fileBase64) {
      if (fileMimeType === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: fileBase64,
        });
      } else {
        inputBlocks.push({
          type: 'image',
          mime_type: fileMimeType,
          data: fileBase64,
        });
      }
    }
    inputBlocks.push({ type: 'text', text: analysisPrompt });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputBlocks as unknown as string,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            verdict: {
              type: 'string',
              enum: ['confirmed', 'needs_review', 'rejected'],
            },
            matchedIbanSlot: {
              type: 'string',
              enum: ['IBAN 1', 'IBAN 2', 'none'],
            },
            detectedIban: { type: 'string' },
            ibanMatchesOfficial: { type: 'boolean' },
            detectedAmountAoa: { type: 'number' },
            amountMatchesExpected: { type: 'boolean' },
            detectedReference: { type: 'string' },
            detectedPayer: { type: 'string' },
            checks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  passed: { type: 'boolean' },
                  detail: { type: 'string' },
                },
                required: ['label', 'passed', 'detail'],
              },
            },
            keilaSummary: { type: 'string' },
            recommendedAction: { type: 'string' },
          },
          required: [
            'verdict',
            'matchedIbanSlot',
            'detectedIban',
            'ibanMatchesOfficial',
            'detectedAmountAoa',
            'amountMatchesExpected',
            'detectedReference',
            'detectedPayer',
            'checks',
            'keilaSummary',
            'recommendedAction',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'A Keila não devolveu resultado de validação. Tenta novamente.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as KeilaValidationOutput;

    // Deterministic server-side guardrail on official EMK IBAN digits
    const deterministicSlot = matchOfficialEmkIban(
      parsed.detectedIban || targetIbanNumber
    );
    const detectedIbanDigits = normalizeDigits(parsed.detectedIban);
    const hasForeignIban =
      detectedIbanDigits.length >= 15 && deterministicSlot === 'none';

    const finalIbanMatches =
      !hasForeignIban &&
      parsed.ibanMatchesOfficial &&
      (deterministicSlot !== 'none' ||
        matchOfficialEmkIban(targetIbanNumber) !== 'none');

    const finalSlot: 'IBAN 1' | 'IBAN 2' | 'none' = hasForeignIban
      ? 'none'
      : deterministicSlot !== 'none'
        ? deterministicSlot
        : parsed.matchedIbanSlot;

    const finalVerdict: 'confirmed' | 'needs_review' | 'rejected' =
      hasForeignIban
        ? 'rejected'
        : !finalIbanMatches && parsed.verdict === 'confirmed'
          ? 'needs_review'
          : parsed.verdict;

    const result: KeilaValidationOutput = {
      ...parsed,
      verdict: finalVerdict,
      matchedIbanSlot: finalSlot,
      ibanMatchesOfficial: finalIbanMatches,
      detectedAmountAoa: Number.isFinite(parsed.detectedAmountAoa)
        ? Math.max(0, Math.round(parsed.detectedAmountAoa))
        : declaredAoa,
      checks: Array.isArray(parsed.checks) ? parsed.checks.slice(0, 6) : [],
    };

    return NextResponse.json({
      validation: result,
      validatedAt: new Date().toISOString(),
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
            ? 'Limite temporário atingido na validação por Keila. Aguarda alguns segundos e tenta novamente.'
            : 'Não foi possível validar o comprovativo com a Keila neste momento. Verifica a ligação e tenta novamente.',
      },
      { status }
    );
  }
}
