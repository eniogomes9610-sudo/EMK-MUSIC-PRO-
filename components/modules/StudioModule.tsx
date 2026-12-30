'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Disc3,
  Plus,
  Music2,
  Upload,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  RotateCcw,
  Pencil,
  Play,
  Share2,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import type {
  AudioFormat,
  ContributorRole,
  ReleaseDoc,
  ReleaseType,
  TrackDoc,
} from '@/lib/emk-types';
import {
  COVER_THEMES,
  MUSIC_GENRES,
  RELEASE_STATUS_META,
  formatNumber,
  formatUsd,
} from '@/lib/emk-types';
import { formatAoa } from '@/lib/payment-config';
import { computeArtistWorkEarnings } from '@/lib/work-earnings';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  addContributorToRelease,
  addTrackToRelease,
  createArtist,
  createReleaseWithTrack,
  deleteEntityDocument,
  updateRelease,
  updateTrack,
} from '@/lib/emk-store';
import {
  formatBytes,
  formatDuration,
  inspectAudioFile,
  inspectCoverImage,
  type InspectedAudio,
  type InspectedCover,
} from '@/lib/media-inspector';
import {
  loadAllSavedReleaseCovers,
  loadAllSavedTrackAudio,
  saveReleaseCoverToVault,
  saveTrackAudioToVault,
} from '@/lib/local-media-vault';
import {
  CatalogFilterBar,
  INITIAL_CATALOG_FILTERS,
  resolveDateBounds,
  type CatalogFilterState,
} from './CatalogFilterBar';
import { StudioAudioPlayer } from './StudioAudioPlayer';
import { SmartLinkPreviewModal } from './SmartLinkPreviewModal';

interface StudioModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onNavigate?: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

export function StudioModule({
  user,
  isAdmin = false,
  data,
  onNavigate,
  onRefresh,
}: StudioModuleProps) {
  const [selectedReleaseId, setSelectedReleaseId] = useState<string>(
    data.releases[0]?.id || ''
  );
  const [showCreateForm, setShowCreateForm] = useState(
    data.releases.length === 0
  );
  const [busy, setBusy] = useState(false);
  const [inspectingMedia, setInspectingMedia] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<string[]>([]);

  const formatStudioError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED')) {
      return 'Sem permissão para guardar os dados no servidor. Verifica se a sessão está ativa e com o e-mail confirmado.';
    }
    if (raw.includes('network') || raw.includes('unavailable') || raw.includes('offline')) {
      return 'Falha de ligação durante o envio. Verifica a ligação à internet e tenta novamente.';
    }
    return raw
      ? `Não foi possível concluir o envio: ${raw}`
      : 'Ocorreu um erro inesperado ao guardar. Tenta novamente.';
  };

  // Local $0 session previews + IndexedDB vault persistence (revoked cleanly on unmount)
  const trackedObjectUrlsRef = useRef<string[]>([]);
  const [draftCover, setDraftCover] = useState<InspectedCover | null>(null);
  const [draftCoverFile, setDraftCoverFile] = useState<File | null>(null);
  const [draftAudio, setDraftAudio] = useState<InspectedAudio | null>(null);
  const [draftAudioFile, setDraftAudioFile] = useState<File | null>(null);
  const [localCoversByRelease, setLocalCoversByRelease] = useState<
    Record<string, InspectedCover>
  >({});
  const [localAudioByTrack, setLocalAudioByTrack] = useState<
    Record<string, InspectedAudio>
  >({});
  const [activeAudioTrackId, setActiveAudioTrackId] = useState<string | null>(
    null
  );
  const [showSmartLinkModal, setShowSmartLinkModal] = useState(false);

  const registerObjectUrl = (url: string) => {
    trackedObjectUrlsRef.current.push(url);
  };

  useEffect(() => {
    let cancelled = false;
    const urlsRef = trackedObjectUrlsRef;

    (async () => {
      const [savedAudio, savedCovers] = await Promise.all([
        loadAllSavedTrackAudio(),
        loadAllSavedReleaseCovers(),
      ]);
      if (cancelled) {
        Object.values(savedAudio).forEach((a) => URL.revokeObjectURL(a.objectUrl));
        Object.values(savedCovers).forEach((c) => URL.revokeObjectURL(c.objectUrl));
        return;
      }
      Object.values(savedAudio).forEach((a) => urlsRef.current.push(a.objectUrl));
      Object.values(savedCovers).forEach((c) => urlsRef.current.push(c.objectUrl));
      if (Object.keys(savedAudio).length > 0) {
        setLocalAudioByTrack((prev) => ({ ...savedAudio, ...prev }));
      }
      if (Object.keys(savedCovers).length > 0) {
        setLocalCoversByRelease((prev) => ({ ...savedCovers, ...prev }));
      }
    })();

    return () => {
      cancelled = true;
      for (const u of urlsRef.current) {
        URL.revokeObjectURL(u);
      }
      urlsRef.current = [];
    };
  }, []);

  // Release Creator state
  const [artistId, setArtistId] = useState(data.artists[0]?.id || '');
  const [quickArtistName, setQuickArtistName] = useState('');
  const [title, setTitle] = useState('');
  const [releaseType, setReleaseType] = useState<ReleaseType>('single');
  const [genre, setGenre] = useState('Afrobeat / Afro-House');
  const [language, setLanguage] = useState('Português');
  const [releaseDate, setReleaseDate] = useState('2026-12-30');
  const [coverTheme, setCoverTheme] = useState('obsidian_gold');
  const [coverFileName, setCoverFileName] = useState('capa_oficial_3000px.jpg');

  // First track state
  const [firstTrackTitle, setFirstTrackTitle] = useState('');
  const [firstTrackDuration, setFirstTrackDuration] = useState(0);
  const [firstTrackExplicit, setFirstTrackExplicit] = useState(false);
  const [firstAudioFile, setFirstAudioFile] = useState('master_24bit_48khz.wav');
  const [firstAudioFormat, setFirstAudioFormat] = useState<AudioFormat>('WAV');
  const [firstSampleRate, setFirstSampleRate] = useState(48000);
  const [firstBitDepth, setFirstBitDepth] = useState(24);

  // Add Track to existing release
  const [newTrackTitle, setNewTrackTitle] = useState('');
  const [newTrackDuration, setNewTrackDuration] = useState(0);
  const [newTrackFile, setNewTrackFile] = useState('faixa_master.wav');
  const [newTrackFormat, setNewTrackFormat] = useState<AudioFormat>('WAV');
  const [newTrackSampleRate, setNewTrackSampleRate] = useState(48000);
  const [newTrackBitDepth, setNewTrackBitDepth] = useState(24);
  const [pendingNewTrackAudio, setPendingNewTrackAudio] =
    useState<InspectedAudio | null>(null);
  const [pendingNewTrackAudioFile, setPendingNewTrackAudioFile] =
    useState<File | null>(null);

  // Edit Release state
  const [editingRelease, setEditingRelease] = useState(false);
  const [editRelTitle, setEditRelTitle] = useState('');
  const [editRelGenre, setEditRelGenre] = useState('');
  const [editRelLanguage, setEditRelLanguage] = useState('');
  const [editRelDate, setEditRelDate] = useState('');
  const [editRelLabel, setEditRelLabel] = useState('');
  const [editRelCoverTheme, setEditRelCoverTheme] = useState('obsidian_gold');
  const [editRelCoverFile, setEditRelCoverFile] = useState('');

  // Edit Track inline state
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editTrackTitle, setEditTrackTitle] = useState('');
  const [editTrackDuration, setEditTrackDuration] = useState(0);
  const [editTrackFormat, setEditTrackFormat] = useState<AudioFormat>('WAV');
  const [editTrackExplicit, setEditTrackExplicit] = useState(false);
  const [editTrackFile, setEditTrackFile] = useState('');
  const [editTrackNumber, setEditTrackNumber] = useState(1);
  const [editTrackSampleRate, setEditTrackSampleRate] = useState(48000);
  const [editTrackBitDepth, setEditTrackBitDepth] = useState(24);

  // Add Contributor
  const [contribName, setContribName] = useState('');
  const [contribRole, setContribRole] = useState<ContributorRole>('composer');
  const [contribIpi, setContribIpi] = useState('');
  const [contribEmail, setContribEmail] = useState('');

  // Advanced catalog search & filter state
  const [filters, setFilters] = useState<CatalogFilterState>(
    INITIAL_CATALOG_FILTERS
  );

  // Map releaseId -> tracks for full-text search across track titles and ISRCs
  const tracksByRelease = useMemo(() => {
    const map = new Map<string, WorkspaceSnapshot['tracks']>();
    for (const trk of data.tracks) {
      const list = map.get(trk.releaseId) || [];
      list.push(trk);
      map.set(trk.releaseId, list);
    }
    return map;
  }, [data.tracks]);

  const workEarnings = useMemo(
    () => computeArtistWorkEarnings(data, isAdmin),
    [data, isAdmin]
  );

  const availableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of MUSIC_GENRES) {
      counts.set(g, 0);
    }
    for (const rel of data.releases) {
      const key = rel.genre.trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([g, count]) => ({ genre: g, count }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.genre.localeCompare(b.genre, 'pt');
      });
  }, [data.releases]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const rel of data.releases) {
      counts[rel.status] = (counts[rel.status] || 0) + 1;
    }
    return counts;
  }, [data.releases]);

  const filteredReleases = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const { from, to } = resolveDateBounds(
      filters.datePreset,
      filters.dateFrom,
      filters.dateTo
    );

    const matched = data.releases.filter((rel) => {
      if (
        filters.genre !== 'all' &&
        rel.genre.trim().toLowerCase() !== filters.genre.trim().toLowerCase()
      ) {
        return false;
      }

      if (filters.status !== 'all' && rel.status !== filters.status) {
        return false;
      }

      if (
        filters.releaseType !== 'all' &&
        rel.releaseType !== filters.releaseType
      ) {
        return false;
      }

      if (from && rel.releaseDate && rel.releaseDate < from) {
        return false;
      }
      if (to && rel.releaseDate && rel.releaseDate > to) {
        return false;
      }
      if ((from || to) && !rel.releaseDate) {
        return false;
      }

      if (q) {
        const relTracks = tracksByRelease.get(rel.id) || [];
        const haystacks = [
          rel.title,
          rel.artistName,
          rel.genre,
          rel.upc,
          rel.labelName || '',
          rel.language,
          ...relTracks.flatMap((t) => [t.title, t.isrc]),
        ];
        const hit = haystacks.some((val) => val.toLowerCase().includes(q));
        if (!hit) return false;
      }

      return true;
    });

    const sorted = [...matched];
    if (filters.sortBy === 'date_desc') {
      sorted.sort((a, b) =>
        (b.releaseDate || '').localeCompare(a.releaseDate || '')
      );
    } else if (filters.sortBy === 'date_asc') {
      sorted.sort((a, b) =>
        (a.releaseDate || '').localeCompare(b.releaseDate || '')
      );
    } else if (filters.sortBy === 'title_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'pt'));
    } else if (filters.sortBy === 'status') {
      sorted.sort((a, b) => a.status.localeCompare(b.status));
    }
    return sorted;
  }, [data.releases, filters, tracksByRelease]);

  const selectedRelease = useMemo(
    () =>
      filteredReleases.find((r) => r.id === selectedReleaseId) ||
      filteredReleases[0] ||
      null,
    [filteredReleases, selectedReleaseId]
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

  let activePlayerTrack: { track: TrackDoc; audio: InspectedAudio } | null =
    null;
  if (selectedRelease) {
    if (activeAudioTrackId && localAudioByTrack[activeAudioTrackId]) {
      const trk = releaseTracks.find((t) => t.id === activeAudioTrackId);
      if (trk) {
        activePlayerTrack = {
          track: trk,
          audio: localAudioByTrack[activeAudioTrackId],
        };
      }
    }
    if (!activePlayerTrack) {
      for (const trk of releaseTracks) {
        if (localAudioByTrack[trk.id]) {
          activePlayerTrack = { track: trk, audio: localAudioByTrack[trk.id] };
          break;
        }
      }
    }
  }

  const openEditRelease = (rel: ReleaseDoc) => {
    setEditRelTitle(rel.title);
    setEditRelGenre(rel.genre);
    setEditRelLanguage(rel.language);
    setEditRelDate(rel.releaseDate);
    setEditRelLabel(rel.labelName || '');
    setEditRelCoverTheme(rel.coverTheme);
    setEditRelCoverFile(rel.coverFileName || '');
    setEditingRelease(true);
  };

  const openEditTrack = (trk: TrackDoc) => {
    setEditingTrackId(trk.id);
    setEditTrackTitle(trk.title);
    setEditTrackDuration(trk.durationSec);
    setEditTrackFormat(trk.audioFormat);
    setEditTrackExplicit(trk.explicit);
    setEditTrackFile(trk.audioFileName);
    setEditTrackNumber(trk.trackNumber);
    setEditTrackSampleRate(trk.sampleRateHz);
    setEditTrackBitDepth(trk.bitDepth);
  };

  const handleAudioFileInspect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'first' | 'extra' | 'track',
    trackId?: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInspectingMedia(true);
    try {
      const inspected = await inspectAudioFile(file);
      registerObjectUrl(inspected.objectUrl);

      if (target === 'first') {
        setDraftAudio(inspected);
        setDraftAudioFile(file);
        setFirstAudioFile(inspected.fileName);
        setFirstAudioFormat(inspected.audioFormat);
        setFirstTrackDuration(inspected.durationSec);
        setFirstSampleRate(inspected.sampleRateHz);
        setFirstBitDepth(inspected.bitDepth);
        if (!firstTrackTitle.trim()) {
          setFirstTrackTitle(file.name.replace(/\.[^.]+$/, ''));
        }
      } else if (target === 'extra') {
        setPendingNewTrackAudio(inspected);
        setPendingNewTrackAudioFile(file);
        setNewTrackFile(inspected.fileName);
        setNewTrackFormat(inspected.audioFormat);
        setNewTrackDuration(inspected.durationSec);
        setNewTrackSampleRate(inspected.sampleRateHz);
        setNewTrackBitDepth(inspected.bitDepth);
        if (!newTrackTitle.trim()) {
          setNewTrackTitle(file.name.replace(/\.[^.]+$/, ''));
        }
      } else if (target === 'track' && trackId) {
        setLocalAudioByTrack((prev) => ({ ...prev, [trackId]: inspected }));
        setActiveAudioTrackId(trackId);
        void saveTrackAudioToVault(trackId, file, inspected);
        setFeedback(
          `Áudio "${inspected.fileName}" analisado (${formatDuration(inspected.durationSec)} · ${(inspected.sampleRateHz / 1000).toFixed(1)}kHz) e guardado para tocar em Músicas Lançadas.`
        );
      }
    } finally {
      setInspectingMedia(false);
      e.target.value = '';
    }
  };

  const handleCoverInspect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    releaseTargetId?: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInspectingMedia(true);
    try {
      const inspected = await inspectCoverImage(file);
      registerObjectUrl(inspected.objectUrl);
      if (releaseTargetId) {
        setLocalCoversByRelease((prev) => ({
          ...prev,
          [releaseTargetId]: inspected,
        }));
        void saveReleaseCoverToVault(releaseTargetId, file, inspected);
        if (editingRelease) {
          setEditRelCoverFile(inspected.fileName);
        }
        setFeedback(inspected.validationMessage);
      } else {
        setDraftCover(inspected);
        setDraftCoverFile(file);
        setCoverFileName(inspected.fileName);
      }
    } finally {
      setInspectingMedia(false);
      e.target.value = '';
    }
  };

  const handleCreateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitError(null);

    const missing: string[] = [];
    if (data.artists.length === 0 && !quickArtistName.trim()) {
      missing.push('Nome do Artista: preenche o nome artístico principal.');
    }
    if (!title.trim()) {
      missing.push('Título do Lançamento: escreve o nome do Single, EP ou Álbum.');
    }
    if (!genre.trim()) {
      missing.push('Género Musical: seleciona ou escreve o género da obra.');
    }
    if (!language.trim() || language.trim().length < 2) {
      missing.push('Idioma dos Metadados: indica o idioma principal (ex: Português, Inglês).');
    }
    if (!releaseDate.trim()) {
      missing.push('Data de Lançamento Prevista: escolhe uma data válida.');
    }
    if (firstTrackDuration > 0 && firstTrackDuration < 10) {
      missing.push(
        'Duração da Faixa 1: deve ter no mínimo 10 segundos (ou carrega um áudio MP3, WAV ou FLAC para deteção automática).'
      );
    }
    if (firstTrackDuration > 7200) {
      missing.push('Duração da Faixa 1: não pode ultrapassar 7200 segundos (2 horas).');
    }
    if (!['WAV', 'FLAC', 'MP3'].includes(firstAudioFormat)) {
      missing.push('Formato de Áudio: utiliza WAV, FLAC ou MP3.');
    }

    if (missing.length > 0) {
      setFormErrors(missing);
      setSubmitError(
        `Não foi possível guardar o lançamento porque ${
          missing.length === 1
            ? 'falta concluir 1 campo obrigatório'
            : `faltam concluir ${missing.length} campos obrigatórios`
        }.`
      );
      return;
    }

    setFormErrors([]);
    setBusy(true);
    try {
      let resolvedArtistId = artistId || data.artists[0]?.id;
      let resolvedArtistName =
        data.artists.find((a) => a.id === resolvedArtistId)?.name || '';

      if (!resolvedArtistId) {
        const nameToCreate =
          quickArtistName.trim() || user.displayName || 'Artista EMK';
        resolvedArtistId = await createArtist(user, {
          name: nameToCreate,
          primaryGenre: genre,
          country: 'Angola',
        });
        resolvedArtistName = nameToCreate;
      }

      const { releaseId: newId, trackId: newTrackId } =
        await createReleaseWithTrack(user, {
          artistId: resolvedArtistId,
          artistName: resolvedArtistName,
          labelName: data.labels[0]?.name || 'Independente EMK',
          title,
          releaseType,
          genre,
          language,
          releaseDate,
          coverTheme,
          coverFileName,
          firstTrack: {
            title: firstTrackTitle.trim() || title.trim(),
            durationSec: Math.max(10, firstTrackDuration || 180),
            explicit: firstTrackExplicit,
            audioFileName: firstAudioFile,
            audioFormat: firstAudioFormat,
            sampleRateHz: firstSampleRate,
            bitDepth: firstBitDepth,
          },
        });
      if (draftCover) {
        setLocalCoversByRelease((prev) => ({ ...prev, [newId]: draftCover }));
        if (draftCoverFile) {
          await saveReleaseCoverToVault(newId, draftCoverFile, draftCover);
        }
      }
      if (draftAudio && newTrackId) {
        setLocalAudioByTrack((prev) => ({ ...prev, [newTrackId]: draftAudio }));
        setActiveAudioTrackId(newTrackId);
        if (draftAudioFile) {
          await saveTrackAudioToVault(newTrackId, draftAudioFile, draftAudio);
        }
      }
      setTitle('');
      setFirstTrackTitle('');
      setFirstTrackDuration(0);
      setDraftCover(null);
      setDraftCoverFile(null);
      setDraftAudio(null);
      setDraftAudioFile(null);
      setSelectedReleaseId(newId);
      setShowCreateForm(false);
      await onRefresh();
      setFeedback(
        `Lançamento e faixa (${firstAudioFormat}) registados com UPC e ISRC gerados e prontos para ouvir e distribuir.`
      );
    } catch (err) {
      setSubmitError(formatStudioError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReleaseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRelease) return;
    setFeedback(null);
    setSubmitError(null);

    const missing: string[] = [];
    if (!editRelTitle.trim()) missing.push('Título do lançamento em falta.');
    if (!editRelGenre.trim()) missing.push('Género musical em falta.');
    if (!editRelLanguage.trim() || editRelLanguage.trim().length < 2) {
      missing.push('Idioma dos metadados em falta (mín. 2 caracteres).');
    }
    if (!editRelDate.trim()) missing.push('Data de lançamento em falta.');

    if (missing.length > 0) {
      setFormErrors(missing);
      setSubmitError('Não foi possível atualizar o lançamento — verifica os campos em falta.');
      return;
    }

    setFormErrors([]);
    setBusy(true);
    try {
      await updateRelease(user, selectedRelease.id, {
        title: editRelTitle,
        genre: editRelGenre,
        language: editRelLanguage,
        releaseDate: editRelDate,
        labelName: editRelLabel,
        coverTheme: editRelCoverTheme,
        coverFileName: editRelCoverFile,
      });
      setEditingRelease(false);
      await onRefresh();
      setFeedback(`Lançamento "${editRelTitle.trim()}" atualizado com sucesso.`);
    } catch (err) {
      setSubmitError(formatStudioError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTrackEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrackId) return;
    setFeedback(null);
    setSubmitError(null);

    const missing: string[] = [];
    if (!editTrackTitle.trim()) missing.push('Título da faixa em falta.');
    if (editTrackDuration > 0 && editTrackDuration < 10) {
      missing.push('A duração da faixa deve ter pelo menos 10 segundos.');
    }
    if (editTrackDuration > 7200) {
      missing.push('A duração da faixa não pode ultrapassar 7200 segundos.');
    }

    if (missing.length > 0) {
      setFormErrors(missing);
      setSubmitError('Não foi possível guardar a edição da faixa — corrige os pontos abaixo.');
      return;
    }

    setFormErrors([]);
    setBusy(true);
    try {
      await updateTrack(user, editingTrackId, {
        title: editTrackTitle,
        trackNumber: editTrackNumber,
        durationSec: Math.max(10, editTrackDuration || 180),
        explicit: editTrackExplicit,
        audioFileName: editTrackFile,
        audioFormat: editTrackFormat,
        sampleRateHz: editTrackSampleRate,
        bitDepth: editTrackBitDepth,
      });
      setEditingTrackId(null);
      await onRefresh();
      setFeedback(`Faixa "${editTrackTitle.trim()}" atualizada no catálogo.`);
    } catch (err) {
      setSubmitError(formatStudioError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRelease) return;
    setFeedback(null);
    setSubmitError(null);

    const missing: string[] = [];
    if (!newTrackTitle.trim()) {
      missing.push('Título da nova faixa: escreve o nome da faixa ou carrega um ficheiro MP3/WAV/FLAC.');
    }
    if (newTrackDuration > 0 && newTrackDuration < 10) {
      missing.push('Duração da nova faixa: deve ter pelo menos 10 segundos.');
    }
    if (newTrackDuration > 7200) {
      missing.push('Duração da nova faixa: não pode ultrapassar 7200 segundos.');
    }

    if (missing.length > 0) {
      setFormErrors(missing);
      setSubmitError('Não foi possível adicionar a faixa — verifica o que falta concluir.');
      return;
    }

    setFormErrors([]);
    setBusy(true);
    try {
      const createdTrackId = await addTrackToRelease(user, {
        releaseId: selectedRelease.id,
        title: newTrackTitle,
        trackNumber: releaseTracks.length + 1,
        durationSec: Math.max(10, newTrackDuration || 180),
        explicit: false,
        audioFileName: newTrackFile,
        audioFormat: newTrackFormat,
        sampleRateHz: newTrackSampleRate,
        bitDepth: newTrackBitDepth,
      });
      if (pendingNewTrackAudio) {
        setLocalAudioByTrack((prev) => ({
          ...prev,
          [createdTrackId]: pendingNewTrackAudio,
        }));
        setActiveAudioTrackId(createdTrackId);
        if (pendingNewTrackAudioFile) {
          await saveTrackAudioToVault(
            createdTrackId,
            pendingNewTrackAudioFile,
            pendingNewTrackAudio
          );
        }
        setPendingNewTrackAudio(null);
        setPendingNewTrackAudioFile(null);
      }
      setNewTrackTitle('');
      setNewTrackDuration(0);
      await onRefresh();
      setFeedback(`Nova faixa (${newTrackFormat}) adicionada ao lançamento com ISRC único.`);
    } catch (err) {
      setSubmitError(formatStudioError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddContributor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRelease) return;
    setFeedback(null);
    setSubmitError(null);
    if (!contribName.trim()) {
      setFormErrors(['Nome completo do compositor, produtor ou intérprete em falta.']);
      setSubmitError('Indica o nome completo antes de registar o crédito.');
      return;
    }
    setFormErrors([]);
    setBusy(true);
    try {
      await addContributorToRelease(user, {
        releaseId: selectedRelease.id,
        fullName: contribName,
        role: contribRole,
        ipiNumber: contribIpi || undefined,
        email: contribEmail || undefined,
      });
      setContribName('');
      setContribIpi('');
      setContribEmail('');
      await onRefresh();
      setFeedback('Crédito de compositor/produtor guardado na ficha técnica.');
    } catch (err) {
      setSubmitError(formatStudioError(err));
    } finally {
      setBusy(false);
    }
  };

  const isFirstMasterCompliant =
    (firstAudioFormat === 'WAV' ||
      firstAudioFormat === 'FLAC' ||
      firstAudioFormat === 'MP3') &&
    firstSampleRate >= 22050 &&
    firstBitDepth >= 16;

  const selectedLocalCover = selectedRelease
    ? localCoversByRelease[selectedRelease.id] || null
    : null;

  return (
    <div className="space-y-6">
      {showSmartLinkModal && selectedRelease && (
        <SmartLinkPreviewModal
          release={selectedRelease}
          tracks={releaseTracks}
          deliveries={releaseDeliveries}
          localCover={selectedLocalCover}
          previewAudio={
            activePlayerTrack
              ? {
                  title: activePlayerTrack.track.title,
                  audio: activePlayerTrack.audio,
                }
              : null
          }
          onClose={() => setShowSmartLinkModal(false)}
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">Estúdio de Artista</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Gestão e edição de catálogo, inspeção real de áudio master (Web Audio), validação de capas 3000px e Pre-Save Smart-Link a custo $0.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Voltar ao Catálogo' : 'Novo Lançamento'}
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dispensar aviso"
            className="text-emerald-400/70 hover:text-emerald-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {(submitError || formErrors.length > 0) && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-950/35 border border-rose-800/70 text-xs text-rose-200 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-rose-100">
                  {submitError || 'Verifica o que falta concluir antes de enviar:'}
                </p>
                {formErrors.length > 0 && (
                  <ul className="space-y-1 text-rose-200/90 list-disc pl-4">
                    {formErrors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setFormErrors([]);
              }}
              aria-label="Fechar aviso de erro"
              className="text-rose-300/70 hover:text-rose-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <datalist id="emk-genre-suggestions">
        {MUSIC_GENRES.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>

      {showCreateForm ? (
        <form
          onSubmit={handleCreateRelease}
          noValidate
          className="p-6 lg:p-8 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-6"
        >
          <div className="border-b border-zinc-800 pb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-zinc-100">
                Criar Novo Lançamento Musical
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Códigos UPC e ISRC são atribuídos automaticamente; ficheiros WAV, FLAC e MP3 são analisados localmente no browser ($0).
              </p>
            </div>
            <span className="text-xs font-mono text-amber-400">
              Formatos aceites: WAV, FLAC e MP3 · Capa 3000×3000px
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.artists.length > 0 ? (
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Artista Principal</label>
                <select
                  value={artistId || data.artists[0]?.id}
                  onChange={(e) => setArtistId(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  {data.artists.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Nome do Artista</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={quickArtistName}
                  onChange={(e) => setQuickArtistName(e.target.value)}
                  placeholder="Ex: Kwanza Nova"
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Título do Lançamento</label>
              <input
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Noites de Benguela"
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Formato</label>
              <select
                value={releaseType}
                onChange={(e) => setReleaseType(e.target.value as ReleaseType)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
              >
                <option value="single">Single (1 faixa)</option>
                <option value="ep">EP (2–6 faixas)</option>
                <option value="album">Álbum (7+ faixas)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Género Musical</label>
              <input
                type="text"
                list="emk-genre-suggestions"
                required
                maxLength={60}
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Idioma dos Metadados</label>
              <input
                type="text"
                required
                maxLength={40}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Data de Lançamento Prevista</label>
              <input
                type="date"
                required
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
              />
            </div>
          </div>

          {/* Cover & Audio Master Spec Section with Real Browser Inspection */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-zinc-800">
            <div className="space-y-4">
              <h4 className="text-xs font-semibold text-zinc-200">
                Capa Oficial & Validação Real de Dimensões (1:1 · 3000×3000px)
              </h4>
              <div className="flex items-start gap-4">
                <div
                  className={`w-28 h-28 rounded-lg bg-gradient-to-br ${
                    (COVER_THEMES[coverTheme] || COVER_THEMES.obsidian_gold)
                      .gradient
                  } border border-zinc-700 flex flex-col items-center justify-center p-2 text-center shrink-0 overflow-hidden relative`}
                >
                  {draftCover?.objectUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={draftCover.objectUrl}
                      alt="Pré-visualização da capa"
                      className="w-full h-full object-cover absolute inset-0"
                    />
                  ) : (
                    <>
                      <Disc3 className="w-6 h-6 text-amber-400" />
                      <span className="text-[10px] text-zinc-300 mt-1 truncate w-full">
                        {title || 'Capa EMK'}
                      </span>
                    </>
                  )}
                </div>
                <div className="space-y-2 flex-1 min-w-0">
                  <select
                    value={coverTheme}
                    onChange={(e) => setCoverTheme(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {Object.entries(COVER_THEMES).map(([k, v]) => (
                      <option key={k} value={k}>
                        Arte Base: {v.name}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 cursor-pointer max-w-full">
                    <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{coverFileName}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => handleCoverInspect(e)}
                      className="hidden"
                    />
                  </label>

                  {draftCover && (
                    <div className="space-y-0.5 text-[11px]">
                      <p
                        className={`font-medium flex items-center gap-1 ${
                          draftCover.compliance === 'optimal'
                            ? 'text-emerald-400'
                            : draftCover.compliance === 'acceptable'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {draftCover.compliance === 'optimal' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{draftCover.validationMessage}</span>
                      </p>
                      <p className="font-mono text-zinc-500 tabular-nums">
                        {draftCover.width}×{draftCover.height}px · {formatBytes(draftCover.fileSizeBytes)}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-xs font-semibold text-zinc-200">
                Faixa Principal & Inspeção Web Audio Real
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  maxLength={160}
                  value={firstTrackTitle}
                  onChange={(e) => setFirstTrackTitle(e.target.value)}
                  placeholder="Título da Faixa 1"
                  className="col-span-2 px-3 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
                <label className="col-span-2 inline-flex items-center justify-between gap-2 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 cursor-pointer">
                  <span className="flex items-center gap-2 truncate text-zinc-200">
                    <Music2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {inspectingMedia ? 'A analisar áudio...' : firstAudioFile}
                  </span>
                  <span className="font-mono text-amber-400 shrink-0">
                    Selecionar Áudio (WAV/FLAC/MP3)
                  </span>
                  <input
                    type="file"
                    accept=".wav,.flac,.mp3,audio/mpeg,audio/mp3,audio/wav,audio/flac,audio/*"
                    onChange={(e) => handleAudioFileInspect(e, 'first')}
                    className="hidden"
                  />
                </label>

                <select
                  value={firstAudioFormat}
                  onChange={(e) => setFirstAudioFormat(e.target.value as AudioFormat)}
                  className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                >
                  <option value="WAV">WAV (Lossless)</option>
                  <option value="FLAC">FLAC (Lossless)</option>
                  <option value="MP3">MP3 (Aceite para envio)</option>
                </select>

                <input
                  type="number"
                  min={0}
                  max={7200}
                  value={firstTrackDuration}
                  onChange={(e) => setFirstTrackDuration(Number(e.target.value))}
                  placeholder="Duração em seg (auto)"
                  className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={firstTrackExplicit}
                    onChange={(e) => setFirstTrackExplicit(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Conteúdo Explícito</span>
                </label>
                {isFirstMasterCompliant ? (
                  <span className="text-emerald-400 flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Áudio pronto ({firstAudioFormat} {(firstSampleRate / 1000).toFixed(1)}kHz/{firstBitDepth}-bit)
                  </span>
                ) : (
                  <span className="text-amber-400 flex items-center gap-1 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Verifica o formato (WAV, FLAC ou MP3) e taxa ≥ 22.05kHz
                  </span>
                )}
              </div>
            </div>
          </div>

          {draftAudio && (
            <StudioAudioPlayer
              title={firstTrackTitle.trim() || title.trim() || 'Faixa Master 01'}
              audio={draftAudio}
            />
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium text-zinc-300 border border-zinc-700 rounded-lg hover:bg-zinc-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || inspectingMedia}
              className="px-5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'A registar lançamento...' : 'Guardar Lançamento no Catálogo'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <CatalogFilterBar
            filters={filters}
            onChange={setFilters}
            onReset={() => setFilters(INITIAL_CATALOG_FILTERS)}
            availableGenres={availableGenres}
            statusCounts={statusCounts}
            totalCount={data.releases.length}
            filteredCount={filteredReleases.length}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Releases List */}
            <div className="lg:col-span-4 space-y-3">
              {data.releases.length === 0 ? (
                <div className="p-8 rounded-xl bg-zinc-900/80 border border-zinc-800 text-center space-y-3">
                  <p className="text-sm font-medium text-zinc-200">
                    Catálogo vazio
                  </p>
                  <p className="text-xs text-zinc-500">
                    Cria o teu primeiro Single, EP ou Álbum para gerar UPC, ISRC, player e Smart-Link.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="px-4 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 cursor-pointer"
                  >
                    Criar Lançamento
                  </button>
                </div>
              ) : filteredReleases.length === 0 ? (
                <div className="p-8 rounded-xl bg-zinc-900/80 border border-zinc-800 text-center space-y-3">
                  <p className="text-sm font-medium text-zinc-200">
                    Nenhum lançamento encontrado
                  </p>
                  <p className="text-xs text-zinc-500">
                    Nenhum item do catálogo corresponde aos filtros de género, estado ou data selecionados.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilters(INITIAL_CATALOG_FILTERS)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar filtros
                  </button>
                </div>
              ) : (
                filteredReleases.map((rel) => {
                  const isSelected = selectedRelease?.id === rel.id;
                  const theme =
                    COVER_THEMES[rel.coverTheme] || COVER_THEMES.obsidian_gold;
                  const statusMeta =
                    RELEASE_STATUS_META[rel.status] || RELEASE_STATUS_META.draft;
                  const relCover = localCoversByRelease[rel.id];
                  const relEarnings = workEarnings.byReleaseId.get(rel.id);
                  return (
                    <div
                      key={rel.id}
                      className={`w-full p-4 rounded-xl border transition-colors flex items-center gap-3.5 ${
                        isSelected
                          ? 'bg-zinc-900 border-amber-500/70'
                          : 'bg-zinc-900/50 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedReleaseId(rel.id);
                          setEditingRelease(false);
                          setEditingTrackId(null);
                        }}
                        className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div
                          className={`w-12 h-12 rounded-lg bg-gradient-to-br ${theme.gradient} border border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden relative`}
                        >
                          {relCover?.objectUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={relCover.objectUrl}
                              alt={`Capa de ${rel.title}`}
                              className="w-full h-full object-cover absolute inset-0"
                            />
                          ) : (
                            <Disc3 className={`w-5 h-5 ${theme.accent}`} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-zinc-100 truncate">
                            {rel.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {rel.artistName} · {rel.genre}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5 flex-wrap tabular-nums">
                            <span className={`font-medium ${statusMeta.tone}`}>
                              {statusMeta.label}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono font-semibold ${
                                (relEarnings?.artistNetUsd || 0) > 0
                                  ? 'text-emerald-400'
                                  : 'text-zinc-400'
                              }`}
                            >
                              {formatUsd(relEarnings?.artistNetUsd || 0)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {formatNumber(relEarnings?.streams || 0)} str.
                            </span>
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Excluir lançamento ${rel.title}`}
                        title="Excluir lançamento"
                        onClick={async () => {
                          setBusy(true);
                          await deleteEntityDocument('releases', rel.id);
                          await onRefresh();
                          setFeedback(`Lançamento "${rel.title}" excluído.`);
                          setBusy(false);
                        }}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Selected Release Workspace: Cover, Edit, Audio Player, Tracks & Contributors */}
            {selectedRelease && (
              <div className="lg:col-span-8 space-y-6">
                <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0">
                      <div
                        className={`w-20 h-20 rounded-xl bg-gradient-to-br ${
                          (
                            COVER_THEMES[selectedRelease.coverTheme] ||
                            COVER_THEMES.obsidian_gold
                          ).gradient
                        } border border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden relative`}
                      >
                        {selectedLocalCover?.objectUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={selectedLocalCover.objectUrl}
                            alt={`Capa de ${selectedRelease.title}`}
                            className="w-full h-full object-cover absolute inset-0"
                          />
                        ) : (
                          <Disc3
                            className={`w-8 h-8 ${
                              (
                                COVER_THEMES[selectedRelease.coverTheme] ||
                                COVER_THEMES.obsidian_gold
                              ).accent
                            }`}
                          />
                        )}
                      </div>
                      <div className="space-y-1 min-w-0">
                        <p className="text-xs text-amber-400 font-medium">
                          {selectedRelease.releaseType.toUpperCase()} · {selectedRelease.genre} · {selectedRelease.language}
                        </p>
                        <h3 className="text-lg font-bold text-zinc-50 truncate">
                          {selectedRelease.title}
                        </h3>
                        <p className="text-xs text-zinc-400 font-mono tabular-nums">
                          {selectedRelease.artistName} · UPC {selectedRelease.upc} · {selectedRelease.releaseDate}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          <span
                            className={`font-semibold ${
                              (
                                RELEASE_STATUS_META[selectedRelease.status] ||
                                RELEASE_STATUS_META.draft
                              ).tone
                            }`}
                          >
                            {(
                              RELEASE_STATUS_META[selectedRelease.status] ||
                              RELEASE_STATUS_META.draft
                            ).label}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {selectedRelease.metadataValidated
                              ? 'Metadados Validados'
                              : 'Validação Pendente'}
                          </span>
                          {selectedLocalCover && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono">
                                {selectedLocalCover.width}×{selectedLocalCover.height}px
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 cursor-pointer whitespace-nowrap">
                        <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                        <span>Validar Capa</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) =>
                            handleCoverInspect(e, selectedRelease.id)
                          }
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          editingRelease
                            ? setEditingRelease(false)
                            : openEditRelease(selectedRelease)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-amber-400" />
                        {editingRelease ? 'Fechar Edição' : 'Editar Lançamento'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSmartLinkModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Pre-Save / Smart-Link
                      </button>
                    </div>
                  </div>

                  {/* Per-Release Earnings Readout */}
                  {(() => {
                    const stats = workEarnings.byReleaseId.get(selectedRelease.id);
                    if (!stats) return null;
                    return (
                      <div className="pt-4 border-t border-zinc-800 grid grid-cols-2 sm:grid-cols-4 gap-3 items-center">
                        <div>
                          <p className="text-[11px] text-zinc-500">
                            Ganho Líquido da Obra
                          </p>
                          <p
                            className={`text-sm font-bold font-mono tabular-nums ${
                              stats.artistNetUsd > 0
                                ? 'text-emerald-400'
                                : 'text-zinc-300'
                            }`}
                          >
                            {formatUsd(stats.artistNetUsd)}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                            {formatAoa(stats.artistNetAoa)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-zinc-500">Receita Bruta DSP</p>
                          <p className="text-sm font-semibold font-mono tabular-nums text-zinc-100">
                            {formatUsd(stats.grossUsd)}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                            Parte titular {stats.artistSharePct}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-zinc-500">Streams Reconciliados</p>
                          <p className="text-sm font-semibold font-mono tabular-nums text-zinc-100">
                            {formatNumber(stats.streams)}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                            {stats.streams > 0
                              ? `${formatUsd(stats.rpmUsd)} / 1k`
                              : `${stats.reportsCount} relatório(s)`}
                          </p>
                        </div>
                        <div className="sm:text-right">
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('royalties')}
                              className="px-3 py-1.5 text-xs font-medium text-amber-400 bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Ver Detalhe de Ganhos
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {selectedLocalCover && (
                    <div
                      className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                        selectedLocalCover.compliance === 'optimal'
                          ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300'
                          : selectedLocalCover.compliance === 'acceptable'
                          ? 'bg-amber-950/30 border-amber-800/60 text-amber-300'
                          : 'bg-rose-950/30 border-rose-800/60 text-rose-300'
                      }`}
                    >
                      <span>{selectedLocalCover.validationMessage}</span>
                      <span className="font-mono text-[11px] shrink-0 tabular-nums">
                        {formatBytes(selectedLocalCover.fileSizeBytes)}
                      </span>
                    </div>
                  )}

                  {/* Inline Edit Release Form */}
                  {editingRelease && (
                    <form
                      onSubmit={handleSaveReleaseEdit}
                      noValidate
                      className="pt-4 border-t border-zinc-800 space-y-4"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">
                            Título
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={160}
                            value={editRelTitle}
                            onChange={(e) => setEditRelTitle(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">
                            Género
                          </label>
                          <input
                            type="text"
                            list="emk-genre-suggestions"
                            required
                            maxLength={60}
                            value={editRelGenre}
                            onChange={(e) => setEditRelGenre(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">
                            Data de Lançamento
                          </label>
                          <input
                            type="date"
                            required
                            value={editRelDate}
                            onChange={(e) => setEditRelDate(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">
                            Idioma
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={40}
                            value={editRelLanguage}
                            onChange={(e) => setEditRelLanguage(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">
                            Editora / Selo
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={editRelLabel}
                            onChange={(e) => setEditRelLabel(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">
                            Tema Visual da Capa
                          </label>
                          <select
                            value={editRelCoverTheme}
                            onChange={(e) =>
                              setEditRelCoverTheme(e.target.value)
                            }
                            className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          >
                            {Object.entries(COVER_THEMES).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingRelease(false)}
                          className="px-3.5 py-1.5 text-xs text-zinc-300 border border-zinc-700 rounded-lg hover:bg-zinc-800 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-1.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? 'A guardar...' : 'Guardar Alterações'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Live Studio Audio Player */}
                {activePlayerTrack && (
                  <StudioAudioPlayer
                    title={activePlayerTrack.track.title}
                    artistName={selectedRelease.artistName}
                    audio={activePlayerTrack.audio}
                  />
                )}

                {/* Tracks Table, Inline Track Editor & Add Track */}
                <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-zinc-100">
                      Faixas & Ficheiros Master ({releaseTracks.length})
                    </h4>
                    <span className="text-[11px] text-zinc-500">
                      Carrega um ficheiro local numa faixa para ouvir e validar via Web Audio ($0)
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 text-zinc-500">
                          <th className="py-2 pr-3 font-medium">#</th>
                          <th className="py-2 pr-3 font-medium">Título</th>
                          <th className="py-2 pr-3 font-medium">ISRC</th>
                          <th className="py-2 pr-3 font-medium">Master Áudio</th>
                          <th className="py-2 pr-3 text-right font-medium">Duração</th>
                          <th className="py-2 text-right font-medium">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {releaseTracks.map((trk) => {
                          const hasLocalAudio = Boolean(localAudioByTrack[trk.id]);
                          const isEditingThis = editingTrackId === trk.id;
                          return (
                            <React.Fragment key={trk.id}>
                              <tr className="hover:bg-zinc-800/30">
                                <td className="py-2.5 pr-3 font-mono text-zinc-500 tabular-nums">
                                  {String(trk.trackNumber).padStart(2, '0')}
                                </td>
                                <td className="py-2.5 pr-3 font-medium text-zinc-100">
                                  {trk.title}
                                  {trk.explicit && (
                                    <span className="ml-1.5 text-[10px] font-mono text-amber-400">
                                      [E]
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 pr-3 font-mono text-amber-400/90 tabular-nums">
                                  {trk.isrc}
                                </td>
                                <td className="py-2.5 pr-3 text-zinc-400 font-mono">
                                  {trk.audioFormat} · {(trk.sampleRateHz / 1000).toFixed(1)}kHz/{trk.bitDepth}b
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono text-zinc-400 tabular-nums">
                                  {formatDuration(trk.durationSec)}
                                </td>
                                <td className="py-2.5 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {hasLocalAudio ? (
                                      <button
                                        type="button"
                                        onClick={() => setActiveAudioTrackId(trk.id)}
                                        aria-label={`Ouvir faixa ${trk.title}`}
                                        title="Ouvir no player"
                                        className="p-1 text-amber-400 hover:text-amber-300 cursor-pointer"
                                      >
                                        <Play className="w-3.5 h-3.5 fill-current" />
                                      </button>
                                    ) : (
                                      <label
                                        title="Carregar áudio local para ouvir e validar"
                                        className="p-1 text-zinc-400 hover:text-amber-400 cursor-pointer"
                                      >
                                        <Upload className="w-3.5 h-3.5" />
                                        <input
                                          type="file"
                                          accept=".wav,.flac,.mp3,audio/mpeg,audio/mp3,audio/wav,audio/flac,audio/*"
                                          onChange={(e) =>
                                            handleAudioFileInspect(e, 'track', trk.id)
                                          }
                                          className="hidden"
                                        />
                                      </label>
                                    )}
                                    <button
                                      type="button"
                                      disabled={busy}
                                      aria-label={`Editar faixa ${trk.title}`}
                                      title="Editar faixa"
                                      onClick={() =>
                                        isEditingThis
                                          ? setEditingTrackId(null)
                                          : openEditTrack(trk)
                                      }
                                      className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      aria-label={`Excluir faixa ${trk.title}`}
                                      title="Excluir faixa"
                                      onClick={async () => {
                                        setBusy(true);
                                        await deleteEntityDocument('tracks', trk.id);
                                        await onRefresh();
                                        setFeedback(`Faixa "${trk.title}" excluída.`);
                                        setBusy(false);
                                      }}
                                      className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {isEditingThis && (
                                <tr className="bg-zinc-950/80">
                                  <td colSpan={6} className="p-3">
                                    <form
                                      onSubmit={handleSaveTrackEdit}
                                      noValidate
                                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                                    >
                                      <input
                                        type="text"
                                        required
                                        maxLength={160}
                                        value={editTrackTitle}
                                        onChange={(e) =>
                                          setEditTrackTitle(e.target.value)
                                        }
                                        placeholder="Título da faixa"
                                        className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100"
                                      />
                                      <select
                                        value={editTrackFormat}
                                        onChange={(e) =>
                                          setEditTrackFormat(
                                            e.target.value as AudioFormat
                                          )
                                        }
                                        className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 font-mono"
                                      >
                                        <option value="WAV">WAV</option>
                                        <option value="FLAC">FLAC</option>
                                        <option value="MP3">MP3</option>
                                      </select>
                                      <input
                                        type="number"
                                        min={0}
                                        max={7200}
                                        value={editTrackDuration}
                                        onChange={(e) =>
                                          setEditTrackDuration(
                                            Number(e.target.value)
                                          )
                                        }
                                        title="Duração em segundos"
                                        className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 font-mono tabular-nums"
                                      />
                                      <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={editTrackExplicit}
                                          onChange={(e) =>
                                            setEditTrackExplicit(
                                              e.target.checked
                                            )
                                          }
                                          className="accent-amber-500"
                                        />
                                        Explícita
                                      </label>
                                      <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditingTrackId(null)}
                                          className="px-2.5 py-1.5 text-[11px] text-zinc-300 border border-zinc-700 rounded-lg hover:bg-zinc-800 cursor-pointer"
                                        >
                                          Cancelar
                                        </button>
                                        <button
                                          type="submit"
                                          disabled={busy}
                                          className="px-3 py-1.5 text-[11px] font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 cursor-pointer"
                                        >
                                          Guardar
                                        </button>
                                      </div>
                                    </form>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <form
                    onSubmit={handleAddTrack}
                    noValidate
                    className="pt-4 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={newTrackTitle}
                      onChange={(e) => setNewTrackTitle(e.target.value)}
                      placeholder="Adicionar nova faixa ao alinhamento..."
                      className="sm:col-span-4 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    />
                    <label className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-lg hover:border-amber-500/60 cursor-pointer truncate">
                      <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">
                        {pendingNewTrackAudio ? pendingNewTrackAudio.audioFormat : 'Áudio MP3/WAV'}
                      </span>
                      <input
                        type="file"
                        accept=".wav,.flac,.mp3,audio/mpeg,audio/mp3,audio/wav,audio/flac,audio/*"
                        onChange={(e) => handleAudioFileInspect(e, 'extra')}
                        className="hidden"
                      />
                    </label>
                    <select
                      value={newTrackFormat}
                      onChange={(e) =>
                        setNewTrackFormat(e.target.value as AudioFormat)
                      }
                      className="sm:col-span-2 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                    >
                      <option value="WAV">WAV</option>
                      <option value="FLAC">FLAC</option>
                      <option value="MP3">MP3</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={7200}
                      value={newTrackDuration}
                      onChange={(e) =>
                        setNewTrackDuration(Number(e.target.value))
                      }
                      placeholder="Seg (auto)"
                      className="sm:col-span-2 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums"
                    />
                    <button
                      type="submit"
                      disabled={busy || inspectingMedia}
                      className="sm:col-span-2 py-2 px-3 text-xs font-semibold bg-zinc-100 text-zinc-950 rounded-lg hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Adicionar
                    </button>
                  </form>
                </div>

                {/* Contributors & Credits */}
                <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-amber-400" />
                    <h4 className="text-sm font-semibold text-zinc-100">
                      Compositores, Produtores e Intérpretes ({releaseContributors.length})
                    </h4>
                  </div>

                  {releaseContributors.length > 0 && (
                    <div className="divide-y divide-zinc-800/70 text-xs">
                      {releaseContributors.map((c) => (
                        <div
                          key={c.id}
                          className="py-2.5 flex items-center justify-between gap-4"
                        >
                          <div>
                            <span className="font-medium text-zinc-100">
                              {c.fullName}
                            </span>
                            <span className="text-zinc-500"> · {c.role}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-zinc-400">
                              {c.ipiNumber
                                ? `IPI ${c.ipiNumber}`
                                : c.email || 'Registado'}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Excluir crédito ${c.fullName}`}
                              title="Excluir crédito"
                              onClick={async () => {
                                setBusy(true);
                                await deleteEntityDocument('contributors', c.id);
                                await onRefresh();
                                setFeedback(`Crédito de "${c.fullName}" excluído.`);
                                setBusy(false);
                              }}
                              className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={handleAddContributor}
                    noValidate
                    className="pt-3 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-3"
                  >
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={contribName}
                      onChange={(e) => setContribName(e.target.value)}
                      placeholder="Nome completo"
                      className="sm:col-span-4 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    />
                    <select
                      value={contribRole}
                      onChange={(e) =>
                        setContribRole(e.target.value as ContributorRole)
                      }
                      className="sm:col-span-3 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    >
                      <option value="composer">Compositor</option>
                      <option value="producer">Produtor</option>
                      <option value="performer">Intérprete</option>
                      <option value="lyricist">Letrista</option>
                      <option value="mixing">Mistura</option>
                      <option value="mastering">Masterização</option>
                    </select>
                    <input
                      type="text"
                      maxLength={40}
                      value={contribIpi}
                      onChange={(e) => setContribIpi(e.target.value)}
                      placeholder="Código IPI (opcional)"
                      className="sm:col-span-3 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="sm:col-span-2 py-2 px-3 text-xs font-semibold bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 cursor-pointer"
                    >
                      Creditar
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
