'use client';

import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Megaphone,
  CalendarClock,
  Copy,
  Check,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Disc3,
  Save,
  Share2,
} from 'lucide-react';
import type { ProfileDoc } from '@/lib/emk-types';
import { COVER_THEMES } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import { printEpkPressKitPdf } from '@/lib/industry-exports';
import { SocialConnectSharePanel } from './SocialConnectSharePanel';

interface PromoPitchModuleProps {
  user: User;
  profile: ProfileDoc | null;
  data: WorkspaceSnapshot;
  onNavigate: (tab: string) => void;
}

interface PitchDraft {
  focusTrackId: string;
  moods: string[];
  instruments: string;
  targetCurators: string[];
  editorialStory: string;
  pressQuote: string;
  savedAt?: string;
}

const MOOD_OPTIONS = [
  'Energético',
  'Noturno',
  'Romântico',
  'Dançante',
  'Introspetivo',
  'Celebrativo',
  'Urbano',
  'Acústico',
] as const;

const CURATOR_PLATFORMS = [
  'Spotify Editorial',
  'Apple Music Curadoria',
  'Boomplay Africa',
  'Audiomack Trending',
  'YouTube Music',
  'TikTok Sons em Alta',
] as const;

function storageKeyForRelease(releaseId: string) {
  return `emk_pitch_draft_v1_${releaseId}`;
}

function loadPitchDraft(releaseId: string, defaultTrackId: string): PitchDraft {
  const empty: PitchDraft = {
    focusTrackId: defaultTrackId,
    moods: ['Energético', 'Dançante'],
    instruments: 'Percussão afro, sintetizadores quentes, baixo sub',
    targetCurators: ['Spotify Editorial', 'Boomplay Africa', 'Apple Music Curadoria'],
    editorialStory: '',
    pressQuote: '',
  };
  if (typeof window === 'undefined' || !releaseId) return empty;
  try {
    const raw = window.localStorage.getItem(storageKeyForRelease(releaseId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PitchDraft>;
    return {
      ...empty,
      ...parsed,
      focusTrackId: parsed.focusTrackId || defaultTrackId,
      moods: Array.isArray(parsed.moods) ? parsed.moods : empty.moods,
      targetCurators: Array.isArray(parsed.targetCurators)
        ? parsed.targetCurators
        : empty.targetCurators,
    };
  } catch {
    return empty;
  }
}

export function PromoPitchModule({
  user,
  profile,
  data,
  onNavigate,
}: PromoPitchModuleProps) {
  const [activeSection, setActiveSection] = useState<'social' | 'pitch'>('social');
  const [selectedReleaseId, setSelectedReleaseId] = useState<string>(
    data.releases[0]?.id || ''
  );
  const [copiedPitch, setCopiedPitch] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedRelease = useMemo(
    () =>
      data.releases.find((r) => r.id === selectedReleaseId) ||
      data.releases[0] ||
      null,
    [data.releases, selectedReleaseId]
  );

  const releaseTracks = useMemo(
    () =>
      selectedRelease
        ? data.tracks
            .filter((t) => t.releaseId === selectedRelease.id)
            .sort((a, b) => a.trackNumber - b.trackNumber)
        : [],
    [data.tracks, selectedRelease]
  );

  const releaseContributors = useMemo(
    () =>
      selectedRelease
        ? data.contributors.filter((c) => c.releaseId === selectedRelease.id)
        : [],
    [data.contributors, selectedRelease]
  );

  const releaseDeliveries = useMemo(
    () =>
      selectedRelease
        ? data.deliveries.filter((d) => d.releaseId === selectedRelease.id)
        : [],
    [data.deliveries, selectedRelease]
  );

  const [draft, setDraft] = useState<PitchDraft>(() =>
    loadPitchDraft(
      data.releases[0]?.id || '',
      data.tracks.find((t) => t.releaseId === data.releases[0]?.id)?.id || ''
    )
  );

  const handleSelectRelease = (nextId: string) => {
    setSelectedReleaseId(nextId);
    setFeedback(null);
    const firstTrack = data.tracks
      .filter((t) => t.releaseId === nextId)
      .sort((a, b) => a.trackNumber - b.trackNumber)[0];
    setDraft(loadPitchDraft(nextId, firstTrack?.id || ''));
  };

  const daysUntilRelease = useMemo(() => {
    if (!selectedRelease?.releaseDate) return null;
    const target = new Date(`${selectedRelease.releaseDate}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }, [selectedRelease]);

  const focusTrack =
    releaseTracks.find((t) => t.id === draft.focusTrackId) ||
    releaseTracks[0] ||
    null;

  const toggleMood = (mood: string) => {
    setDraft((prev) => ({
      ...prev,
      moods: prev.moods.includes(mood)
        ? prev.moods.filter((m) => m !== mood)
        : prev.moods.length < 4
          ? [...prev.moods, mood]
          : prev.moods,
    }));
  };

  const toggleCurator = (platform: string) => {
    setDraft((prev) => ({
      ...prev,
      targetCurators: prev.targetCurators.includes(platform)
        ? prev.targetCurators.filter((c) => c !== platform)
        : [...prev.targetCurators, platform],
    }));
  };

  const handleSaveDraft = () => {
    if (!selectedRelease) return;
    const nextDraft: PitchDraft = {
      ...draft,
      savedAt: new Date().toLocaleString('pt-PT'),
    };
    try {
      window.localStorage.setItem(
        storageKeyForRelease(selectedRelease.id),
        JSON.stringify(nextDraft)
      );
      setDraft(nextDraft);
      setFeedback(`Rascunho de pitch editorial guardado para "${selectedRelease.title}".`);
    } catch {
      setFeedback('Não foi possível guardar localmente neste navegador.');
    }
  };

  const formattedPitchText = useMemo(() => {
    if (!selectedRelease) return '';
    return [
      `PITCH EDITORIAL — EMK MUSIC PRO`,
      `Artista: ${selectedRelease.artistName}`,
      `Lançamento: ${selectedRelease.title} (${selectedRelease.releaseType.toUpperCase()})`,
      focusTrack ? `Faixa Foco: ${focusTrack.title} · ISRC ${focusTrack.isrc}` : null,
      `UPC: ${selectedRelease.upc} · Data: ${selectedRelease.releaseDate}`,
      `Género / Idioma: ${selectedRelease.genre} · ${selectedRelease.language}`,
      `Moods: ${draft.moods.join(', ') || 'A definir'}`,
      `Instrumentação: ${draft.instruments || 'Produção contemporânea'}`,
      `Curadorias Alvo: ${draft.targetCurators.join(', ') || 'Spotify, Apple Music, Boomplay'}`,
      ``,
      `HISTÓRIA & ÂNGULO EDITORIAL:`,
      draft.editorialStory.trim() ||
        `Obra original de ${selectedRelease.artistName} preparada para rotação editorial em playlists lusófonas e globais.`,
      draft.pressQuote.trim() ? `\nDESTAQUE DE IMPRENSA: "${draft.pressQuote.trim()}"` : null,
      ``,
      `Contacto: ${user.email || 'emkbusiness039@gmail.com'}`,
    ]
      .filter(Boolean)
      .join('\n');
  }, [selectedRelease, focusTrack, draft, user.email]);

  const handleCopyPitch = async () => {
    if (!formattedPitchText) return;
    try {
      await navigator.clipboard.writeText(formattedPitchText);
      setCopiedPitch(true);
      setTimeout(() => setCopiedPitch(false), 1800);
    } catch {
      setFeedback('Não foi possível copiar automaticamente. Seleciona o texto na pré-visualização.');
    }
  };

  const handlePrintEpk = () => {
    if (!selectedRelease) return;
    printEpkPressKitPdf({
      release: selectedRelease,
      tracks: releaseTracks,
      contributors: releaseContributors,
      artistBio:
        profile?.bio ||
        `${selectedRelease.artistName} — artista com catálogo distribuído mundialmente através da EMK MUSIC PRO.`,
      contactEmail: user.email || 'emkbusiness039@gmail.com',
      moods: draft.moods,
      instruments: draft.instruments,
      targetCurators: draft.targetCurators,
      editorialStory: draft.editorialStory,
      pressQuote: draft.pressQuote,
    });
  };

  const checklist = useMemo(() => {
    if (!selectedRelease) return [];
    const hasLossless = releaseTracks.some(
      (t) => t.audioFormat === 'WAV' || t.audioFormat === 'FLAC'
    );
    return [
      {
        label: 'Janela ideal de Pitch (≥ 14 dias antes do lançamento)',
        ok: daysUntilRelease !== null && daysUntilRelease >= 14,
        hint:
          daysUntilRelease === null
            ? 'Define uma data'
            : daysUntilRelease >= 14
              ? `Faltam ${daysUntilRelease} dias`
              : daysUntilRelease >= 0
                ? `Apenas ${daysUntilRelease} dia(s) — envio urgente`
                : 'Já lançado (foco em playlists independentes)',
      },
      {
        label: 'Master Lossless & códigos UPC/ISRC prontos',
        ok: hasLossless && releaseTracks.length > 0,
        hint: hasLossless ? 'Pronto para ingestão' : 'Falta WAV/FLAC no Estúdio',
      },
      {
        label: 'Entrega submetida no Motor de Distribuição',
        ok: releaseDeliveries.length > 0,
        hint:
          releaseDeliveries.length > 0
            ? `${releaseDeliveries.length} loja(s) na fila`
            : 'Enviar no Motor de Distribuição',
      },
      {
        label: 'Narrativa editorial preenchida (≥ 80 caracteres)',
        ok: draft.editorialStory.trim().length >= 80,
        hint: `${draft.editorialStory.trim().length} caracteres`,
      },
    ];
  }, [selectedRelease, releaseTracks, releaseDeliveries.length, daysUntilRelease, draft.editorialStory]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">
            Redes Sociais, Pitch & Press Kit
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Liga o teu Instagram e Facebook para espalhar o link da EMK MUSIC PRO, prepara o pitch editorial e gera o teu EPK em PDF.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 rounded-lg p-1 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveSection('social')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'social'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Share2 className="w-3.5 h-3.5" />
            Instagram & Facebook
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('pitch')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'pitch'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            Pitch Editorial & EPK
          </button>
        </div>
      </div>

      {activeSection === 'social' ? (
        <SocialConnectSharePanel
          releases={data.releases}
          artistDisplayName={profile?.displayName || user.displayName || undefined}
        />
      ) : (
        <div className="space-y-6">
          {selectedRelease && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyPitch}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedPitch ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Pitch Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-amber-400" />
                    Copiar Pitch
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handlePrintEpk}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Gerar EPK / Press Kit PDF
              </button>
            </div>
          )}

          {feedback && (
            <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {data.releases.length === 0 ? (
        <div className="p-10 rounded-xl bg-zinc-900/80 border border-zinc-800 text-center space-y-3">
          <Megaphone className="w-6 h-6 text-amber-400 mx-auto" />
          <p className="text-sm font-semibold text-zinc-100">
            Cria primeiro um lançamento no Estúdio
          </p>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Assim que tiveres um Single, EP ou Álbum no catálogo, poderás montar o pitch de playlists, controlar a contagem regressiva de 14 dias e exportar o teu EPK oficial em PDF.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 cursor-pointer"
          >
            Abrir Estúdio de Artista
          </button>
        </div>
      ) : (
        selectedRelease && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Pitch Form */}
            <div className="lg:col-span-7 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-zinc-800">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">Lançamento</label>
                  <select
                    value={selectedRelease.id}
                    onChange={(e) => handleSelectRelease(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} — {r.artistName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">Faixa Foco para Playlists</label>
                  <select
                    value={focusTrack?.id || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, focusTrackId: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {releaseTracks.length === 0 ? (
                      <option value="">Sem faixas registadas</option>
                    ) : (
                      releaseTracks.map((t) => (
                        <option key={t.id} value={t.id}>
                          #{String(t.trackNumber).padStart(2, '0')} · {t.title} ({t.isrc})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {/* Moods Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium">
                    Atmosfera / Moods (até 4)
                  </span>
                  <span className="font-mono text-zinc-500 tabular-nums">
                    {draft.moods.length} / 4
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {MOOD_OPTIONS.map((mood) => {
                    const active = draft.moods.includes(mood);
                    return (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => toggleMood(mood)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        {mood}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Target Curators */}
              <div className="space-y-2">
                <span className="text-xs text-zinc-300 font-medium block">
                  Equipas Editoriais Alvo
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CURATOR_PLATFORMS.map((platform) => {
                    const active = draft.targetCurators.includes(platform);
                    return (
                      <button
                        key={platform}
                        type="button"
                        onClick={() => toggleCurator(platform)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        {platform}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instruments & Press Quote */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">
                    Instrumentação & Referências Sonoras
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={draft.instruments}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, instruments: e.target.value }))
                    }
                    placeholder="Ex: Guitarra semba, 808, vocais em português e kimbundu"
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">
                    Frase de Destaque para Imprensa (EPK)
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    value={draft.pressQuote}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, pressQuote: e.target.value }))
                    }
                    placeholder="Ex: Uma fusão contemporânea entre Luanda e a pista global."
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
                  />
                </div>
              </div>

              {/* Editorial Story */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="text-zinc-400">
                    História da Obra & Pitch para Curadores (máx. 500 caracteres Spotify)
                  </label>
                  <span
                    className={`font-mono tabular-nums ${
                      draft.editorialStory.length > 500
                        ? 'text-rose-400'
                        : 'text-zinc-500'
                    }`}
                  >
                    {draft.editorialStory.length} / 500
                  </span>
                </div>
                <textarea
                  rows={4}
                  maxLength={650}
                  value={draft.editorialStory}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      editorialStory: e.target.value,
                    }))
                  }
                  placeholder="Conta a inspiração da música, onde foi gravada, produtores envolvidos, plano de divulgação (videoclipe, rádio, TikTok, concertos) e porque encaixa nas playlists..."
                  className="w-full px-3.5 py-2.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 leading-relaxed focus:outline-none focus:border-amber-500/70"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800">
                <span className="text-[11px] text-zinc-500">
                  {draft.savedAt
                    ? `Última gravação local: ${draft.savedAt}`
                    : 'Guarda o rascunho para manter o pitch associado a este lançamento.'}
                </span>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar Pitch
                </button>
              </div>
            </div>

            {/* Right 5 cols: Countdown, Checklist & Copyable Pitch Preview */}
            <div className="lg:col-span-5 space-y-5">
              {/* Release Countdown Card */}
              <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-14 h-14 rounded-lg bg-gradient-to-br ${
                      (
                        COVER_THEMES[selectedRelease.coverTheme] ||
                        COVER_THEMES.obsidian_gold
                      ).gradient
                    } border border-zinc-700 flex items-center justify-center shrink-0`}
                  >
                    <Disc3
                      className={`w-6 h-6 ${
                        (
                          COVER_THEMES[selectedRelease.coverTheme] ||
                          COVER_THEMES.obsidian_gold
                        ).accent
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-zinc-100 truncate">
                      {selectedRelease.title}
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {selectedRelease.artistName} · {selectedRelease.genre}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-xs font-mono tabular-nums">
                      <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-zinc-300">
                        {selectedRelease.releaseDate}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span
                        className={
                          daysUntilRelease !== null && daysUntilRelease >= 14
                            ? 'text-emerald-400 font-semibold'
                            : 'text-amber-400 font-semibold'
                        }
                      >
                        {daysUntilRelease === null
                          ? 'Sem data'
                          : daysUntilRelease > 0
                            ? `D-${daysUntilRelease} dias`
                            : daysUntilRelease === 0
                              ? 'Dia de lançamento'
                              : `Lançado há ${Math.abs(daysUntilRelease)}d`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-zinc-800">
                  <p className="text-xs font-semibold text-zinc-200">
                    Checklist de Prontidão Editorial
                  </p>
                  {checklist.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-start justify-between gap-3 text-xs"
                    >
                      <span className="flex items-start gap-2 text-zinc-300">
                        {item.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        )}
                        <span>{item.label}</span>
                      </span>
                      <span className="text-[11px] font-mono text-zinc-500 text-right shrink-0">
                        {item.hint}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Copyable Formatted Pitch Preview */}
              <div className="p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-200">
                    Resumo Pronto para Curadores
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyPitch}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    {copiedPitch ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copiar texto
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] leading-relaxed text-zinc-300 font-mono whitespace-pre-wrap max-h-64 overflow-y-auto">
                  {formattedPitchText}
                </pre>
              </div>
            </div>
          </div>
        )
      )}
        </div>
      )}
    </div>
  );
}
