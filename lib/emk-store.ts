'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore/lite';
import type { User } from 'firebase/auth';
import {
  db,
  BOOTSTRAPPED_ADMIN_EMAIL,
  handleFirestoreError,
  OperationType,
  withFirestoreRetry,
} from './firebase';
import type {
  ProfileDoc,
  ArtistDoc,
  LabelDoc,
  ArtistMemberDoc,
  ReleaseDoc,
  TrackDoc,
  ContributorDoc,
  RoyaltySplitDoc,
  DeliveryDoc,
  StoreReportDoc,
  LedgerEntryDoc,
  PayoutRequestDoc,
  SubscriptionDoc,
  TransactionDoc,
  AuditLogDoc,
  PublishedReleaseDoc,
  TrackPlayDoc,
  AffiliateCodeDoc,
  AffiliateReferralDoc,
  AffiliateReferralType,
  DspName,
  PayoutMethod,
  PlanDefinition,
  ReleaseType,
  AudioFormat,
  ContributorRole,
} from './emk-types';
import { generateIsrc, generateUpc } from './emk-types';

const clean = (val: string | undefined, max: number): string =>
  (val ?? '').trim().slice(0, max);

export function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function logAuditEvent(params: {
  user: User;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  severity?: 'info' | 'warning' | 'critical';
}) {
  const id = makeSafeId('aud');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorUid: params.user.uid,
      actorEmail: clean(params.user.email ?? 'unknown@emk.global', 200),
      action: clean(params.action, 80),
      entityType: clean(params.entityType, 60),
      entityId: clean(params.entityId, 128),
      summary: clean(params.summary, 300),
      severity: params.severity ?? 'info',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${id}`);
  }
}

export async function ensureUserProfile(user: User): Promise<ProfileDoc> {
  const ref = doc(db, 'profiles', user.uid);
  try {
    const snap = await withFirestoreRetry(() => getDoc(ref));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<ProfileDoc, 'id'>) };
    }
    const isRootAdmin =
      user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;
    const payload = {
      uid: user.uid,
      email: clean(user.email ?? '', 200),
      displayName: clean(user.displayName || user.email?.split('@')[0] || 'Artista EMK', 120),
      stageName: clean(user.displayName || 'Artista Independente', 120),
      accountType: 'artist' as const,
      role: isRootAdmin ? ('admin' as const) : ('artist' as const),
      country: 'Angola',
      bio: '',
      verificationStatus: isRootAdmin ? ('verified' as const) : ('unverified' as const),
      sandboxSeeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await withFirestoreRetry(() => setDoc(ref, payload));
    const created = await withFirestoreRetry(() => getDoc(ref));
    return { id: created.id, ...(created.data() as Omit<ProfileDoc, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${user.uid}`);
  }
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  if (user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function updateProfileInfo(
  user: User,
  updates: {
    displayName: string;
    stageName: string;
    country: string;
    bio: string;
    accountType: 'artist' | 'label';
  }
) {
  try {
    await updateDoc(doc(db, 'profiles', user.uid), {
      displayName: clean(updates.displayName, 120) || 'Artista EMK',
      stageName: clean(updates.stageName, 120),
      country: clean(updates.country, 80) || 'Angola',
      bio: clean(updates.bio, 600),
      accountType: updates.accountType,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${user.uid}`);
  }
}

export async function submitKycVerification(user: User, documentRef: string) {
  try {
    await updateDoc(doc(db, 'profiles', user.uid), {
      verificationStatus: 'pending',
      kycDocumentRef: clean(documentRef, 120),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user,
      action: 'KYC_SUBMITTED',
      entityType: 'profiles',
      entityId: user.uid,
      summary: `Pedido de verificação de identidade submetido (${clean(documentRef, 60)}).`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${user.uid}`);
  }
}

export interface WorkspaceSnapshot {
  artists: ArtistDoc[];
  labels: LabelDoc[];
  members: ArtistMemberDoc[];
  releases: ReleaseDoc[];
  tracks: TrackDoc[];
  contributors: ContributorDoc[];
  splits: RoyaltySplitDoc[];
  deliveries: DeliveryDoc[];
  storeReports: StoreReportDoc[];
  ledger: LedgerEntryDoc[];
  payouts: PayoutRequestDoc[];
  subscriptions: SubscriptionDoc[];
  transactions: TransactionDoc[];
  trackPlays: TrackPlayDoc[];
}

async function listOwned<T>(colName: string, uid: string, maxRows = 50): Promise<T[]> {
  try {
    const q = query(
      collection(db, colName),
      where('ownerId', '==', uid),
      limit(maxRows)
    );
    const snap = await withFirestoreRetry(() => getDocs(q));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function fetchUserWorkspace(uid: string): Promise<WorkspaceSnapshot> {
  // Fetch in 3 small waves instead of 13 concurrent sockets to avoid browser fetch aborts
  const [artists, labels, members, releases, tracks] = await Promise.all([
    listOwned<ArtistDoc>('artists', uid, 30),
    listOwned<LabelDoc>('labels', uid, 20),
    listOwned<ArtistMemberDoc>('artist_members', uid, 40),
    listOwned<ReleaseDoc>('releases', uid, 40),
    listOwned<TrackDoc>('tracks', uid, 80),
  ]);

  const [contributors, splits, deliveries, storeReports] = await Promise.all([
    listOwned<ContributorDoc>('contributors', uid, 80),
    listOwned<RoyaltySplitDoc>('royalty_splits', uid, 60),
    listOwned<DeliveryDoc>('distribution_deliveries', uid, 80),
    listOwned<StoreReportDoc>('store_reports', uid, 60),
  ]);

  const [ledger, payouts, subscriptions, transactions, trackPlays] =
    await Promise.all([
      listOwned<LedgerEntryDoc>('royalty_ledger', uid, 100),
      listOwned<PayoutRequestDoc>('payout_requests', uid, 40),
      listOwned<SubscriptionDoc>('subscriptions', uid, 20),
      listOwned<TransactionDoc>('transactions', uid, 40),
      listOwned<TrackPlayDoc>('track_plays', uid, 200),
    ]);

  return {
    artists,
    labels,
    members,
    releases,
    tracks,
    contributors,
    splits,
    deliveries,
    storeReports,
    ledger,
    payouts,
    subscriptions,
    transactions,
    trackPlays,
  };
}

export async function seedSandboxCatalog(user: User) {
  const batch = writeBatch(db);
  const uid = user.uid;
  const artistId = makeSafeId('art');
  const labelId = makeSafeId('lbl');
  const releaseId = makeSafeId('rel');
  const track1Id = makeSafeId('trk');
  const track2Id = makeSafeId('trk');
  const split1Id = makeSafeId('spl');
  const del1Id = makeSafeId('del');
  const del2Id = makeSafeId('del');
  const repId = makeSafeId('rep');
  const ledId = makeSafeId('led');
  const subId = makeSafeId('sub');

  const artistName = clean(user.displayName || 'Kwanza Nova', 120);

  batch.set(doc(db, 'labels', labelId), {
    ownerId: uid,
    name: 'EMK Records Independent',
    taxCountry: 'Angola',
    registrationCode: 'AO-EMK-2026-001',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'artists', artistId), {
    ownerId: uid,
    name: artistName,
    primaryGenre: 'Afro-House / Kizomba',
    country: 'Angola',
    labelId,
    spotifyUri: '',
    appleArtistId: '',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'releases', releaseId), {
    ownerId: uid,
    artistId,
    artistName,
    labelName: 'EMK Records Independent',
    title: 'Horizonte de Luanda (EP)',
    releaseType: 'ep',
    upc: generateUpc(),
    genre: 'Afro-House / Kizomba',
    language: 'Português',
    releaseDate: '2026-06-15',
    coverTheme: 'obsidian_gold',
    coverFileName: 'horizonte_luanda_3000px.jpg',
    metadataValidated: true,
    distributionMode: 'sandbox',
    status: 'delivered_sandbox',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tracks', track1Id), {
    ownerId: uid,
    releaseId,
    title: 'Ouro na Marginal',
    trackNumber: 1,
    isrc: generateIsrc(1),
    durationSec: 214,
    explicit: false,
    audioFileName: '01_ouro_na_marginal_24bit.wav',
    audioFormat: 'WAV',
    sampleRateHz: 48000,
    bitDepth: 24,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tracks', track2Id), {
    ownerId: uid,
    releaseId,
    title: 'Atlântico Sem Fronteiras',
    trackNumber: 2,
    isrc: generateIsrc(2),
    durationSec: 246,
    explicit: false,
    audioFileName: '02_atlantico_sem_fronteiras_24bit.wav',
    audioFormat: 'WAV',
    sampleRateHz: 48000,
    bitDepth: 24,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'royalty_splits', split1Id), {
    ownerId: uid,
    releaseId,
    releaseTitle: 'Horizonte de Luanda (EP)',
    collaboratorName: 'Mateus K. (Produtor)',
    collaboratorEmail: 'produtor.mateus@emk-sandbox.test',
    role: 'Produtor Musical',
    percentage: 25,
    status: 'accepted',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'distribution_deliveries', del1Id), {
    ownerId: uid,
    releaseId,
    releaseTitle: 'Horizonte de Luanda (EP)',
    dsp: 'Spotify',
    territoryScope: 'Mundial (190+ países)',
    aggregatorMode: 'sandbox_labelgrid',
    status: 'delivered_sandbox',
    externalRef: `LG-SBX-${Date.now().toString().slice(-6)}-SP`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'distribution_deliveries', del2Id), {
    ownerId: uid,
    releaseId,
    releaseTitle: 'Horizonte de Luanda (EP)',
    dsp: 'Apple Music',
    territoryScope: 'Mundial (190+ países)',
    aggregatorMode: 'sandbox_labelgrid',
    status: 'delivered_sandbox',
    externalRef: `LG-SBX-${Date.now().toString().slice(-6)}-AM`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'published_releases', releaseId), {
    ownerId: uid,
    releaseId,
    title: 'Horizonte de Luanda (EP)',
    artistName,
    labelName: 'EMK Records Independent',
    releaseType: 'ep',
    genre: 'Afro-House / Kizomba',
    language: 'Português',
    releaseDate: '2026-06-15',
    upc: generateUpc(),
    coverTheme: 'obsidian_gold',
    primaryTrackId: track1Id,
    primaryTrackTitle: 'Ouro na Marginal',
    primaryAudioFormat: 'WAV',
    primaryDurationSec: 214,
    trackCount: 2,
    dsps: ['Spotify', 'Apple Music'],
    status: 'delivered_sandbox',
    publishedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'store_reports', repId), {
    ownerId: uid,
    dsp: 'Spotify',
    periodMonth: '2026-11',
    territory: 'Portugal / Angola / Brasil',
    releaseId,
    releaseTitle: 'Horizonte de Luanda (EP)',
    streamsCount: 48200,
    grossAmountUsd: 192.8,
    currency: 'USD',
    reconciled: true,
    sourceMode: 'sandbox_statement',
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'royalty_ledger', ledId), {
    ownerId: uid,
    entryType: 'royalty_credit',
    direction: 'credit',
    amountUsd: 192.8,
    referenceId: repId,
    description: 'Reconciliação Spotify 2026-11 — Horizonte de Luanda (EP) (48.200 streams)',
    dsp: 'Spotify',
    periodMonth: '2026-11',
    reconciled: true,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'subscriptions', subId), {
    ownerId: uid,
    planCode: 'starter_free',
    billingCycle: 'monthly',
    priceUsd: 0,
    status: 'active_sandbox',
    releasesQuota: 5,
    royaltySharePct: 85,
    gatewayNote: 'Plano gratuito de construção — sem cobrança ativa.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'profiles', uid), {
    sandboxSeeded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'SANDBOX_SEEDED',
      entityType: 'releases',
      entityId: releaseId,
      summary: 'Catálogo de demonstração em modo Sandbox carregado com reconciliação inicial.',
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch/seedSandboxCatalog');
  }
}

export async function createArtist(
  user: User,
  input: { name: string; primaryGenre: string; country: string; labelId?: string }
) {
  const id = makeSafeId('art');
  try {
    await setDoc(doc(db, 'artists', id), {
      ownerId: user.uid,
      name: clean(input.name, 120),
      primaryGenre: clean(input.primaryGenre, 60),
      country: clean(input.country, 80),
      labelId: clean(input.labelId, 128),
      spotifyUri: '',
      appleArtistId: '',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `artists/${id}`);
  }
}

export async function createLabel(
  user: User,
  input: { name: string; taxCountry: string; registrationCode?: string }
) {
  const id = makeSafeId('lbl');
  try {
    await setDoc(doc(db, 'labels', id), {
      ownerId: user.uid,
      name: clean(input.name, 120),
      taxCountry: clean(input.taxCountry, 80),
      registrationCode: clean(input.registrationCode, 80),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `labels/${id}`);
  }
}

export async function createArtistMember(
  user: User,
  input: {
    artistId: string;
    artistName: string;
    memberName: string;
    memberEmail: string;
    role: 'manager' | 'producer' | 'accountant' | 'viewer';
  }
) {
  const id = makeSafeId('mem');
  try {
    await setDoc(doc(db, 'artist_members', id), {
      ownerId: user.uid,
      artistId: input.artistId,
      artistName: clean(input.artistName, 120),
      memberName: clean(input.memberName, 120),
      memberEmail: clean(input.memberEmail, 200),
      role: input.role,
      status: 'invited',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `artist_members/${id}`);
  }
}

export async function updateArtist(
  user: User,
  artistId: string,
  input: {
    name: string;
    primaryGenre: string;
    country: string;
    labelId?: string;
    spotifyUri?: string;
    appleArtistId?: string;
    status: 'active' | 'archived';
  }
) {
  try {
    await updateDoc(doc(db, 'artists', artistId), {
      name: clean(input.name, 120),
      primaryGenre: clean(input.primaryGenre, 60),
      country: clean(input.country, 80),
      labelId: clean(input.labelId, 128),
      spotifyUri: clean(input.spotifyUri, 160),
      appleArtistId: clean(input.appleArtistId, 160),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user,
      action: 'ARTIST_UPDATED',
      entityType: 'artists',
      entityId: artistId,
      summary: `Artista "${clean(input.name, 100)}" atualizado (${input.status}).`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `artists/${artistId}`);
  }
}

export async function updateLabel(
  user: User,
  labelId: string,
  input: {
    name: string;
    taxCountry: string;
    registrationCode?: string;
    status: 'active' | 'archived';
  }
) {
  try {
    await updateDoc(doc(db, 'labels', labelId), {
      name: clean(input.name, 120),
      taxCountry: clean(input.taxCountry, 80),
      registrationCode: clean(input.registrationCode, 80),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user,
      action: 'LABEL_UPDATED',
      entityType: 'labels',
      entityId: labelId,
      summary: `Editora "${clean(input.name, 100)}" atualizada (${input.status}).`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `labels/${labelId}`);
  }
}

export async function updateArtistMember(
  user: User,
  memberId: string,
  input: {
    memberName: string;
    role: 'manager' | 'producer' | 'accountant' | 'viewer';
    status: 'invited' | 'active' | 'revoked';
  }
) {
  try {
    await updateDoc(doc(db, 'artist_members', memberId), {
      memberName: clean(input.memberName, 120),
      role: input.role,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user,
      action: 'MEMBER_UPDATED',
      entityType: 'artist_members',
      entityId: memberId,
      summary: `Membro "${clean(input.memberName, 100)}" atualizado (${input.role} · ${input.status}).`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `artist_members/${memberId}`);
  }
}

export async function createReleaseWithTrack(
  user: User,
  input: {
    artistId: string;
    artistName: string;
    labelName?: string;
    title: string;
    releaseType: ReleaseType;
    genre: string;
    language: string;
    releaseDate: string;
    coverTheme: string;
    coverFileName?: string;
    firstTrack: {
      title: string;
      durationSec: number;
      explicit: boolean;
      audioFileName: string;
      audioFormat: AudioFormat;
      sampleRateHz: number;
      bitDepth: number;
    };
  }
) {
  const batch = writeBatch(db);
  const releaseId = makeSafeId('rel');
  const trackId = makeSafeId('trk');
  const safeSampleRate = Math.max(
    22050,
    Math.min(192000, Math.round(input.firstTrack.sampleRateHz || 44100))
  );
  const safeBitDepth = Math.max(
    16,
    Math.min(32, Math.round(input.firstTrack.bitDepth || 16))
  );
  const isAudioMasterValid =
    (input.firstTrack.audioFormat === 'WAV' ||
      input.firstTrack.audioFormat === 'FLAC' ||
      input.firstTrack.audioFormat === 'MP3') &&
    safeSampleRate >= 22050 &&
    safeBitDepth >= 16;

  batch.set(doc(db, 'releases', releaseId), {
    ownerId: user.uid,
    artistId: input.artistId,
    artistName: clean(input.artistName, 120),
    labelName: clean(input.labelName, 120),
    title: clean(input.title, 160),
    releaseType: input.releaseType,
    upc: generateUpc(),
    genre: clean(input.genre, 60),
    language: clean(input.language, 40) || 'Português',
    releaseDate: clean(input.releaseDate, 20),
    coverTheme: clean(input.coverTheme, 40) || 'obsidian_gold',
    coverFileName: clean(input.coverFileName || 'capa_3000x3000.jpg', 160),
    metadataValidated: isAudioMasterValid,
    distributionMode: 'sandbox',
    status: isAudioMasterValid ? 'ready' : 'draft',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tracks', trackId), {
    ownerId: user.uid,
    releaseId,
    title: clean(input.firstTrack.title, 160),
    trackNumber: 1,
    isrc: generateIsrc(1),
    durationSec: Math.max(10, Math.min(7200, Math.round(input.firstTrack.durationSec))),
    explicit: Boolean(input.firstTrack.explicit),
    audioFileName: clean(input.firstTrack.audioFileName || 'faixa_master.mp3', 180),
    audioFormat: input.firstTrack.audioFormat,
    sampleRateHz: safeSampleRate,
    bitDepth: safeBitDepth,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'RELEASE_CREATED',
      entityType: 'releases',
      entityId: releaseId,
      summary: `Lançamento "${clean(input.title, 100)}" (${input.releaseType.toUpperCase()} · ${input.firstTrack.audioFormat}) criado no Estúdio.`,
      severity: 'info',
    });
    return { releaseId, trackId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `releases/${releaseId}`);
  }
}

export async function addTrackToRelease(
  user: User,
  input: {
    releaseId: string;
    title: string;
    trackNumber: number;
    durationSec: number;
    explicit: boolean;
    audioFileName: string;
    audioFormat: AudioFormat;
    sampleRateHz: number;
    bitDepth: number;
  }
) {
  const id = makeSafeId('trk');
  const safeSampleRate = Math.max(
    22050,
    Math.min(192000, Math.round(input.sampleRateHz || 44100))
  );
  const safeBitDepth = Math.max(
    16,
    Math.min(32, Math.round(input.bitDepth || 16))
  );
  try {
    await setDoc(doc(db, 'tracks', id), {
      ownerId: user.uid,
      releaseId: input.releaseId,
      title: clean(input.title, 160),
      trackNumber: Math.max(1, Math.min(99, input.trackNumber)),
      isrc: generateIsrc(input.trackNumber),
      durationSec: Math.max(10, Math.min(7200, Math.round(input.durationSec))),
      explicit: Boolean(input.explicit),
      audioFileName: clean(input.audioFileName || 'faixa_master.mp3', 180),
      audioFormat: input.audioFormat,
      sampleRateHz: safeSampleRate,
      bitDepth: safeBitDepth,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tracks/${id}`);
  }
}

export async function updateRelease(
  user: User,
  releaseId: string,
  input: {
    title: string;
    genre: string;
    language: string;
    releaseDate: string;
    labelName?: string;
    coverTheme: string;
    coverFileName?: string;
    metadataValidated?: boolean;
  }
) {
  const payload: Record<string, unknown> = {
    title: clean(input.title, 160),
    genre: clean(input.genre, 60),
    language: clean(input.language, 40) || 'Português',
    releaseDate: clean(input.releaseDate, 20),
    labelName: clean(input.labelName, 120),
    coverTheme: clean(input.coverTheme, 40) || 'obsidian_gold',
    coverFileName: clean(input.coverFileName, 160),
    updatedAt: serverTimestamp(),
  };
  if (typeof input.metadataValidated === 'boolean') {
    payload.metadataValidated = input.metadataValidated;
  }
  try {
    await updateDoc(doc(db, 'releases', releaseId), payload);
    await logAuditEvent({
      user,
      action: 'RELEASE_UPDATED',
      entityType: 'releases',
      entityId: releaseId,
      summary: `Metadados do lançamento "${clean(input.title, 100)}" atualizados no Estúdio.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `releases/${releaseId}`);
  }
}

export async function updateTrack(
  user: User,
  trackId: string,
  input: {
    title: string;
    trackNumber: number;
    durationSec: number;
    explicit: boolean;
    audioFileName: string;
    audioFormat: AudioFormat;
    sampleRateHz: number;
    bitDepth: number;
  }
) {
  try {
    await updateDoc(doc(db, 'tracks', trackId), {
      title: clean(input.title, 160),
      trackNumber: Math.max(1, Math.min(99, Math.round(input.trackNumber))),
      durationSec: Math.max(10, Math.min(7200, Math.round(input.durationSec))),
      explicit: Boolean(input.explicit),
      audioFileName: clean(input.audioFileName, 180),
      audioFormat: input.audioFormat,
      sampleRateHz: Math.max(22050, Math.min(192000, Math.round(input.sampleRateHz))),
      bitDepth: Math.max(16, Math.min(32, Math.round(input.bitDepth))),
    });
    await logAuditEvent({
      user,
      action: 'TRACK_UPDATED',
      entityType: 'tracks',
      entityId: trackId,
      summary: `Faixa "${clean(input.title, 100)}" atualizada no Estúdio.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tracks/${trackId}`);
  }
}

export async function addContributorToRelease(
  user: User,
  input: {
    releaseId: string;
    fullName: string;
    role: ContributorRole;
    ipiNumber?: string;
    email?: string;
  }
) {
  const id = makeSafeId('cnt');
  try {
    await setDoc(doc(db, 'contributors', id), {
      ownerId: user.uid,
      releaseId: input.releaseId,
      fullName: clean(input.fullName, 120),
      role: input.role,
      ipiNumber: clean(input.ipiNumber, 40),
      email: clean(input.email, 200),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contributors/${id}`);
  }
}

export async function updateContributor(
  user: User,
  contributorId: string,
  input: {
    fullName: string;
    role: ContributorRole;
    ipiNumber?: string;
    email?: string;
  }
) {
  try {
    await updateDoc(doc(db, 'contributors', contributorId), {
      fullName: clean(input.fullName, 120),
      role: input.role,
      ipiNumber: clean(input.ipiNumber, 40),
      email: clean(input.email, 200),
    });
    await logAuditEvent({
      user,
      action: 'CONTRIBUTOR_UPDATED',
      entityType: 'contributors',
      entityId: contributorId,
      summary: `Crédito de "${clean(input.fullName, 100)}" (${input.role}) atualizado.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `contributors/${contributorId}`
    );
  }
}

function buildPublishedReleaseData(
  ownerId: string,
  release: ReleaseDoc,
  tracks: TrackDoc[],
  dsps: string[],
  status: 'ready' | 'delivered_sandbox'
) {
  const orderedTracks = [...tracks].sort((a, b) => a.trackNumber - b.trackNumber);
  const primary = orderedTracks[0];
  const uniqueDsps = Array.from(
    new Set(dsps.map((d) => clean(d, 40)).filter(Boolean))
  ).slice(0, 12);

  return {
    ownerId,
    releaseId: release.id,
    title: clean(release.title, 160) || 'Lançamento EMK',
    artistName: clean(release.artistName, 120) || 'Artista EMK',
    labelName: clean(release.labelName, 120),
    releaseType: release.releaseType,
    genre: clean(release.genre, 60) || 'Afrobeat / Afro-House',
    language: clean(release.language, 40) || 'Português',
    releaseDate: clean(release.releaseDate, 20) || '2026-01-01',
    upc: clean(release.upc, 32) || generateUpc(),
    coverTheme: clean(release.coverTheme, 40) || 'obsidian_gold',
    primaryTrackId: primary?.id || release.id,
    primaryTrackTitle: clean(primary?.title || release.title, 160) || 'Faixa Principal',
    primaryAudioFormat: primary?.audioFormat || ('MP3' as AudioFormat),
    primaryDurationSec: Math.max(
      10,
      Math.min(7200, Math.round(primary?.durationSec || 180))
    ),
    trackCount: Math.max(1, Math.min(99, orderedTracks.length || 1)),
    dsps: uniqueDsps,
    pricePerListenUsd: 1,
    status,
  };
}

export async function dispatchSandboxDelivery(
  user: User,
  release: ReleaseDoc,
  dsps: DspName[],
  territoryScope: string,
  isAdmin = false,
  tracks: TrackDoc[] = []
) {
  const publishedRef = doc(db, 'published_releases', release.id);
  let existingPublished = false;
  let existingDsps: string[] = [];
  try {
    const pubSnap = await getDoc(publishedRef);
    if (pubSnap.exists()) {
      existingPublished = true;
      const prev = pubSnap.data() as Partial<PublishedReleaseDoc>;
      if (Array.isArray(prev.dsps)) {
        existingDsps = prev.dsps.filter((d): d is string => typeof d === 'string');
      }
    }
  } catch {
    existingPublished = false;
  }

  const batch = writeBatch(db);
  const refPrefix = isAdmin ? 'EMK-ADM' : 'LG-SBX';
  for (const dsp of dsps) {
    const id = makeSafeId('del');
    batch.set(doc(db, 'distribution_deliveries', id), {
      ownerId: user.uid,
      releaseId: release.id,
      releaseTitle: clean(release.title, 160),
      dsp,
      territoryScope: clean(territoryScope, 80) || 'Mundial (190+ países)',
      aggregatorMode: 'sandbox_labelgrid',
      status: 'delivered_sandbox',
      externalRef: `${refPrefix}-${Date.now().toString().slice(-6)}-${dsp.slice(0, 2).toUpperCase()}`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(doc(db, 'releases', release.id), {
    status: 'delivered_sandbox',
    metadataValidated: true,
    updatedAt: serverTimestamp(),
  });

  const mergedDsps = Array.from(new Set([...existingDsps, ...dsps])).slice(0, 12);
  const pubBase = buildPublishedReleaseData(
    release.ownerId || user.uid,
    release,
    tracks,
    mergedDsps,
    'delivered_sandbox'
  );

  if (existingPublished) {
    batch.update(publishedRef, {
      title: pubBase.title,
      artistName: pubBase.artistName,
      labelName: pubBase.labelName,
      genre: pubBase.genre,
      language: pubBase.language,
      releaseDate: pubBase.releaseDate,
      coverTheme: pubBase.coverTheme,
      primaryTrackId: pubBase.primaryTrackId,
      primaryTrackTitle: pubBase.primaryTrackTitle,
      primaryAudioFormat: pubBase.primaryAudioFormat,
      primaryDurationSec: pubBase.primaryDurationSec,
      trackCount: pubBase.trackCount,
      dsps: pubBase.dsps,
      pricePerListenUsd: pubBase.pricePerListenUsd,
      status: pubBase.status,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(publishedRef, {
      ...pubBase,
      publishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: isAdmin ? 'ADMIN_FREE_DISTRIBUTION' : 'SANDBOX_DELIVERY_SENT',
      entityType: 'releases',
      entityId: release.id,
      summary: isAdmin
        ? `Distribuição gratuita de Administrador ($0) enviada para ${dsps.length} plataformas DSP (${dsps.join(', ')}) e publicada na vitrine.`
        : `Entrega Sandbox enviada para ${dsps.length} plataformas DSP (${dsps.join(', ')}) e publicada na vitrine.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'distribution_deliveries');
  }
}

export async function publishReleaseToShowcase(
  user: User,
  release: ReleaseDoc,
  tracks: TrackDoc[],
  dsps: string[]
) {
  const publishedRef = doc(db, 'published_releases', release.id);
  const targetStatus: 'ready' | 'delivered_sandbox' =
    release.status === 'delivered_sandbox' ? 'delivered_sandbox' : 'ready';
  const pubBase = buildPublishedReleaseData(
    release.ownerId || user.uid,
    release,
    tracks,
    dsps,
    targetStatus
  );

  try {
    const snap = await getDoc(publishedRef);
    if (snap.exists()) {
      await updateDoc(publishedRef, {
        title: pubBase.title,
        artistName: pubBase.artistName,
        labelName: pubBase.labelName,
        genre: pubBase.genre,
        language: pubBase.language,
        releaseDate: pubBase.releaseDate,
        coverTheme: pubBase.coverTheme,
        primaryTrackId: pubBase.primaryTrackId,
        primaryTrackTitle: pubBase.primaryTrackTitle,
        primaryAudioFormat: pubBase.primaryAudioFormat,
        primaryDurationSec: pubBase.primaryDurationSec,
        trackCount: pubBase.trackCount,
        dsps: pubBase.dsps,
        pricePerListenUsd: pubBase.pricePerListenUsd,
        status: pubBase.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(publishedRef, {
        ...pubBase,
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      user,
      action: 'SHOWCASE_PUBLISHED',
      entityType: 'published_releases',
      entityId: release.id,
      summary: `Lançamento "${pubBase.title}" publicado e visível na vitrine de Músicas Lançadas.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `published_releases/${release.id}`);
  }
}

export async function unpublishReleaseFromShowcase(releaseId: string) {
  try {
    await deleteDoc(doc(db, 'published_releases', releaseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `published_releases/${releaseId}`);
  }
}

export async function fetchPublishedReleases(
  maxCount = 24
): Promise<PublishedReleaseDoc[]> {
  try {
    const q = query(
      collection(db, 'published_releases'),
      limit(Math.max(1, Math.min(50, maxCount)))
    );
    const snap = await withFirestoreRetry(() => getDocs(q));
    const rows = snap.docs.map(
      (d) =>
        ({
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        }) as PublishedReleaseDoc
    );
    return rows.sort((a, b) => {
      const ta = a.updatedAt?.toMillis?.() ?? a.publishedAt?.toMillis?.() ?? 0;
      const tb = b.updatedAt?.toMillis?.() ?? b.publishedAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch {
    return [];
  }
}

export async function fetchPublishedReleaseById(
  releaseId: string
): Promise<PublishedReleaseDoc | null> {
  const safeId = releaseId.trim();
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(safeId)) {
    return null;
  }
  try {
    const snap = await withFirestoreRetry(() =>
      getDoc(doc(db, 'published_releases', safeId))
    );
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Record<string, unknown>),
    } as PublishedReleaseDoc;
  } catch {
    return null;
  }
}

export async function fetchUserListenTransactions(
  uid: string
): Promise<TransactionDoc[]> {
  return listOwned<TransactionDoc>('transactions', uid, 100);
}

export async function topUpListenWallet(
  user: User,
  amountUsd: number,
  paymentChannel:
    | 'sandbox_test'
    | 'angola_local_pending'
    | 'international_pending' = 'sandbox_test'
): Promise<TransactionDoc> {
  const safeAmount = Math.max(1, Math.min(500, Math.round(amountUsd * 100) / 100));
  const txId = makeSafeId('tx');
  const payload = {
    ownerId: user.uid,
    transactionType: 'stream_wallet_topup' as const,
    planOrReleaseRef: clean(
      `Recarga Créditos de Audição EMK (+$${safeAmount.toFixed(2)} USD)`,
      160
    ),
    amountUsd: safeAmount,
    currency: 'USD',
    paymentChannel,
    status: 'simulated_paid' as const,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'transactions', txId), payload);
    return {
      id: txId,
      ownerId: payload.ownerId,
      transactionType: payload.transactionType,
      planOrReleaseRef: payload.planOrReleaseRef,
      amountUsd: payload.amountUsd,
      currency: payload.currency,
      paymentChannel: payload.paymentChannel,
      status: payload.status,
      createdAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
    throw error;
  }
}

export interface RecordedListenResult {
  play: TrackPlayDoc;
  transaction: TransactionDoc | null;
}

export async function recordTrackPlay(
  user: User,
  input: {
    ownerId: string;
    releaseId: string;
    releaseTitle: string;
    trackId: string;
    trackTitle: string;
    countryCode: string;
    countryName: string;
    source: 'released_player' | 'studio_player' | 'public_portal';
    isAdmin?: boolean;
    paymentChannel?:
      | 'sandbox_test'
      | 'angola_local_pending'
      | 'international_pending';
  }
): Promise<RecordedListenResult | null> {
  const playId = makeSafeId('ply');
  const code = (input.countryCode || 'AO')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 2);
  const safeCode = code.length === 2 ? code : 'AO';
  const safeName = clean(input.countryName, 80) || 'Angola';
  const isAdminListener = Boolean(input.isAdmin);
  const costUsd = isAdminListener ? 0 : 1;
  const billingStatus: 'paid_usd' | 'admin_free' = isAdminListener
    ? 'admin_free'
    : 'paid_usd';
  const releaseTitleClean = clean(input.releaseTitle, 160) || 'Lançamento EMK';
  const trackTitleClean = clean(input.trackTitle, 160) || 'Faixa EMK';
  const paymentChannel = input.paymentChannel || 'sandbox_test';

  if (isAdminListener) {
    const payload = {
      ownerId: input.ownerId || user.uid,
      listenerUid: user.uid,
      releaseId: input.releaseId,
      releaseTitle: releaseTitleClean,
      trackId: input.trackId,
      trackTitle: trackTitleClean,
      countryCode: safeCode,
      countryName: safeName,
      source: input.source,
      costUsd: 0,
      billingStatus: 'admin_free' as const,
      playedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'track_plays', playId), payload);
      return {
        play: {
          id: playId,
          ownerId: payload.ownerId,
          listenerUid: payload.listenerUid,
          releaseId: payload.releaseId,
          releaseTitle: payload.releaseTitle,
          trackId: payload.trackId,
          trackTitle: payload.trackTitle,
          countryCode: payload.countryCode,
          countryName: payload.countryName,
          source: payload.source,
          costUsd: 0,
          billingStatus: 'admin_free',
          playedAt: null,
        },
        transaction: null,
      };
    } catch {
      return null;
    }
  }

  // Non-admin listener: atomic $1.00 USD stream_listen_fee + track_plays writeBatch
  const txId = makeSafeId('tx');
  const txPayload = {
    ownerId: user.uid,
    transactionType: 'stream_listen_fee' as const,
    planOrReleaseRef: clean(
      `Ouvida ($1.00): ${trackTitleClean} — ${releaseTitleClean}`,
      160
    ),
    amountUsd: costUsd,
    currency: 'USD',
    paymentChannel,
    status: 'simulated_paid' as const,
    createdAt: serverTimestamp(),
  };

  const playPayload = {
    ownerId: input.ownerId || user.uid,
    listenerUid: user.uid,
    releaseId: input.releaseId,
    releaseTitle: releaseTitleClean,
    trackId: input.trackId,
    trackTitle: trackTitleClean,
    countryCode: safeCode,
    countryName: safeName,
    source: input.source,
    costUsd,
    billingStatus,
    transactionId: txId,
    playedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'transactions', txId), txPayload);
  batch.set(doc(db, 'track_plays', playId), playPayload);

  try {
    await batch.commit();
    return {
      play: {
        id: playId,
        ownerId: playPayload.ownerId,
        listenerUid: playPayload.listenerUid,
        releaseId: playPayload.releaseId,
        releaseTitle: playPayload.releaseTitle,
        trackId: playPayload.trackId,
        trackTitle: playPayload.trackTitle,
        countryCode: playPayload.countryCode,
        countryName: playPayload.countryName,
        source: playPayload.source,
        costUsd,
        billingStatus,
        transactionId: txId,
        playedAt: null,
      },
      transaction: {
        id: txId,
        ownerId: txPayload.ownerId,
        transactionType: txPayload.transactionType,
        planOrReleaseRef: txPayload.planOrReleaseRef,
        amountUsd: txPayload.amountUsd,
        currency: txPayload.currency,
        paymentChannel: txPayload.paymentChannel,
        status: txPayload.status,
        createdAt: null,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `track_plays/${playId}`);
    return null;
  }
}

export async function updateDeliveryStatus(
  user: User,
  delivery: DeliveryDoc,
  nextStatus: 'update_sent' | 'takedown_sent' | 'delivered_sandbox'
) {
  try {
    await updateDoc(doc(db, 'distribution_deliveries', delivery.id), {
      status: nextStatus,
      externalRef: `${delivery.externalRef.slice(0, 100)}`,
      updatedAt: serverTimestamp(),
    });
    if (nextStatus === 'takedown_sent') {
      await logAuditEvent({
        user,
        action: 'TAKEDOWN_REQUESTED',
        entityType: 'distribution_deliveries',
        entityId: delivery.id,
        summary: `Pedido de retirada (Takedown) emitido para ${delivery.dsp} — ${delivery.releaseTitle}.`,
        severity: 'warning',
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `distribution_deliveries/${delivery.id}`
    );
  }
}

export async function createRoyaltySplit(
  user: User,
  input: {
    releaseId: string;
    releaseTitle: string;
    collaboratorName: string;
    collaboratorEmail: string;
    role: string;
    percentage: number;
  }
) {
  const id = makeSafeId('spl');
  try {
    await setDoc(doc(db, 'royalty_splits', id), {
      ownerId: user.uid,
      releaseId: input.releaseId,
      releaseTitle: clean(input.releaseTitle, 160),
      collaboratorName: clean(input.collaboratorName, 120),
      collaboratorEmail: clean(input.collaboratorEmail, 200),
      role: clean(input.role, 60),
      percentage: Number(input.percentage.toFixed(2)),
      status: 'accepted',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `royalty_splits/${id}`);
  }
}

export async function deleteRoyaltySplit(splitId: string) {
  try {
    await deleteDoc(doc(db, 'royalty_splits', splitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `royalty_splits/${splitId}`);
  }
}

export async function updateRoyaltySplit(
  user: User,
  splitId: string,
  input: {
    role: string;
    percentage: number;
    status: 'proposed' | 'accepted' | 'locked';
  }
) {
  try {
    await updateDoc(doc(db, 'royalty_splits', splitId), {
      role: clean(input.role, 60),
      percentage: Number(Math.max(0.5, Math.min(100, input.percentage)).toFixed(2)),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user,
      action: 'ROYALTY_SPLIT_UPDATED',
      entityType: 'royalty_splits',
      entityId: splitId,
      summary: `Divisão contratual (${splitId}) atualizada para ${input.percentage}% (${input.status}).`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `royalty_splits/${splitId}`);
  }
}

export async function ingestAndReconcileStoreReport(
  user: User,
  input: {
    dsp: string;
    periodMonth: string;
    territory: string;
    releaseId: string;
    releaseTitle: string;
    streamsCount: number;
    grossAmountUsd: number;
    commissionPct: number;
    splits: RoyaltySplitDoc[];
  }
) {
  const batch = writeBatch(db);
  const reportId = makeSafeId('rep');
  const gross = Number(input.grossAmountUsd.toFixed(2));

  batch.set(doc(db, 'store_reports', reportId), {
    ownerId: user.uid,
    dsp: clean(input.dsp, 60),
    periodMonth: input.periodMonth,
    territory: clean(input.territory, 60),
    releaseId: input.releaseId,
    releaseTitle: clean(input.releaseTitle, 160),
    streamsCount: Math.max(0, Math.round(input.streamsCount)),
    grossAmountUsd: gross,
    currency: 'USD',
    reconciled: true,
    sourceMode: 'sandbox_statement',
    createdAt: serverTimestamp(),
  });

  // 1. Gross Royalty Credit
  const creditId = makeSafeId('led');
  batch.set(doc(db, 'royalty_ledger', creditId), {
    ownerId: user.uid,
    entryType: 'royalty_credit',
    direction: 'credit',
    amountUsd: gross,
    referenceId: reportId,
    description: `Receita bruta ${input.dsp} (${input.periodMonth}) — ${clean(input.releaseTitle, 80)} (${input.streamsCount.toLocaleString('pt-PT')} streams)`,
    dsp: clean(input.dsp, 60),
    periodMonth: input.periodMonth,
    reconciled: true,
    createdAt: serverTimestamp(),
  });

  // 2. Platform Commission Debit (if > 0)
  const commissionUsd = Number(((gross * input.commissionPct) / 100).toFixed(2));
  if (commissionUsd > 0) {
    const commId = makeSafeId('led');
    batch.set(doc(db, 'royalty_ledger', commId), {
      ownerId: user.uid,
      entryType: 'platform_commission',
      direction: 'debit',
      amountUsd: commissionUsd,
      referenceId: reportId,
      description: `Comissão plataforma EMK (${input.commissionPct}%) sobre relatório ${input.dsp} ${input.periodMonth}`,
      dsp: clean(input.dsp, 60),
      periodMonth: input.periodMonth,
      reconciled: true,
      createdAt: serverTimestamp(),
    });
  }

  // 3. Collaborator Split Allocations (Debits allocated to collaborators)
  const netAfterCommission = Math.max(0, gross - commissionUsd);
  for (const sp of input.splits) {
    const splitUsd = Number(((netAfterCommission * sp.percentage) / 100).toFixed(2));
    if (splitUsd > 0) {
      const spLedId = makeSafeId('led');
      batch.set(doc(db, 'royalty_ledger', spLedId), {
        ownerId: user.uid,
        entryType: 'split_allocation',
        direction: 'debit',
        amountUsd: splitUsd,
        referenceId: reportId,
        description: `Divisão contratual (${sp.percentage}%) alocada a ${clean(sp.collaboratorName, 80)}`,
        dsp: clean(input.dsp, 60),
        periodMonth: input.periodMonth,
        reconciled: true,
        createdAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'STORE_REPORT_RECONCILED',
      entityType: 'store_reports',
      entityId: reportId,
      summary: `Relatório ${input.dsp} (${input.periodMonth}) reconciliado: $${gross.toFixed(2)} lançados no ledger imutável.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'royalty_ledger');
  }
}

export async function settleDirectListensToLedger(
  user: User,
  input: {
    unsettledUsd: number;
    paidPlaysCount: number;
    commissionPct: number;
  }
): Promise<{ grossUsd: number; commissionUsd: number; netUsd: number } | null> {
  const grossUsd = Number(Math.max(0, input.unsettledUsd).toFixed(2));
  if (grossUsd <= 0) return null;

  const periodMonth = new Date().toISOString().slice(0, 7);
  const referenceId = `direct_listens_${Date.now().toString(36)}`;
  const dspLabel = 'EMK Vitrine ($1/ouvida)';
  const batch = writeBatch(db);

  const creditId = makeSafeId('led');
  batch.set(doc(db, 'royalty_ledger', creditId), {
    ownerId: user.uid,
    entryType: 'royalty_credit',
    direction: 'credit',
    amountUsd: grossUsd,
    referenceId,
    description: `Liquidação de audições diretas EMK ($1.00/ouvida · ${input.paidPlaysCount} audições pagas)`,
    dsp: dspLabel,
    periodMonth,
    reconciled: true,
    createdAt: serverTimestamp(),
  });

  const safeCommissionPct = Math.max(0, Math.min(50, input.commissionPct));
  const commissionUsd = Number(
    ((grossUsd * safeCommissionPct) / 100).toFixed(2)
  );
  if (commissionUsd > 0) {
    const commId = makeSafeId('led');
    batch.set(doc(db, 'royalty_ledger', commId), {
      ownerId: user.uid,
      entryType: 'platform_commission',
      direction: 'debit',
      amountUsd: commissionUsd,
      referenceId,
      description: `Comissão plataforma EMK (${safeCommissionPct}%) sobre audições diretas ($1.00/ouvida)`,
      dsp: dspLabel,
      periodMonth,
      reconciled: true,
      createdAt: serverTimestamp(),
    });
  }

  const netUsd = Number(Math.max(0, grossUsd - commissionUsd).toFixed(2));

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'DIRECT_LISTENS_SETTLED',
      entityType: 'royalty_ledger',
      entityId: creditId,
      summary: `Liquidação de $${grossUsd.toFixed(2)} USD em audições diretas ($1/ouvida) transferida para a Carteira EMK (líquido $${netUsd.toFixed(2)}).`,
      severity: 'info',
    });
    return { grossUsd, commissionUsd, netUsd };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'royalty_ledger');
    return null;
  }
}

export async function createAtomicPayoutRequest(
  user: User,
  input: {
    artistName: string;
    amountUsd: number;
    method: PayoutMethod;
    destinationLabel: string;
    destinationAccount: string;
  }
) {
  const batch = writeBatch(db);
  const ledgerEntryId = makeSafeId('led');
  const payoutId = makeSafeId('pay');
  const amount = Number(input.amountUsd.toFixed(2));

  // Atomic debit entry in immutable ledger
  batch.set(doc(db, 'royalty_ledger', ledgerEntryId), {
    ownerId: user.uid,
    entryType: 'payout_debit',
    direction: 'debit',
    amountUsd: amount,
    referenceId: payoutId,
    description: `Reserva de levantamento (${input.method}) — ${clean(input.destinationLabel, 80)}`,
    reconciled: true,
    createdAt: serverTimestamp(),
  });

  // Linked payout request validated by hasAtomicPayoutDebit() rule
  batch.set(doc(db, 'payout_requests', payoutId), {
    ownerId: user.uid,
    artistName: clean(input.artistName, 120),
    amountUsd: amount,
    method: input.method,
    destinationLabel: clean(input.destinationLabel, 120),
    destinationAccount: clean(input.destinationAccount, 120),
    status: 'requested',
    ledgerEntryId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'PAYOUT_REQUESTED',
      entityType: 'payout_requests',
      entityId: payoutId,
      summary: `Pedido de levantamento de $${amount.toFixed(2)} via ${input.method} com débito atómico ${ledgerEntryId}.`,
      severity: 'warning',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `payout_requests/${payoutId}`);
  }
}

export async function activateSandboxPlan(
  user: User,
  plan: PlanDefinition,
  paymentChannel: 'sandbox_test' | 'angola_local_pending' | 'international_pending'
) {
  const batch = writeBatch(db);
  const subId = makeSafeId('sub');
  const txId = makeSafeId('tx');

  batch.set(doc(db, 'subscriptions', subId), {
    ownerId: user.uid,
    planCode: plan.code,
    billingCycle: plan.billingCycle,
    priceUsd: plan.priceUsd,
    status: plan.priceUsd === 0 ? 'active_sandbox' : 'pending_approval',
    releasesQuota: plan.releasesQuota,
    royaltySharePct: plan.royaltySharePct,
    gatewayNote:
      plan.priceUsd === 0
        ? 'Plano gratuito ativo em modo de construção ($0).'
        : 'Simulação registada — cobrança real bloqueada até aprovação comercial EMK.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    ownerId: user.uid,
    transactionType:
      plan.code === 'pay_per_release' ? 'release_fee' : 'subscription_charge',
    planOrReleaseRef: plan.name,
    amountUsd: plan.priceUsd,
    currency: 'USD',
    paymentChannel,
    status: plan.priceUsd === 0 ? 'simulated_paid' : 'pending_gateway',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'PLAN_ENROLLED_SANDBOX',
      entityType: 'subscriptions',
      entityId: subId,
      summary: `Plano "${plan.name}" ($${plan.priceUsd.toFixed(2)}) registado em modo Sandbox/Aprovação.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'subscriptions');
  }
}

export async function requestIbanPlanActivation(
  user: User,
  input: {
    plan: PlanDefinition;
    ibanSlot: string;
    ibanNumber: string;
    originCurrency: 'AOA' | 'USD' | 'EUR';
    originAmount: number;
    amountAoa: number;
    payerName: string;
    transferRef: string;
  }
) {
  const batch = writeBatch(db);
  const subId = makeSafeId('sub');
  const txId = makeSafeId('tx');

  const isFree = input.plan.priceUsd === 0;
  const formattedAoa = `${Math.round(input.amountAoa).toLocaleString('pt-PT')} Kz`;
  const gatewayNote = isFree
    ? 'Plano gratuito ativo sem transferência bancária.'
    : clean(
        `${input.ibanSlot} (${input.ibanNumber}) · ${formattedAoa} (${input.originCurrency} ${input.originAmount.toFixed(2)}) · Ref: ${input.transferRef} · Titular: ${input.payerName}`,
        200
      );

  const txRef = isFree
    ? clean(input.plan.name, 160)
    : clean(
        `${input.plan.name} · ${input.ibanSlot} (${input.ibanNumber}) · ${formattedAoa} · Ref: ${input.transferRef}`,
        160
      );

  batch.set(doc(db, 'subscriptions', subId), {
    ownerId: user.uid,
    planCode: input.plan.code,
    billingCycle: input.plan.billingCycle,
    priceUsd: input.plan.priceUsd,
    status: isFree ? 'active_sandbox' : 'pending_approval',
    releasesQuota: input.plan.releasesQuota,
    royaltySharePct: input.plan.royaltySharePct,
    gatewayNote,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', txId), {
    ownerId: user.uid,
    transactionType:
      input.plan.code === 'pay_per_release'
        ? 'release_fee'
        : 'subscription_charge',
    planOrReleaseRef: txRef,
    amountUsd: input.plan.priceUsd,
    currency: input.originCurrency,
    paymentChannel: isFree
      ? 'sandbox_test'
      : input.originCurrency === 'AOA'
        ? 'angola_local_pending'
        : 'international_pending',
    status: isFree ? 'simulated_paid' : 'pending_gateway',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: isFree ? 'PLAN_ENROLLED_FREE' : 'PLAN_IBAN_ACTIVATION_REQUESTED',
      entityType: 'subscriptions',
      entityId: subId,
      summary: isFree
        ? `Plano gratuito "${input.plan.name}" ativado.`
        : `Pedido de ativação "${input.plan.name}" submetido via ${input.ibanSlot} (${input.ibanNumber}) — ${formattedAoa} (Ref: ${clean(input.transferRef, 60)}).`,
      severity: 'info',
    });
    return { subId, txId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'subscriptions');
  }
}

export async function activateAdminFreePass(
  adminUser: User,
  plan?: PlanDefinition
) {
  const subId = makeSafeId('sub');
  const planCode = plan?.code ?? 'label_global';
  const planLabel = plan?.name ?? 'Editora Global (Passe Livre Admin)';

  try {
    await setDoc(doc(db, 'subscriptions', subId), {
      ownerId: adminUser.uid,
      planCode,
      billingCycle: 'monthly',
      priceUsd: 0,
      status: 'active_sandbox',
      releasesQuota: 10000,
      royaltySharePct: 100,
      gatewayNote: clean(
        `Isenção Total de Administrador EMK — $0 · 0% Comissão · Distribuição Ilimitada (${planLabel})`,
        200
      ),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user: adminUser,
      action: 'ADMIN_FREE_PASS_ACTIVATED',
      entityType: 'subscriptions',
      entityId: subId,
      summary: `Passe Livre de Administrador ativado ($0 · 100% royalties · ilimitado) para o plano ${planLabel}.`,
      severity: 'info',
    });
    return { subId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `subscriptions/${subId}`);
  }
}

export async function adminReviewIbanActivation(
  adminUser: User,
  subscription: SubscriptionDoc,
  decision: 'approve' | 'reject',
  matchingTransactionId?: string
) {
  const batch = writeBatch(db);
  const nextSubStatus = decision === 'approve' ? 'active_sandbox' : 'cancelled';
  const noteSuffix =
    decision === 'approve'
      ? ' [Confirmado pelo Admin EMK]'
      : ' [Recusado pelo Admin EMK]';
  const updatedNote = clean(
    `${(subscription.gatewayNote || '').replace(/\s*\[(Confirmado|Recusado)[^\]]*\]$/, '')}${noteSuffix}`,
    200
  );

  batch.update(doc(db, 'subscriptions', subscription.id), {
    status: nextSubStatus,
    gatewayNote: updatedNote,
    updatedAt: serverTimestamp(),
  });

  if (matchingTransactionId) {
    batch.update(doc(db, 'transactions', matchingTransactionId), {
      status: decision === 'approve' ? 'simulated_paid' : 'refunded',
    });
  }

  try {
    await batch.commit();
    await logAuditEvent({
      user: adminUser,
      action:
        decision === 'approve'
          ? 'IBAN_ACTIVATION_APPROVED'
          : 'IBAN_ACTIVATION_REJECTED',
      entityType: 'subscriptions',
      entityId: subscription.id,
      summary: `Ativação IBAN do plano ${subscription.planCode} (${subscription.id}) ${
        decision === 'approve' ? 'confirmada e ativada' : 'recusada'
      } pelo administrador.`,
      severity: decision === 'approve' ? 'info' : 'warning',
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `subscriptions/${subscription.id}`
    );
  }
}

export async function recordKeilaReceiptConfirmation(
  user: User,
  input: {
    subscription?: SubscriptionDoc | null;
    plan?: PlanDefinition;
    ibanSlot: string;
    ibanNumber: string;
    originCurrency: 'AOA' | 'USD' | 'EUR';
    originAmount: number;
    amountAoa: number;
    payerName: string;
    transferRef: string;
    keilaVerdict: 'confirmed' | 'needs_review' | 'rejected';
    keilaSummary: string;
  }
) {
  const verdictTag =
    input.keilaVerdict === 'confirmed'
      ? '[Keila Confirmado]'
      : input.keilaVerdict === 'needs_review'
        ? '[Keila Revisão]'
        : '[Keila Recusado]';

  const formattedAoa = `${Math.round(input.amountAoa).toLocaleString('pt-PT')} Kz`;

  if (input.subscription) {
    const baseNote = (input.subscription.gatewayNote || '')
      .replace(/\s*\[Keila [^\]]*\]/g, '')
      .trim();
    const updatedNote = clean(
      `${baseNote || `${input.ibanSlot} (${input.ibanNumber}) · ${formattedAoa} · Ref: ${input.transferRef}`} ${verdictTag}`,
      200
    );

    try {
      await updateDoc(doc(db, 'subscriptions', input.subscription.id), {
        gatewayNote: updatedNote,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        user,
        action:
          input.keilaVerdict === 'confirmed'
            ? 'KEILA_RECEIPT_CONFIRMED'
            : 'KEILA_RECEIPT_FLAGGED',
        entityType: 'subscriptions',
        entityId: input.subscription.id,
        summary: clean(
          `Keila validou comprovativo ${input.ibanSlot} (${formattedAoa} · Ref ${input.transferRef}): ${input.keilaSummary}`,
          300
        ),
        severity: input.keilaVerdict === 'confirmed' ? 'info' : 'warning',
      });
      return { subscriptionId: input.subscription.id };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `subscriptions/${input.subscription.id}`
      );
    }
  }

  if (input.plan) {
    const res = await requestIbanPlanActivation(user, {
      plan: input.plan,
      ibanSlot: input.ibanSlot,
      ibanNumber: input.ibanNumber,
      originCurrency: input.originCurrency,
      originAmount: input.originAmount,
      amountAoa: input.amountAoa,
      payerName: input.payerName,
      transferRef: `${clean(input.transferRef, 40)} ${verdictTag}`,
    });
    if (res?.subId) {
      await logAuditEvent({
        user,
        action:
          input.keilaVerdict === 'confirmed'
            ? 'KEILA_RECEIPT_CONFIRMED'
            : 'KEILA_RECEIPT_FLAGGED',
        entityType: 'subscriptions',
        entityId: res.subId,
        summary: clean(
          `Comprovativo submetido na Carteira EMK via ${input.ibanSlot} (${formattedAoa}) ${verdictTag}: ${input.keilaSummary}`,
          300
        ),
        severity: input.keilaVerdict === 'confirmed' ? 'info' : 'warning',
      });
      return { subscriptionId: res.subId };
    }
  }

  return null;
}

// ============================================================================
// Admin Global Operations (Restricted to isAdmin() in firestore.rules)
// ============================================================================

export interface AdminOverviewData {
  profiles: ProfileDoc[];
  payouts: PayoutRequestDoc[];
  releases: ReleaseDoc[];
  ledger: LedgerEntryDoc[];
  auditLogs: AuditLogDoc[];
  subscriptions: SubscriptionDoc[];
  transactions: TransactionDoc[];
  storeReports: StoreReportDoc[];
}

export async function fetchAdminOverview(): Promise<AdminOverviewData> {
  const safeList = async <T,>(colName: string, maxRows = 60): Promise<T[]> => {
    try {
      const snap = await withFirestoreRetry(() =>
        getDocs(query(collection(db, colName), limit(maxRows)))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [profiles, payouts, releases, ledger] = await Promise.all([
    safeList<ProfileDoc>('profiles', 50),
    safeList<PayoutRequestDoc>('payout_requests', 50),
    safeList<ReleaseDoc>('releases', 50),
    safeList<LedgerEntryDoc>('royalty_ledger', 80),
  ]);

  const [auditLogs, subscriptions, transactions, storeReports] = await Promise.all([
    safeList<AuditLogDoc>('audit_logs', 80),
    safeList<SubscriptionDoc>('subscriptions', 80),
    safeList<TransactionDoc>('transactions', 80),
    safeList<StoreReportDoc>('store_reports', 80),
  ]);

  return {
    profiles,
    payouts,
    releases,
    ledger,
    auditLogs,
    subscriptions,
    transactions,
    storeReports,
  };
}

export async function adminUpdateKycStatus(
  adminUser: User,
  profileId: string,
  status: 'verified' | 'rejected'
) {
  try {
    await updateDoc(doc(db, 'profiles', profileId), {
      verificationStatus: status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user: adminUser,
      action: status === 'verified' ? 'KYC_APPROVED' : 'KYC_REJECTED',
      entityType: 'profiles',
      entityId: profileId,
      summary: `Estado KYC da conta ${profileId} atualizado para ${status}.`,
      severity: status === 'rejected' ? 'warning' : 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${profileId}`);
  }
}

export async function adminProcessPayout(
  adminUser: User,
  payout: PayoutRequestDoc,
  nextStatus: 'approved' | 'paid' | 'rejected',
  adminNote: string
) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'payout_requests', payout.id), {
    status: nextStatus,
    adminNote: clean(adminNote, 240),
    updatedAt: serverTimestamp(),
  });

  // If rejected, post a compensating credit entry in the immutable ledger!
  if (nextStatus === 'rejected') {
    const revId = makeSafeId('led');
    batch.set(doc(db, 'royalty_ledger', revId), {
      ownerId: payout.ownerId,
      entryType: 'payout_reversal',
      direction: 'credit',
      amountUsd: payout.amountUsd,
      referenceId: payout.id,
      description: `Estorno contabilístico de levantamento rejeitado (${payout.id}): ${clean(adminNote, 120)}`,
      reconciled: true,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await logAuditEvent({
      user: adminUser,
      action: `PAYOUT_${nextStatus.toUpperCase()}`,
      entityType: 'payout_requests',
      entityId: payout.id,
      summary: `Levantamento $${payout.amountUsd.toFixed(2)} (${payout.artistName}) marcado como ${nextStatus}.`,
      severity: nextStatus === 'rejected' ? 'critical' : 'info',
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `payout_requests/${payout.id}`
    );
  }
}

export async function adminUpdateReleaseStatus(
  adminUser: User,
  release: ReleaseDoc,
  nextStatus: 'ready' | 'delivered_sandbox' | 'taken_down'
) {
  try {
    await updateDoc(doc(db, 'releases', release.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user: adminUser,
      action: 'ADMIN_RELEASE_STATUS',
      entityType: 'releases',
      entityId: release.id,
      summary: `Lançamento "${release.title}" atualizado pelo admin para ${nextStatus}.`,
      severity: nextStatus === 'taken_down' ? 'critical' : 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `releases/${release.id}`);
  }
}

export interface AdminQuickTestResult {
  artistId: string;
  releaseId: string;
  releaseTitle: string;
  releaseType: ReleaseType;
  upc: string;
  tracks: Array<{ id: string; title: string; isrc: string; trackNumber: number }>;
  contributorId: string;
  deliveryIds: string[];
  dsps: DspName[];
  costUsd: number;
}

const QUICK_TEST_DSPS: DspName[] = [
  'Spotify',
  'Apple Music',
  'YouTube Music',
  'TikTok',
  'Deezer',
  'Amazon Music',
  'Boomplay',
  'Audiomack',
];

const QUICK_TEST_TRACK_NAMES = [
  'Luanda Midnight (Master Test)',
  'Sinal do Atlântico (Master Test)',
  'Pulso EMK Pro (Master Test)',
  'Frequência Dourada (Master Test)',
  'Horizonte Global (Master Test)',
];

export async function runAdminQuickDistributionTest(
  adminUser: User,
  options: { trackCount: 1 | 3 | 5 }
): Promise<AdminQuickTestResult | undefined> {
  const count = options.trackCount;
  const releaseType: ReleaseType =
    count === 1 ? 'single' : count === 3 ? 'ep' : 'album';
  const batch = writeBatch(db);
  const uid = adminUser.uid;
  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');

  const artistId = makeSafeId('art');
  const releaseId = makeSafeId('rel');
  const contributorId = makeSafeId('cnt');
  const upc = generateUpc();
  const artistName = clean(
    adminUser.displayName || 'EMK Admin Studio',
    120
  );
  const releaseTitle = clean(
    `Teste Rápido Admin (${count} ${count === 1 ? 'Faixa' : 'Faixas'}) #${stamp}`,
    160
  );
  const todayIso = new Date().toISOString().slice(0, 10);

  batch.set(doc(db, 'artists', artistId), {
    ownerId: uid,
    name: artistName,
    primaryGenre: 'Afro-House / Kizomba',
    country: 'Angola',
    labelId: '',
    spotifyUri: '',
    appleArtistId: '',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'releases', releaseId), {
    ownerId: uid,
    artistId,
    artistName,
    labelName: 'EMK MUSIC PRO (Admin)',
    title: releaseTitle,
    releaseType,
    upc,
    genre: 'Afro-House / Kizomba',
    language: 'Português',
    releaseDate: todayIso,
    coverTheme: 'obsidian_gold',
    coverFileName: 'emk_admin_test_cover_3000px.jpg',
    metadataValidated: true,
    distributionMode: 'sandbox',
    status: 'delivered_sandbox',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const tracks: AdminQuickTestResult['tracks'] = [];
  for (let i = 0; i < count; i++) {
    const trackNumber = i + 1;
    const trackId = makeSafeId('trk');
    const isrc = generateIsrc(trackNumber);
    const title = QUICK_TEST_TRACK_NAMES[i] || `Faixa Teste #${trackNumber}`;
    tracks.push({ id: trackId, title, isrc, trackNumber });

    batch.set(doc(db, 'tracks', trackId), {
      ownerId: uid,
      releaseId,
      title,
      trackNumber,
      isrc,
      durationSec: 190 + i * 18,
      explicit: false,
      audioFileName: `0${trackNumber}_emk_test_master_24bit.wav`,
      audioFormat: 'WAV',
      sampleRateHz: 48000,
      bitDepth: 24,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'contributors', contributorId), {
    ownerId: uid,
    releaseId,
    fullName: artistName,
    role: 'producer',
    ipiNumber: '',
    email: clean(adminUser.email || 'emkbusiness039@gmail.com', 200),
    createdAt: serverTimestamp(),
  });

  const deliveryIds: string[] = [];
  for (const dsp of QUICK_TEST_DSPS) {
    const delId = makeSafeId('del');
    deliveryIds.push(delId);
    batch.set(doc(db, 'distribution_deliveries', delId), {
      ownerId: uid,
      releaseId,
      releaseTitle,
      dsp,
      territoryScope: 'Mundial (190+ países)',
      aggregatorMode: 'sandbox_labelgrid',
      status: 'delivered_sandbox',
      externalRef: `EMK-TST-${Date.now().toString().slice(-6)}-${dsp.slice(0, 2).toUpperCase()}`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const firstTestTrack = tracks[0];
  batch.set(doc(db, 'published_releases', releaseId), {
    ownerId: uid,
    releaseId,
    title: releaseTitle,
    artistName,
    labelName: 'EMK MUSIC PRO (Admin)',
    releaseType,
    genre: 'Afro-House / Kizomba',
    language: 'Português',
    releaseDate: todayIso,
    upc,
    coverTheme: 'obsidian_gold',
    primaryTrackId: firstTestTrack?.id || releaseId,
    primaryTrackTitle: firstTestTrack?.title || releaseTitle,
    primaryAudioFormat: 'WAV',
    primaryDurationSec: 190,
    trackCount: count,
    dsps: QUICK_TEST_DSPS,
    pricePerListenUsd: 1,
    status: 'delivered_sandbox',
    publishedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAuditEvent({
      user: adminUser,
      action: 'ADMIN_QUICK_DISTRIBUTION_TEST',
      entityType: 'releases',
      entityId: releaseId,
      summary: `Teste rápido Admin ($0): "${releaseTitle}" (${count} faixa(s), UPC ${upc}) validado e entregue em ${QUICK_TEST_DSPS.length} DSPs sem custos.`,
      severity: 'info',
    });
    return {
      artistId,
      releaseId,
      releaseTitle,
      releaseType,
      upc,
      tracks,
      contributorId,
      deliveryIds,
      dsps: QUICK_TEST_DSPS,
      costUsd: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch/adminQuickDistributionTest');
  }
}

export async function cleanupAdminQuickDistributionTest(
  result: AdminQuickTestResult
) {
  const batch = writeBatch(db);
  for (const delId of result.deliveryIds) {
    batch.delete(doc(db, 'distribution_deliveries', delId));
  }
  for (const trk of result.tracks) {
    batch.delete(doc(db, 'tracks', trk.id));
  }
  batch.delete(doc(db, 'contributors', result.contributorId));
  batch.delete(doc(db, 'published_releases', result.releaseId));
  batch.delete(doc(db, 'releases', result.releaseId));
  batch.delete(doc(db, 'artists', result.artistId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `releases/${result.releaseId}`);
  }
}

export async function deleteReleaseCascade(
  user: User,
  releaseId: string,
  related: {
    trackIds: string[];
    contributorIds: string[];
    splitIds: string[];
    deliveryIds: string[];
  }
) {
  const batch = writeBatch(db);
  for (const id of related.trackIds.slice(0, 100)) {
    batch.delete(doc(db, 'tracks', id));
  }
  for (const id of related.contributorIds.slice(0, 100)) {
    batch.delete(doc(db, 'contributors', id));
  }
  for (const id of related.splitIds.slice(0, 100)) {
    batch.delete(doc(db, 'royalty_splits', id));
  }
  for (const id of related.deliveryIds.slice(0, 100)) {
    batch.delete(doc(db, 'distribution_deliveries', id));
  }
  batch.delete(doc(db, 'releases', releaseId));

  try {
    const pubSnap = await getDoc(doc(db, 'published_releases', releaseId));
    if (pubSnap.exists()) {
      batch.delete(doc(db, 'published_releases', releaseId));
    }
  } catch {
    // Ignore if published showcase doc does not exist
  }

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'RELEASE_DELETED_CASCADE',
      entityType: 'releases',
      entityId: releaseId,
      summary: `Lançamento (${releaseId}) e respetivos registos associados removidos do catálogo.`,
      severity: 'warning',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `releases/${releaseId}`);
  }
}

export async function deleteEntityDocument(
  collectionName:
    | 'artists'
    | 'labels'
    | 'artist_members'
    | 'releases'
    | 'tracks'
    | 'contributors'
    | 'royalty_splits'
    | 'distribution_deliveries'
    | 'store_reports'
    | 'royalty_ledger'
    | 'payout_requests'
    | 'subscriptions'
    | 'transactions'
    | 'audit_logs'
    | 'published_releases'
    | 'track_plays'
    | 'affiliate_codes'
    | 'affiliate_referrals',
  docId: string
) {
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${docId}`);
  }
}

// ============================================================================
// Affiliate Partner Program Operations (affiliate_codes · affiliate_referrals)
// ============================================================================

export interface AffiliateWorkspaceData {
  myCodes: AffiliateCodeDoc[];
  myReferrals: AffiliateReferralDoc[];
  allReferrals: AffiliateReferralDoc[];
}

export async function fetchAffiliateWorkspace(
  uid: string,
  isAdmin: boolean
): Promise<AffiliateWorkspaceData> {
  try {
    const [codesSnap, myRefsSnap, allRefsSnap] = await Promise.all([
      withFirestoreRetry(() =>
        getDocs(
          query(
            collection(db, 'affiliate_codes'),
            where('ownerId', '==', uid),
            limit(10)
          )
        )
      ),
      withFirestoreRetry(() =>
        getDocs(
          query(
            collection(db, 'affiliate_referrals'),
            where('affiliateUid', '==', uid),
            limit(80)
          )
        )
      ),
      isAdmin
        ? withFirestoreRetry(() =>
            getDocs(query(collection(db, 'affiliate_referrals'), limit(100)))
          )
        : Promise.resolve(null),
    ]);

    const myCodes = codesSnap.docs.map(
      (d) =>
        ({
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        }) as AffiliateCodeDoc
    );

    const mapRefs = (
      snap: typeof myRefsSnap | null
    ): AffiliateReferralDoc[] => {
      if (!snap) return [];
      return snap.docs
        .map(
          (d) =>
            ({
              id: d.id,
              ...(d.data() as Record<string, unknown>),
            }) as AffiliateReferralDoc
        )
        .sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
    };

    const myReferrals = mapRefs(myRefsSnap);
    const allReferrals = isAdmin ? mapRefs(allRefsSnap) : myReferrals;

    return { myCodes, myReferrals, allReferrals };
  } catch {
    return { myCodes: [], myReferrals: [], allReferrals: [] };
  }
}

export async function createAffiliateCode(
  user: User,
  input: {
    code: string;
    displayName: string;
    isAdmin?: boolean;
    commissionRatePct?: number;
  }
): Promise<AffiliateCodeDoc> {
  const safeCode = input.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  if (safeCode.length < 4) {
    throw new Error('O código de afiliado precisa de pelo menos 4 caracteres.');
  }

  const ref = doc(db, 'affiliate_codes', safeCode);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(
      `O código "${safeCode}" já está em uso por outro parceiro EMK. Escolhe outro código.`
    );
  }

  const rate = input.isAdmin
    ? Math.max(5, Math.min(35, Math.round(input.commissionRatePct ?? 20)))
    : 15;
  const payload = {
    code: safeCode,
    ownerId: user.uid,
    displayName: clean(input.displayName || user.displayName || 'Parceiro EMK', 100),
    commissionRatePct: rate,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    await logAuditEvent({
      user,
      action: 'AFFILIATE_CODE_CREATED',
      entityType: 'affiliate_codes',
      entityId: safeCode,
      summary: `Código de afiliado EMK "${safeCode}" (${rate}% comissão) ativado.`,
      severity: 'info',
    });
    return {
      id: safeCode,
      code: payload.code,
      ownerId: payload.ownerId,
      displayName: payload.displayName,
      commissionRatePct: payload.commissionRatePct,
      status: payload.status,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `affiliate_codes/${safeCode}`);
    throw error;
  }
}

export async function toggleAffiliateCodeStatus(
  user: User,
  codeDoc: AffiliateCodeDoc,
  nextStatus: 'active' | 'paused'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'affiliate_codes', codeDoc.code), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user,
      action: 'AFFILIATE_CODE_UPDATED',
      entityType: 'affiliate_codes',
      entityId: codeDoc.code,
      summary: `Código de afiliado "${codeDoc.code}" alterado para ${nextStatus}.`,
      severity: 'info',
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `affiliate_codes/${codeDoc.code}`
    );
  }
}

export async function claimPendingAffiliateReferral(
  user: User,
  refCode: string
): Promise<{ claimed: boolean; code?: string }> {
  const safeCode = refCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  if (safeCode.length < 4) return { claimed: false };

  try {
    const codeSnap = await getDoc(doc(db, 'affiliate_codes', safeCode));
    if (!codeSnap.exists()) return { claimed: false };
    const codeData = codeSnap.data() as Partial<AffiliateCodeDoc>;
    if (!codeData.ownerId || codeData.status !== 'active') {
      return { claimed: false };
    }
    // Never self-attribute
    if (codeData.ownerId === user.uid) {
      return { claimed: false };
    }

    // Deterministic ID prevents duplicate signup attribution for the same user + code
    const referralId = `ref_${safeCode}_${user.uid.slice(0, 20)}`.replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    );
    const existingRef = await getDoc(doc(db, 'affiliate_referrals', referralId));
    if (existingRef.exists()) {
      return { claimed: true, code: safeCode };
    }

    const rate =
      typeof codeData.commissionRatePct === 'number'
        ? codeData.commissionRatePct
        : 15;
    const bonusBaseUsd = 10;
    const commissionUsd = Number(((bonusBaseUsd * rate) / 100).toFixed(2));

    await setDoc(doc(db, 'affiliate_referrals', referralId), {
      affiliateUid: codeData.ownerId,
      affiliateCode: safeCode,
      referredUid: user.uid,
      referredName: clean(
        user.displayName || user.email?.split('@')[0] || 'Artista Convidado',
        120
      ),
      referralType: 'artist_signup',
      grossAmountUsd: bonusBaseUsd,
      commissionRatePct: rate,
      commissionUsd,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { claimed: true, code: safeCode };
  } catch {
    return { claimed: false };
  }
}

export async function recordAffiliateReferralConversion(
  user: User,
  input: {
    affiliateCode: AffiliateCodeDoc;
    referredName: string;
    referralType: AffiliateReferralType;
    grossAmountUsd: number;
    isAdmin?: boolean;
  }
): Promise<AffiliateReferralDoc> {
  const referralId = makeSafeId('ref');
  const gross = Number(
    Math.max(1, Math.min(10000, input.grossAmountUsd)).toFixed(2)
  );
  const rate = Math.max(5, Math.min(35, input.affiliateCode.commissionRatePct));
  const commissionUsd = Number(
    Math.min(500, (gross * rate) / 100).toFixed(2)
  );
  const status: AffiliateReferralDoc['status'] = input.isAdmin
    ? 'approved'
    : 'pending';

  const payload = {
    affiliateUid: input.affiliateCode.ownerId,
    affiliateCode: input.affiliateCode.code,
    referredUid: makeSafeId('usr').slice(0, 32),
    referredName: clean(input.referredName, 120) || 'Artista Indicado',
    referralType: input.referralType,
    grossAmountUsd: gross,
    commissionRatePct: rate,
    commissionUsd,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'affiliate_referrals', referralId), payload);
    await logAuditEvent({
      user,
      action: 'AFFILIATE_REFERRAL_RECORDED',
      entityType: 'affiliate_referrals',
      entityId: referralId,
      summary: `Conversão de afiliado (${input.affiliateCode.code}) registada para "${payload.referredName}" — comissão $${commissionUsd.toFixed(2)} USD (${status}).`,
      severity: 'info',
    });
    return {
      id: referralId,
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `affiliate_referrals/${referralId}`
    );
    throw error;
  }
}

export async function adminUpdateAffiliateReferralStatus(
  adminUser: User,
  referral: AffiliateReferralDoc,
  nextStatus: 'approved' | 'rejected'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'affiliate_referrals', referral.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      user: adminUser,
      action:
        nextStatus === 'approved'
          ? 'AFFILIATE_REFERRAL_APPROVED'
          : 'AFFILIATE_REFERRAL_REJECTED',
      entityType: 'affiliate_referrals',
      entityId: referral.id,
      summary: `Comissão de afiliado (${referral.affiliateCode} · $${referral.commissionUsd.toFixed(2)}) marcada como ${nextStatus}.`,
      severity: nextStatus === 'rejected' ? 'warning' : 'info',
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `affiliate_referrals/${referral.id}`
    );
  }
}

export async function settleApprovedAffiliateCommissionsToLedger(
  user: User,
  approvedReferrals: AffiliateReferralDoc[]
): Promise<{ totalUsd: number; count: number } | null> {
  const eligible = approvedReferrals.filter(
    (r) => r.affiliateUid === user.uid && r.status === 'approved' && r.commissionUsd > 0
  );
  if (eligible.length === 0) return null;

  const totalUsd = Number(
    eligible.reduce((sum, r) => sum + r.commissionUsd, 0).toFixed(2)
  );
  if (totalUsd <= 0) return null;

  const ledgerEntryId = makeSafeId('led');
  const periodMonth = new Date().toISOString().slice(0, 7);
  const referenceId = `aff_payout_${Date.now().toString(36)}`;
  const batch = writeBatch(db);

  batch.set(doc(db, 'royalty_ledger', ledgerEntryId), {
    ownerId: user.uid,
    entryType: 'royalty_credit',
    direction: 'credit',
    amountUsd: totalUsd,
    referenceId,
    description: `Comissões do Programa de Afiliados EMK (${eligible.length} indicação(ões) aprovada(s))`,
    dsp: 'Programa de Afiliados EMK',
    periodMonth,
    reconciled: true,
    createdAt: serverTimestamp(),
  });

  for (const r of eligible.slice(0, 40)) {
    batch.update(doc(db, 'affiliate_referrals', r.id), {
      status: 'settled',
      ledgerEntryId,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    await logAuditEvent({
      user,
      action: 'AFFILIATE_COMMISSIONS_SETTLED',
      entityType: 'royalty_ledger',
      entityId: ledgerEntryId,
      summary: `Comissões de afiliado no valor de $${totalUsd.toFixed(2)} USD (${eligible.length} indicações) transferidas atomicamente para a Carteira EMK.`,
      severity: 'info',
    });
    return { totalUsd, count: eligible.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'affiliate_referrals');
    return null;
  }
}


