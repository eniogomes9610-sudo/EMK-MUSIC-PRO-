'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Disc3,
  Play,
  Pause,
  Headphones,
  Globe2,
  ShieldCheck,
  Wallet,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  ArrowLeft,
  Radio,
  Lock,
  CheckCircle2,
  Share2,
  Music2,
  Download,
} from 'lucide-react';
import type { PublishedReleaseDoc, TransactionDoc } from '@/lib/emk-types';
import { COVER_THEMES, LISTEN_PRICE_USD, formatUsd } from '@/lib/emk-types';
import {
  fetchPublishedReleaseById,
  fetchUserListenTransactions,
  recordTrackPlay,
  topUpListenWallet,
} from '@/lib/emk-store';
import {
  loadAllSavedReleaseCovers,
  loadAllSavedTrackAudio,
} from '@/lib/local-media-vault';
import type { InspectedAudio, InspectedCover } from '@/lib/media-inspector';
import { formatDuration } from '@/lib/media-inspector';
import {
  countryCodeToFlag,
  detectListenerCountry,
  type CountryInfo,
} from '@/lib/listener-countries';
import {
  computeListenWalletSummary,
  FREE_PREVIEW_SECONDS,
  type ListenPaymentChannel,
} from '@/lib/listen-pass';
import { getOrCreateStudioStreamUrl } from '@/lib/audio-preview-engine';
import {
  ListenCheckoutModal,
  type ListenCheckoutTarget,
} from '@/components/ListenCheckoutModal';
import { useAuth } from '@/components/FirebaseProvider';
import { buildReleaseShareLinks } from '@/lib/social-share';
import { KaraokeLyricsPlayer } from '@/components/KaraokeLyricsPlayer';

function buildDspSearchUrl(dsp: string, artist: string, title: string): string {
  const q = encodeURIComponent(`${artist} ${title}`.trim());
  const lower = dsp.toLowerCase();
  if (lower.includes('spotify')) return `https://open.spotify.com/search/${q}`;
  if (lower.includes('apple')) return `https://music.apple.com/search?term=${q}`;
  if (lower.includes('youtube')) return `https://music.youtube.com/search?q=${q}`;
  if (lower.includes('tiktok')) return `https://www.tiktok.com/search?q=${q}`;
  if (lower.includes('deezer')) return `https://www.deezer.com/search/${q}`;
  if (lower.includes('amazon')) return `https://music.amazon.com/search/${q}`;
  if (lower.includes('boomplay')) return `https://www.boomplay.com/search/default/${q}`;
  if (lower.includes('audiomack')) return `https://audiomack.com/search?q=${q}`;
  return `https://www.google.com/search?q=${q}`;
}

function buildDeterministicMatrix(seedText: string, size = 21): boolean[][] {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );

  const drawFinder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const border = x === 0 || y === 0 || x === 6 || y === 6;
        const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        grid[oy + y][ox + x] = border || inner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inTL = x < 8 && y < 8;
      const inTR = x >= size - 8 && y < 8;
      const inBL = x < 8 && y >= size - 8;
      if (inTL || inTR || inBL) continue;
      h = Math.imul(h ^ (x * 31 + y * 97), 16777619);
      grid[y][x] = ((h >>> 0) & 3) !== 0 && ((h >>> 2) & 1) === 1;
    }
  }
  return grid;
}

export default function PublicReleaseSmartLinkPage() {
  const params = useParams();
  const releaseId = typeof params?.id === 'string' ? params.id : '';
  const { user, isAdmin, login, signingIn } = useAuth();

  const [release, setRelease] = useState<PublishedReleaseDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [localAudio, setLocalAudio] = useState<InspectedAudio | null>(null);
  const [localCover, setLocalCover] = useState<InspectedCover | null>(null);
  const [userTransactions, setUserTransactions] = useState<TransactionDoc[]>([]);
  const [listenerCountry, setListenerCountry] = useState<CountryInfo>({
    countryCode: 'AO',
    countryName: 'Angola',
  });

  // Playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const setAudioNode = useCallback((node: HTMLAudioElement | null) => {
    audioRef.current = node;
    setAudioElement(node);
  }, []);
  const trackedUrlsRef = useRef<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<'preview' | 'full' | null>(null);
  const [unlockedFull, setUnlockedFull] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Checkout & sharing state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<'pay_listen' | 'topup'>(
    'pay_listen'
  );
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [receiptBanner, setReceiptBanner] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQrPanel, setShowQrPanel] = useState(false);

  const shareUrl = useMemo(() => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/release/${releaseId}`;
    }
    return `https://emk-music-pro.app/release/${releaseId}`;
  }, [releaseId]);

  const qrMatrix = useMemo(
    () => buildDeterministicMatrix(shareUrl, 21),
    [shareUrl]
  );

  useEffect(() => {
    let cancelled = false;
    const urlsRef = trackedUrlsRef;

    (async () => {
      const [pub, allAudio, allCovers, detected] = await Promise.all([
        fetchPublishedReleaseById(releaseId),
        loadAllSavedTrackAudio(),
        loadAllSavedReleaseCovers(),
        detectListenerCountry(),
      ]);

      if (cancelled) {
        Object.values(allAudio).forEach((a) => URL.revokeObjectURL(a.objectUrl));
        Object.values(allCovers).forEach((c) => URL.revokeObjectURL(c.objectUrl));
        return;
      }

      Object.values(allAudio).forEach((a) => urlsRef.current.push(a.objectUrl));
      Object.values(allCovers).forEach((c) => urlsRef.current.push(c.objectUrl));

      setRelease(pub);
      setListenerCountry(detected);
      if (pub) {
        const matchedAudio =
          allAudio[pub.primaryTrackId] || allAudio[pub.releaseId] || null;
        const matchedCover =
          allCovers[pub.releaseId] || allCovers[pub.id] || null;
        setLocalAudio(matchedAudio);
        setLocalCover(matchedCover);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      for (const u of urlsRef.current) {
        URL.revokeObjectURL(u);
      }
      urlsRef.current = [];
    };
  }, [releaseId]);

  useEffect(() => {
    if (!user || isAdmin) {
      return;
    }
    let cancelled = false;
    fetchUserListenTransactions(user.uid).then((rows) => {
      if (!cancelled) setUserTransactions(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin]);

  const wallet = useMemo(
    () =>
      computeListenWalletSummary(!user || isAdmin ? [] : userTransactions),
    [user, isAdmin, userTransactions]
  );

  const checkoutTarget = useMemo<ListenCheckoutTarget | null>(() => {
    if (!release) return null;
    return {
      releaseId: release.releaseId || release.id,
      ownerId: release.ownerId,
      releaseTitle: release.title,
      artistName: release.artistName,
      trackId: release.primaryTrackId || release.id,
      trackTitle: release.primaryTrackTitle || release.title,
      audioFormat: release.primaryAudioFormat || 'MP3',
      priceUsd: release.pricePerListenUsd ?? LISTEN_PRICE_USD,
    };
  }, [release]);

  const resolveStreamUrl = (rel: PublishedReleaseDoc): string => {
    if (localAudio?.objectUrl) return localAudio.objectUrl;
    return getOrCreateStudioStreamUrl({
      trackId: rel.primaryTrackId || rel.id,
      genre: rel.genre,
      durationSec: rel.primaryDurationSec || 45,
    }).objectUrl;
  };

  const startPlayback = (mode: 'preview' | 'full', startAtSec = 0) => {
    if (!release) return;
    const audio = audioRef.current;
    if (!audio) return;

    const src = resolveStreamUrl(release);
    if (audio.src !== src) {
      audio.src = src;
    }
    const maxAllowed =
      mode === 'preview' ? Math.max(0, FREE_PREVIEW_SECONDS - 0.5) : duration || release.primaryDurationSec || 180;
    const safeStart = Math.max(0, Math.min(startAtSec, maxAllowed));
    audio.currentTime = safeStart;
    setPlayMode(mode);
    setUnlockedFull(mode === 'full');
    setCurrentTime(safeStart);
    setDuration((prev) => prev || release.primaryDurationSec || 45);
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  };

  const handleSeekToTime = (targetSec: number) => {
    if (!release) return;
    const audio = audioRef.current;
    if (!audio) return;

    const canPlayFull = isAdmin || unlockedFull;
    const effectiveMode: 'preview' | 'full' =
      playMode === 'full' || canPlayFull ? 'full' : 'preview';
    const maxAllowed =
      effectiveMode === 'preview'
        ? Math.max(0, FREE_PREVIEW_SECONDS - 0.3)
        : duration || release.primaryDurationSec || 180;
    const clamped = Math.max(0, Math.min(targetSec, maxAllowed));

    const src = resolveStreamUrl(release);
    if (audio.src !== src) {
      audio.src = src;
    }
    audio.currentTime = clamped;
    setCurrentTime(clamped);
    setPlayMode(effectiveMode);
    if (effectiveMode === 'full') {
      setUnlockedFull(true);
    }
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  };

  const handleKaraokeTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !release) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    if (playMode) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      return;
    }
    startPlayback(isAdmin || unlockedFull ? 'full' : 'preview', currentTime);
  };

  const handleTogglePreview = () => {
    const audio = audioRef.current;
    if (!audio || !release) return;
    if (isPlaying && playMode === 'preview') {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    setReceiptBanner(null);
    startPlayback('preview');
  };

  const handleRequestFullListen = async () => {
    if (!release) return;
    const audio = audioRef.current;

    if (isPlaying && playMode === 'full') {
      audio?.pause();
      setIsPlaying(false);
      return;
    }

    if (unlockedFull && audio && playMode === 'full') {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      return;
    }

    if (!user) {
      await login();
      return;
    }

    // Admin Free Pass ($0.00)
    if (isAdmin) {
      startPlayback('full');
      await recordTrackPlay(user, {
        ownerId: release.ownerId,
        releaseId: release.releaseId || release.id,
        releaseTitle: release.title,
        trackId: release.primaryTrackId || release.id,
        trackTitle: release.primaryTrackTitle || release.title,
        countryCode: listenerCountry.countryCode,
        countryName: listenerCountry.countryName,
        source: 'public_portal',
        isAdmin: true,
      });
      setReceiptBanner(
        `Passe Livre Admin ($0.00) ativo — a reproduzir "${release.primaryTrackTitle || release.title}" na íntegra.`
      );
      return;
    }

    // 1-Click Listen Credits when user already has >= $1.00
    const price = release.pricePerListenUsd ?? LISTEN_PRICE_USD;
    if (wallet.creditBalanceUsd >= price) {
      setCheckoutBusy(true);
      setCheckoutError(null);
      try {
        const result = await recordTrackPlay(user, {
          ownerId: release.ownerId,
          releaseId: release.releaseId || release.id,
          releaseTitle: release.title,
          trackId: release.primaryTrackId || release.id,
          trackTitle: release.primaryTrackTitle || release.title,
          countryCode: listenerCountry.countryCode,
          countryName: listenerCountry.countryName,
          source: 'public_portal',
          isAdmin: false,
          paymentChannel: 'sandbox_test',
        });
        if (result?.transaction) {
          setUserTransactions((prev) => [result.transaction!, ...prev]);
        }
        startPlayback('full');
        setReceiptBanner(
          `Audição completa desbloqueada (${formatUsd(price)} debitado dos Créditos EMK) · ${countryCodeToFlag(listenerCountry.countryCode)} ${listenerCountry.countryName}.`
        );
      } finally {
        setCheckoutBusy(false);
      }
      return;
    }

    setCheckoutError(null);
    setCheckoutMode('pay_listen');
    setCheckoutOpen(true);
  };

  const handleConfirmCheckoutListen = async (channel: ListenPaymentChannel) => {
    if (!user || !release) return;
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const result = await recordTrackPlay(user, {
        ownerId: release.ownerId,
        releaseId: release.releaseId || release.id,
        releaseTitle: release.title,
        trackId: release.primaryTrackId || release.id,
        trackTitle: release.primaryTrackTitle || release.title,
        countryCode: listenerCountry.countryCode,
        countryName: listenerCountry.countryName,
        source: 'public_portal',
        isAdmin: false,
        paymentChannel: channel,
      });
      if (!result) {
        setCheckoutError(
          'Não foi possível concluir o pagamento de $1.00 USD. Tenta novamente.'
        );
        return;
      }
      if (result.transaction) {
        setUserTransactions((prev) => [result.transaction!, ...prev]);
      }
      setCheckoutOpen(false);
      startPlayback('full');
      setReceiptBanner(
        `Audição paga confirmada (${formatUsd(release.pricePerListenUsd ?? LISTEN_PRICE_USD)} USD · Recibo ${result.transaction?.id || 'EMK'}). A reproduzir faixa completa!`
      );
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleConfirmTopUp = async (
    amountUsd: number,
    channel: ListenPaymentChannel
  ) => {
    if (!user) return;
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const tx = await topUpListenWallet(user, amountUsd, channel);
      setUserTransactions((prev) => [tx, ...prev]);
      setReceiptBanner(
        `Créditos EMK recarregados (+${formatUsd(amountUsd)} USD). Já podes ouvir com 1 clique!`
      );
      if (checkoutMode === 'topup') {
        setCheckoutOpen(false);
      }
    } catch {
      setCheckoutError('Não foi possível concluir a recarga de créditos.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const handleDownloadQrSvg = () => {
    if (!release) return;
    const cell = 10;
    const pad = 20;
    const dim = qrMatrix.length * cell + pad * 2;
    const rects = qrMatrix
      .flatMap((row, y) =>
        row.map((on, x) =>
          on
            ? `<rect x="${pad + x * cell}" y="${pad + y * cell}" width="${cell}" height="${cell}" rx="2" fill="#040711" />`
            : ''
        )
      )
      .filter(Boolean)
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}"><rect width="${dim}" height="${dim}" rx="16" fill="#ffffff" />${rects}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `emk-qr-${release.id}.svg`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const theme =
    (release && COVER_THEMES[release.coverTheme]) || COVER_THEMES.obsidian_gold;
  const progressPct =
    duration > 0
      ? Math.min(
          100,
          (currentTime /
            (playMode === 'preview'
              ? Math.min(FREE_PREVIEW_SECONDS, duration)
              : duration)) *
            100
        )
      : 0;

  const shareLinks = useMemo(() => {
    if (!release) return null;
    return buildReleaseShareLinks({
      title: release.title,
      artistName: release.artistName,
      genre: release.genre,
      releaseType: release.releaseType,
      labelName: release.labelName,
      shareUrl,
    });
  }, [release, shareUrl]);

  return (
    <div className="min-h-screen bg-[#040711] text-slate-100 selection:bg-cyan-500/30">
      <audio
        ref={setAudioNode}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          if (playMode === 'preview' && el.currentTime >= FREE_PREVIEW_SECONDS) {
            el.pause();
            setIsPlaying(false);
            setReceiptBanner(
              isAdmin
                ? 'Amostra de 15s concluída. Como Administrador, clica em "Ouvir Completo ($0.00)" para tocar na íntegra.'
                : 'Amostra grátis de 15s concluída. Desbloqueia a audição completa por $1.00 USD para apoiar diretamente o artista!'
            );
          }
        }}
        onLoadedMetadata={(e) => {
          if (
            Number.isFinite(e.currentTarget.duration) &&
            e.currentTarget.duration > 0
          ) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (playMode === 'full' && !isAdmin) {
            setUnlockedFull(false);
          }
        }}
        className="hidden"
      />

      <ListenCheckoutModal
        open={checkoutOpen}
        initialMode={checkoutMode}
        target={checkoutTarget}
        wallet={wallet}
        listenerCountry={listenerCountry}
        busy={checkoutBusy}
        error={checkoutError}
        onClose={() => setCheckoutOpen(false)}
        onConfirmListen={handleConfirmCheckoutListen}
        onConfirmTopUp={handleConfirmTopUp}
      />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-cyan-500/15 bg-[#040711]/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-slate-100 hover:text-cyan-300 transition-colors shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 via-sky-500 to-indigo-600 flex items-center justify-center shadow-[0_0_20px_rgba(34,211,238,0.35)]">
              <Disc3 className="w-4 h-4 text-slate-950" />
            </span>
            <span className="text-sm font-bold tracking-tight whitespace-nowrap">
              EMK MUSIC PRO
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs text-slate-400">
            <Link
              href="/#musicas-lancadas"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap"
            >
              Vitrine Global
            </Link>
            <Link
              href="/#planos"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap"
            >
              Distribuição & Planos
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user && !isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setCheckoutError(null);
                  setCheckoutMode('topup');
                  setCheckoutOpen(true);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-xs font-mono text-cyan-200 hover:bg-cyan-500/20 transition-colors cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5 text-cyan-300" />
                {formatUsd(wallet.creditBalanceUsd)}
              </button>
            )}
            {user ? (
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold emk-cta-primary whitespace-nowrap"
              >
                Abrir Estúdio
              </Link>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void login()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold emk-cta-primary disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {signingIn ? 'A entrar...' : 'Entrar com Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar à Vitrine EMK MUSIC PRO
          </Link>
          <span className="text-[11px] font-mono text-slate-400">
            {countryCodeToFlag(listenerCountry.countryCode)}{' '}
            {listenerCountry.countryName} · Smart Link Oficial
          </span>
        </div>

        {loading ? (
          <div className="emk-glass rounded-3xl border border-slate-800/80 p-8 sm:p-10 animate-pulse">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              <div className="md:col-span-5 aspect-square rounded-2xl bg-slate-800/70" />
              <div className="md:col-span-7 space-y-4">
                <div className="h-4 w-32 bg-slate-800 rounded" />
                <div className="h-9 w-3/4 bg-slate-800 rounded" />
                <div className="h-5 w-1/2 bg-slate-800 rounded" />
                <div className="h-12 w-full bg-slate-800 rounded-xl mt-6" />
              </div>
            </div>
          </div>
        ) : !release ? (
          <div className="emk-glass rounded-3xl border border-slate-800/80 p-10 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center">
              <Music2 className="w-7 h-7 text-cyan-400" />
            </div>
            <h1 className="text-xl font-bold text-slate-50">
              Lançamento não encontrado na Vitrine EMK
            </h1>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Este link pode referir-se a uma música ainda em rascunho ou removida pelo artista. Explora os lançamentos publicados na vitrine principal.
            </p>
            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold emk-cta-primary"
              >
                Explorar Vitrine EMK
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Release Smart Card */}
            <section className="relative overflow-hidden emk-glass rounded-3xl border border-cyan-500/20 shadow-[0_24px_80px_rgba(3,10,28,0.85)]">
              <div
                className={`absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-25 pointer-events-none bg-gradient-to-br ${theme.gradient}`}
              />
              <div className="relative p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                {/* Cover Artwork */}
                <div className="md:col-span-5">
                  <div className="relative aspect-square rounded-2xl overflow-hidden border border-slate-700/80 shadow-[0_16px_50px_rgba(0,0,0,0.6)]">
                    {localCover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={localCover.objectUrl}
                        alt={`Capa de ${release.title}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${theme.gradient} flex flex-col justify-between p-6`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono text-white/80 uppercase tracking-widest">
                          <span>EMK PRO</span>
                          <span>{release.releaseType}</span>
                        </div>
                        <div className="my-auto flex items-center justify-center">
                          <Disc3
                            className={`w-20 h-20 text-white/90 ${
                              isPlaying ? 'animate-spin' : ''
                            }`}
                            style={{ animationDuration: '6s' }}
                          />
                        </div>
                        <div>
                          <p className="text-lg font-bold text-white leading-tight line-clamp-2">
                            {release.title}
                          </p>
                          <p className="text-xs text-white/80 mt-1">
                            {release.artistName}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="absolute bottom-3 left-3 right-3 px-3 py-1.5 rounded-lg bg-slate-950/80 backdrop-blur-md border border-slate-700/70 flex items-center justify-between text-[11px] font-mono">
                      <span className="text-cyan-300">
                        {release.primaryAudioFormat || 'MP3'} MASTER
                      </span>
                      <span className="text-slate-300 tabular-nums">
                        {formatDuration(release.primaryDurationSec || 180)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Metadata & Pay-Per-Listen Controls */}
                <div className="md:col-span-7 space-y-5">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-cyan-300 font-mono uppercase tracking-wider">
                      <Radio className="w-3.5 h-3.5" />
                      <span>{release.genre}</span>
                      <span className="text-slate-600">·</span>
                      <span>{release.releaseType.toUpperCase()}</span>
                      <span className="text-slate-600">·</span>
                      <span>{release.releaseDate}</span>
                    </div>
                    <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-50 leading-tight">
                      {release.title}
                    </h1>
                    <p className="text-base text-slate-300 font-medium">
                      {release.artistName}
                      {release.labelName ? (
                        <span className="text-slate-500 font-normal">
                          {' '}
                          · {release.labelName}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs font-mono text-slate-500">
                      UPC {release.upc} · {release.trackCount}{' '}
                      {release.trackCount === 1 ? 'faixa' : 'faixas'} ·{' '}
                      {release.language}
                    </p>
                  </div>

                  {/* Pricing & Access Banner */}
                  <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800/90 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isAdmin ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Headphones className="w-4 h-4 text-amber-400" />
                        )}
                        <span className="text-xs font-semibold text-slate-100">
                          {isAdmin
                            ? 'Passe Livre de Administrador ($0.00)'
                            : `Streaming Direto ao Artista · ${formatUsd(release.pricePerListenUsd ?? LISTEN_PRICE_USD)} USD / ouvida`}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {localAudio
                          ? 'Master Local Carregada'
                          : 'EMK Studio Stream HD'}
                      </span>
                    </div>

                    {/* Interactive Seekable Progress Bar */}
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        aria-label="Avançar ou recuar reprodução da faixa"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(
                            0,
                            Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
                          );
                          const cap =
                            playMode === 'preview' || (!isAdmin && !unlockedFull)
                              ? Math.min(FREE_PREVIEW_SECONDS, duration || release.primaryDurationSec || 45)
                              : duration || release.primaryDurationSec || 45;
                          handleSeekToTime(ratio * cap);
                        }}
                        className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800 block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      >
                        <span
                          className="block h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 transition-all duration-150"
                          style={{ width: `${progressPct}%` }}
                        />
                      </button>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                        <span>
                          {formatDuration(Math.floor(currentTime))}
                          {playMode === 'preview'
                            ? ` / 0:${FREE_PREVIEW_SECONDS} (Amostra Grátis)`
                            : playMode === 'full'
                              ? ' · Audição Completa Ativa'
                              : ' · Pronto para tocar'}
                        </span>
                        <span>
                          {formatDuration(
                            Math.floor(duration || release.primaryDurationSec || 180)
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Primary Action Buttons */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={checkoutBusy}
                        onClick={() => void handleRequestFullListen()}
                        className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer ${
                          isAdmin
                            ? 'emk-cta-primary'
                            : 'emk-cta-gold'
                        }`}
                      >
                        {isPlaying && playMode === 'full' ? (
                          <>
                            <Pause className="w-4 h-4" />
                            Pausar Faixa Completa
                          </>
                        ) : isAdmin ? (
                          <>
                            <Play className="w-4 h-4" />
                            Ouvir Completo — $0.00 (Admin)
                          </>
                        ) : !user ? (
                          <>
                            <Lock className="w-4 h-4" />
                            Entrar e Ouvir — {formatUsd(release.pricePerListenUsd ?? LISTEN_PRICE_USD)}
                          </>
                        ) : unlockedFull ? (
                          <>
                            <Play className="w-4 h-4" />
                            Retomar Faixa Completa
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            Ouvir Completo —{' '}
                            {formatUsd(release.pricePerListenUsd ?? LISTEN_PRICE_USD)} USD
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleTogglePreview}
                        className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border border-slate-700 bg-slate-900/90 text-slate-100 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors cursor-pointer"
                      >
                        {isPlaying && playMode === 'preview' ? (
                          <>
                            <Pause className="w-3.5 h-3.5 text-cyan-400" />
                            Pausar Amostra
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                            Amostra 15s Grátis
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {receiptBanner && (
                    <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{receiptBanner}</span>
                    </div>
                  )}

                  {/* Expanded Social Share Actions */}
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-medium text-slate-400">
                      Partilhar lançamento com mensagem formatada
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Link Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copiar Link
                          </>
                        )}
                      </button>

                      <a
                        href={shareLinks?.whatsapp || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                        WhatsApp
                      </a>

                      <a
                        href={shareLinks?.telegram || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-sky-400/60 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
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
                        href={shareLinks?.x || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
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
                        href={shareLinks?.linkedin || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-blue-400/60 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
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
                        href={shareLinks?.facebook || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-sky-500/50 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5 text-sky-300" />
                        Facebook
                      </a>

                      <button
                        type="button"
                        onClick={() => setShowQrPanel((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900/80 text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        {showQrPanel ? 'Ocultar QR Code' : 'QR Code Cartaz'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Synchronized Karaoke Lyrics Component */}
            <KaraokeLyricsPlayer
              releaseId={release.releaseId || release.id}
              title={release.primaryTrackTitle || release.title}
              artistName={release.artistName}
              genre={release.genre}
              language={release.language || 'Português'}
              currentTime={currentTime}
              duration={duration || release.primaryDurationSec || 45}
              isPlaying={isPlaying}
              playMode={playMode}
              unlockedFull={unlockedFull}
              isAdmin={isAdmin}
              audioElement={audioElement}
              onSeek={handleSeekToTime}
              onTogglePlay={handleKaraokeTogglePlay}
              onRequestUnlockFull={() => void handleRequestFullListen()}
            />

            {/* Optional QR Code Poster Panel */}
            {showQrPanel && (
              <section className="emk-glass rounded-2xl border border-amber-500/30 p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
                <div className="flex items-center gap-5">
                  <div className="p-3 bg-white rounded-xl shrink-0">
                    <svg
                      width="112"
                      height="112"
                      viewBox={`0 0 ${qrMatrix.length * 5} ${qrMatrix.length * 5}`}
                      aria-label={`Código QR de ${release.title}`}
                    >
                      {qrMatrix.map((row, y) =>
                        row.map((on, x) =>
                          on ? (
                            <rect
                              key={`${x}-${y}`}
                              x={x * 5}
                              y={y * 5}
                              width={5}
                              height={5}
                              rx={0.8}
                              fill="#040711"
                            />
                          ) : null
                        )
                      )}
                    </svg>
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-slate-100">
                      Cartaz & QR Code de Divulgação
                    </h2>
                    <p className="text-xs text-slate-400 max-w-md">
                      Descarrega o QR Code em vetor SVG para colocares em flyers de shows, capas de Instagram Stories ou biografias de artistas.
                    </p>
                    <p className="text-[11px] font-mono text-cyan-300 break-all">
                      {shareUrl}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadQrSvg}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold emk-cta-gold shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descarregar SVG
                </button>
              </section>
            )}

            {/* DSP Platforms Directory */}
            <section className="emk-glass rounded-2xl border border-slate-800/80 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe2 className="w-4 h-4 text-cyan-400" />
                  <h2 className="text-sm font-bold text-slate-100">
                    Disponível nas Plataformas DSP ({release.dsps.length || 8})
                  </h2>
                </div>
                <span className="text-[11px] text-slate-400">
                  Distribuição Global EMK MUSIC PRO · 190+ Territórios
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(release.dsps.length > 0
                  ? release.dsps
                  : [
                      'Spotify',
                      'Apple Music',
                      'YouTube Music',
                      'TikTok',
                      'Boomplay',
                      'Audiomack',
                      'Deezer',
                      'Amazon Music',
                    ]
                ).map((dsp) => (
                  <a
                    key={dsp}
                    href={buildDspSearchUrl(dsp, release.artistName, release.title)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-cyan-400/50 hover:bg-slate-900/90 transition-all"
                  >
                    <span className="text-xs font-semibold text-slate-100 group-hover:text-cyan-200">
                      {dsp}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 transition-colors" />
                  </a>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
