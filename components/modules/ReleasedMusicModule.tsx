'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { User } from 'firebase/auth';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Globe2,
  Headphones,
  Upload,
  CheckCircle2,
  Search,
  Disc3,
  Radio,
  Sparkles,
  ExternalLink,
  AlertCircle,
  ShieldCheck,
  Wallet,
  Receipt,
  DollarSign,
  Copy,
  Check,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import type {
  PublishedReleaseDoc,
  ReleaseDoc,
  TrackDoc,
  TrackPlayDoc,
  TransactionDoc,
} from '@/lib/emk-types';
import {
  COVER_THEMES,
  LISTEN_PRICE_USD,
  EMK_PLANS,
  RELEASE_STATUS_META,
  formatNumber,
  formatUsd,
} from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  fetchPublishedReleases,
  publishReleaseToShowcase,
  recordTrackPlay,
  settleDirectListensToLedger,
  topUpListenWallet,
  unpublishReleaseFromShowcase,
} from '@/lib/emk-store';
import {
  formatDuration,
  inspectAudioFile,
  type InspectedAudio,
  type InspectedCover,
} from '@/lib/media-inspector';
import {
  loadAllSavedReleaseCovers,
  loadAllSavedTrackAudio,
  saveTrackAudioToVault,
} from '@/lib/local-media-vault';
import {
  aggregateCountriesListening,
  countryCodeToFlag,
  detectListenerCountry,
  type CountryInfo,
} from '@/lib/listener-countries';
import {
  computeDirectListenRevenue,
  computeListenWalletSummary,
  computeUnsettledDirectListenEarnings,
  FREE_PREVIEW_SECONDS,
  type ListenPaymentChannel,
} from '@/lib/listen-pass';
import { getOrCreateStudioStreamUrl } from '@/lib/audio-preview-engine';
import {
  ListenCheckoutModal,
  type ListenCheckoutTarget,
} from '@/components/ListenCheckoutModal';

interface ReleasedMusicModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onNavigate?: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

interface CatalogPlayableItem {
  id: string;
  ownerId: string;
  isOwnedByUser: boolean;
  title: string;
  artistName: string;
  labelName?: string;
  releaseType: ReleaseDoc['releaseType'];
  genre: string;
  language: string;
  releaseDate: string;
  upc: string;
  coverTheme: string;
  status: ReleaseDoc['status'];
  pricePerListenUsd: number;
  dsps: string[];
  sourceRelease?: ReleaseDoc;
  sourcePublished?: PublishedReleaseDoc;
}

const FALLBACK_BARS = [
  24, 42, 58, 36, 74, 62, 85, 48, 70, 92, 64, 52, 78, 88, 45, 66, 94, 54, 72,
  60, 82, 40, 68, 76, 50, 86, 58, 44, 70, 62, 78, 38, 64, 84, 52, 68, 46, 74,
  56, 32,
];

export function ReleasedMusicModule({
  user,
  isAdmin = false,
  data,
  onNavigate,
  onRefresh,
}: ReleasedMusicModuleProps) {
  const [filterMode, setFilterMode] = useState<'published' | 'launched' | 'all'>(
    'published'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [countryScope, setCountryScope] = useState<'release' | 'catalog'>(
    'release'
  );
  const [selectedReleaseId, setSelectedReleaseId] = useState<string>('');
  const [activeTrackId, setActiveTrackId] = useState<string>('');

  // Local media vault state
  const trackedUrlsRef = useRef<string[]>([]);
  const [audioByTrack, setAudioByTrack] = useState<
    Record<string, InspectedAudio>
  >({});
  const [coversByRelease, setCoversByRelease] = useState<
    Record<string, InspectedCover>
  >({});
  const [uploadingTrackId, setUploadingTrackId] = useState<string | null>(null);

  // Published showcase status & live country detection
  const [publishedList, setPublishedList] = useState<PublishedReleaseDoc[]>([]);
  const [listenerCountry, setListenerCountry] = useState<CountryInfo>({
    countryCode: 'AO',
    countryName: 'Angola',
  });
  const [optimisticPlays, setOptimisticPlays] = useState<TrackPlayDoc[]>([]);
  const [optimisticTransactions, setOptimisticTransactions] = useState<
    TransactionDoc[]
  >([]);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // HTML5 Audio Player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<'preview' | 'full' | null>(null);
  const [unlockedSessionTrackId, setUnlockedSessionTrackId] = useState<
    string | null
  >(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);

  // Pay-Per-Listen Checkout state
  const [oneClickCredits, setOneClickCredits] = useState(true);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<'pay_listen' | 'topup'>(
    'pay_listen'
  );
  const [checkoutTarget, setCheckoutTarget] =
    useState<ListenCheckoutTarget | null>(null);
  const [pendingPlayItem, setPendingPlayItem] = useState<{
    release: CatalogPlayableItem;
    track: TrackDoc;
  } | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Hydrate saved audio/covers, detect country, and load all published showcase releases
  useEffect(() => {
    let cancelled = false;
    const urlsRef = trackedUrlsRef;

    (async () => {
      const [savedAudio, savedCovers, detected, published] = await Promise.all([
        loadAllSavedTrackAudio(),
        loadAllSavedReleaseCovers(),
        detectListenerCountry(),
        fetchPublishedReleases(50),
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

      setAudioByTrack(savedAudio);
      setCoversByRelease(savedCovers);
      setListenerCountry(detected);
      setPublishedList(published);
    })();

    return () => {
      cancelled = true;
      for (const u of urlsRef.current) {
        URL.revokeObjectURL(u);
      }
      urlsRef.current = [];
    };
  }, []);

  const publishedMap = useMemo(() => {
    const map: Record<string, PublishedReleaseDoc> = {};
    for (const p of publishedList) {
      map[p.releaseId || p.id] = p;
    }
    return map;
  }, [publishedList]);

  const deliveriesByRelease = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const del of data.deliveries) {
      if (del.status === 'takedown_sent') continue;
      const list = map.get(del.releaseId) || [];
      if (!list.includes(del.dsp)) list.push(del.dsp);
      map.set(del.releaseId, list);
    }
    return map;
  }, [data.deliveries]);

  // Unified playable catalog items (Published Public Storefront + Own Releases)
  const ownedCatalogItems = useMemo<CatalogPlayableItem[]>(() => {
    return data.releases.map((r) => ({
      id: r.id,
      ownerId: r.ownerId || user.uid,
      isOwnedByUser: true,
      title: r.title,
      artistName: r.artistName,
      labelName: r.labelName,
      releaseType: r.releaseType,
      genre: r.genre,
      language: r.language,
      releaseDate: r.releaseDate,
      upc: r.upc,
      coverTheme: r.coverTheme,
      status: r.status,
      pricePerListenUsd: publishedMap[r.id]?.pricePerListenUsd ?? LISTEN_PRICE_USD,
      dsps: deliveriesByRelease.get(r.id) || publishedMap[r.id]?.dsps || [],
      sourceRelease: r,
      sourcePublished: publishedMap[r.id],
    }));
  }, [data.releases, user.uid, publishedMap, deliveriesByRelease]);

  const publishedCatalogItems = useMemo<CatalogPlayableItem[]>(() => {
    const ownedById = new Map(ownedCatalogItems.map((item) => [item.id, item]));
    const items: CatalogPlayableItem[] = [];
    const seen = new Set<string>();

    for (const pub of publishedList) {
      const rid = pub.releaseId || pub.id;
      if (seen.has(rid)) continue;
      seen.add(rid);
      const owned = ownedById.get(rid);
      if (owned) {
        items.push(owned);
      } else {
        items.push({
          id: rid,
          ownerId: pub.ownerId,
          isOwnedByUser: pub.ownerId === user.uid,
          title: pub.title,
          artistName: pub.artistName,
          labelName: pub.labelName,
          releaseType: pub.releaseType,
          genre: pub.genre,
          language: pub.language,
          releaseDate: pub.releaseDate,
          upc: pub.upc,
          coverTheme: pub.coverTheme,
          status: pub.status,
          pricePerListenUsd: pub.pricePerListenUsd ?? LISTEN_PRICE_USD,
          dsps: pub.dsps || [],
          sourcePublished: pub,
        });
      }
    }
    return items;
  }, [publishedList, ownedCatalogItems, user.uid]);

  const launchedOwnedItems = useMemo(() => {
    return ownedCatalogItems.filter(
      (r) =>
        r.status === 'delivered_sandbox' ||
        r.dsps.length > 0 ||
        Boolean(publishedMap[r.id])
    );
  }, [ownedCatalogItems, publishedMap]);

  const displayedItems = useMemo(() => {
    let base: CatalogPlayableItem[];
    if (filterMode === 'published') {
      base = publishedCatalogItems;
    } else if (filterMode === 'launched') {
      base = launchedOwnedItems;
    } else {
      base = ownedCatalogItems;
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.artistName.toLowerCase().includes(q) ||
        r.genre.toLowerCase().includes(q) ||
        r.upc.toLowerCase().includes(q)
    );
  }, [
    filterMode,
    publishedCatalogItems,
    launchedOwnedItems,
    ownedCatalogItems,
    searchQuery,
  ]);

  const activeRelease: CatalogPlayableItem | null = useMemo(() => {
    const found = displayedItems.find((r) => r.id === selectedReleaseId);
    if (found) return found;
    return (
      displayedItems[0] ||
      publishedCatalogItems[0] ||
      launchedOwnedItems[0] ||
      ownedCatalogItems[0] ||
      null
    );
  }, [
    displayedItems,
    selectedReleaseId,
    publishedCatalogItems,
    launchedOwnedItems,
    ownedCatalogItems,
  ]);

  const activeReleaseTracks: TrackDoc[] = useMemo(() => {
    if (!activeRelease) return [];
    const ownTracks = data.tracks
      .filter((t) => t.releaseId === activeRelease.id)
      .sort((a, b) => a.trackNumber - b.trackNumber);
    if (ownTracks.length > 0) return ownTracks;

    // Synthesize primary track view from PublishedReleaseDoc for public catalog discovery
    if (activeRelease.sourcePublished) {
      const pub = activeRelease.sourcePublished;
      return [
        {
          id: pub.primaryTrackId || pub.releaseId || pub.id,
          ownerId: pub.ownerId,
          releaseId: pub.releaseId || pub.id,
          title: pub.primaryTrackTitle || pub.title,
          trackNumber: 1,
          isrc: pub.upc,
          durationSec: pub.primaryDurationSec || 180,
          explicit: false,
          audioFileName: `${pub.primaryTrackTitle || pub.title}.${pub.primaryAudioFormat.toLowerCase()}`,
          audioFormat: pub.primaryAudioFormat,
          sampleRateHz: 44100,
          bitDepth: 16,
          createdAt: null,
        },
      ];
    }
    return [];
  }, [data.tracks, activeRelease]);

  const activeTrack: TrackDoc | null = useMemo(() => {
    if (activeReleaseTracks.length === 0) return null;
    const found = activeReleaseTracks.find((t) => t.id === activeTrackId);
    if (found) return found;
    const withAudio = activeReleaseTracks.find((t) =>
      Boolean(audioByTrack[t.id])
    );
    return withAudio || activeReleaseTracks[0];
  }, [activeReleaseTracks, activeTrackId, audioByTrack]);

  // Resolve real uploaded audio OR deterministic studio stream fallback so EVERY published song plays!
  const activePlayableMedia = useMemo(() => {
    if (!activeTrack) return null;
    const localAudio = audioByTrack[activeTrack.id];
    if (localAudio) {
      return {
        objectUrl: localAudio.objectUrl,
        durationSec: localAudio.durationSec,
        waveformPeaks: localAudio.waveformPeaks,
        isLocalMaster: true,
      };
    }
    const studioFallback = getOrCreateStudioStreamUrl({
      trackId: activeTrack.id,
      genre: activeRelease?.genre,
      durationSec: activeTrack.durationSec,
    });
    return {
      objectUrl: studioFallback.objectUrl,
      durationSec: studioFallback.durationSec,
      waveformPeaks: studioFallback.waveformPeaks,
      isLocalMaster: false,
    };
  }, [activeTrack, audioByTrack, activeRelease?.genre]);

  // Combine Firestore transactions + optimistic transactions for Listen Wallet
  const mergedTransactions = useMemo(() => {
    const seen = new Set<string>();
    const combined: TransactionDoc[] = [];
    for (const t of [...optimisticTransactions, ...data.transactions]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      combined.push(t);
    }
    return combined;
  }, [optimisticTransactions, data.transactions]);

  const listenWallet = useMemo(
    () => computeListenWalletSummary(mergedTransactions),
    [mergedTransactions]
  );

  // Combine Firestore trackPlays + optimistic plays
  const mergedTrackPlays = useMemo(() => {
    const seen = new Set<string>();
    const combined: TrackPlayDoc[] = [];
    for (const p of [...optimisticPlays, ...data.trackPlays]) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      combined.push(p);
    }
    return combined;
  }, [optimisticPlays, data.trackPlays]);

  const scopedPlays = useMemo(() => {
    if (countryScope === 'release' && activeRelease) {
      return mergedTrackPlays.filter((p) => p.releaseId === activeRelease.id);
    }
    return mergedTrackPlays;
  }, [mergedTrackPlays, countryScope, activeRelease]);

  const directRevenue = useMemo(
    () => computeDirectListenRevenue(scopedPlays),
    [scopedPlays]
  );

  const [settlingListens, setSettlingListens] = useState(false);
  const [copiedSmartLinkId, setCopiedSmartLinkId] = useState<string | null>(null);

  const unsettledListens = useMemo(
    () =>
      computeUnsettledDirectListenEarnings(
        mergedTrackPlays,
        data.ledger,
        user.uid
      ),
    [mergedTrackPlays, data.ledger, user.uid]
  );

  const activeCommissionPct = useMemo(() => {
    if (isAdmin) return 0;
    const activeSub = data.subscriptions.find(
      (s) => s.status === 'active_sandbox'
    );
    const plan = EMK_PLANS.find((p) => p.code === activeSub?.planCode);
    const share = activeSub?.royaltySharePct ?? plan?.royaltySharePct ?? 85;
    return Math.max(0, 100 - share);
  }, [isAdmin, data.subscriptions]);

  const handleSettleDirectListens = async () => {
    if (unsettledListens.unsettledUsd <= 0) return;
    setSettlingListens(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await settleDirectListensToLedger(user, {
        unsettledUsd: unsettledListens.unsettledUsd,
        paidPlaysCount: unsettledListens.paidPlaysCount,
        commissionPct: activeCommissionPct,
      });
      if (res) {
        await onRefresh();
        setFeedback(
          `Liquidação concluída: ${formatUsd(res.netUsd)} USD líquidos transferidos para a Carteira EMK.`
        );
      }
    } finally {
      setSettlingListens(false);
    }
  };

  const handleCopySmartLink = async (releaseId: string) => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/release/${releaseId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSmartLinkId(releaseId);
      window.setTimeout(() => setCopiedSmartLinkId(null), 2000);
    } catch {
      setFeedback(`Smart Link pronto: ${url}`);
    }
  };

  const playCountsByTrack = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of mergedTrackPlays) {
      map.set(p.trackId, (map.get(p.trackId) || 0) + 1);
    }
    return map;
  }, [mergedTrackPlays]);

  const listensByRelease = useMemo(() => {
    const map = new Map<
      string,
      { total: number; revenueUsd: number; countries: Set<string> }
    >();
    const ensure = (rid: string) => {
      let item = map.get(rid);
      if (!item) {
        item = { total: 0, revenueUsd: 0, countries: new Set<string>() };
        map.set(rid, item);
      }
      return item;
    };
    for (const p of mergedTrackPlays) {
      const item = ensure(p.releaseId);
      item.total += 1;
      if (typeof p.costUsd === 'number' && p.costUsd > 0) {
        item.revenueUsd = Number((item.revenueUsd + p.costUsd).toFixed(2));
      }
      item.countries.add(p.countryCode);
    }
    for (const rep of data.storeReports) {
      const item = ensure(rep.releaseId);
      item.total += rep.streamsCount;
      if (rep.territory) item.countries.add(rep.territory);
    }
    return map;
  }, [mergedTrackPlays, data.storeReports]);

  const countryStats = useMemo(
    () =>
      aggregateCountriesListening({
        storeReports: data.storeReports,
        trackPlays: mergedTrackPlays,
        releaseId:
          countryScope === 'release' && activeRelease ? activeRelease.id : null,
      }),
    [data.storeReports, mergedTrackPlays, countryScope, activeRelease]
  );

  const totalAudienceListens = useMemo(
    () => countryStats.reduce((sum, c) => sum + c.totalListens, 0),
    [countryStats]
  );

  const totalPlayerPlays = useMemo(
    () => countryStats.reduce((sum, c) => sum + c.playerPlays, 0),
    [countryStats]
  );

  const topCountry = countryStats[0] || null;

  const chartData = useMemo(
    () =>
      countryStats.slice(0, 8).map((c) => ({
        country: `${c.flag} ${c.countryName}`,
        totalListens: c.totalListens,
        playerPlays: c.playerPlays,
        dspStreams: c.dspStreams,
      })),
    [countryStats]
  );

  // Sync audio element volume/mute
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const playAudioNow = async (
    targetTrack: TrackDoc,
    mode: 'preview' | 'full'
  ) => {
    const el = audioRef.current;
    if (!el) return;
    const local = audioByTrack[targetTrack.id];
    const mediaUrl = local
      ? local.objectUrl
      : getOrCreateStudioStreamUrl({
          trackId: targetTrack.id,
          genre: activeRelease?.genre,
          durationSec: targetTrack.durationSec,
        }).objectUrl;

    if (el.src !== mediaUrl) {
      el.src = mediaUrl;
      el.currentTime = 0;
      setCurrentTime(0);
    }
    try {
      await el.play();
      setIsPlaying(true);
      setPlayMode(mode);
    } catch {
      setErrorMsg(
        'O navegador bloqueou a reprodução automática. Clica novamente em Tocar.'
      );
    }
  };

  const executeListenAndPlay = async (
    release: CatalogPlayableItem,
    track: TrackDoc,
    channel: ListenPaymentChannel
  ) => {
    setCheckoutBusy(true);
    setCheckoutError(null);
    setErrorMsg(null);
    try {
      const result = await recordTrackPlay(user, {
        ownerId: release.ownerId || user.uid,
        releaseId: release.id,
        releaseTitle: release.title,
        trackId: track.id,
        trackTitle: track.title,
        countryCode: listenerCountry.countryCode,
        countryName: listenerCountry.countryName,
        source: 'released_player',
        isAdmin,
        paymentChannel: channel,
      });

      if (!result) {
        setCheckoutError(
          'Não foi possível autorizar o pagamento da ouvida agora. Verifica a ligação e tenta novamente.'
        );
        return;
      }

      setOptimisticPlays((prev) => [result.play, ...prev]);
      if (result.transaction) {
        setOptimisticTransactions((prev) => [result.transaction!, ...prev]);
      }

      setUnlockedSessionTrackId(track.id);
      setActiveTrackId(track.id);
      setCheckoutOpen(false);
      setFeedback(
        isAdmin
          ? `Passe Livre Administrador ($0.00): a tocar "${track.title}" (${countryCodeToFlag(listenerCountry.countryCode)} ${listenerCountry.countryName}).`
          : `Ouvida autorizada (${formatUsd(release.pricePerListenUsd)}) · Recibo ${result.transaction?.id.slice(0, 10) || 'OK'} · A tocar "${track.title}".`
      );
      await playAudioNow(track, 'full');
    } catch {
      setCheckoutError('Erro ao processar a ouvida de $1.00 USD.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const requestFullListen = async (
    release: CatalogPlayableItem,
    track: TrackDoc
  ) => {
    const el = audioRef.current;
    setErrorMsg(null);

    // Pause if currently playing this track in full mode
    if (
      activeTrack?.id === track.id &&
      isPlaying &&
      playMode === 'full' &&
      el
    ) {
      el.pause();
      setIsPlaying(false);
      return;
    }

    // Resume without double-charging if same active unlocked listen session is paused mid-song
    if (
      activeTrack?.id === track.id &&
      unlockedSessionTrackId === track.id &&
      playMode === 'full' &&
      el &&
      el.currentTime > 0 &&
      el.currentTime < (el.duration || 9999) - 0.5
    ) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Clica novamente em Tocar para retomar o áudio.');
      }
      return;
    }

    // Admin: Free Unlimited Play ($0.00)
    if (isAdmin) {
      await executeListenAndPlay(release, track, 'sandbox_test');
      return;
    }

    const price = release.pricePerListenUsd ?? LISTEN_PRICE_USD;

    // Non-admin with 1-Click Fast Debit + sufficient Listen Credits
    if (oneClickCredits && listenWallet.creditBalanceUsd >= price) {
      await executeListenAndPlay(release, track, 'sandbox_test');
      return;
    }

    // Open sleek $1.00 USD Pay-Per-Listen Checkout Modal
    setCheckoutError(null);
    setPendingPlayItem({ release, track });
    setCheckoutTarget({
      releaseId: release.id,
      ownerId: release.ownerId,
      releaseTitle: release.title,
      artistName: release.artistName,
      trackId: track.id,
      trackTitle: track.title,
      audioFormat: track.audioFormat,
      priceUsd: price,
    });
    setCheckoutMode('pay_listen');
    setCheckoutOpen(true);
  };

  const handleSample15s = async () => {
    if (!activeTrack || !activeRelease) return;
    const el = audioRef.current;
    if (!el) return;

    if (isPlaying && playMode === 'preview') {
      el.pause();
      setIsPlaying(false);
      setPlayMode(null);
      return;
    }

    setFeedback(
      `Amostra grátis de ${FREE_PREVIEW_SECONDS}s de "${activeTrack.title}". Clica em "Tocar · $1.00" para a ouvida completa.`
    );
    await playAudioNow(activeTrack, 'preview');
  };

  const handleSelectTrack = (track: TrackDoc, autoTriggerListen = false) => {
    setActiveTrackId(track.id);
    setCurrentTime(0);
    setIsPlaying(false);
    setPlayMode(null);
    if (autoTriggerListen && activeRelease) {
      void requestFullListen(activeRelease, track);
    }
  };

  const handleSkip = (dir: -1 | 1) => {
    if (activeReleaseTracks.length <= 1 || !activeTrack) return;
    const idx = activeReleaseTracks.findIndex((t) => t.id === activeTrack.id);
    const nextIdx =
      (idx + dir + activeReleaseTracks.length) % activeReleaseTracks.length;
    handleSelectTrack(activeReleaseTracks[nextIdx], isAdmin);
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    const maxAllowed =
      playMode === 'preview'
        ? FREE_PREVIEW_SECONDS
        : duration || activePlayableMedia?.durationSec || 0;
    if (!el || maxAllowed <= 0) return;
    const nextTime = Math.max(0, Math.min(maxAllowed, ratio * maxAllowed));
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleAttachAudio = async (
    e: React.ChangeEvent<HTMLInputElement>,
    track: TrackDoc
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingTrackId(track.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const inspected = await inspectAudioFile(file);
      trackedUrlsRef.current.push(inspected.objectUrl);
      await saveTrackAudioToVault(track.id, file, inspected);
      setAudioByTrack((prev) => ({ ...prev, [track.id]: inspected }));
      setActiveTrackId(track.id);
      setCurrentTime(0);
      setFeedback(
        `Áudio master "${inspected.fileName}" (${inspected.audioFormat}) ligado à faixa "${track.title}".`
      );
    } catch {
      setErrorMsg(
        'Não foi possível ler o ficheiro de áudio. Utiliza um ficheiro MP3, WAV ou FLAC válido.'
      );
    } finally {
      setUploadingTrackId(null);
      e.target.value = '';
    }
  };

  const handlePublishShowcase = async (item: CatalogPlayableItem) => {
    if (!item.sourceRelease) return;
    setPublishingId(item.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const tracks = data.tracks.filter((t) => t.releaseId === item.id);
      const dsps =
        deliveriesByRelease.get(item.id) || ['Spotify', 'Apple Music'];
      await publishReleaseToShowcase(user, item.sourceRelease, tracks, dsps);
      const refreshedList = await fetchPublishedReleases(50);
      setPublishedList(refreshedList);
      await onRefresh();
      setFeedback(
        `"${item.title}" publicado na Vitrine EMK ($1.00 / ouvida · Grátis p/ Admin) e visível para todos.`
      );
    } catch {
      setErrorMsg(
        'Não foi possível publicar na vitrine agora. Verifica a ligação e tenta novamente.'
      );
    } finally {
      setPublishingId(null);
    }
  };

  const handleUnpublishShowcase = async (item: CatalogPlayableItem) => {
    setPublishingId(item.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await unpublishReleaseFromShowcase(item.id);
      setPublishedList((prev) =>
        prev.filter((p) => (p.releaseId || p.id) !== item.id)
      );
      await onRefresh();
      setFeedback(`"${item.title}" removido da vitrine pública.`);
    } catch {
      setErrorMsg('Não foi possível remover da vitrine agora.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleConfirmTopUp = async (
    amountUsd: number,
    channel: ListenPaymentChannel
  ) => {
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const tx = await topUpListenWallet(user, amountUsd, channel);
      setOptimisticTransactions((prev) => [tx, ...prev]);
      setFeedback(
        `Saldo de Créditos EMK recarregado com ${formatUsd(amountUsd)} (${amountUsd} ouvidas disponíveis).`
      );
      if (pendingPlayItem) {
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

  const activeCover = activeRelease
    ? coversByRelease[activeRelease.id] || null
    : null;
  const activeTheme = activeRelease
    ? COVER_THEMES[activeRelease.coverTheme] || COVER_THEMES.obsidian_gold
    : COVER_THEMES.obsidian_gold;
  const effectiveDuration =
    playMode === 'preview'
      ? FREE_PREVIEW_SECONDS
      : duration || activePlayableMedia?.durationSec || activeTrack?.durationSec || 0;
  const progressRatio =
    effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;
  const waveformBars =
    activePlayableMedia?.waveformPeaks &&
    activePlayableMedia.waveformPeaks.length > 0
      ? activePlayableMedia.waveformPeaks
      : FALLBACK_BARS;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50 flex items-center gap-2.5">
            <Headphones className="w-5 h-5 text-cyan-400" />
            Músicas Publicadas · Pay-Per-Listen ($1.00) &amp; Países
          </h2>
          <p className="text-xs text-zinc-400 mt-1 max-w-2xl">
            Todas as músicas publicadas ficam visíveis e prontas para tocar.
            Cada ouvida completa tem o custo de{' '}
            <strong className="text-amber-400 font-mono">$1.00 USD</strong> para
            todos os utilizadores —{' '}
            <strong className="text-emerald-400">
              exceto o Administrador ($0.00 Passe Livre)
            </strong>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg emk-glass text-zinc-300">
            <Globe2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-zinc-500">Ouvinte:</span>
            <span className="font-semibold text-zinc-100">
              {countryCodeToFlag(listenerCountry.countryCode)}{' '}
              {listenerCountry.countryName}
            </span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('distribution')}
              className="emk-cta-primary px-3.5 py-2 text-xs rounded-lg cursor-pointer"
            >
              Publicar Nova Música
            </button>
          )}
        </div>
      </div>

      {/* Pay-Per-Listen Tariff & Listen Pass Bar */}
      <div className="p-4 rounded-xl emk-glass flex flex-col md:flex-row md:items-center justify-between gap-4">
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold text-emerald-300">
              Passe Livre Administrador EMK
            </span>
            <span className="text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="text-zinc-300">
              Escutas ilimitadas a{' '}
              <strong className="font-mono text-emerald-400">$0.00 USD</strong>{' '}
              (demais utilizadores pagam{' '}
              <strong className="font-mono text-amber-400">$1.00 USD</strong>{' '}
              por cada ouvida)
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-zinc-400">Saldo de Audição:</span>
                <span className="font-mono font-bold text-amber-400 tabular-nums">
                  {formatUsd(listenWallet.creditBalanceUsd)}
                </span>
                <span className="text-zinc-500 font-mono">
                  ({listenWallet.remainingListensFromCredits} ouvidas)
                </span>
              </div>
              <span className="text-zinc-600 hidden sm:inline">·</span>
              <span className="text-zinc-400">
                Tarifa por ouvida:{' '}
                <strong className="font-mono text-zinc-100">$1.00 USD</strong>
              </span>
              <span className="text-zinc-600 hidden sm:inline">·</span>
              <span className="text-zinc-500 font-mono tabular-nums">
                {listenWallet.paidListensCount} ouvida(s) paga(s)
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
                <span>Débito 1-Clique</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setPendingPlayItem(null);
                  setCheckoutTarget(null);
                  setCheckoutError(null);
                  setCheckoutMode('topup');
                  setCheckoutOpen(true);
                }}
                className="emk-cta-gold px-3.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap"
              >
                + Carregar Créditos ($5 / $10 / $25)
              </button>
            </div>
          </>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl emk-glass">
        <div className="inline-flex flex-wrap rounded-lg bg-zinc-950/90 p-1 border border-zinc-800">
          <button
            type="button"
            onClick={() => setFilterMode('published')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              filterMode === 'published'
                ? 'bg-cyan-400 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Vitrine Publicada ({publishedCatalogItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('launched')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              filterMode === 'launched'
                ? 'bg-cyan-400 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Meus Lançamentos ({launchedOwnedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              filterMode === 'all'
                ? 'bg-cyan-400 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Meu Catálogo ({ownedCatalogItems.length})
          </button>
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar música, artista ou UPC..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-zinc-950/90 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
          />
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-700/50 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-400 hover:text-emerald-200 text-xs cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-400 hover:text-rose-200 text-xs cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Empty states */}
      {publishedCatalogItems.length === 0 && ownedCatalogItems.length === 0 ? (
        <div className="p-10 rounded-xl emk-glass text-center space-y-3">
          <Disc3 className="w-10 h-10 text-cyan-400/70 mx-auto" />
          <h3 className="text-base font-bold text-zinc-100">
            Ainda não há músicas publicadas na vitrine
          </h3>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Cria o teu primeiro lançamento no Estúdio de Artista (MP3, WAV ou
            FLAC) e publica no Motor de Distribuição para que fique visível e
            disponível a $1.00 USD por ouvida.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="emk-cta-primary px-4 py-2 text-xs rounded-lg cursor-pointer"
            >
              Ir para o Estúdio de Artista
            </button>
          )}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="p-8 rounded-xl emk-glass flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-zinc-100">
              Nenhuma música encontrada neste filtro
            </h3>
            <p className="text-xs text-zinc-400">
              Alterna para &quot;Meu Catálogo&quot; para publicar uma obra na
              vitrine ou limpa o campo de pesquisa.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFilterMode('all');
              }}
              className="px-3.5 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 cursor-pointer"
            >
              Ver Meu Catálogo
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('distribution')}
                className="emk-cta-primary px-3.5 py-2 text-xs rounded-lg cursor-pointer"
              >
                Distribuir Agora
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: LIVE AUDIO PLAYER + TRACKLIST + PUBLISHED CATALOG */}
          <div className="xl:col-span-7 space-y-6">
            {activeRelease && (
              <div className="rounded-xl emk-glass overflow-hidden">
                <audio
                  ref={audioRef}
                  src={activePlayableMedia?.objectUrl || undefined}
                  onTimeUpdate={(e) => {
                    const t = e.currentTarget.currentTime;
                    setCurrentTime(t);
                    if (playMode === 'preview' && t >= FREE_PREVIEW_SECONDS) {
                      e.currentTarget.pause();
                      e.currentTarget.currentTime = 0;
                      setIsPlaying(false);
                      setPlayMode(null);
                      setCurrentTime(0);
                      setFeedback(
                        `Amostra grátis de ${FREE_PREVIEW_SECONDS}s terminada. Desbloqueia a ouvida completa por ${formatUsd(activeRelease.pricePerListenUsd)}.`
                      );
                    }
                  }}
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur)) setDuration(dur);
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                    setPlayMode(null);
                    setUnlockedSessionTrackId(null);
                    if (isAdmin && activeReleaseTracks.length > 1) {
                      handleSkip(1);
                    }
                  }}
                />

                {/* Top Release Info + Cover */}
                <div className="p-5 border-b border-zinc-800/80 flex flex-col sm:flex-row gap-5">
                  <div
                    className={`relative w-32 h-32 rounded-xl overflow-hidden shrink-0 border border-cyan-500/25 bg-gradient-to-br ${activeTheme.gradient} flex flex-col items-center justify-center p-3 text-center`}
                  >
                    {activeCover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeCover.objectUrl}
                        alt={activeRelease.title}
                        className="w-full h-full object-cover absolute inset-0"
                      />
                    ) : (
                      <>
                        <Disc3
                          className={`w-9 h-9 ${activeTheme.accent} ${
                            isPlaying ? 'animate-spin' : ''
                          }`}
                        />
                        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-300 mt-2 line-clamp-2">
                          {activeRelease.title}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-semibold uppercase tracking-wider ${
                            RELEASE_STATUS_META[activeRelease.status]?.tone ||
                            'text-emerald-400'
                          }`}
                        >
                          {RELEASE_STATUS_META[activeRelease.status]?.label ||
                            activeRelease.status}{' '}
                          · {activeRelease.releaseType.toUpperCase()}
                        </span>

                        <span
                          className={`text-xs font-mono font-bold tabular-nums ${
                            isAdmin ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {isAdmin
                            ? 'Passe Livre Admin · $0.00'
                            : `${formatUsd(activeRelease.pricePerListenUsd)} / ouvida`}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-zinc-50 truncate">
                        {activeRelease.title}
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {activeRelease.artistName} · {activeRelease.genre} ·{' '}
                        <span className="font-mono tabular-nums">
                          {activeRelease.releaseDate}
                        </span>
                      </p>
                      <p className="text-[11px] text-zinc-500 font-mono">
                        UPC {activeRelease.upc} ·{' '}
                        {activeRelease.dsps.length > 0
                          ? `Lojas: ${activeRelease.dsps.join(' · ')}`
                          : 'EMK Global'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 text-[11px]">
                      {publishedMap[activeRelease.id] ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                            <Radio className="w-3.5 h-3.5" />
                            Visível na Vitrine Pública
                          </span>
                          <Link
                            href={`/release/${activeRelease.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-4"
                          >
                            Smart Link
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleCopySmartLink(activeRelease.id)}
                            className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 cursor-pointer"
                          >
                            {copiedSmartLinkId === activeRelease.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                Copiado!
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copiar Link
                              </>
                            )}
                          </button>
                        </div>
                      ) : activeRelease.sourceRelease ? (
                        <button
                          type="button"
                          disabled={publishingId === activeRelease.id}
                          onClick={() => handlePublishShowcase(activeRelease)}
                          className="inline-flex items-center gap-1.5 font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {publishingId === activeRelease.id
                            ? 'A publicar...'
                            : 'Publicar na Vitrine ($1.00/ouvida)'}
                        </button>
                      ) : null}

                      {publishedMap[activeRelease.id] &&
                        (activeRelease.isOwnedByUser || isAdmin) && (
                          <div className="flex items-center gap-4">
                            {activeRelease.sourceRelease && (
                              <button
                                type="button"
                                disabled={publishingId === activeRelease.id}
                                onClick={() =>
                                  handlePublishShowcase(activeRelease)
                                }
                                className="text-cyan-400 hover:text-cyan-300 underline underline-offset-4 cursor-pointer disabled:opacity-50"
                              >
                                {publishingId === activeRelease.id
                                  ? 'A sincronizar...'
                                  : 'Atualizar vitrine'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={publishingId === activeRelease.id}
                              onClick={() =>
                                handleUnpublishShowcase(activeRelease)
                              }
                              className="text-zinc-400 hover:text-rose-400 underline underline-offset-4 cursor-pointer disabled:opacity-50"
                            >
                              Remover da vitrine
                            </button>
                          </div>
                        )}
                    </div>
                  </div>
                </div>

                {/* Live Audio Player Controls */}
                <div className="p-5 bg-zinc-950/60 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wider text-cyan-400/80 font-semibold">
                        {isPlaying && playMode === 'preview'
                          ? `Amostra Grátis (${FREE_PREVIEW_SECONDS}s)`
                          : isPlaying && playMode === 'full'
                            ? isAdmin
                              ? 'Reprodução Admin ($0.00)'
                              : 'Ouvida Completa Desbloqueada ($1.00)'
                            : 'Faixa Selecionada'}
                      </p>
                      <p className="text-sm font-semibold text-zinc-100 truncate">
                        {activeTrack
                          ? `${String(activeTrack.trackNumber).padStart(2, '0')}. ${activeTrack.title}`
                          : 'Sem faixas registadas'}
                      </p>
                      {activeTrack && (
                        <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                          {activeTrack.audioFormat} ·{' '}
                          {(activeTrack.sampleRateHz / 1000).toFixed(1)} kHz ·{' '}
                          {activePlayableMedia?.isLocalMaster
                            ? 'Master Original Carregado'
                            : 'Stream EMK Pronto'}
                        </p>
                      )}
                    </div>

                    {activeTrack && (activeRelease.isOwnedByUser || isAdmin) && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-700 rounded-lg hover:border-cyan-400/60 hover:text-cyan-300 transition-colors cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingTrackId === activeTrack.id
                            ? 'A carregar...'
                            : activePlayableMedia?.isLocalMaster
                              ? 'Trocar Master'
                              : 'Anexar MP3 / WAV / FLAC'}
                        </span>
                        <input
                          type="file"
                          accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/flac,.mp3,.wav,.flac"
                          onChange={(e) => handleAttachAudio(e, activeTrack)}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  {/* Interactive Waveform */}
                  <div
                    role="slider"
                    aria-label="Progresso da reprodução"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(effectiveDuration)}
                    aria-valuenow={Math.round(currentTime)}
                    tabIndex={0}
                    onClick={(e) => {
                      if (!activePlayableMedia) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = (e.clientX - rect.left) / rect.width;
                      handleSeek(ratio);
                    }}
                    className="h-14 flex items-end gap-[3px] px-2.5 py-2 rounded-lg bg-zinc-950/90 border border-zinc-800 cursor-pointer"
                  >
                    {waveformBars.map((val, idx) => {
                      const ratio = idx / Math.max(1, waveformBars.length - 1);
                      const filled = ratio <= progressRatio && currentTime > 0;
                      const heightPct = Math.max(14, Math.min(100, val));
                      return (
                        <div
                          key={idx}
                          style={{ height: `${heightPct}%` }}
                          className={`flex-1 rounded-sm transition-colors ${
                            filled
                              ? playMode === 'preview'
                                ? 'bg-amber-400'
                                : 'bg-cyan-400'
                              : 'bg-zinc-800 hover:bg-zinc-600'
                          }`}
                        />
                      );
                    })}
                  </div>

                  {/* Transport Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSkip(-1)}
                        disabled={activeReleaseTracks.length <= 1}
                        aria-label="Faixa anterior"
                        className="p-2 text-zinc-400 hover:text-zinc-100 disabled:opacity-30 cursor-pointer"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>

                      {!isAdmin && activeTrack && (
                        <button
                          type="button"
                          onClick={handleSample15s}
                          className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            isPlaying && playMode === 'preview'
                              ? 'border-amber-400/70 bg-amber-500/15 text-amber-300'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500'
                          }`}
                        >
                          {isPlaying && playMode === 'preview' ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Pausar 15s</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>Amostra 15s</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!activeTrack || checkoutBusy}
                        onClick={() => {
                          if (activeRelease && activeTrack) {
                            void requestFullListen(activeRelease, activeTrack);
                          }
                        }}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-xs transition-all cursor-pointer disabled:opacity-40 ${
                          isPlaying && playMode === 'full'
                            ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                            : isAdmin
                              ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                              : 'emk-cta-primary'
                        }`}
                      >
                        {isPlaying && playMode === 'full' ? (
                          <>
                            <Pause className="w-4 h-4" />
                            <span>Pausar</span>
                          </>
                        ) : isAdmin ? (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>Tocar Grátis (Admin)</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            <span>
                              Tocar Completa ·{' '}
                              {formatUsd(activeRelease.pricePerListenUsd)}
                            </span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSkip(1)}
                        disabled={activeReleaseTracks.length <= 1}
                        aria-label="Faixa seguinte"
                        className="p-2 text-zinc-400 hover:text-zinc-100 disabled:opacity-30 cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>

                      <span className="ml-1 text-xs font-mono tabular-nums text-zinc-400">
                        {formatDuration(currentTime)} /{' '}
                        {formatDuration(effectiveDuration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMuted((m) => !m)}
                        aria-label={muted ? 'Ativar som' : 'Silenciar'}
                        className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      >
                        {muted || volume === 0 ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(e) => {
                          setMuted(false);
                          setVolume(Number(e.target.value));
                        }}
                        aria-label="Volume"
                        className="w-20 accent-cyan-400 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Tracklist inside selected release */}
                <div className="p-5 border-t border-zinc-800/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Alinhamento de Faixas ({activeReleaseTracks.length})
                    </h4>
                    <span className="text-[11px] text-zinc-500">
                      {isAdmin
                        ? 'Clica numa faixa para ouvir grátis (Admin)'
                        : 'Clica numa faixa para desbloquear ($1.00 / ouvida)'}
                    </span>
                  </div>

                  <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-lg overflow-hidden">
                    {activeReleaseTracks.map((trk) => {
                      const hasLocalMaster = Boolean(audioByTrack[trk.id]);
                      const isCurrent = activeTrack?.id === trk.id;
                      const trackPlaysCount = playCountsByTrack.get(trk.id) || 0;
                      return (
                        <div
                          key={trk.id}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                            isCurrent
                              ? 'bg-cyan-500/10'
                              : 'bg-zinc-950/40 hover:bg-zinc-900'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectTrack(trk, true)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span
                              className={`w-6 h-6 rounded-md flex items-center justify-center text-[11px] font-mono shrink-0 ${
                                isCurrent && isPlaying
                                  ? 'bg-cyan-400 text-zinc-950 font-bold'
                                  : isCurrent
                                    ? 'bg-cyan-500/20 text-cyan-300'
                                    : 'bg-zinc-900 text-zinc-400'
                              }`}
                            >
                              {isCurrent && isPlaying ? (
                                <Pause className="w-3 h-3" />
                              ) : (
                                <Play className="w-3 h-3" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p
                                className={`text-xs font-semibold truncate ${
                                  isCurrent ? 'text-cyan-300' : 'text-zinc-100'
                                }`}
                              >
                                {trk.title}
                              </p>
                              <p className="text-[11px] text-zinc-500 font-mono truncate">
                                {trk.audioFormat} ·{' '}
                                {formatDuration(trk.durationSec)} ·{' '}
                                {hasLocalMaster
                                  ? 'Master original'
                                  : 'Stream EMK'}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-3 shrink-0">
                            <span
                              className={`text-[11px] font-mono font-semibold tabular-nums ${
                                isAdmin ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {isAdmin
                                ? '$0.00'
                                : formatUsd(activeRelease.pricePerListenUsd)}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                              {formatNumber(trackPlaysCount)}{' '}
                              {trackPlaysCount === 1 ? 'play' : 'plays'}
                            </span>
                            {(activeRelease.isOwnedByUser || isAdmin) && (
                              <label className="text-[11px] text-zinc-400 hover:text-cyan-400 cursor-pointer flex items-center gap-1">
                                <Upload className="w-3 h-3" />
                                <span className="hidden sm:inline">
                                  {hasLocalMaster ? 'Trocar' : 'Master'}
                                </span>
                                <input
                                  type="file"
                                  accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/flac,.mp3,.wav,.flac"
                                  onChange={(e) => handleAttachAudio(e, trk)}
                                  className="sr-only"
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Catalog List of Published & Launched Songs */}
            <div className="rounded-xl emk-glass p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-zinc-100">
                  {filterMode === 'published'
                    ? 'Vitrine Global de Músicas Publicadas'
                    : filterMode === 'launched'
                      ? 'Meus Lançamentos Distribuídos'
                      : 'Todo o Meu Catálogo'}
                </h3>
                <span className="text-xs font-mono tabular-nums text-zinc-500">
                  {displayedItems.length} obra(s)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {displayedItems.map((rel) => {
                  const selected = activeRelease?.id === rel.id;
                  const relCover = coversByRelease[rel.id];
                  const relTheme =
                    COVER_THEMES[rel.coverTheme] || COVER_THEMES.obsidian_gold;
                  const listenMeta = listensByRelease.get(rel.id);

                  return (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => {
                        setSelectedReleaseId(rel.id);
                        setActiveTrackId('');
                        setCurrentTime(0);
                        setIsPlaying(false);
                        setPlayMode(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors flex items-center gap-3 cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/10 border-cyan-400/50'
                          : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <div
                        className={`relative w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-zinc-800 bg-gradient-to-br ${relTheme.gradient} flex items-center justify-center`}
                      >
                        {relCover ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={relCover.objectUrl}
                            alt={rel.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className={`w-5 h-5 ${relTheme.accent}`} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-xs font-bold truncate ${
                              selected ? 'text-cyan-300' : 'text-zinc-100'
                            }`}
                          >
                            {rel.title}
                          </p>
                          <span
                            className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                              isAdmin ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {isAdmin
                              ? '$0.00'
                              : formatUsd(rel.pricePerListenUsd)}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {rel.artistName} · {rel.genre}
                        </p>
                        <p className="text-[11px] text-zinc-500 font-mono tabular-nums truncate mt-0.5">
                          {formatNumber(listenMeta?.total || 0)} audições
                          {(listenMeta?.revenueUsd || 0) > 0
                            ? ` · ${formatUsd(listenMeta!.revenueUsd)}`
                            : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: PAID REVENUE + COUNTRIES LISTENING + RECEIPTS */}
          <div className="xl:col-span-5 space-y-5">
            <div className="rounded-xl emk-glass p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-cyan-400" />
                    Receita ($1/ouvida) &amp; Países Ouvintes
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {countryScope === 'release' && activeRelease
                      ? `Audiência de "${activeRelease.title}"`
                      : 'Audiência combinada do catálogo'}
                  </p>
                </div>

                <div className="inline-flex rounded-lg bg-zinc-950 p-0.5 border border-zinc-800 self-start">
                  <button
                    type="button"
                    onClick={() => setCountryScope('release')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                      countryScope === 'release'
                        ? 'bg-cyan-400/20 text-cyan-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Esta Música
                  </button>
                  <button
                    type="button"
                    onClick={() => setCountryScope('catalog')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                      countryScope === 'catalog'
                        ? 'bg-cyan-400/20 text-cyan-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Catálogo
                  </button>
                </div>
              </div>

              {/* 4 Summary Metrics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <DollarSign className="w-3 h-3 text-amber-400" />
                    Receita Direta ($1)
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-amber-400 mt-1">
                    {formatUsd(directRevenue.totalDirectRevenueUsd)}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                    {directRevenue.paidPlaysCount} pagas ·{' '}
                    {directRevenue.adminFreePlaysCount} admin
                  </p>
                  {unsettledListens.unsettledUsd > 0 && (
                    <button
                      type="button"
                      disabled={settlingListens}
                      onClick={() => void handleSettleDirectListens()}
                      className="mt-2 w-full py-1 px-2 rounded-md text-[10px] font-bold bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {settlingListens
                        ? 'A transferir...'
                        : `Transferir ${formatUsd(unsettledListens.unsettledUsd)} p/ Carteira`}
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800">
                  <p className="text-[11px] text-zinc-500">Total Audições</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-cyan-300 mt-1">
                    {formatNumber(totalAudienceListens)}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                    {countryStats.length} país(es) ativo(s)
                  </p>
                </div>
              </div>

              {topCountry && (
                <div className="px-3.5 py-2.5 rounded-lg bg-zinc-950/70 border border-zinc-800 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">País #1 em Audições</span>
                  <span className="font-semibold text-emerald-400">
                    {topCountry.flag} {topCountry.countryName} (
                    {topCountry.sharePct.toFixed(1)}%)
                  </span>
                </div>
              )}

              {/* Chart or Empty State */}
              {countryStats.length === 0 ? (
                <div className="p-6 rounded-xl bg-zinc-950/60 border border-zinc-800/80 text-center space-y-2.5">
                  <Globe2 className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-xs font-semibold text-zinc-200">
                    Ainda sem países registados para{' '}
                    {countryScope === 'release' ? 'esta música' : 'o catálogo'}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Assim que a música for tocada no player ao lado (país atual:{' '}
                    <span className="text-zinc-200 font-medium">
                      {countryCodeToFlag(listenerCountry.countryCode)}{' '}
                      {listenerCountry.countryName}
                    </span>
                    ), o país ouvinte e a receita de $1.00 USD aparecem aqui em
                    tempo real.
                  </p>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('royalties')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300 mt-1 cursor-pointer"
                    >
                      <span>Importar Relatórios DSP por Território</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Horizontal Bar Chart */}
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={chartData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="#1d2f4d"
                          horizontal={false}
                        />
                        <XAxis
                          type="number"
                          stroke="#8597b6"
                          tick={{ fill: '#94a3b8', fontSize: 11 }}
                        />
                        <YAxis
                          type="category"
                          dataKey="country"
                          width={118}
                          stroke="#8597b6"
                          tick={{ fill: '#e2e8f0', fontSize: 11 }}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(34, 211, 238, 0.08)' }}
                          contentStyle={{
                            backgroundColor: '#0b1122',
                            borderColor: '#24385c',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#f1f5f9',
                          }}
                          formatter={(value) => [
                            `${formatNumber(Number(value ?? 0))} audições`,
                            'Total',
                          ]}
                        />
                        <Bar
                          dataKey="totalListens"
                          fill="#22d3ee"
                          radius={[0, 4, 4, 0]}
                          barSize={18}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Ranked Country Breakdown */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 px-1">
                      <span>Ranking por País</span>
                      <span className="font-mono tabular-nums">
                        {formatNumber(totalPlayerPlays)} player ·{' '}
                        {formatNumber(totalAudienceListens - totalPlayerPlays)}{' '}
                        DSP
                      </span>
                    </div>

                    <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-lg overflow-hidden">
                      {countryStats.map((stat, idx) => (
                        <div
                          key={`${stat.countryCode}-${stat.countryName}`}
                          className="p-3 bg-zinc-950/50 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[11px] font-mono text-zinc-500 w-5 shrink-0">
                                #{idx + 1}
                              </span>
                              <span className="text-base leading-none shrink-0">
                                {stat.flag}
                              </span>
                              <span className="text-xs font-semibold text-zinc-100 truncate">
                                {stat.countryName}
                              </span>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-bold font-mono tabular-nums text-zinc-100">
                                {formatNumber(stat.totalListens)}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-cyan-400 ml-2">
                                {stat.sharePct.toFixed(1)}%
                              </span>
                            </div>
                          </div>

                          <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              style={{
                                width: `${Math.max(3, Math.min(100, stat.sharePct))}%`,
                              }}
                              className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 rounded-full"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                            <span className="truncate">
                              {stat.dsps.join(' · ')}
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              Player: {formatNumber(stat.playerPlays)} · DSP:{' '}
                              {formatNumber(stat.dspStreams)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Recent Pay-Per-Listen Receipts Feed */}
            <div className="rounded-xl emk-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-amber-400" />
                  Registo de Ouvidas &amp; Tarifas
                </h3>
                <span className="text-[11px] font-mono text-zinc-500">
                  Últimas {Math.min(8, scopedPlays.length)}
                </span>
              </div>

              {scopedPlays.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">
                  Nenhuma ouvida registada ainda nesta seleção.
                </p>
              ) : (
                <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-lg overflow-hidden">
                  {scopedPlays.slice(0, 8).map((play) => {
                    const isFreeAdmin =
                      play.billingStatus === 'admin_free' ||
                      (play.costUsd ?? 0) === 0;
                    return (
                      <div
                        key={play.id}
                        className="px-3.5 py-2.5 bg-zinc-950/50 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-200 truncate">
                            {play.trackTitle}
                          </p>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {countryCodeToFlag(play.countryCode)}{' '}
                            {play.countryName} · {play.releaseTitle}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono font-bold tabular-nums ${
                              isFreeAdmin
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }`}
                          >
                            {isFreeAdmin
                              ? '$0.00'
                              : formatUsd(play.costUsd ?? LISTEN_PRICE_USD)}
                          </p>
                          <p className="text-[10px] text-zinc-500">
                            {isFreeAdmin ? 'Admin Grátis' : 'Ouvida Paga'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ListenCheckoutModal
        open={checkoutOpen}
        initialMode={checkoutMode}
        target={checkoutTarget}
        wallet={listenWallet}
        listenerCountry={listenerCountry}
        busy={checkoutBusy}
        error={checkoutError}
        onClose={() => setCheckoutOpen(false)}
        onConfirmListen={async (ch) => {
          if (pendingPlayItem) {
            await executeListenAndPlay(
              pendingPlayItem.release,
              pendingPlayItem.track,
              ch
            );
          }
        }}
        onConfirmTopUp={handleConfirmTopUp}
      />
    </div>
  );
}
