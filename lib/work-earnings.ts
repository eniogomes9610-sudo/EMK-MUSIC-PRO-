import type { WorkspaceSnapshot } from '@/lib/emk-store';
import type {
  ReleaseDoc,
  ReleaseStatus,
  ReleaseType,
  RoyaltySplitDoc,
  StoreReportDoc,
  TrackDoc,
} from '@/lib/emk-types';
import { DEFAULT_EXCHANGE_RATES } from '@/lib/payment-config';

export interface WorkDspBreakdown {
  dsp: string;
  streams: number;
  grossUsd: number;
  artistNetUsd: number;
  sharePct: number;
}

export interface WorkTerritoryBreakdown {
  territory: string;
  streams: number;
  grossUsd: number;
  sharePct: number;
}

export interface WorkPeriodBreakdown {
  periodMonth: string;
  streams: number;
  grossUsd: number;
  artistNetUsd: number;
}

export interface WorkSplitBreakdown {
  id: string;
  collaboratorName: string;
  collaboratorEmail: string;
  role: string;
  percentage: number;
  amountUsd: number;
  status: RoyaltySplitDoc['status'];
}

export interface WorkEarningsItem {
  releaseId: string;
  title: string;
  artistName: string;
  releaseType: ReleaseType;
  genre: string;
  upc: string;
  releaseDate: string;
  status: ReleaseStatus;
  coverTheme: string;
  isArchived: boolean;
  tracks: TrackDoc[];
  trackCount: number;
  reportsCount: number;
  streams: number;
  grossUsd: number;
  commissionPct: number;
  platformCommissionUsd: number;
  netAfterCommissionUsd: number;
  collaboratorPct: number;
  artistSharePct: number;
  collaboratorsUsd: number;
  artistNetUsd: number;
  artistNetAoa: number;
  rpmUsd: number;
  dspBreakdown: WorkDspBreakdown[];
  territoryBreakdown: WorkTerritoryBreakdown[];
  periodBreakdown: WorkPeriodBreakdown[];
  splitsBreakdown: WorkSplitBreakdown[];
}

export interface WorkEarningsSummary {
  works: WorkEarningsItem[];
  byReleaseId: Map<string, WorkEarningsItem>;
  totalWorks: number;
  earningWorksCount: number;
  totalStreams: number;
  totalGrossUsd: number;
  totalPlatformCommissionUsd: number;
  totalCollaboratorsUsd: number;
  totalArtistNetUsd: number;
  totalArtistNetAoa: number;
  commissionPct: number;
  topWork: WorkEarningsItem | null;
}

function round2(value: number): number {
  return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

export function resolveEffectiveCommissionPct(
  data: WorkspaceSnapshot,
  isAdmin: boolean
): number {
  if (isAdmin) return 0;
  const activeSub =
    data.subscriptions.find((s) => s.status === 'active_sandbox') ||
    data.subscriptions[0];
  if (!activeSub) return 15;
  return Math.max(0, Math.min(100, 100 - activeSub.royaltySharePct));
}

function buildWorkItem(params: {
  release: ReleaseDoc | null;
  releaseId: string;
  fallbackTitle: string;
  reports: StoreReportDoc[];
  tracks: TrackDoc[];
  splits: RoyaltySplitDoc[];
  commissionPct: number;
  usdToAoaRate: number;
}): WorkEarningsItem {
  const {
    release,
    releaseId,
    fallbackTitle,
    reports,
    tracks,
    splits,
    commissionPct,
    usdToAoaRate,
  } = params;

  const sortedTracks = [...tracks].sort((a, b) => a.trackNumber - b.trackNumber);
  const streams = reports.reduce((acc, r) => acc + Math.max(0, r.streamsCount), 0);
  const grossUsd = round2(
    reports.reduce((acc, r) => acc + Math.max(0, r.grossAmountUsd), 0)
  );
  const platformCommissionUsd = round2((grossUsd * commissionPct) / 100);
  const netAfterCommissionUsd = round2(
    Math.max(0, grossUsd - platformCommissionUsd)
  );

  const rawCollabPct = splits.reduce((acc, s) => acc + Math.max(0, s.percentage), 0);
  const collaboratorPct = round2(Math.min(100, rawCollabPct));
  const artistSharePct = round2(Math.max(0, 100 - collaboratorPct));

  const splitsBreakdown: WorkSplitBreakdown[] = splits.map((s) => ({
    id: s.id,
    collaboratorName: s.collaboratorName,
    collaboratorEmail: s.collaboratorEmail,
    role: s.role,
    percentage: s.percentage,
    amountUsd: round2((netAfterCommissionUsd * s.percentage) / 100),
    status: s.status,
  }));

  const collaboratorsUsd = round2(
    Math.min(
      netAfterCommissionUsd,
      splitsBreakdown.reduce((acc, s) => acc + s.amountUsd, 0)
    )
  );

  const artistNetUsd = round2(Math.max(0, netAfterCommissionUsd - collaboratorsUsd));
  const safeRate = Math.max(1, Number.isFinite(usdToAoaRate) ? usdToAoaRate : DEFAULT_EXCHANGE_RATES.usdToAoa);
  const artistNetAoa = Math.round(artistNetUsd * safeRate);
  const rpmUsd = streams > 0 ? round2((grossUsd / streams) * 1000) : 0;

  // Net retention ratio from gross -> artist net for per-DSP & per-month proportional view
  const artistRetentionRatio =
    grossUsd > 0
      ? artistNetUsd / grossUsd
      : ((100 - commissionPct) / 100) * (artistSharePct / 100);

  // DSP breakdown
  const dspMap = new Map<string, { dsp: string; streams: number; grossUsd: number }>();
  const territoryMap = new Map<
    string,
    { territory: string; streams: number; grossUsd: number }
  >();
  const periodMap = new Map<
    string,
    { periodMonth: string; streams: number; grossUsd: number }
  >();

  for (const r of reports) {
    const dspKey = r.dsp.trim() || 'Outro DSP';
    const dEntry = dspMap.get(dspKey) || { dsp: dspKey, streams: 0, grossUsd: 0 };
    dEntry.streams += Math.max(0, r.streamsCount);
    dEntry.grossUsd = round2(dEntry.grossUsd + Math.max(0, r.grossAmountUsd));
    dspMap.set(dspKey, dEntry);

    const terKey = r.territory.trim() || 'Global';
    const tEntry = territoryMap.get(terKey) || {
      territory: terKey,
      streams: 0,
      grossUsd: 0,
    };
    tEntry.streams += Math.max(0, r.streamsCount);
    tEntry.grossUsd = round2(tEntry.grossUsd + Math.max(0, r.grossAmountUsd));
    territoryMap.set(terKey, tEntry);

    const pKey = r.periodMonth.trim() || 'Sem data';
    const pEntry = periodMap.get(pKey) || {
      periodMonth: pKey,
      streams: 0,
      grossUsd: 0,
    };
    pEntry.streams += Math.max(0, r.streamsCount);
    pEntry.grossUsd = round2(pEntry.grossUsd + Math.max(0, r.grossAmountUsd));
    periodMap.set(pKey, pEntry);
  }

  const dspBreakdown: WorkDspBreakdown[] = Array.from(dspMap.values())
    .sort((a, b) => b.grossUsd - a.grossUsd || b.streams - a.streams)
    .map((entry) => ({
      dsp: entry.dsp,
      streams: entry.streams,
      grossUsd: entry.grossUsd,
      artistNetUsd: round2(entry.grossUsd * artistRetentionRatio),
      sharePct: grossUsd > 0 ? round2((entry.grossUsd / grossUsd) * 100) : 0,
    }));

  const territoryBreakdown: WorkTerritoryBreakdown[] = Array.from(
    territoryMap.values()
  )
    .sort((a, b) => b.grossUsd - a.grossUsd || b.streams - a.streams)
    .map((entry) => ({
      territory: entry.territory,
      streams: entry.streams,
      grossUsd: entry.grossUsd,
      sharePct: grossUsd > 0 ? round2((entry.grossUsd / grossUsd) * 100) : 0,
    }));

  const periodBreakdown: WorkPeriodBreakdown[] = Array.from(periodMap.values())
    .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth))
    .map((entry) => ({
      periodMonth: entry.periodMonth,
      streams: entry.streams,
      grossUsd: entry.grossUsd,
      artistNetUsd: round2(entry.grossUsd * artistRetentionRatio),
    }));

  return {
    releaseId,
    title: release?.title || fallbackTitle || 'Obra Arquivada',
    artistName: release?.artistName || 'Catálogo EMK',
    releaseType: release?.releaseType || 'single',
    genre: release?.genre || 'Catálogo',
    upc: release?.upc || '—',
    releaseDate: release?.releaseDate || '—',
    status: release?.status || 'taken_down',
    coverTheme: release?.coverTheme || 'obsidian_gold',
    isArchived: !release,
    tracks: sortedTracks,
    trackCount: sortedTracks.length,
    reportsCount: reports.length,
    streams,
    grossUsd,
    commissionPct,
    platformCommissionUsd,
    netAfterCommissionUsd,
    collaboratorPct,
    artistSharePct,
    collaboratorsUsd,
    artistNetUsd,
    artistNetAoa,
    rpmUsd,
    dspBreakdown,
    territoryBreakdown,
    periodBreakdown,
    splitsBreakdown,
  };
}

export function computeArtistWorkEarnings(
  data: WorkspaceSnapshot,
  isAdmin = false,
  usdToAoaRate: number = DEFAULT_EXCHANGE_RATES.usdToAoa
): WorkEarningsSummary {
  const commissionPct = resolveEffectiveCommissionPct(data, isAdmin);

  const reportsByRelease = new Map<string, StoreReportDoc[]>();
  for (const r of data.storeReports) {
    const key = r.releaseId || `orphan:${r.releaseTitle}`;
    const list = reportsByRelease.get(key) || [];
    list.push(r);
    reportsByRelease.set(key, list);
  }

  // Include direct $1.00 USD paid listens from EMK Vitrine / Player (admin $0 plays excluded from revenue)
  for (const play of data.trackPlays || []) {
    const fee = typeof play.costUsd === 'number' ? play.costUsd : 0;
    if (fee <= 0 || play.billingStatus === 'admin_free') continue;
    const key = play.releaseId || `orphan:${play.releaseTitle}`;
    const list = reportsByRelease.get(key) || [];
    const playDate = play.playedAt?.toDate?.();
    const periodMonth = playDate
      ? `${playDate.getFullYear()}-${String(playDate.getMonth() + 1).padStart(2, '0')}`
      : new Date().toISOString().slice(0, 7);
    list.push({
      id: `direct_${play.id}`,
      ownerId: play.ownerId,
      dsp: 'EMK Vitrine ($1/ouvida)',
      periodMonth,
      territory: play.countryName || play.countryCode || 'Global',
      releaseId: play.releaseId,
      releaseTitle: play.releaseTitle,
      streamsCount: 1,
      grossAmountUsd: fee,
      currency: 'USD',
      reconciled: true,
      sourceMode: 'sandbox_statement',
      createdAt: play.playedAt || null,
    });
    reportsByRelease.set(key, list);
  }

  const tracksByRelease = new Map<string, TrackDoc[]>();
  for (const t of data.tracks) {
    const list = tracksByRelease.get(t.releaseId) || [];
    list.push(t);
    tracksByRelease.set(t.releaseId, list);
  }

  const splitsByRelease = new Map<string, RoyaltySplitDoc[]>();
  for (const s of data.splits) {
    const list = splitsByRelease.get(s.releaseId) || [];
    list.push(s);
    splitsByRelease.set(s.releaseId, list);
  }

  const works: WorkEarningsItem[] = [];
  const seenReleaseIds = new Set<string>();

  for (const rel of data.releases) {
    seenReleaseIds.add(rel.id);
    works.push(
      buildWorkItem({
        release: rel,
        releaseId: rel.id,
        fallbackTitle: rel.title,
        reports: reportsByRelease.get(rel.id) || [],
        tracks: tracksByRelease.get(rel.id) || [],
        splits: splitsByRelease.get(rel.id) || [],
        commissionPct,
        usdToAoaRate,
      })
    );
  }

  // Include orphaned store reports so earnings totals always reconcile with store_reports
  for (const [key, reps] of reportsByRelease.entries()) {
    if (seenReleaseIds.has(key)) continue;
    works.push(
      buildWorkItem({
        release: null,
        releaseId: key,
        fallbackTitle: reps[0]?.releaseTitle || 'Obra Removida',
        reports: reps,
        tracks: tracksByRelease.get(key) || [],
        splits: splitsByRelease.get(key) || [],
        commissionPct,
        usdToAoaRate,
      })
    );
  }

  const byReleaseId = new Map<string, WorkEarningsItem>();
  let totalStreams = 0;
  let totalGrossUsd = 0;
  let totalPlatformCommissionUsd = 0;
  let totalCollaboratorsUsd = 0;
  let totalArtistNetUsd = 0;
  let totalArtistNetAoa = 0;
  let earningWorksCount = 0;
  let topWork: WorkEarningsItem | null = null;

  for (const w of works) {
    byReleaseId.set(w.releaseId, w);
    totalStreams += w.streams;
    totalGrossUsd += w.grossUsd;
    totalPlatformCommissionUsd += w.platformCommissionUsd;
    totalCollaboratorsUsd += w.collaboratorsUsd;
    totalArtistNetUsd += w.artistNetUsd;
    totalArtistNetAoa += w.artistNetAoa;
    if (w.grossUsd > 0 || w.streams > 0) {
      earningWorksCount += 1;
    }
    if (
      w.artistNetUsd > 0 &&
      (!topWork || w.artistNetUsd > topWork.artistNetUsd)
    ) {
      topWork = w;
    }
  }

  return {
    works,
    byReleaseId,
    totalWorks: works.length,
    earningWorksCount,
    totalStreams,
    totalGrossUsd: round2(totalGrossUsd),
    totalPlatformCommissionUsd: round2(totalPlatformCommissionUsd),
    totalCollaboratorsUsd: round2(totalCollaboratorsUsd),
    totalArtistNetUsd: round2(totalArtistNetUsd),
    totalArtistNetAoa,
    commissionPct,
    topWork,
  };
}
