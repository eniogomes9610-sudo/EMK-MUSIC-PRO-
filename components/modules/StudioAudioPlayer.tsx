'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { InspectedAudio } from '@/lib/media-inspector';
import { formatBytes, formatDuration } from '@/lib/media-inspector';

interface StudioAudioPlayerProps {
  title: string;
  artistName?: string;
  audio: InspectedAudio;
  compact?: boolean;
}

export function StudioAudioPlayer({
  title,
  artistName,
  audio,
  compact = false,
}: StudioAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(audio.durationSec);
  const [muted, setMuted] = useState(false);

  const objectUrl = audio.objectUrl;

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
  }, [objectUrl]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    if (!el) return;
    const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    if (total <= 0) return;
    const target = Math.max(0, Math.min(total, ratio * total));
    el.currentTime = target;
    setCurrentTime(target);
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div
      className={`${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      } rounded-xl bg-zinc-950 border border-zinc-800 space-y-3`}
    >
      <audio
        ref={audioRef}
        src={objectUrl}
        muted={muted}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />

      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? `Pausar ${title}` : `Reproduzir ${title}`}
          className="w-10 h-10 rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
        >
          {playing ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-semibold text-zinc-100 truncate">
              {title}
              {artistName ? (
                <span className="font-normal text-zinc-400"> · {artistName}</span>
              ) : null}
            </p>
            <span className="text-xs font-mono text-zinc-400 tabular-nums shrink-0">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>

          <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5 tabular-nums">
            {audio.fileName} · {audio.audioFormat} · {(audio.sampleRateHz / 1000).toFixed(1)}kHz/{audio.bitDepth}b ·{' '}
            {audio.channels === 1 ? 'Mono' : 'Estéreo'} · {formatBytes(audio.fileSizeBytes)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? 'Ativar som' : 'Silenciar'}
          className="p-2 text-zinc-400 hover:text-zinc-100 transition-colors shrink-0 cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Interactive Seekable Waveform */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Posição de reprodução"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width > 0) {
            handleSeek((e.clientX - rect.left) / rect.width);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') handleSeek(Math.min(1, progress + 0.05));
          if (e.key === 'ArrowLeft') handleSeek(Math.max(0, progress - 0.05));
        }}
        className="h-11 flex items-end gap-[3px] px-1 py-1 rounded-lg bg-zinc-900/70 border border-zinc-800/70 cursor-pointer select-none"
      >
        {audio.waveformPeaks.map((peak, idx) => {
          const ratio = (idx + 0.5) / audio.waveformPeaks.length;
          const active = ratio <= progress;
          const heightPct = Math.max(14, Math.round(peak * 100));
          return (
            <div
              key={idx}
              style={{ height: `${heightPct}%` }}
              className={`flex-1 rounded-sm transition-colors ${
                active ? 'bg-amber-400' : 'bg-zinc-700 hover:bg-zinc-500'
              }`}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span
          className={`flex items-center gap-1.5 font-medium ${
            audio.dspCompliant ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          {audio.dspCompliant ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{audio.validationMessage}</span>
        </span>
        <span className="text-zinc-500 hidden sm:inline">
          Reprodução local ($0 armazenamento)
        </span>
      </div>
    </div>
  );
}
