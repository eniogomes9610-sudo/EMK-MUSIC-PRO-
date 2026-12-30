'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Disc3,
  Play,
  Pause,
  Headphones,
  Globe2,
  ArrowRight,
  Radio,
  ShieldCheck,
  Wallet,
  Sparkles,
  Lock,
  CheckCircle2,
  Volume2,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import type { PublishedReleaseDoc, TransactionDoc } from '@/lib/emk-types';
import { COVER_THEMES, LISTEN_PRICE_USD, formatUsd } from '@/lib/emk-types';
import {
  fetchPublishedReleases,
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
} from './ListenCheckoutModal';
import { useAuth } from './FirebaseProvider';

interface PublicReleasedShowcaseProps {
  onEnterPlatform: () => void;
}

export function PublicReleasedShowcase({
  onEnterPlatform,
}: PublicReleasedShowcaseProps) {
  const { user, isAdmin } = useAuth();
  const [releases, setReleases] = useState<PublishedReleaseDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [audioByTrack, setAudioByTrack] = useState<
    Record<string, InspectedAudio>
  >({});
  const [coversByRelease, setCoversByRelease] = useState<
    Record<string, InspectedCover>
  >({});
  const [userTransactions, setUserTransactions] = useState<TransactionDoc[]>(
    []
  );
  const [listenerCountry, setListenerCountry] = useState<CountryInfo>({
    countryCode: 'AO',
    countryName: 'Angola',
  });

  // Playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackedUrlsRef = useRef<string[]>([]);
  const [playingReleaseId, setPlayingReleaseId] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<'preview' | 'full' | null>(null);
  const [unlockedSessionReleaseId, setUnlockedSessionReleaseId] = useState<
    string | null
  >(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Pay-per-listen checkout & toast state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<'pay_listen' | 'topup'>(
    'pay_listen'
  );
  const [checkoutTarget, setCheckoutTarget] =
    useState<ListenCheckoutTarget | null>(null);
  const [checkoutReleaseRef, setCheckoutReleaseRef] =
    useState<PublishedReleaseDoc | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [receiptBanner, setReceiptBanner] = useState<string | null>(null);
  const [oneClickCredits, setOneClickCredits] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyReleaseLink = async (rid: string) => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/release/${rid}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(rid);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setReceiptBanner(`Link da música: ${url}`);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const urlsRef = trackedUrlsRef;

    (async () => {
      const [published, savedAudio, savedCovers, detected] = await Promise.all([
        fetchPublishedReleases(24),
        loadAllSavedTrackAudio(),
        loadAllSavedReleaseCovers(),
        detectListenerCountry(),
      ]);

      if (cancelled) {
        Object.values(savedAudio).forEach((a) =>
          URL.revokeObjectURL(a.objectUrl)
        );
        Object.values(savedCovers).forEach((c) =>
          URL.revokeObjectURL(c.objectUrl)
        );
        return;
      }

      Object.values(savedAudio).forEach((a) =>
        urlsRef.current.push(a.objectUrl)
      );
      Object.values(savedCovers).forEach((c) =>
        urlsRef.current.push(c.objectUrl)
      );

      setReleases(published);
      setAudioByTrack(savedAudio);
      setCoversByRelease(savedCovers);
      setListenerCountry(detected);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      for (const u of urlsRef.current) {
        URL.revokeObjectURL(u);
      }
      urlsRef.current = [];
    };
  }, []);

  // Load signed-in listener transactions for Listen Credits balance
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

  const resolvePlayableSource = (rel: PublishedReleaseDoc) => {
    const localAudio = audioByTrack[rel.primaryTrackId];
    if (localAudio) {
      return {
        url: localAudio.objectUrl,
        durationSec: localAudio.durationSec,
        isMasterLocal: true,
      };
    }
    const studioFallback = getOrCreateStudioStreamUrl({
      trackId: rel.primaryTrackId || rel.id,
      genre: rel.genre,
      durationSec: rel.primaryDurationSec,
    });
    return {
      url: studioFallback.objectUrl,
      durationSec: studioFallback.durationSec,
      isMasterLocal: false,
    };
  };

  const startAudioElement = async (
    rel: PublishedReleaseDoc,
    mode: 'preview' | 'full'
  ) => {
    const el = audioRef.current;
    if (!el) return;
    const source = resolvePlayableSource(rel);
    if (el.src !== source.url || playingReleaseId !== rel.id) {
      el.src = source.url;
      el.currentTime = 0;
      setCurrentTime(0);
    }
    setDuration(source.durationSec);
    try {
      await el.play();
      setPlayingReleaseId(rel.id);
      setPlayMode(mode);
    } catch {
      setPlayingReleaseId(null);
      setPlayMode(null);
    }
  };

  const handleSample15s = async (rel: PublishedReleaseDoc) => {
    const el = audioRef.current;
    if (!el) return;

    if (playingReleaseId === rel.id && playMode === 'preview' && !el.paused) {
      el.pause();
      setPlayingReleaseId(null);
      setPlayMode(null);
      return;
    }

    setReceiptBanner(
      `A reproduzir amostra grátis de ${FREE_PREVIEW_SECONDS}s de "${rel.title}". Desbloqueia a ouvida completa por ${formatUsd(rel.pricePerListenUsd ?? LISTEN_PRICE_USD)}.`
    );
    await startAudioElement(rel, 'preview');
  };

  const executePaidOrAdminListen = async (
    rel: PublishedReleaseDoc,
    channel: ListenPaymentChannel
  ) => {
    if (!user) {
      onEnterPlatform();
      return;
    }

    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const result = await recordTrackPlay(user, {
        ownerId: rel.ownerId,
        releaseId: rel.releaseId || rel.id,
        releaseTitle: rel.title,
        trackId: rel.primaryTrackId,
        trackTitle: rel.primaryTrackTitle,
        countryCode: listenerCountry.countryCode,
        countryName: listenerCountry.countryName,
        source: 'public_portal',
        isAdmin,
        paymentChannel: channel,
      });

      if (!result) {
        setCheckoutError(
          'Não foi possível registar o pagamento da ouvida agora. Verifica a tua sessão e tenta novamente.'
        );
        return;
      }

      if (result.transaction) {
        setUserTransactions((prev) => [result.transaction!, ...prev]);
      }

      setUnlockedSessionReleaseId(rel.id);
      setCheckoutOpen(false);
      setReceiptBanner(
        isAdmin
          ? `Passe Livre Administrador ($0.00): a tocar "${rel.title}" de ${rel.artistName}.`
          : `Ouvida autorizada (${formatUsd(rel.pricePerListenUsd ?? LISTEN_PRICE_USD)}) · Recibo ${result.transaction?.id.slice(0, 10) || 'OK'} · A tocar "${rel.title}".`
      );
      await startAudioElement(rel, 'full');
    } catch {
      setCheckoutError(
        'Erro ao autorizar a ouvida ($1.00 USD). Tenta novamente.'
      );
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleFullListenClick = async (rel: PublishedReleaseDoc) => {
    const el = audioRef.current;
    if (!el) return;

    // Pause if already playing this exact track in full mode
    if (playingReleaseId === rel.id && playMode === 'full' && !el.paused) {
      el.pause();
      setPlayingReleaseId(null);
      return;
    }

    // Resume without double-charging if this exact listen session is paused mid-song
    if (
      unlockedSessionReleaseId === rel.id &&
      playMode === 'full' &&
      el.currentTime > 0 &&
      el.currentTime < (el.duration || 9999) - 0.5
    ) {
      try {
        await el.play();
        setPlayingReleaseId(rel.id);
      } catch {
        setPlayingReleaseId(null);
      }
      return;
    }

    // Guests must sign in so their $1.00 USD receipt & listen count are tracked securely
    if (!user) {
      onEnterPlatform();
      return;
    }

    // Administrator: 100% Free Unlimited Listen ($0.00)
    if (isAdmin) {
      await executePaidOrAdminListen(rel, 'sandbox_test');
      return;
    }

    const listenPrice = rel.pricePerListenUsd ?? LISTEN_PRICE_USD;

    // Regular user with 1-Click Fast Debit enabled AND sufficient Listen Credits balance
    if (oneClickCredits && wallet.creditBalanceUsd >= listenPrice) {
      await executePaidOrAdminListen(rel, 'sandbox_test');
      return;
    }

    // Otherwise open sleek $1.00 USD Checkout Modal
    setCheckoutError(null);
    setCheckoutReleaseRef(rel);
    setCheckoutTarget({
      releaseId: rel.releaseId || rel.id,
      ownerId: rel.ownerId,
      releaseTitle: rel.title,
      artistName: rel.artistName,
      trackId: rel.primaryTrackId,
      trackTitle: rel.primaryTrackTitle,
      audioFormat: rel.primaryAudioFormat,
      priceUsd: listenPrice,
    });
    setCheckoutMode('pay_listen');
    setCheckoutOpen(true);
  };

  const handleConfirmTopUp = async (
    amountUsd: number,
    channel: ListenPaymentChannel
  ) => {
    if (!user) {
      onEnterPlatform();
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const tx = await topUpListenWallet(user, amountUsd, channel);
      setUserTransactions((prev) => [tx, ...prev]);
      setReceiptBanner(
        `Créditos EMK recarregados com ${formatUsd(amountUsd)} (${amountUsd} ouvidas disponíveis).`
      );
      if (checkoutTarget) {
        setCheckoutMode('pay_listen');
      } else {
        setCheckoutOpen(false);
      }
    } catch {
      setCheckoutError('Não foi possível recarregar os créditos agora.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  return (
    <section
      id="lancamentos"
      className="border-t border-cyan-500/15 py-20 bg-zinc-900/20"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          if (playMode === 'preview' && t >= FREE_PREVIEW_SECONDS) {
            e.currentTarget.pause();
            e.currentTarget.currentTime = 0;
            setPlayingReleaseId(null);
            setPlayMode(null);
            setCurrentTime(0);
            setReceiptBanner(
              `Amostra de ${FREE_PREVIEW_SECONDS}s concluída. Clica em "Ouvir · $1,00" para escutar a música completa.`
            );
          }
        }}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setPlayingReleaseId(null);
          setPlayMode(null);
          setUnlockedSessionReleaseId(null);
          setCurrentTime(0);
        }}
        className="hidden"
      />

      <div className="max-w-7xl mx-auto px-6 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs text-cyan-400 font-medium flex items-center gap-2">
              <Radio className="w-3.5 h-3.5" />
              Vitrine Oficial Pay-Per-Listen EMK
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-zinc-50 text-balance">
              Músicas publicadas prontas para tocar e ouvir
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Cada música publicada fica imediatamente visível para escuta em
              alta fidelidade. Ouve uma amostra grátis de 15 segundos ou
              desbloqueia a ouvida completa por{' '}
              <strong className="text-amber-400 font-mono">$1.00 USD</strong>{' '}
              — revertendo diretamente para os ganhos da obra e o mapa de
              países.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg emk-glass text-zinc-300">
              <Globe2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {countryCodeToFlag(listenerCountry.countryCode)}{' '}
                {listenerCountry.countryName}
              </span>
            </span>

            <button
              type="button"
              onClick={onEnterPlatform}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 font-semibold transition-colors cursor-pointer"
            >
              <span>Abrir Estúdio &amp; Países</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Listener Pricing & Wallet Bar */}
        <div className="p-4 rounded-xl emk-glass flex flex-col md:flex-row md:items-center justify-between gap-4">
          {isAdmin ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-emerald-300 font-semibold">
                Passe Livre Administrador EMK Ativo
              </span>
              <span className="text-zinc-500" aria-hidden="true">
                ·
              </span>
              <span className="text-zinc-300">
                Custo por ouvida:{' '}
                <strong className="font-mono text-emerald-400">$0.00 USD</strong>{' '}
                (audições ilimitadas sem cobrança)
              </span>
            </div>
          ) : user ? (
            <>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-zinc-400">Créditos de Audição:</span>
                  <span className="font-mono font-bold text-amber-400 tabular-nums">
                    {formatUsd(wallet.creditBalanceUsd)}
                  </span>
                  <span className="text-zinc-500 font-mono">
                    ({wallet.remainingListensFromCredits} ouvidas)
                  </span>
                </div>
                <span className="text-zinc-600 hidden sm:inline">·</span>
                <span className="text-zinc-400">
                  Tarifa pública:{' '}
                  <strong className="font-mono text-zinc-100">$1.00 / ouvida</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={oneClickCredits}
                    onChange={(e) => setOneClickCredits(e.target.checked)}
                    className="accent-cyan-400 rounded"
                  />
                  <span>Débito 1-Clique com Saldo</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setCheckoutTarget(null);
                    setCheckoutReleaseRef(null);
                    setCheckoutError(null);
                    setCheckoutMode('topup');
                    setCheckoutOpen(true);
                  }}
                  className="emk-cta-gold px-3.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap"
                >
                  + Carregar Créditos
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-300">
                <Lock className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  <strong className="text-zinc-100">
                    $1.00 USD por ouvida completa
                  </strong>{' '}
                  · Amostra de {FREE_PREVIEW_SECONDS}s grátis disponível em
                  todas as faixas · 100% transparente.
                </span>
              </div>
              <button
                type="button"
                onClick={onEnterPlatform}
                className="emk-cta-primary px-4 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                Entrar com Google p/ Ouvir
              </button>
            </>
          )}
        </div>

        {receiptBanner && (
          <div className="p-3.5 rounded-xl bg-cyan-950/35 border border-cyan-500/30 text-xs text-cyan-200 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>{receiptBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setReceiptBanner(null)}
              className="text-cyan-400 hover:text-cyan-200 text-xs shrink-0 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Catalog Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-44 rounded-xl bg-zinc-900 border border-zinc-800"
              />
            ))}
          </div>
        ) : releases.length === 0 ? (
          <div className="p-8 rounded-xl emk-glass flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Headphones className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-100">
                  A vitrine recebe automaticamente cada música publicada
                </p>
                <p className="text-xs text-zinc-400">
                  Entra no Estúdio de Artista, envia a tua faixa (MP3, WAV ou
                  FLAC) e distribui para que fique imediatamente visível e
                  monetizada a $1.00 USD por ouvida.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onEnterPlatform}
              className="emk-cta-primary px-4 py-2 text-xs rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Publicar Primeira Música
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {releases.map((rel) => {
              const cover = coversByRelease[rel.releaseId || rel.id];
              const hasLocalMaster = Boolean(audioByTrack[rel.primaryTrackId]);
              const isPlayingNow = playingReleaseId === rel.id;
              const isPreviewNow = isPlayingNow && playMode === 'preview';
              const isFullNow = isPlayingNow && playMode === 'full';
              const listenPrice = rel.pricePerListenUsd ?? LISTEN_PRICE_USD;
              const theme =
                COVER_THEMES[rel.coverTheme] || COVER_THEMES.obsidian_gold;
              const activeMaxDur =
                isPreviewNow
                  ? FREE_PREVIEW_SECONDS
                  : duration || rel.primaryDurationSec || 30;
              const progressPct =
                isPlayingNow && activeMaxDur > 0
                  ? Math.min(100, (currentTime / activeMaxDur) * 100)
                  : 0;

              return (
                <div
                  key={rel.id}
                  className={`p-5 rounded-xl border transition-all flex flex-col justify-between gap-4 emk-glass ${
                    isPlayingNow
                      ? 'border-cyan-400/70 shadow-[0_12px_36px_rgba(34,211,238,0.14)]'
                      : 'border-zinc-800/90 hover:border-cyan-500/35'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-zinc-700/80 bg-gradient-to-br ${theme.gradient} flex items-center justify-center`}
                    >
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cover.objectUrl}
                          alt={rel.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3
                          className={`w-7 h-7 ${theme.accent} ${
                            isPlayingNow ? 'animate-spin' : ''
                          }`}
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 truncate">
                          {rel.releaseType} · {rel.primaryAudioFormat} ·{' '}
                          {formatDuration(rel.primaryDurationSec)}
                        </p>
                        <span
                          className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                            isAdmin ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {isAdmin ? '$0.00' : formatUsd(listenPrice)}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-zinc-50 truncate">
                        {rel.title}
                      </h3>
                      <p className="text-xs text-zinc-400 truncate">
                        {rel.artistName} · {rel.genre}
                      </p>
                    </div>
                  </div>

                  {/* Live Playback Progress */}
                  {isPlayingNow && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-cyan-300 flex items-center gap-1.5">
                          <Volume2 className="w-3.5 h-3.5" />
                          {isPreviewNow
                            ? `Amostra Grátis (${FREE_PREVIEW_SECONDS}s)`
                            : isAdmin
                              ? 'Passe Livre Admin'
                              : 'Ouvida Completa ($1.00)'}
                        </span>
                        <span className="text-zinc-400">
                          {formatDuration(currentTime)} /{' '}
                          {formatDuration(activeMaxDur)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-150"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Footer Controls */}
                  <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="truncate">
                        {rel.dsps && rel.dsps.length > 0
                          ? rel.dsps.slice(0, 3).join(' · ')
                          : 'EMK Global'}
                      </span>
                      <span className="font-mono shrink-0 text-zinc-400">
                        {hasLocalMaster ? 'Master Original' : 'Stream EMK'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleSample15s(rel)}
                          className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                            isPreviewNow
                              ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300'
                              : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                          }`}
                        >
                          {isPreviewNow ? 'Pausar 15s' : 'Amostra 15s'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleFullListenClick(rel)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                          isFullNow
                            ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                            : isAdmin
                              ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500 hover:text-zinc-950'
                              : 'emk-cta-primary'
                        }`}
                      >
                        {isFullNow ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pausar</span>
                          </>
                        ) : isAdmin ? (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Tocar Grátis (Admin)</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Ouvir · {formatUsd(listenPrice)}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                      <Link
                        href={`/release/${rel.releaseId || rel.id}`}
                        className="inline-flex items-center gap-1 font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
                      >
                        <span>Página Smart Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyReleaseLink(rel.releaseId || rel.id)
                        }
                        className="inline-flex items-center gap-1 text-zinc-400 hover:text-amber-300 transition-colors cursor-pointer"
                      >
                        {copiedId === (rel.releaseId || rel.id) ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-300">Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ListenCheckoutModal
        open={checkoutOpen}
        initialMode={checkoutMode}
        target={checkoutTarget}
        wallet={wallet}
        listenerCountry={listenerCountry}
        busy={checkoutBusy}
        error={checkoutError}
        onClose={() => setCheckoutOpen(false)}
        onConfirmListen={async (ch) => {
          if (checkoutReleaseRef) {
            await executePaidOrAdminListen(checkoutReleaseRef, ch);
          }
        }}
        onConfirmTopUp={handleConfirmTopUp}
      />
    </section>
  );
}
