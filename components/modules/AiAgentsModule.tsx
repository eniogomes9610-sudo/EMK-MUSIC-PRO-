'use client';

import React, { useCallback, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  Bot,
  Rocket,
  Compass,
  ShieldCheck,
  PenTool,
  Sparkles,
  Film,
  TrendingUp,
  Play,
  RefreshCw,
  Copy,
  Check,
  Download,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Calendar,
  Globe,
  Scale,
  DollarSign,
  Send,
  Mail,
  History,
  Layers,
} from 'lucide-react';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import type { ProfileDoc } from '@/lib/emk-types';
import {
  EMK_AI_AGENTS,
  type AegisOutput,
  type AgentId,
  type ArtistMissionInput,
  type KineticOutput,
  type MissionOutputsMap,
  type NarrativaOutput,
  type NexusOutput,
  type OrionOutput,
  type PulseOutput,
  type SavedAiMission,
} from '@/lib/ai-agents-types';

interface AiAgentsModuleProps {
  user: User;
  profile: ProfileDoc | null;
  data: WorkspaceSnapshot;
  onNavigate: (tabId: string) => void;
}

type AgentRunStatus = 'idle' | 'running' | 'done' | 'error';

const AGENT_ICONS: Record<AgentId, React.ComponentType<{ className?: string }>> = {
  orion: Compass,
  aegis: ShieldCheck,
  narrativa: PenTool,
  kinetic: Sparkles,
  pulse: Film,
  nexus: TrendingUp,
};

function sanitizeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildAnimatedProfileSvg(
  input: ArtistMissionInput,
  kinetic: KineticOutput
): string {
  const c1 = sanitizeHex(kinetic.primaryColorHex, '#22d3ee');
  const c2 = sanitizeHex(kinetic.secondaryColorHex, '#f59e0b');
  const c3 = sanitizeHex(kinetic.accentColorHex, '#6366f1');
  const badge = escapeXml(kinetic.animatedCardBadge.slice(0, 32));
  const artist = escapeXml(input.artistName.slice(0, 28));
  const headline = escapeXml(kinetic.animatedHeadline.slice(0, 46));
  const subline = escapeXml(kinetic.animatedSubline.slice(0, 58));
  const release = escapeXml(
    `${input.releaseTitle} · ${input.genre}`.slice(0, 44)
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#050814" />
      <stop offset="50%" stop-color="#0b1224" />
      <stop offset="100%" stop-color="#040711" />
    </linearGradient>
    <linearGradient id="neonGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${c1}" />
      <stop offset="50%" stop-color="${c3}" />
      <stop offset="100%" stop-color="${c2}" />
    </linearGradient>
    <radialGradient id="orbGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0.45" />
      <stop offset="65%" stop-color="${c3}" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#050814" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect width="800" height="450" rx="28" fill="url(#bgGrad)" />
  <rect x="2" y="2" width="796" height="446" rx="26" fill="none" stroke="url(#neonGrad)" stroke-width="2" stroke-opacity="0.65" />

  <circle cx="630" cy="225" r="190" fill="url(#orbGlow)">
    <animate attributeName="r" values="175;205;175" dur="4.2s" repeatCount="indefinite" />
  </circle>

  <g transform="translate(630,225)">
    <circle r="112" fill="none" stroke="${c1}" stroke-width="1.5" stroke-dasharray="10 8" stroke-opacity="0.7">
      <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="18s" repeatCount="indefinite" />
    </circle>
    <circle r="84" fill="none" stroke="${c2}" stroke-width="2" stroke-dasharray="22 12" stroke-opacity="0.8">
      <animateTransform attributeName="transform" type="rotate" from="360" to="0" dur="12s" repeatCount="indefinite" />
    </circle>
    <circle r="54" fill="#0b1328" stroke="${c3}" stroke-width="2" />
    <text x="0" y="7" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="18" font-weight="800" letter-spacing="2">EMK</text>
  </g>

  <rect x="44" y="42" width="240" height="30" rx="8" fill="${c1}" fill-opacity="0.14" stroke="${c1}" stroke-opacity="0.55" />
  <text x="60" y="62" fill="${c1}" font-family="ui-monospace, monospace" font-size="12" font-weight="700" letter-spacing="1.4">${badge}</text>

  <text x="44" y="138" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="44" font-weight="800">${artist}</text>
  <text x="44" y="182" fill="url(#neonGrad)" font-family="system-ui, sans-serif" font-size="22" font-weight="700">${headline}</text>
  <text x="44" y="218" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="15">${subline}</text>
  <text x="44" y="256" fill="${c2}" font-family="ui-monospace, monospace" font-size="13" font-weight="600">${release}</text>

  <g transform="translate(44, 305)">
    ${[18, 42, 66, 30, 56, 74, 38, 60, 26, 48, 70, 34, 52, 22, 44, 64]
      .map((h, i) => {
        const x = i * 24;
        const alt = Math.max(12, Math.round(h * 0.4));
        const dur = (1.1 + (i % 5) * 0.25).toFixed(2);
        const col = i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3;
        return `<rect x="${x}" y="${80 - h}" width="10" height="${h}" rx="5" fill="${col}">
      <animate attributeName="height" values="${h};${alt};${h}" dur="${dur}s" repeatCount="indefinite" />
      <animate attributeName="y" values="${80 - h};${80 - alt};${80 - h}" dur="${dur}s" repeatCount="indefinite" />
    </rect>`;
      })
      .join('\n    ')}
  </g>

  <text x="44" y="420" fill="#64748b" font-family="ui-monospace, monospace" font-size="11" letter-spacing="1">EMK MUSIC PRO · KINETIC MOTION ENGINE · PAY-PER-LISTEN $1.00</text>
</svg>`;
}

function getStorageKey(uid: string): string {
  return `emk_ai_missions_v1_${uid}`;
}

function readSavedMissions(uid: string): SavedAiMission[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedAiMission[];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function AiAgentsModule({
  user,
  profile,
  data,
  onNavigate,
}: AiAgentsModuleProps) {
  const defaultRelease = data.releases[0];
  const defaultArtist = data.artists[0];

  const existingPlaysCount = data.trackPlays.length;
  const existingRevenueUsd = useMemo(
    () =>
      data.ledger.reduce(
        (sum, entry) => sum + (entry.amountUsd > 0 ? entry.amountUsd : 0),
        0
      ),
    [data.ledger]
  );

  const [selectedReleaseId, setSelectedReleaseId] = useState<string>(
    defaultRelease?.id || ''
  );

  const [form, setForm] = useState<ArtistMissionInput>(() => ({
    artistName:
      defaultRelease?.artistName ||
      defaultArtist?.name ||
      profile?.displayName ||
      user.displayName ||
      '',
    releaseTitle: defaultRelease?.title || '',
    genre: defaultRelease?.genre || defaultArtist?.primaryGenre || 'Afrobeats',
    country: defaultArtist?.country || 'Angola',
    releaseType: defaultRelease?.releaseType || 'single',
    language: 'Português',
    targetAudience: 'Ouvintes 18–35 anos em Angola, Portugal, Brasil e Diáspora Lusófona',
    budgetUsd: 300,
    artistNotes: '',
    upc: defaultRelease?.upc,
    trackCount: defaultRelease
      ? data.tracks.filter((t) => t.releaseId === defaultRelease.id).length
      : 1,
    existingRevenueUsd,
    existingPlaysCount,
    splitSummary:
      data.splits.length > 0
        ? `${data.splits.length} acordos de split configurados`
        : '100% titular principal',
  }));

  const [activeAgent, setActiveAgent] = useState<AgentId>('orion');
  const [outputs, setOutputs] = useState<MissionOutputsMap>({});
  const [statuses, setStatuses] = useState<Record<AgentId, AgentRunStatus>>({
    orion: 'idle',
    aegis: 'idle',
    narrativa: 'idle',
    kinetic: 'idle',
    pulse: 'idle',
    nexus: 'idle',
  });
  const [errors, setErrors] = useState<Partial<Record<AgentId, string>>>({});
  const [runningPipeline, setRunningPipeline] = useState<boolean>(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [showArchitecture, setShowArchitecture] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkedLegal, setCheckedLegal] = useState<Record<number, boolean>>({});
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [savedMissions, setSavedMissions] = useState<SavedAiMission[]>(() =>
    readSavedMissions(user.uid)
  );

  const persistMission = useCallback(
    (missionInput: ArtistMissionInput, missionOutputs: MissionOutputsMap) => {
      if (typeof window === 'undefined') return;
      const entry: SavedAiMission = {
        id: `mission_${Date.now()}`,
        createdAt: new Date().toISOString(),
        input: missionInput,
        outputs: missionOutputs,
      };
      setSavedMissions((prev) => {
        const next = [entry, ...prev].slice(0, 8);
        try {
          window.localStorage.setItem(getStorageKey(user.uid), JSON.stringify(next));
        } catch {
          // Ignore storage quota issues
        }
        return next;
      });
    },
    [user.uid]
  );

  const handleLoadFromCatalog = (releaseId: string) => {
    setSelectedReleaseId(releaseId);
    const rel = data.releases.find((r) => r.id === releaseId);
    if (!rel) return;
    const matchedArtist = data.artists.find(
      (a) => a.id === rel.artistId || a.name === rel.artistName
    );
    const relTracks = data.tracks.filter((t) => t.releaseId === rel.id);
    const relPlays = data.trackPlays.filter((p) => p.releaseId === rel.id).length;

    setForm((prev) => ({
      ...prev,
      artistName: rel.artistName || matchedArtist?.name || prev.artistName,
      releaseTitle: rel.title,
      genre: rel.genre || matchedArtist?.primaryGenre || prev.genre,
      country: matchedArtist?.country || prev.country,
      releaseType: rel.releaseType || 'single',
      upc: rel.upc,
      trackCount: relTracks.length || 1,
      existingPlaysCount: relPlays,
      existingRevenueUsd,
    }));
  };

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      // Clipboard blocked
    }
  }, []);

  const runSingleAgent = useCallback(
    async (
      agentId: AgentId,
      currentOutputs: MissionOutputsMap
    ): Promise<MissionOutputsMap | null> => {
      setStatuses((prev) => ({ ...prev, [agentId]: 'running' }));
      setErrors((prev) => ({ ...prev, [agentId]: undefined }));
      setGlobalError(null);

      try {
        const res = await fetch('/api/ai-agents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentId,
            input: form,
            previousOutputs: currentOutputs,
          }),
        });
        const payload = (await res.json()) as {
          agentId?: AgentId;
          output?: unknown;
          error?: string;
        };
        if (!res.ok || !payload.output) {
          const msg = payload.error || 'Falha ao executar o agente.';
          setStatuses((prev) => ({ ...prev, [agentId]: 'error' }));
          setErrors((prev) => ({ ...prev, [agentId]: msg }));
          return null;
        }

        const nextOutputs: MissionOutputsMap = {
          ...currentOutputs,
          [agentId]: payload.output,
        };
        setOutputs(nextOutputs);
        setStatuses((prev) => ({ ...prev, [agentId]: 'done' }));
        return nextOutputs;
      } catch {
        const msg = 'Erro de rede ao contactar o motor de agentes de IA.';
        setStatuses((prev) => ({ ...prev, [agentId]: 'error' }));
        setErrors((prev) => ({ ...prev, [agentId]: msg }));
        return null;
      }
    },
    [form]
  );

  const handleRunFullPipeline = async () => {
    if (!form.artistName.trim() || !form.releaseTitle.trim()) {
      setGlobalError(
        'Preenche o Nome do Artista e o Título da Música/Lançamento antes de iniciar a missão.'
      );
      return;
    }

    setRunningPipeline(true);
    setGlobalError(null);
    setCheckedLegal({});
    setActiveSceneIndex(0);
    setStatuses({
      orion: 'idle',
      aegis: 'idle',
      narrativa: 'idle',
      kinetic: 'idle',
      pulse: 'idle',
      nexus: 'idle',
    });
    setErrors({});

    let rollingOutputs: MissionOutputsMap = {};
    const sequence: AgentId[] = [
      'orion',
      'aegis',
      'narrativa',
      'kinetic',
      'pulse',
      'nexus',
    ];

    for (const agentId of sequence) {
      setActiveAgent(agentId);
      const updated = await runSingleAgent(agentId, rollingOutputs);
      if (!updated) {
        setGlobalError(
          `A missão parou no agente ${agentId.toUpperCase()}. Podes re-executar esse agente individualmente.`
        );
        setRunningPipeline(false);
        return;
      }
      rollingOutputs = updated;
    }

    persistMission(form, rollingOutputs);
    setRunningPipeline(false);
  };

  const handleRunOne = async (agentId: AgentId) => {
    if (!form.artistName.trim() || !form.releaseTitle.trim()) {
      setGlobalError(
        'Preenche o Nome do Artista e o Título da Música/Lançamento antes de executar o agente.'
      );
      return;
    }
    setActiveAgent(agentId);
    const updated = await runSingleAgent(agentId, outputs);
    if (updated) {
      persistMission(form, updated);
    }
  };

  const handleExportDossierJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            platform: 'EMK MUSIC PRO — AI Mission Control',
            exportedAt: new Date().toISOString(),
            input: form,
            outputs,
          },
          null,
          2
        ),
      ],
      { type: 'application/json;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `emk-missao-6-agentes-${(form.artistName || 'artista')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadKineticSvg = (kinetic: KineticOutput) => {
    const svg = buildAnimatedProfileSvg(form, kinetic);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `perfil-animado-${(form.artistName || 'artista')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const completedCount = useMemo(
    () =>
      (Object.keys(statuses) as AgentId[]).filter((id) => statuses[id] === 'done')
        .length,
    [statuses]
  );

  const orion: OrionOutput | undefined = outputs.orion;
  const aegis: AegisOutput | undefined = outputs.aegis;
  const narrativa: NarrativaOutput | undefined = outputs.narrativa;
  const kinetic: KineticOutput | undefined = outputs.kinetic;
  const pulse: PulseOutput | undefined = outputs.pulse;
  const nexus: NexusOutput | undefined = outputs.nexus;

  const activeDef =
    EMK_AI_AGENTS.find((a) => a.id === activeAgent) || EMK_AI_AGENTS[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center shadow-[0_0_24px_-6px_rgba(34,211,238,0.6)]">
              <Bot className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-50">
                Central de 6 Agentes de IA · EMK Mission Control
              </h1>
              <p className="text-xs text-slate-400">
                Engenharia de Primeiros Princípios: 9 funções musicais reestruturadas em 6 agentes autónomos encadeados.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchitecture((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-cyan-200 bg-slate-900 border border-cyan-500/30 rounded-lg hover:bg-cyan-500/10 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            Arquitetura 9 → 6
            {showArchitecture ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {completedCount > 0 && (
            <button
              type="button"
              onClick={handleExportDossierJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-200 bg-slate-900 border border-amber-500/35 rounded-lg hover:bg-amber-500/10 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              Exportar Dossiê
            </button>
          )}
        </div>
      </div>

      {/* Collapsible First-Principles Architecture Matrix (9 Roles -> 6 Agents) */}
      {showArchitecture && (
        <div className="emk-glass rounded-2xl border border-cyan-500/25 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-50">
                Reestruturação First-Principles (De 9 Funções Dispersas para 6 Agentes Verticais)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Regra de ouro: eliminar passagens burocráticas entre departamentos fundindo decisão + dados, campanha + jurídico e distribuição social + P&amp;L financeiro.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {EMK_AI_AGENTS.map((agent) => {
              const Icon = AGENT_ICONS[agent.id];
              return (
                <div
                  key={agent.id}
                  className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800/90 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-bold text-cyan-300 font-mono">
                      <Icon className="w-4 h-4" />
                      0{agent.order} · {agent.codename}
                    </span>
                    <span className="text-[10px] font-mono text-amber-300">
                      {agent.absorbedRoles.join(' + ')}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-100">
                    {agent.title}
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {agent.firstPrinciplesRationale}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mission Input Panel */}
      <div className="emk-glass rounded-2xl border border-slate-800/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Briefing da Missão do Artista
            </h2>
            <p className="text-xs text-slate-400">
              Seleciona um lançamento do teu catálogo EMK ou preenche os dados para disparar os 6 agentes em cadeia.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data.releases.length > 0 && (
              <select
                value={selectedReleaseId}
                onChange={(e) => handleLoadFromCatalog(e.target.value)}
                className="text-xs bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500/50"
              >
                <option value="">Importar do Catálogo EMK...</option>
                {data.releases.map((rel) => (
                  <option key={rel.id} value={rel.id}>
                    {rel.title} — {rel.artistName}
                  </option>
                ))}
              </select>
            )}

            {savedMissions.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  const found = savedMissions.find((m) => m.id === e.target.value);
                  if (!found) return;
                  setForm(found.input);
                  setOutputs(found.outputs);
                  setStatuses({
                    orion: found.outputs.orion ? 'done' : 'idle',
                    aegis: found.outputs.aegis ? 'done' : 'idle',
                    narrativa: found.outputs.narrativa ? 'done' : 'idle',
                    kinetic: found.outputs.kinetic ? 'done' : 'idle',
                    pulse: found.outputs.pulse ? 'done' : 'idle',
                    nexus: found.outputs.nexus ? 'done' : 'idle',
                  });
                }}
                className="text-xs bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-300 focus:outline-none focus:border-cyan-500/50"
              >
                <option value="">
                  Missões guardadas ({savedMissions.length})
                </option>
                {savedMissions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.input.artistName} — {m.input.releaseTitle} (
                    {new Date(m.createdAt).toLocaleDateString('pt-PT')})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Nome do Artista *
            </label>
            <input
              type="text"
              value={form.artistName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, artistName: e.target.value }))
              }
              placeholder="Ex: Kizua Nova"
              className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Título da Música / Lançamento *
            </label>
            <input
              type="text"
              value={form.releaseTitle}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, releaseTitle: e.target.value }))
              }
              placeholder="Ex: Horizonte de Luanda"
              className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Género Musical
            </label>
            <input
              type="text"
              value={form.genre}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, genre: e.target.value }))
              }
              placeholder="Afrobeats, Kizomba, Rap, Amapiano..."
              className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Orçamento de Campanha (USD)
            </label>
            <input
              type="number"
              min={0}
              step={25}
              value={form.budgetUsd}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  budgetUsd: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              País Base
            </label>
            <input
              type="text"
              value={form.country}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, country: e.target.value }))
              }
              placeholder="Angola, Portugal, Brasil..."
              className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Público-Alvo &amp; História / Diferencial do Artista
            </label>
            <input
              type="text"
              value={form.artistNotes}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, artistNotes: e.target.value }))
              }
              placeholder="Ex: Artista independente de Luanda com fusão afro-eletrónica, foco em TikTok e playlists editoriais..."
              className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          </div>
        </div>

        {globalError && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{globalError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="font-mono tabular-nums text-cyan-300">
              {completedCount}/6 agentes concluídos
            </span>
            <div className="w-32 h-1.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="w-full h-full block">
                <rect
                  x="0"
                  y="0"
                  height="6"
                  width={(completedCount / 6) * 100}
                  fill="#22d3ee"
                />
              </svg>
            </div>
          </div>

          <button
            type="button"
            disabled={runningPipeline}
            onClick={() => void handleRunFullPipeline()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold emk-cta-primary rounded-xl cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {runningPipeline ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Rocket className="w-4 h-4" />
            )}
            {runningPipeline
              ? 'Missão em Curso — A Encadear os 6 Agentes...'
              : 'Lançar Missão Completa (6 Agentes Autónomos)'}
          </button>
        </div>
      </div>

      {/* 6-Agent Selector Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {EMK_AI_AGENTS.map((agent) => {
          const Icon = AGENT_ICONS[agent.id];
          const status = statuses[agent.id];
          const isSelected = activeAgent === agent.id;
          return (
            <div
              key={agent.id}
              onClick={() => setActiveAgent(agent.id)}
              className={`p-4 rounded-2xl border transition-all cursor-pointer ${
                isSelected
                  ? 'emk-glass border-cyan-400/60 shadow-[0_0_24px_-8px_rgba(34,211,238,0.45)]'
                  : 'bg-slate-950/75 border-slate-800/90 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      status === 'done'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                        : status === 'running'
                          ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                          : status === 'error'
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                            : 'bg-slate-900 border-slate-800 text-cyan-400'
                    }`}
                  >
                    {status === 'running' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : status === 'done' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Icon className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-cyan-400">
                      AGENTE 0{agent.order} · {agent.codename}
                    </p>
                    <p className="text-xs font-bold text-slate-100 truncate">
                      {agent.title}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={runningPipeline || status === 'running'}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleRunOne(agent.id);
                  }}
                  title={`Executar ${agent.codename}`}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 cursor-pointer disabled:opacity-40"
                >
                  {status === 'done' ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <p className="text-[11px] text-slate-400 mt-2.5 line-clamp-2">
                {agent.subtitle}
              </p>

              <div className="mt-3 pt-2 border-t border-slate-800/70 flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-500 truncate">
                  {agent.absorbedRoles.join(' + ')}
                </span>
                <span
                  className={
                    status === 'done'
                      ? 'text-emerald-400'
                      : status === 'running'
                        ? 'text-cyan-300'
                        : status === 'error'
                          ? 'text-rose-400'
                          : 'text-slate-500'
                  }
                >
                  {status === 'done'
                    ? 'PRONTO'
                    : status === 'running'
                      ? 'A PROCESSAR'
                      : status === 'error'
                        ? 'ERRO'
                        : 'EM ESPERA'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Active Agent Deep Output Console */}
      <div className="emk-glass rounded-2xl border border-slate-800/90 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div>
            <p className="text-[11px] font-mono text-cyan-400">
              CONSOLA DO AGENTE 0{activeDef.order} · {activeDef.codename}
            </p>
            <h2 className="text-lg font-bold text-slate-50">{activeDef.title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {activeDef.firstPrinciplesRationale}
            </p>
          </div>
          <button
            type="button"
            disabled={runningPipeline || statuses[activeAgent] === 'running'}
            onClick={() => void handleRunOne(activeAgent)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-cyan-200 bg-slate-900 border border-cyan-500/35 rounded-lg hover:bg-cyan-500/10 cursor-pointer disabled:opacity-50"
          >
            {statuses[activeAgent] === 'running' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {outputs[activeAgent] ? 'Regenerar Agente' : 'Executar Este Agente'}
          </button>
        </div>

        {errors[activeAgent] && (
          <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errors[activeAgent]}</span>
          </div>
        )}

        {statuses[activeAgent] === 'running' && (
          <div className="py-12 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto" />
            <p className="text-sm font-semibold text-slate-200">
              Agente {activeDef.codename} a processar inteligência de missão...
            </p>
            <p className="text-xs text-slate-500">
              A cruzar perfil do artista, catálogo EMK e estratégia em tempo real.
            </p>
          </div>
        )}

        {statuses[activeAgent] !== 'running' && !outputs[activeAgent] && (
          <div className="py-12 text-center space-y-3">
            <Bot className="w-9 h-9 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">
              O agente {activeDef.codename} aguarda ordem de lançamento
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Clica em &ldquo;Lançar Missão Completa&rdquo; para executar os 6 agentes em cadeia ou executa apenas o {activeDef.codename}.
            </p>
          </div>
        )}

        {/* AGENT 01: ORION */}
        {activeAgent === 'orion' && orion && statuses.orion !== 'running' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-cyan-950/25 border border-cyan-500/35 space-y-1">
                <p className="text-[11px] font-mono text-cyan-300 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  DATA EXATA DE LANÇAMENTO (ESPIÃO)
                </p>
                <p className="text-xl font-bold text-slate-50 font-mono">
                  {orion.recommendedLaunchDate}
                </p>
                <p className="text-xs text-cyan-200">
                  Hora ótima: {orion.recommendedLaunchTimeUtc}
                </p>
              </div>
              <div className="md:col-span-2 p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1.5">
                <p className="text-[11px] font-mono text-amber-300">
                  CÓDIGO DA MISSÃO: {orion.missionCodename}
                </p>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {orion.executiveDiagnosis}
                </p>
                <p className="text-[11px] text-slate-400">
                  {orion.windowRationale}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
                <p className="text-xs font-bold text-slate-100 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-cyan-400" />
                  Mercados Prioritários
                </p>
                <div className="space-y-3">
                  {orion.priorityMarkets.map((m, idx) => (
                    <div key={`${m.country}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">
                          {m.country}
                        </span>
                        <span className="font-mono text-cyan-300">
                          {m.sharePct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                        <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="w-full h-full block">
                          <rect
                            x="0"
                            y="0"
                            height="6"
                            width={Math.min(100, Math.max(5, m.sharePct))}
                            fill="#22d3ee"
                          />
                        </svg>
                      </div>
                      <p className="text-[11px] text-slate-400">{m.reason}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
                  <p className="text-xs font-bold text-slate-100">
                    Radar Competitivo (Espião)
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {orion.competitorRadar.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-400 font-mono">›</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {orion.northStarKpis.map((kpi, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-950/75 border border-slate-800"
                    >
                      <p className="text-[10px] text-slate-500">{kpi.metric}</p>
                      <p className="text-sm font-bold text-emerald-300 font-mono mt-0.5">
                        {kpi.target30d}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AGENT 02: AEGIS */}
        {activeAgent === 'aegis' && aegis && statuses.aegis !== 'running' && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/35">
              <p className="text-[11px] font-mono text-amber-300">
                CAMPANHA PRONTA EMK
              </p>
              <p className="text-base font-bold text-slate-50 mt-0.5">
                {aegis.campaignHeadline}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {aegis.campaignPhases.map((phase, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-cyan-300">
                      {phase.phase}
                    </span>
                    <span className="text-[10px] font-mono text-amber-300">
                      {phase.timeframe}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{phase.objective}</p>
                  <ul className="space-y-1.5 text-xs text-slate-200 pt-1">
                    {phase.actions.map((act, aIdx) => (
                      <li key={aIdx} className="flex items-start gap-2">
                        <span className="text-cyan-400 font-mono">•</span>
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
              <p className="text-xs font-bold text-slate-100 flex items-center gap-2">
                <Scale className="w-4 h-4 text-amber-400" />
                Protocolo Legal de Divulgação (Clica para marcar concluído)
              </p>
              <div className="space-y-2">
                {aegis.legalComplianceChecklist.map((law, idx) => {
                  const done = Boolean(checkedLegal[idx]);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setCheckedLegal((prev) => ({
                          ...prev,
                          [idx]: !prev[idx],
                        }))
                      }
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
                        done
                          ? 'bg-emerald-950/25 border-emerald-700/50'
                          : 'bg-slate-900/70 border-slate-800 hover:border-amber-500/40'
                      }`}
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          done ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              done
                                ? 'line-through text-slate-400'
                                : 'text-slate-100'
                            }`}
                          >
                            {law.item}
                          </span>
                          <span className="text-[10px] font-mono text-amber-300">
                            {law.category} · {law.statusRequired}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {law.actionDetail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* AGENT 03: NARRATIVA */}
        {activeAgent === 'narrativa' &&
          narrativa &&
          statuses.narrativa !== 'running' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-emerald-300">
                      Bio Curta (Spotify / Apple Music)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText('bio-short', narrativa.shortBioSpotify)
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-300 cursor-pointer"
                    >
                      {copiedKey === 'bio-short' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copiar
                    </button>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {narrativa.shortBioSpotify}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-cyan-300">
                    Taglines de Posicionamento
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-200">
                    {narrativa.taglines.map((tag, idx) => (
                      <li
                        key={idx}
                        className="p-2 rounded-lg bg-slate-900/80 border border-slate-800/90"
                      >
                        &ldquo;{tag}&rdquo;
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-100">
                    Histórico Oficial do Artista (EPK)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText('history', narrativa.fullArtistHistory)
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-300 cursor-pointer"
                  >
                    {copiedKey === 'history' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copiar Histórico
                  </button>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {narrativa.fullArtistHistory}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-amber-300">
                      Press Release: {narrativa.pressReleaseHeadline}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          'press',
                          `${narrativa.pressReleaseHeadline}\n\n${narrativa.pressReleaseBody}`
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-300 cursor-pointer"
                    >
                      {copiedKey === 'press' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copiar
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {narrativa.pressReleaseBody}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-cyan-300">
                      Pitch para Curadores (Pronto para Gmail EMK)
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void copyText('pitch', narrativa.curatorPitchEmail)
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-300 cursor-pointer"
                      >
                        {copiedKey === 'pitch' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copiar
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('gmail')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-cyan-200 bg-cyan-500/15 border border-cyan-500/35 rounded-md hover:bg-cyan-500/25 cursor-pointer"
                      >
                        <Mail className="w-3 h-3" />
                        Enviar no Gmail
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {narrativa.curatorPitchEmail}
                  </p>
                </div>
              </div>
            </div>
          )}

        {/* AGENT 04: KINETIC (Live Interactive Animated Artist Profile!) */}
        {activeAgent === 'kinetic' &&
          kinetic &&
          statuses.kinetic !== 'running' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                {/* Live Animated SVG Profile Preview */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="rounded-2xl overflow-hidden border border-cyan-500/30 bg-slate-950 shadow-[0_20px_60px_rgba(3,10,28,0.85)]">
                    <svg
                      viewBox="0 0 800 450"
                      className="w-full h-auto block"
                      role="img"
                      aria-label={`Perfil animado de ${form.artistName}`}
                    >
                      <defs>
                        <linearGradient
                          id="previewBg"
                          x1="0%"
                          y1="0%"
                          x2="100%"
                          y2="100%"
                        >
                          <stop offset="0%" stopColor="#050814" />
                          <stop offset="50%" stopColor="#0b1224" />
                          <stop offset="100%" stopColor="#040711" />
                        </linearGradient>
                        <linearGradient
                          id="previewNeon"
                          x1="0%"
                          y1="0%"
                          x2="100%"
                          y2="0%"
                        >
                          <stop
                            offset="0%"
                            stopColor={sanitizeHex(
                              kinetic.primaryColorHex,
                              '#22d3ee'
                            )}
                          />
                          <stop
                            offset="50%"
                            stopColor={sanitizeHex(
                              kinetic.accentColorHex,
                              '#6366f1'
                            )}
                          />
                          <stop
                            offset="100%"
                            stopColor={sanitizeHex(
                              kinetic.secondaryColorHex,
                              '#f59e0b'
                            )}
                          />
                        </linearGradient>
                        <radialGradient id="previewOrb" cx="50%" cy="50%" r="50%">
                          <stop
                            offset="0%"
                            stopColor={sanitizeHex(
                              kinetic.primaryColorHex,
                              '#22d3ee'
                            )}
                            stopOpacity="0.45"
                          />
                          <stop
                            offset="70%"
                            stopColor={sanitizeHex(
                              kinetic.accentColorHex,
                              '#6366f1'
                            )}
                            stopOpacity="0.14"
                          />
                          <stop offset="100%" stopColor="#050814" stopOpacity="0" />
                        </radialGradient>
                      </defs>

                      <rect width="800" height="450" rx="24" fill="url(#previewBg)" />
                      <circle cx="630" cy="225" r="185" fill="url(#previewOrb)">
                        <animate
                          attributeName="r"
                          values="170;205;170"
                          dur="4s"
                          repeatCount="indefinite"
                        />
                      </circle>

                      <g transform="translate(630,225)">
                        <circle
                          r="112"
                          fill="none"
                          stroke={sanitizeHex(kinetic.primaryColorHex, '#22d3ee')}
                          strokeWidth="1.5"
                          strokeDasharray="10 8"
                          strokeOpacity="0.75"
                        >
                          <animateTransform
                            attributeName="transform"
                            type="rotate"
                            from="0"
                            to="360"
                            dur="18s"
                            repeatCount="indefinite"
                          />
                        </circle>
                        <circle
                          r="82"
                          fill="none"
                          stroke={sanitizeHex(kinetic.secondaryColorHex, '#f59e0b')}
                          strokeWidth="2"
                          strokeDasharray="22 12"
                          strokeOpacity="0.85"
                        >
                          <animateTransform
                            attributeName="transform"
                            type="rotate"
                            from="360"
                            to="0"
                            dur="12s"
                            repeatCount="indefinite"
                          />
                        </circle>
                        <circle
                          r="52"
                          fill="#0b1328"
                          stroke={sanitizeHex(kinetic.accentColorHex, '#6366f1')}
                          strokeWidth="2"
                        />
                        <text
                          x="0"
                          y="7"
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize="18"
                          fontWeight="800"
                          letterSpacing="2"
                        >
                          EMK
                        </text>
                      </g>

                      <rect
                        x="44"
                        y="42"
                        width="255"
                        height="30"
                        rx="8"
                        fill={sanitizeHex(kinetic.primaryColorHex, '#22d3ee')}
                        fillOpacity="0.14"
                        stroke={sanitizeHex(kinetic.primaryColorHex, '#22d3ee')}
                        strokeOpacity="0.55"
                      />
                      <text
                        x="60"
                        y="62"
                        fill={sanitizeHex(kinetic.primaryColorHex, '#22d3ee')}
                        fontSize="12"
                        fontWeight="700"
                        letterSpacing="1.2"
                      >
                        {kinetic.animatedCardBadge.slice(0, 30)}
                      </text>

                      <text
                        x="44"
                        y="138"
                        fill="#f8fafc"
                        fontSize="42"
                        fontWeight="800"
                      >
                        {form.artistName.slice(0, 26)}
                      </text>
                      <text
                        x="44"
                        y="182"
                        fill="url(#previewNeon)"
                        fontSize="21"
                        fontWeight="700"
                      >
                        {kinetic.animatedHeadline.slice(0, 44)}
                      </text>
                      <text x="44" y="218" fill="#94a3b8" fontSize="14">
                        {kinetic.animatedSubline.slice(0, 56)}
                      </text>
                      <text
                        x="44"
                        y="256"
                        fill={sanitizeHex(kinetic.secondaryColorHex, '#f59e0b')}
                        fontSize="13"
                        fontWeight="600"
                      >
                        {`${form.releaseTitle} · ${form.genre}`.slice(0, 44)}
                      </text>

                      <g transform="translate(44, 305)">
                        {[
                          18, 42, 66, 30, 56, 74, 38, 60, 26, 48, 70, 34, 52, 22,
                          44, 64,
                        ].map((h, i) => {
                          const x = i * 24;
                          const alt = Math.max(12, Math.round(h * 0.4));
                          const dur = `${(1.1 + (i % 5) * 0.25).toFixed(2)}s`;
                          const col =
                            i % 3 === 0
                              ? sanitizeHex(kinetic.primaryColorHex, '#22d3ee')
                              : i % 3 === 1
                                ? sanitizeHex(
                                    kinetic.secondaryColorHex,
                                    '#f59e0b'
                                  )
                                : sanitizeHex(
                                    kinetic.accentColorHex,
                                    '#6366f1'
                                  );
                          return (
                            <rect
                              key={i}
                              x={x}
                              y={80 - h}
                              width="10"
                              height={h}
                              rx="5"
                              fill={col}
                            >
                              <animate
                                attributeName="height"
                                values={`${h};${alt};${h}`}
                                dur={dur}
                                repeatCount="indefinite"
                              />
                              <animate
                                attributeName="y"
                                values={`${80 - h};${80 - alt};${80 - h}`}
                                dur={dur}
                                repeatCount="indefinite"
                              />
                            </rect>
                          );
                        })}
                      </g>

                      <text
                        x="44"
                        y="422"
                        fill="#64748b"
                        fontSize="11"
                        letterSpacing="1"
                      >
                        EMK MUSIC PRO · KINETIC MOTION PROFILE
                      </text>
                    </svg>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownloadKineticSvg(kinetic)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descarregar Perfil Animado (.SVG)
                  </button>
                </div>

                <div className="lg:col-span-5 space-y-3">
                  <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                    <p className="text-[11px] font-mono text-cyan-300">
                      CONCEITO: {kinetic.visualConceptName}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {kinetic.motionDirection}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
                      <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200">
                        Primária: {sanitizeHex(kinetic.primaryColorHex, '#22d3ee')}
                      </span>
                      <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200">
                        Secundária:{' '}
                        {sanitizeHex(kinetic.secondaryColorHex, '#f59e0b')}
                      </span>
                      <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200">
                        Acento: {sanitizeHex(kinetic.accentColorHex, '#6366f1')}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                    <p className="text-xs font-bold text-amber-300">
                      Especificação Spotify Canvas (8s Vertical)
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {kinetic.spotifyCanvasSpec}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
                    <p className="text-xs font-bold text-slate-100">
                      Elementos Motion
                    </p>
                    <ul className="space-y-1 text-xs text-slate-300">
                      {kinetic.motionElements.map((el, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-cyan-400 font-mono">✦</span>
                          <span>{el}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

        {/* AGENT 05: PULSE (Short Video Cut Timeline & 9:16 Scene Preview) */}
        {activeAgent === 'pulse' && pulse && statuses.pulse !== 'running' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* 9:16 Interactive Cut Preview */}
              <div className="lg:col-span-4">
                <motion.div
                  key={activeSceneIndex}
                  initial={{ opacity: 0.4, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="aspect-[9/16] max-w-[270px] mx-auto rounded-3xl border-2 border-cyan-500/40 bg-gradient-to-b from-slate-900 via-slate-950 to-black p-5 flex flex-col justify-between shadow-[0_24px_60px_rgba(3,10,28,0.9)]"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-cyan-300">
                    <span>{pulse.aspectRatio}</span>
                    <span>
                      CENA {activeSceneIndex + 1}/{pulse.cutTimeline.length}
                    </span>
                  </div>

                  <div className="space-y-3 text-center my-auto">
                    <span className="inline-block px-2.5 py-1 rounded bg-rose-500/20 border border-rose-500/40 text-[10px] font-mono text-rose-300">
                      {pulse.cutTimeline[activeSceneIndex]?.timeRange || '0:00–0:03'}
                    </span>
                    <p className="text-base font-extrabold text-slate-50 leading-snug">
                      &ldquo;
                      {pulse.cutTimeline[activeSceneIndex]?.onScreenCaption ||
                        form.releaseTitle}
                      &rdquo;
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {pulse.cutTimeline[activeSceneIndex]?.visualShot}
                    </p>
                  </div>

                  <div className="space-y-1.5 border-t border-slate-800/80 pt-3">
                    <p className="text-[10px] font-mono text-amber-300 truncate">
                      FX: {pulse.cutTimeline[activeSceneIndex]?.editingEffect}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      ♪ {form.artistName} — {form.releaseTitle}
                    </p>
                  </div>
                </motion.div>
              </div>

              <div className="lg:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800">
                    <p className="text-[10px] font-mono text-slate-500">
                      JANELA DO ÁUDIO
                    </p>
                    <p className="text-xs font-bold text-cyan-300 mt-1">
                      {pulse.recommendedAudioWindow}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800">
                    <p className="text-[10px] font-mono text-slate-500">
                      DURAÇÃO &amp; FORMATO
                    </p>
                    <p className="text-xs font-bold text-amber-300 mt-1">
                      {pulse.videoDurationSec}s · {pulse.aspectRatio}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800">
                    <p className="text-[10px] font-mono text-slate-500">
                      EXPORTAÇÃO
                    </p>
                    <p className="text-xs font-bold text-emerald-300 mt-1">
                      {pulse.exportSpecs}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1">
                  <p className="text-xs font-bold text-rose-300">
                    Estratégia do Gancho (0–3s)
                  </p>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {pulse.hookStrategy}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-100">
                      Timeline de Cortes (Clica numa cena para pré-visualizar)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          'pulse-edl',
                          pulse.cutTimeline
                            .map(
                              (c) =>
                                `[${c.timeRange}] PLANO: ${c.visualShot} | LEGENDA: "${c.onScreenCaption}" | FX: ${c.editingEffect}`
                            )
                            .join('\n')
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-300 cursor-pointer"
                    >
                      {copiedKey === 'pulse-edl' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copiar Roteiro de Corte
                    </button>
                  </div>

                  {pulse.cutTimeline.map((cut, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSceneIndex(idx)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        activeSceneIndex === idx
                          ? 'bg-cyan-500/12 border-cyan-500/40'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold text-cyan-300">
                          {cut.timeRange}
                        </span>
                        <span className="text-[10px] font-mono text-amber-300">
                          {cut.editingEffect}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-100 mt-1">
                        {cut.visualShot}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Legenda: &ldquo;{cut.onScreenCaption}&rdquo;
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AGENT 06: NEXUS (Social Dispatch + CFO Royalties P&L) */}
        {activeAgent === 'nexus' && nexus && statuses.nexus !== 'running' && (
          <div className="space-y-5">
            {/* P&L Financial Dashboard (Ganhos & Perdas) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-100 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                  Demonstrativo P&amp;L — Gestor de Royalties (Ganhos &amp; Perdas)
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('wallet')}
                  className="text-[11px] text-cyan-300 hover:underline cursor-pointer"
                >
                  Abrir Carteira EMK →
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800">
                  <p className="text-[10px] font-mono text-slate-500">
                    RECEITA TOTAL PROJETADA
                  </p>
                  <p className="text-lg font-bold font-mono text-emerald-300 mt-1">
                    ${nexus.pnlSummary.projectedTotalRevenueUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Direto ($1/ouvida): $
                    {nexus.pnlSummary.projectedDirectListenRevenueUsd.toFixed(0)} · DSP: $
                    {nexus.pnlSummary.projectedStreamingRoyaltyUsd.toFixed(0)}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800">
                  <p className="text-[10px] font-mono text-slate-500">
                    CUSTOS + SPLITS
                  </p>
                  <p className="text-lg font-bold font-mono text-rose-300 mt-1">
                    -$
                    {(
                      nexus.pnlSummary.campaignBudgetUsd +
                      nexus.pnlSummary.estimatedRoyaltySplitsOutflowUsd
                    ).toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Campanha: ${nexus.pnlSummary.campaignBudgetUsd.toFixed(0)} · Splits: $
                    {nexus.pnlSummary.estimatedRoyaltySplitsOutflowUsd.toFixed(0)}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/75 border border-emerald-500/35">
                  <p className="text-[10px] font-mono text-emerald-300">
                    LUCRO LÍQUIDO PROJETADO
                  </p>
                  <p
                    className={`text-lg font-bold font-mono mt-1 ${
                      nexus.pnlSummary.projectedNetProfitUsd >= 0
                        ? 'text-emerald-300'
                        : 'text-rose-400'
                    }`}
                  >
                    {nexus.pnlSummary.projectedNetProfitUsd >= 0 ? '+' : ''}$
                    {nexus.pnlSummary.projectedNetProfitUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    ROI Estimado: {nexus.pnlSummary.estimatedRoiPct.toFixed(1)}%
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/75 border border-cyan-500/30">
                  <p className="text-[10px] font-mono text-cyan-300">
                    BREAK-EVEN ($1 / OUVIDA)
                  </p>
                  <p className="text-lg font-bold font-mono text-slate-50 mt-1">
                    {Math.ceil(nexus.pnlSummary.breakEvenDirectListens)} ouvintes
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Meta exata para cobrir 100% do investimento
                  </p>
                </div>
              </div>

              {nexus.financialAlerts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-1">
                  <p className="text-[11px] font-bold text-amber-300">
                    Alertas Financeiros do CFO
                  </p>
                  {nexus.financialAlerts.map((alert, idx) => (
                    <p key={idx} className="text-xs text-slate-300">
                      • {alert}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* Social Dispatch Queue */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-100 flex items-center gap-2">
                  <Send className="w-4 h-4 text-cyan-400" />
                  Disparo Multi-Rede Pronto (Social Media)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('promo')}
                    className="px-2.5 py-1 text-[11px] font-medium text-cyan-200 bg-slate-900 border border-cyan-500/35 rounded-md hover:bg-cyan-500/15 cursor-pointer"
                  >
                    Abrir Redes &amp; Promo
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('gmail')}
                    className="px-2.5 py-1 text-[11px] font-medium text-amber-200 bg-slate-900 border border-amber-500/35 rounded-md hover:bg-amber-500/15 cursor-pointer"
                  >
                    Disparar via Gmail
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {nexus.socialDispatchPlan.map((post, idx) => {
                  const fullPost = `${post.caption}\n\n${post.cta}\n\n${post.hashtags.join(' ')}`;
                  const key = `post-${idx}`;
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-cyan-300">
                            {post.platform} · {post.format}
                          </span>
                          <span className="text-[10px] font-mono text-amber-300">
                            {post.dayOffset}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {post.caption}
                        </p>
                        <p className="text-[11px] text-emerald-300 font-medium">
                          CTA: {post.cta}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {post.hashtags.join(' ')}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-800/70 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void copyText(key, fullPost)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-cyan-300 cursor-pointer"
                        >
                          {copiedKey === key ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === key ? 'Copiado!' : 'Copiar Publicação'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
        <span className="flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-cyan-400" />
          As missões concluídas ficam guardadas localmente na tua sessão para consulta e exportação.
        </span>
        <span className="font-mono">EMK MUSIC PRO · 6-AGENT AUTONOMOUS ENGINE</span>
      </div>
    </div>
  );
}
