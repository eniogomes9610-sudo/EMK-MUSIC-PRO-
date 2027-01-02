export type AgentId =
  | 'orion'
  | 'aegis'
  | 'narrativa'
  | 'kinetic'
  | 'pulse'
  | 'nexus';

export interface AgentDefinition {
  id: AgentId;
  order: number;
  codename: string;
  title: string;
  subtitle: string;
  absorbedRoles: string[];
  firstPrinciplesRationale: string;
  accent: 'cyan' | 'amber' | 'emerald' | 'violet' | 'rose' | 'sky';
}

export const EMK_AI_AGENTS: readonly AgentDefinition[] = [
  {
    id: 'orion',
    order: 1,
    codename: 'ORION',
    title: 'Diretor Executivo & Espião de Lançamento',
    subtitle: 'Recebe o perfil, analisa o radar de mercado e fixa a data exata',
    absorbedRoles: ['1º Diretor', '9º Espião de Datas'],
    firstPrinciplesRationale:
      'Quem comanda a missão precisa do radar em tempo real. Unir Direção e Inteligência de Datas elimina reuniões redundantes e fixa a janela exata no minuto zero.',
    accent: 'cyan',
  },
  {
    id: 'aegis',
    order: 2,
    codename: 'AEGIS',
    title: 'Estrategista Legal & Arquiteto de Campanha',
    subtitle: 'Campanha pronta de 30 dias + blindagem jurídica completa',
    absorbedRoles: ['2º Gestor de Campanha', '3º Estrategista Legal'],
    firstPrinciplesRationale:
      'Campanha sem conformidade jurídica (ISRC, UPC, splits, direitos conexos) trava nas lojas. Fundir Gestão + Jurídico gera um plano pronto a executar sem bloqueios.',
    accent: 'amber',
  },
  {
    id: 'narrativa',
    order: 3,
    codename: 'NARRATIVA',
    title: 'Copywriter & Arquiteto de História',
    subtitle: 'Histórico do artista, EPK, pitch curatorial e copy de conversão',
    absorbedRoles: ['4º Copywriter'],
    firstPrinciplesRationale:
      'A narrativa é o combustível emocional que transforma ouvintes ocasionais em fãs pagantes ($1/ouvida) e convence editores de playlists em segundos.',
    accent: 'emerald',
  },
  {
    id: 'kinetic',
    order: 4,
    codename: 'KINETIC',
    title: 'Designer Motion & Perfil Animado',
    subtitle: 'Cria identidade visual cinética e cartão de perfil animado ao vivo',
    absorbedRoles: ['5º Designer Emotion / Motion'],
    firstPrinciplesRationale:
      'Perfis estáticos morrem no feed. Um motor motion gera direção de arte, paleta futurística e um cartão animado pronto para Spotify Canvas e apresentação.',
    accent: 'violet',
  },
  {
    id: 'pulse',
    order: 5,
    codename: 'PULSE',
    title: 'Editor de Vídeo Curto & Gancho Viral',
    subtitle: 'Corta e estrutura Reels, TikTok e Shorts de alta retenção',
    absorbedRoles: ['6º Editor de Vídeos'],
    firstPrinciplesRationale:
      'Os primeiros 3 segundos decidem o alcance. O Pulse mapeia cortes sincronizados ao refrão, legendas dinâmicas e roteiro de edição pronto para publicar.',
    accent: 'rose',
  },
  {
    id: 'nexus',
    order: 6,
    codename: 'NEXUS',
    title: 'Distribuidor Social & CFO de Royalties (P&L)',
    subtitle: 'Dispara o pacote nas redes e controla ganhos, perdas e ROI',
    absorbedRoles: ['7º Social Media', '8º Gestor de Royalties (Ganhos & Perdas)'],
    firstPrinciplesRationale:
      'Publicar sem medir lucro líquido é queimar capital. Unir distribuição social e P&L fecha o ciclo: cada post está ligado à meta de receita e break-even.',
    accent: 'sky',
  },
];

export interface ArtistMissionInput {
  artistName: string;
  genre: string;
  country: string;
  releaseTitle: string;
  releaseType: string;
  language: string;
  targetAudience: string;
  budgetUsd: number;
  artistNotes: string;
  upc?: string;
  trackCount?: number;
  existingRevenueUsd?: number;
  existingPlaysCount?: number;
  splitSummary?: string;
}

export interface OrionOutput {
  missionCodename: string;
  executiveDiagnosis: string;
  recommendedLaunchDate: string;
  recommendedLaunchTimeUtc: string;
  windowRationale: string;
  competitorRadar: string[];
  priorityMarkets: { country: string; reason: string; sharePct: number }[];
  northStarKpis: { metric: string; target30d: string }[];
}

export interface AegisOutput {
  campaignHeadline: string;
  campaignPhases: {
    phase: string;
    timeframe: string;
    objective: string;
    actions: string[];
  }[];
  legalComplianceChecklist: {
    item: string;
    category: string;
    statusRequired: string;
    actionDetail: string;
  }[];
  riskMitigation: string[];
}

export interface NarrativaOutput {
  shortBioSpotify: string;
  fullArtistHistory: string;
  pressReleaseHeadline: string;
  pressReleaseBody: string;
  curatorPitchEmail: string;
  taglines: string[];
}

export interface KineticOutput {
  visualConceptName: string;
  motionDirection: string;
  primaryColorHex: string;
  secondaryColorHex: string;
  accentColorHex: string;
  animatedCardBadge: string;
  animatedHeadline: string;
  animatedSubline: string;
  spotifyCanvasSpec: string;
  motionElements: string[];
}

export interface PulseOutput {
  hookStrategy: string;
  recommendedAudioWindow: string;
  videoDurationSec: number;
  aspectRatio: string;
  cutTimeline: {
    timeRange: string;
    visualShot: string;
    onScreenCaption: string;
    editingEffect: string;
  }[];
  bRollChecklist: string[];
  exportSpecs: string;
}

export interface NexusOutput {
  socialDispatchPlan: {
    platform: string;
    dayOffset: string;
    format: string;
    caption: string;
    hashtags: string[];
    cta: string;
  }[];
  pnlSummary: {
    campaignBudgetUsd: number;
    projectedDirectListenRevenueUsd: number;
    projectedStreamingRoyaltyUsd: number;
    projectedTotalRevenueUsd: number;
    estimatedRoyaltySplitsOutflowUsd: number;
    projectedNetProfitUsd: number;
    breakEvenDirectListens: number;
    estimatedRoiPct: number;
  };
  financialAlerts: string[];
}

export interface MissionOutputsMap {
  orion?: OrionOutput;
  aegis?: AegisOutput;
  narrativa?: NarrativaOutput;
  kinetic?: KineticOutput;
  pulse?: PulseOutput;
  nexus?: NexusOutput;
}

export interface SavedAiMission {
  id: string;
  createdAt: string;
  input: ArtistMissionInput;
  outputs: MissionOutputsMap;
}
