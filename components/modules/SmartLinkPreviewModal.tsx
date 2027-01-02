'use client';

import React, { useMemo, useState } from 'react';
import {
  X,
  Disc3,
  Copy,
  Check,
  ExternalLink,
  Bell,
  Music2,
  Calendar,
  Share2,
  Facebook,
  Instagram,
} from 'lucide-react';
import type { DeliveryDoc, ReleaseDoc, TrackDoc } from '@/lib/emk-types';
import { COVER_THEMES, GLOBAL_DSPS } from '@/lib/emk-types';
import type { InspectedAudio, InspectedCover } from '@/lib/media-inspector';
import { formatDuration } from '@/lib/media-inspector';
import { buildReleaseShareLinks } from '@/lib/social-share';
import { StudioAudioPlayer } from './StudioAudioPlayer';

interface SmartLinkPreviewModalProps {
  release: ReleaseDoc;
  tracks: TrackDoc[];
  deliveries: DeliveryDoc[];
  localCover?: InspectedCover | null;
  previewAudio?: { title: string; audio: InspectedAudio } | null;
  onClose: () => void;
}

export function SmartLinkPreviewModal({
  release,
  tracks,
  deliveries,
  localCover,
  previewAudio,
  onClose,
}: SmartLinkPreviewModalProps) {
  const [copied, setCopied] = useState(false);
  const [fanEmail, setFanEmail] = useState('');
  const [fanPlatform, setFanPlatform] = useState('Spotify');
  const [preSaved, setPreSaved] = useState(false);

  const theme = COVER_THEMES[release.coverTheme] || COVER_THEMES.obsidian_gold;

  const slug = useMemo(() => {
    const base = `${release.artistName}-${release.title}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    return base || release.id;
  }, [release.artistName, release.title, release.id]);

  const [copiedIg, setCopiedIg] = useState(false);

  const shareUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://emk-music-pro.app';
    return `${origin}/?release=${encodeURIComponent(slug)}&utm_source=smartlink`;
  }, [slug]);

  const shareLinks = useMemo(
    () =>
      buildReleaseShareLinks({
        title: release.title,
        artistName: release.artistName,
        genre: release.genre,
        releaseType: release.releaseType,
        labelName: release.labelName,
        shareUrl,
      }),
    [release.title, release.artistName, release.genre, release.releaseType, release.labelName, shareUrl]
  );

  const isFutureRelease = useMemo(() => {
    if (!release.releaseDate) return false;
    const today = new Date().toISOString().slice(0, 10);
    return release.releaseDate > today;
  }, [release.releaseDate]);

  const storeEntries = useMemo(() => {
    if (deliveries.length > 0) {
      return deliveries.map((d) => ({
        dsp: d.dsp,
        status: d.status === 'takedown_sent' ? 'Indisponível' : isFutureRelease ? 'Pre-Save' : 'Ouvir Agora',
        active: d.status !== 'takedown_sent',
      }));
    }
    return GLOBAL_DSPS.slice(0, 5).map((dsp) => ({
      dsp,
      status: isFutureRelease ? 'Pre-Save' : 'Preparado',
      active: true,
    }));
  }, [deliveries, isFutureRelease]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePreSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fanEmail.trim()) return;
    setPreSaved(true);
    setFanEmail('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pre-Save e Smart-Link de ${release.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden my-6">
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between gap-4 bg-zinc-900/70">
          <div className="flex items-center gap-2 min-w-0">
            <Share2 className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-semibold text-zinc-100 truncate">
              Página Pública Pre-Save & Smart-Link
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pré-visualização"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Shareable Link Bar */}
        <div className="px-6 py-3 bg-zinc-900/40 border-b border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-500">URL do Smart-Link EMK</p>
            <p className="text-xs font-mono text-amber-400 truncate">
              {shareUrl}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-amber-400" />
                  Copiar Link
                </>
              )}
            </button>
            <a
              href={shareLinks.telegram}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-900 border border-zinc-700 text-zinc-100 rounded-lg hover:border-sky-400/70 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 text-sky-400 fill-current shrink-0"
                aria-hidden="true"
              >
                <path d="M21.9 3.6a1.1 1.1 0 0 0-1.15-.17L2.6 10.64a1.05 1.05 0 0 0 .06 1.97l4.47 1.48 1.72 5.45a1 1 0 0 0 1.66.41l2.58-2.54 4.55 3.35a1.1 1.1 0 0 0 1.73-.66l2.8-15.4a1.1 1.1 0 0 0-.27-1.1ZM9.5 14.3l-.55 3.22-1.17-3.7 9.6-6.25-7.88 6.73Z" />
              </svg>
              Telegram
            </a>
            <a
              href={shareLinks.x}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-900 border border-zinc-700 text-zinc-100 rounded-lg hover:border-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 fill-current shrink-0"
                aria-hidden="true"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              X (Twitter)
            </a>
            <a
              href={shareLinks.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-900 border border-zinc-700 text-zinc-100 rounded-lg hover:border-blue-400/70 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 text-blue-400 fill-current shrink-0"
                aria-hidden="true"
              >
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
              </svg>
              LinkedIn
            </a>
            <a
              href={shareLinks.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-900 border border-zinc-700 text-zinc-100 rounded-lg hover:border-blue-500/70 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
            >
              <Facebook className="w-3.5 h-3.5 text-blue-400" />
              Facebook
            </a>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareLinks.copyCaption);
                  setCopiedIg(true);
                  setTimeout(() => setCopiedIg(false), 1800);
                } catch {
                  setCopiedIg(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-900 border border-zinc-700 text-zinc-100 rounded-lg hover:border-pink-500/70 hover:text-pink-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedIg ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copiado p/ IG
                </>
              ) : (
                <>
                  <Instagram className="w-3.5 h-3.5 text-pink-400" />
                  Instagram
                </>
              )}
            </button>
          </div>
        </div>

        {/* Public Fan Landing Preview */}
        <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left: Artwork + Release Identity + Preview Player */}
          <div className="md:col-span-5 space-y-4">
            <div
              className={`aspect-square w-full rounded-xl overflow-hidden border border-zinc-700/80 bg-gradient-to-br ${theme.gradient} relative flex flex-col items-center justify-center p-6 text-center`}
            >
              {localCover?.objectUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={localCover.objectUrl}
                  alt={`Capa oficial de ${release.title}`}
                  className="w-full h-full object-cover absolute inset-0"
                />
              ) : (
                <>
                  <Disc3 className={`w-14 h-14 ${theme.accent}`} />
                  <p className="text-sm font-bold text-zinc-100 mt-3 line-clamp-2">
                    {release.title}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">{release.artistName}</p>
                </>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-xs text-amber-400 font-medium">
                {release.releaseType.toUpperCase()} · {release.genre}
              </p>
              <h4 className="text-lg font-bold text-zinc-50 leading-snug">
                {release.title}
              </h4>
              <p className="text-sm text-zinc-300">{release.artistName}</p>
              <p className="text-xs text-zinc-500 font-mono tabular-nums flex items-center gap-1.5 pt-1">
                <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                <span>
                  {isFutureRelease ? 'Estreia agendada: ' : 'Lançamento: '}
                  {release.releaseDate}
                </span>
              </p>
            </div>

            {tracks.length > 0 && (
              <div className="pt-3 border-t border-zinc-800 space-y-1.5">
                <p className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
                  <Music2 className="w-3.5 h-3.5 text-amber-400" />
                  Alinhamento ({tracks.length})
                </p>
                <div className="space-y-1 text-xs">
                  {tracks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 text-zinc-300"
                    >
                      <span className="truncate">
                        <span className="font-mono text-zinc-500 mr-2">
                          {String(t.trackNumber).padStart(2, '0')}
                        </span>
                        {t.title}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                        {formatDuration(t.durationSec)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Audio Snippet + DSP Links + Fan Pre-Save Capture */}
          <div className="md:col-span-7 space-y-5">
            {previewAudio && (
              <StudioAudioPlayer
                title={previewAudio.title}
                artistName={release.artistName}
                audio={previewAudio.audio}
                compact
              />
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-zinc-200">
                Escolhe a tua plataforma de streaming
              </p>
              <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-xl overflow-hidden bg-zinc-900/60">
                {storeEntries.map((st) => (
                  <div
                    key={st.dsp}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <span className="text-sm font-medium text-zinc-100">
                      {st.dsp}
                    </span>
                    <button
                      type="button"
                      disabled={!st.active}
                      onClick={() => setFanPlatform(st.dsp)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        fanPlatform === st.dsp
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                      } disabled:opacity-40`}
                    >
                      <span>{st.status}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Fan Pre-Save Interactive Preview */}
            <form
              onSubmit={handlePreSaveSubmit}
              className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Bell className="w-3.5 h-3.5 text-amber-400" />
                <span>Simulação de Pre-Save para Fãs ({fanPlatform})</span>
              </div>
              {preSaved ? (
                <p className="text-xs text-emerald-400">
                  Pre-Save registado em pré-visualização para {fanPlatform}. O fã receberá notificação no dia {release.releaseDate}.
                </p>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    required
                    value={fanEmail}
                    onChange={(e) => setFanEmail(e.target.value)}
                    placeholder="email.do.fa@exemplo.com"
                    className="flex-1 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                  >
                    Ativar Pre-Save
                  </button>
                </div>
              )}
              <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                UPC {release.upc} · Distribuído via EMK MUSIC PRO
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
