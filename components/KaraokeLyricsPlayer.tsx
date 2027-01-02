'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic2,
  Play,
  Pause,
  RotateCcw,
  FileText,
  Upload,
  Download,
  Maximize2,
  Minimize2,
  Lock,
  Check,
  X,
} from 'lucide-react';
import { FREE_PREVIEW_SECONDS } from '@/lib/listen-pass';

export interface TimedLyricLine {
  id: string;
  timeSec: number;
  endSec: number;
  text: string;
  section?: string;
}

interface KaraokeLyricsPlayerProps {
  releaseId: string;
  title: string;
  artistName: string;
  genre: string;
  language: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playMode: 'preview' | 'full' | null;
  unlockedFull: boolean;
  isAdmin: boolean;
  audioElement: HTMLAudioElement | null;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onRequestUnlockFull: () => void;
}

function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function parseLrcLyrics(
  rawText: string,
  totalDuration: number
): TimedLyricLine[] {
  const safeDuration = Math.max(18, totalDuration || 45);
  const rawLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const lrcPattern = /^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/;
  const timed: Array<{ timeSec: number; text: string; section?: string }> = [];
  let hasAnyTimestamp = false;
  let pendingSection: string | undefined;

  for (const line of rawLines) {
    // Metadata tags like [ti:...], [ar:...], [al:...]
    if (/^\[(ti|ar|al|by|offset):/i.test(line)) continue;

    const sectionMatch = line.match(/^\[(Intro|Verso\s*\d*|Refrão|Ponte|Outro|Chorus|Verse\s*\d*|Bridge)\]$/i);
    if (sectionMatch) {
      pendingSection = sectionMatch[1];
      continue;
    }

    const match = line.match(lrcPattern);
    if (match) {
      hasAnyTimestamp = true;
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] || '0';
      const frac =
        fracRaw.length === 3
          ? Number(fracRaw) / 1000
          : Number(fracRaw) / 100;
      const text = match[4].trim();
      if (!text) continue;
      timed.push({
        timeSec: Number((mins * 60 + secs + frac).toFixed(2)),
        text,
        section: pendingSection,
      });
      pendingSection = undefined;
    }
  }

  if (hasAnyTimestamp && timed.length > 0) {
    timed.sort((a, b) => a.timeSec - b.timeSec);
    return timed.map((item, idx) => {
      const nextTime =
        idx < timed.length - 1
          ? timed[idx + 1].timeSec
          : Math.max(item.timeSec + 3.5, safeDuration);
      return {
        id: `lrc-${idx}-${item.timeSec}`,
        timeSec: item.timeSec,
        endSec: Math.max(item.timeSec + 0.8, nextTime),
        text: item.text,
        section: item.section,
      };
    });
  }

  // Plain text fallback: distribute evenly across track duration
  const plainLines = rawLines.filter((l) => !/^\[.*\]$/.test(l));
  if (plainLines.length === 0) return [];
  const step = Math.max(2.2, (safeDuration - 1.5) / plainLines.length);
  return plainLines.map((text, idx) => {
    const start = Number((idx * step + 0.5).toFixed(2));
    const end = Number(Math.min(safeDuration, start + step).toFixed(2));
    return {
      id: `plain-${idx}`,
      timeSec: start,
      endSec: Math.max(start + 1.2, end),
      text,
    };
  });
}

function buildDefaultReleaseLrc(
  title: string,
  artistName: string,
  genre: string,
  totalDuration: number
): string {
  const safeDuration = Math.max(30, Math.round(totalDuration || 45));

  // Ensure the first 5 lines land cleanly within the 15s free preview window
  // so listeners immediately see real-time karaoke synchronization during preview!
  const previewLines: Array<{ t: number; section?: string; text: string }> = [
    {
      t: 0.4,
      section: 'Intro',
      text: `${artistName} — ${title}`,
    },
    {
      t: 3.0,
      text: `Sobe o volume, sente o pulso de ${genre} a entrar no ar`,
    },
    {
      t: 6.2,
      section: 'Verso 1',
      text: `Cada batida traz a história que ninguém conseguiu calar`,
    },
    {
      t: 9.6,
      text: `De Luanda para o mundo inteiro, a frequência começa a ecoar`,
    },
    {
      t: 12.6,
      section: 'Refrão',
      text: `${title} toca forte, deixa a melodia levar`,
    },
  ];

  const remainingTexts: Array<{ section?: string; text: string }> = [
    { text: `Luzes acesas no estúdio, o ritmo nunca vai parar` },
    { text: `Na voz de ${artistName}, cada verso ganha outro lugar` },
    { section: 'Verso 2', text: `Passo firme na estrada, sonhos prontos para brilhar` },
    { text: `Da primeira nota até ao coro, sente o grave a vibrar` },
    { text: `Sem fronteiras nem limites, a nossa música a viajar` },
    { section: 'Ponte', text: `Fecha os olhos por um segundo, ouve o tempo abrandar` },
    { text: `Quando o refrão regressa, toda a sala vai cantar` },
    { section: 'Refrão Final', text: `${title} — ${artistName}, ecoa sem parar` },
    { section: 'Outro', text: `EMK MUSIC PRO · Edição oficial de ${artistName}` },
  ];

  const postPreviewStart = Math.min(FREE_PREVIEW_SECONDS + 0.6, safeDuration - 6);
  const availableTail = Math.max(12, safeDuration - postPreviewStart - 1.5);
  const tailStep = availableTail / remainingTexts.length;

  const lines: string[] = [
    `[ti:${title}]`,
    `[ar:${artistName}]`,
  ];

  for (const row of previewLines) {
    if (row.section) lines.push(`[${row.section}]`);
    lines.push(`[${formatLrcTimestamp(row.t)}] ${row.text}`);
  }

  remainingTexts.forEach((row, idx) => {
    const ts = postPreviewStart + idx * tailStep;
    if (row.section) lines.push(`[${row.section}]`);
    lines.push(`[${formatLrcTimestamp(ts)}] ${row.text}`);
  });

  return lines.join('\n');
}

function serializeToLrc(
  lines: TimedLyricLine[],
  title: string,
  artistName: string
): string {
  const out = [`[ti:${title}]`, `[ar:${artistName}]`];
  for (const line of lines) {
    if (line.section) out.push(`[${line.section}]`);
    out.push(`[${formatLrcTimestamp(line.timeSec)}] ${line.text}`);
  }
  return out.join('\n');
}

export function KaraokeLyricsPlayer({
  releaseId,
  title,
  artistName,
  genre,
  language,
  currentTime,
  duration,
  isPlaying,
  playMode,
  unlockedFull,
  isAdmin,
  audioElement,
  onSeek,
  onTogglePlay,
  onRequestUnlockFull,
}: KaraokeLyricsPlayerProps) {
  const storageKey = `emk_karaoke_lrc_${releaseId}`;
  const effectiveDuration = duration > 0 ? duration : 45;

  const defaultLrc = useMemo(
    () => buildDefaultReleaseLrc(title, artistName, genre, effectiveDuration),
    [title, artistName, genre, effectiveDuration]
  );

  const [customLrc, setCustomLrc] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftLrc, setDraftLrc] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedStage, setExpandedStage] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [seekNotice, setSeekNotice] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  // High-frequency smooth clock synced to HTMLAudioElement via requestAnimationFrame while playing
  const [rafTime, setRafTime] = useState(currentTime);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isPlaying || !audioElement) return;
    let rafId = 0;
    const tick = () => {
      setRafTime(audioElement.currentTime);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, audioElement]);

  const smoothTime = isPlaying && audioElement ? rafTime : currentTime;

  const activeLrcSource = customLrc ?? defaultLrc;
  const lyrics = useMemo(
    () => parseLrcLyrics(activeLrcSource, effectiveDuration),
    [activeLrcSource, effectiveDuration]
  );

  // Active line index matching smooth playback time
  const activeIndex = useMemo(() => {
    if (lyrics.length === 0) return -1;
    let found = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (smoothTime >= lyrics[i].timeSec - 0.08) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [lyrics, smoothTime]);

  // Smoothly scroll ONLY the inner lyrics stage container (never jumps the page)
  useEffect(() => {
    if (!autoScroll || activeIndex < 0) return;
    const activeLine = lyrics[activeIndex];
    if (!activeLine) return;
    const el = lineRefs.current[activeLine.id];
    const container = scrollContainerRef.current;
    if (!el || !container) return;

    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex, autoScroll, lyrics]);

  const handleLineClick = (line: TimedLyricLine) => {
    const isRestrictedPreview =
      !isAdmin && !unlockedFull && line.timeSec >= FREE_PREVIEW_SECONDS;

    if (isRestrictedPreview) {
      setSeekNotice(
        `Esta estrofe começa aos ${formatShortTime(line.timeSec)} (após a amostra grátis de ${FREE_PREVIEW_SECONDS}s). Desbloqueia a audição completa para saltar diretamente para este verso.`
      );
      return;
    }

    setSeekNotice(null);
    onSeek(line.timeSec);
  };

  const handleOpenEditor = () => {
    setDraftLrc(activeLrcSource);
    setEditorOpen(true);
  };

  const handleSaveCustomLrc = () => {
    const trimmed = draftLrc.trim();
    if (!trimmed) {
      handleResetDefault();
      return;
    }
    setCustomLrc(trimmed);
    try {
      window.localStorage.setItem(storageKey, trimmed);
    } catch {
      // Storage unavailable
    }
    setEditorOpen(false);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2200);
  };

  const handleResetDefault = () => {
    setCustomLrc(null);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Storage unavailable
    }
    setDraftLrc(defaultLrc);
    setEditorOpen(false);
  };

  const handleUploadLrcFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      if (content.trim()) {
        setDraftLrc(content.trim());
      }
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadLrc = () => {
    const content = serializeToLrc(lyrics, title, artistName);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || releaseId}.lrc`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const activeLineObj = activeIndex >= 0 ? lyrics[activeIndex] : null;
  const activeLineProgressPct = useMemo(() => {
    if (!activeLineObj) return 0;
    const span = Math.max(0.6, activeLineObj.endSec - activeLineObj.timeSec);
    const pct = ((smoothTime - activeLineObj.timeSec) / span) * 100;
    return Math.max(0, Math.min(100, pct));
  }, [activeLineObj, smoothTime]);

  return (
    <section
      aria-label="Letras sincronizadas em modo karaoke"
      className="emk-glass rounded-2xl border border-slate-800/90 overflow-hidden"
    >
      {/* Top Toolbar */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Mic2 className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-100">
              Letras Sincronizadas Karaoke
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
            <span>{lyrics.length} versos</span>
            <span aria-hidden="true">·</span>
            <span>{language}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-cyan-300">
              {formatShortTime(smoothTime)} / {formatShortTime(effectiveDuration)}
            </span>
            {customLrc && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300">LRC personalizado</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pausar
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                {playMode ? 'Retomar' : 'Cantar com Amostra'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAutoScroll((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoScroll
                ? 'border-slate-700 bg-slate-900 text-slate-100'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            {autoScroll ? 'Auto-scroll ativo' : 'Seguir verso atual'}
          </button>

          <button
            type="button"
            onClick={() => setLargeText((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-mono border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Alternar tamanho da letra"
          >
            {largeText ? 'A-' : 'A+'}
          </button>

          <button
            type="button"
            onClick={handleOpenEditor}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-800 bg-slate-950 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Importar LRC
          </button>

          <button
            type="button"
            onClick={handleDownloadLrc}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Descarregar ficheiro .LRC sincronizado"
          >
            <Download className="w-3.5 h-3.5" />
            .LRC
          </button>

          <button
            type="button"
            onClick={() => setExpandedStage((prev) => !prev)}
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-100 transition-colors shrink-0 cursor-pointer"
            aria-label={expandedStage ? 'Reduzir palco de letras' : 'Expandir palco de letras'}
          >
            {expandedStage ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Inline Notifications */}
      {savedToast && (
        <div className="px-5 py-2.5 bg-emerald-950/40 border-b border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Letra LRC sincronizada guardada com sucesso para este lançamento.</span>
        </div>
      )}

      {seekNotice && (
        <div className="px-5 py-3 bg-amber-950/35 border-b border-amber-500/30 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{seekNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setSeekNotice(null);
              onRequestUnlockFull();
            }}
            className="px-3 py-1 rounded-md text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Desbloquear Faixa Completa
          </button>
        </div>
      )}

      {/* Optional LRC Importer / Editor Drawer */}
      {editorOpen && (
        <div className="p-5 bg-slate-950/90 border-b border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-100">
                Editor & Importador de Letras Sincronizadas (.LRC)
              </h3>
              <p className="text-[11px] text-slate-400">
                Cola timestamps no formato <span className="font-mono text-cyan-300">[00:12.50] Texto do verso</span> ou cola letra simples para sincronização automática.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".lrc,.txt,text/plain"
                onChange={(e) => void handleUploadLrcFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-500/40 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Carregar .LRC
              </button>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label="Fechar editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <textarea
            value={draftLrc}
            onChange={(e) => setDraftLrc(e.target.value)}
            rows={7}
            spellCheck={false}
            className="w-full rounded-xl bg-slate-900 border border-slate-800 p-3 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500/50 leading-relaxed"
            placeholder="[00:00.50] Primeiro verso..."
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar letra padrão
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-slate-300 bg-slate-900 border border-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveCustomLrc}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold emk-cta-primary cursor-pointer"
              >
                Aplicar Sincronização
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Synchronized Karaoke Lyrics Stage */}
      <div className="relative bg-gradient-to-b from-slate-950/90 via-[#060c1d] to-slate-950/90">
        {/* Active Line Live Karaoke Bar */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-slate-800/60 flex items-center justify-between gap-3 text-[11px] text-slate-400">
          <span className="truncate">
            {activeLineObj
              ? `A cantar: ${activeLineObj.section ? `${activeLineObj.section} · ` : ''}${activeLineObj.text}`
              : 'Clica num verso ou inicia a reprodução para ativar o acompanhamento em tempo real.'}
          </span>
          <span className="font-mono tabular-nums text-cyan-300 shrink-0">
            {activeIndex >= 0
              ? `${activeIndex + 1}/${lyrics.length}`
              : `0/${lyrics.length}`}
          </span>
        </div>

        {/* Scrollable Synced Lyrics List */}
        <div
          ref={scrollContainerRef}
          onWheel={() => {
            if (isPlaying && autoScroll) setAutoScroll(false);
          }}
          className={`relative overflow-y-auto px-5 sm:px-8 py-6 space-y-2 scroll-smooth ${
            expandedStage ? 'max-h-[520px]' : 'max-h-[320px]'
          }`}
        >
          {lyrics.map((line, idx) => {
            const isActive = idx === activeIndex;
            const isPast = activeIndex >= 0 && idx < activeIndex;
            const isPreviewLocked =
              !isAdmin && !unlockedFull && line.timeSec >= FREE_PREVIEW_SECONDS;

            const fillPct = isActive
              ? activeLineProgressPct
              : isPast
                ? 100
                : 0;

            return (
              <div key={line.id} className="space-y-1">
                {line.section && (
                  <p className="pt-2 pb-0.5 text-[11px] font-mono text-slate-500">
                    {line.section}
                  </p>
                )}

                <button
                  ref={(node) => {
                    lineRefs.current[line.id] = node;
                  }}
                  type="button"
                  onClick={() => handleLineClick(line)}
                  className={`group w-full text-left rounded-xl px-3.5 py-2.5 transition-all duration-200 flex items-baseline gap-3.5 cursor-pointer ${
                    isActive
                      ? 'bg-cyan-500/10 border border-cyan-500/30'
                      : 'border border-transparent hover:bg-slate-900/70 hover:border-slate-800/80'
                  }`}
                >
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 transition-colors ${
                      isActive
                        ? 'text-cyan-300 font-semibold'
                        : isPast
                          ? 'text-slate-600'
                          : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  >
                    {formatShortTime(line.timeSec)}
                  </span>

                  <span className="flex-1 min-w-0">
                    <span
                      className={`block leading-snug tracking-tight transition-all duration-200 ${
                        isActive
                          ? largeText
                            ? 'text-xl sm:text-2xl font-bold'
                            : 'text-base sm:text-xl font-bold'
                          : largeText
                            ? 'text-base sm:text-lg font-medium'
                            : 'text-sm sm:text-base font-medium'
                      }`}
                      style={
                        isActive
                          ? {
                              backgroundImage: `linear-gradient(90deg, #67e8f9 0%, #fde68a ${Math.max(
                                0,
                                fillPct - 4
                              )}%, #ffffff ${fillPct}%, rgba(148, 163, 184, 0.42) ${Math.min(
                                100,
                                fillPct + 6
                              )}%, rgba(148, 163, 184, 0.42) 100%)`,
                              WebkitBackgroundClip: 'text',
                              backgroundClip: 'text',
                              color: 'transparent',
                            }
                          : undefined
                      }
                    >
                      <span
                        className={
                          isActive
                            ? undefined
                            : isPast
                              ? 'text-slate-500'
                              : isPreviewLocked
                                ? 'text-slate-500/75 group-hover:text-slate-300'
                                : 'text-slate-300 group-hover:text-slate-100'
                        }
                      >
                        {line.text}
                      </span>
                    </span>

                    {isActive && (
                      <span className="mt-2 block h-0.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <span
                          className="block h-full bg-gradient-to-r from-cyan-400 to-amber-300 transition-[width] duration-75"
                          style={{ width: `${fillPct}%` }}
                        />
                      </span>
                    )}
                  </span>

                  {isPreviewLocked && (
                    <Lock
                      className="w-3.5 h-3.5 text-slate-600 shrink-0 self-center"
                      aria-label="Disponível na faixa completa"
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
