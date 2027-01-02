import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import type {
  AgentId,
  ArtistMissionInput,
  MissionOutputsMap,
} from '@/lib/ai-agents-types';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface RunAgentRequestBody {
  agentId: AgentId;
  input: ArtistMissionInput;
  previousOutputs?: MissionOutputsMap;
}

const VALID_AGENTS: readonly AgentId[] = [
  'orion',
  'aegis',
  'narrativa',
  'kinetic',
  'pulse',
  'nexus',
];

const AGENT_SCHEMAS: Record<AgentId, Record<string, unknown>> = {
  orion: {
    type: 'object',
    properties: {
      missionCodename: { type: 'string' },
      executiveDiagnosis: { type: 'string' },
      recommendedLaunchDate: { type: 'string' },
      recommendedLaunchTimeUtc: { type: 'string' },
      windowRationale: { type: 'string' },
      competitorRadar: { type: 'array', items: { type: 'string' } },
      priorityMarkets: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            country: { type: 'string' },
            reason: { type: 'string' },
            sharePct: { type: 'number' },
          },
          required: ['country', 'reason', 'sharePct'],
        },
      },
      northStarKpis: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            metric: { type: 'string' },
            target30d: { type: 'string' },
          },
          required: ['metric', 'target30d'],
        },
      },
    },
    required: [
      'missionCodename',
      'executiveDiagnosis',
      'recommendedLaunchDate',
      'recommendedLaunchTimeUtc',
      'windowRationale',
      'competitorRadar',
      'priorityMarkets',
      'northStarKpis',
    ],
  },
  aegis: {
    type: 'object',
    properties: {
      campaignHeadline: { type: 'string' },
      campaignPhases: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            phase: { type: 'string' },
            timeframe: { type: 'string' },
            objective: { type: 'string' },
            actions: { type: 'array', items: { type: 'string' } },
          },
          required: ['phase', 'timeframe', 'objective', 'actions'],
        },
      },
      legalComplianceChecklist: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            item: { type: 'string' },
            category: { type: 'string' },
            statusRequired: { type: 'string' },
            actionDetail: { type: 'string' },
          },
          required: ['item', 'category', 'statusRequired', 'actionDetail'],
        },
      },
      riskMitigation: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'campaignHeadline',
      'campaignPhases',
      'legalComplianceChecklist',
      'riskMitigation',
    ],
  },
  narrativa: {
    type: 'object',
    properties: {
      shortBioSpotify: { type: 'string' },
      fullArtistHistory: { type: 'string' },
      pressReleaseHeadline: { type: 'string' },
      pressReleaseBody: { type: 'string' },
      curatorPitchEmail: { type: 'string' },
      taglines: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'shortBioSpotify',
      'fullArtistHistory',
      'pressReleaseHeadline',
      'pressReleaseBody',
      'curatorPitchEmail',
      'taglines',
    ],
  },
  kinetic: {
    type: 'object',
    properties: {
      visualConceptName: { type: 'string' },
      motionDirection: { type: 'string' },
      primaryColorHex: { type: 'string' },
      secondaryColorHex: { type: 'string' },
      accentColorHex: { type: 'string' },
      animatedCardBadge: { type: 'string' },
      animatedHeadline: { type: 'string' },
      animatedSubline: { type: 'string' },
      spotifyCanvasSpec: { type: 'string' },
      motionElements: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'visualConceptName',
      'motionDirection',
      'primaryColorHex',
      'secondaryColorHex',
      'accentColorHex',
      'animatedCardBadge',
      'animatedHeadline',
      'animatedSubline',
      'spotifyCanvasSpec',
      'motionElements',
    ],
  },
  pulse: {
    type: 'object',
    properties: {
      hookStrategy: { type: 'string' },
      recommendedAudioWindow: { type: 'string' },
      videoDurationSec: { type: 'number' },
      aspectRatio: { type: 'string' },
      cutTimeline: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            timeRange: { type: 'string' },
            visualShot: { type: 'string' },
            onScreenCaption: { type: 'string' },
            editingEffect: { type: 'string' },
          },
          required: ['timeRange', 'visualShot', 'onScreenCaption', 'editingEffect'],
        },
      },
      bRollChecklist: { type: 'array', items: { type: 'string' } },
      exportSpecs: { type: 'string' },
    },
    required: [
      'hookStrategy',
      'recommendedAudioWindow',
      'videoDurationSec',
      'aspectRatio',
      'cutTimeline',
      'bRollChecklist',
      'exportSpecs',
    ],
  },
  nexus: {
    type: 'object',
    properties: {
      socialDispatchPlan: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            platform: { type: 'string' },
            dayOffset: { type: 'string' },
            format: { type: 'string' },
            caption: { type: 'string' },
            hashtags: { type: 'array', items: { type: 'string' } },
            cta: { type: 'string' },
          },
          required: ['platform', 'dayOffset', 'format', 'caption', 'hashtags', 'cta'],
        },
      },
      pnlSummary: {
        type: 'object',
        properties: {
          campaignBudgetUsd: { type: 'number' },
          projectedDirectListenRevenueUsd: { type: 'number' },
          projectedStreamingRoyaltyUsd: { type: 'number' },
          projectedTotalRevenueUsd: { type: 'number' },
          estimatedRoyaltySplitsOutflowUsd: { type: 'number' },
          projectedNetProfitUsd: { type: 'number' },
          breakEvenDirectListens: { type: 'number' },
          estimatedRoiPct: { type: 'number' },
        },
        required: [
          'campaignBudgetUsd',
          'projectedDirectListenRevenueUsd',
          'projectedStreamingRoyaltyUsd',
          'projectedTotalRevenueUsd',
          'estimatedRoyaltySplitsOutflowUsd',
          'projectedNetProfitUsd',
          'breakEvenDirectListens',
          'estimatedRoiPct',
        ],
      },
      financialAlerts: { type: 'array', items: { type: 'string' } },
    },
    required: ['socialDispatchPlan', 'pnlSummary', 'financialAlerts'],
  },
};

function buildSystemInstruction(agentId: AgentId): string {
  const base = `És um agente de IA de elite integrado na plataforma EMK MUSIC PRO, projetado com engenharia de Primeiros Princípios (alta velocidade, zero burocracia, métricas claras e execução imediata). Responde SEMPRE em Português claro, executivo e altamente profissional, seguindo estritamente o esquema JSON solicitado.`;

  switch (agentId) {
    case 'orion':
      return `${base}
Papel: AGENTE 01 — ORION (Diretor Executivo & Espião de Lançamento).
Unifica Direção de Carreira + Inteligência Competitiva de Datas.
Define uma data exata futura (próximas 3 a 6 semanas, idealmente sexta-feira de New Music Friday ou janela estratégica lusófona/global), hora UTC ótima, 3 a 4 mercados prioritários com percentagem de foco, radar competitivo (concorrência/feriados/janelas livres) e 4 KPIs North Star de 30 dias.`;
    case 'aegis':
      return `${base}
Papel: AGENTE 02 — AEGIS (Estrategista Legal & Arquiteto de Campanha).
Unifica Gestão de Campanha + Blindagem Jurídica de Divulgação.
Cria uma campanha pronta dividida em 3 fases (Pré-Lançamento D-14 a D-1, Dia de Lançamento D-Day, Sustentação D+1 a D+30) e um protocolo legal rigoroso de divulgação (ISRC/UPC, registo de direitos autorais/PRO, contratos de splits, clearance de samples/beats, direitos de imagem e conformidade publicitária).`;
    case 'narrativa':
      return `${base}
Papel: AGENTE 03 — NARRATIVA (Copywriter & Arquiteto de História).
Escreve: (1) bio curta pronta para Spotify/Apple Music, (2) histórico completo e envolvente do artista (3 parágrafos), (3) press release com título magnético e corpo jornalístico, (4) email de pitch curatorial pronto a enviar via Gmail EMK, e (5) 4 taglines memoráveis.`;
    case 'kinetic':
      return `${base}
Papel: AGENTE 04 — KINETIC (Designer Motion & Perfil Animado).
Cria a direção de arte futurística e os parâmetros do Perfil Animado Interativo do artista.
IMPORTANTE: primaryColorHex, secondaryColorHex e accentColorHex DEVEM ser códigos hexadecimais válidos de 7 caracteres (ex: "#22d3ee", "#f59e0b", "#6366f1") com alto contraste sobre fundo escuro obsidian (#060a14). Define também especificação para Spotify Canvas (8s vertical 9:16) e 4 elementos motion.`;
    case 'pulse':
      return `${base}
Papel: AGENTE 05 — PULSE (Editor de Vídeo Curto & Gancho Viral).
Estrutura o corte de um vídeo curto de apresentação da música (15s a 30s, formato 9:16 para Reels/TikTok/Shorts) com gancho explosivo nos primeiros 3 segundos, janela exata do áudio recomendada, timeline de 5 a 6 cortes sincronizados ao ritmo (intervalo de tempo, plano visual, legenda no ecrã e efeito de edição), lista de B-roll e especificações técnicas de exportação (4K/1080p 60fps).`;
    case 'nexus':
      return `${base}
Papel: AGENTE 06 — NEXUS (Distribuidor Social & CFO de Royalties — Ganhos e Perdas).
Unifica Social Media + Gestão Financeira P&L.
Cria: (1) plano de disparo pronto para 5 plataformas (Instagram Reels, TikTok, YouTube Shorts, Facebook Page, Email/WhatsApp) com legendas completas, hashtags e CTA para o Smart Link de $1.00/ouvida da EMK MUSIC PRO; (2) demonstração realista de Ganhos e Perdas (P&L) em USD considerando o orçamento de campanha informado, receita direta de audições ($1.00/ouvida na vitrine EMK), royalties de streaming DSP, saída estimada de splits, lucro líquido projetado, ponto de equilíbrio (break-even em audições diretas) e ROI %; (3) 3 alertas financeiros executivos.`;
  }
}

function buildAgentPrompt(
  agentId: AgentId,
  input: ArtistMissionInput,
  previousOutputs?: MissionOutputsMap
): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const contextLines = [
    `Data atual do servidor: ${todayIso}`,
    `Artista: ${input.artistName}`,
    `Lançamento / Música: ${input.releaseTitle} (${input.releaseType})`,
    `Género Musical: ${input.genre}`,
    `País / Mercado Base: ${input.country}`,
    `Idioma Principal: ${input.language}`,
    `Público-Alvo: ${input.targetAudience}`,
    `Orçamento de Campanha (USD): $${input.budgetUsd}`,
    input.upc ? `UPC: ${input.upc}` : '',
    typeof input.trackCount === 'number' ? `Faixas no lançamento: ${input.trackCount}` : '',
    typeof input.existingRevenueUsd === 'number'
      ? `Receita já acumulada na Carteira EMK: $${input.existingRevenueUsd.toFixed(2)}`
      : '',
    typeof input.existingPlaysCount === 'number'
      ? `Audições diretas ($1/ouvida) já registadas: ${input.existingPlaysCount}`
      : '',
    input.splitSummary ? `Splits configurados: ${input.splitSummary}` : '',
    input.artistNotes ? `Notas / História / Visão do Artista: ${input.artistNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const priorContext = previousOutputs
    ? `\n\nResultados já produzidos pelos agentes anteriores da missão (usa isto para manter 100% de coerência):\n${JSON.stringify(previousOutputs).slice(0, 5500)}`
    : '';

  return `Executa agora o agente ${agentId.toUpperCase()} para este perfil:\n\n${contextLines}${priorContext}`;
}

export async function POST(req: NextRequest) {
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

    const body = (await req.json()) as RunAgentRequestBody;
    if (!body?.agentId || !VALID_AGENTS.includes(body.agentId)) {
      return NextResponse.json(
        { error: 'Identificador de agente inválido.' },
        { status: 400 }
      );
    }

    const artistName = (body.input?.artistName || '').trim();
    const releaseTitle = (body.input?.releaseTitle || '').trim();
    if (!artistName || !releaseTitle) {
      return NextResponse.json(
        { error: 'Informa pelo menos o nome do artista e o título da música/lançamento.' },
        { status: 400 }
      );
    }

    const sanitizedInput: ArtistMissionInput = {
      artistName: artistName.slice(0, 120),
      releaseTitle: releaseTitle.slice(0, 140),
      genre: (body.input.genre || 'Afrobeats').slice(0, 80),
      country: (body.input.country || 'Angola').slice(0, 80),
      releaseType: (body.input.releaseType || 'single').slice(0, 40),
      language: (body.input.language || 'Português').slice(0, 60),
      targetAudience: (
        body.input.targetAudience || 'Jovens 18-34 em Angola, Portugal, Brasil e Diáspora'
      ).slice(0, 220),
      budgetUsd: Number.isFinite(Number(body.input.budgetUsd))
        ? Math.max(0, Math.min(1000000, Number(body.input.budgetUsd)))
        : 250,
      artistNotes: (body.input.artistNotes || '').slice(0, 1200),
      upc: body.input.upc ? String(body.input.upc).slice(0, 40) : undefined,
      trackCount:
        typeof body.input.trackCount === 'number' ? body.input.trackCount : undefined,
      existingRevenueUsd:
        typeof body.input.existingRevenueUsd === 'number'
          ? body.input.existingRevenueUsd
          : undefined,
      existingPlaysCount:
        typeof body.input.existingPlaysCount === 'number'
          ? body.input.existingPlaysCount
          : undefined,
      splitSummary: body.input.splitSummary
        ? String(body.input.splitSummary).slice(0, 240)
        : undefined,
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: buildAgentPrompt(body.agentId, sanitizedInput, body.previousOutputs),
      system_instruction: buildSystemInstruction(body.agentId),
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: AGENT_SCHEMAS[body.agentId],
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'O agente não devolveu resposta válida. Tenta executar novamente.' },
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
      agentId: body.agentId,
      output: parsed,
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
            ? 'Limite temporário da API Gemini atingido. Aguarda alguns segundos e executa novamente o agente.'
            : status === 403
              ? 'Chave da API Gemini sem permissão ou inválida. Verifica Settings > Secrets.'
              : 'Falha ao executar o agente de IA. Tenta novamente.',
      },
      { status }
    );
  }
}
