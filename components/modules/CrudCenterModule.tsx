'use client';

import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Database,
  Plus,
  Pencil,
  Trash2,
  Search,
  Check,
  X,
  CheckCircle2,
  AlertTriangle,
  Disc3,
  Music2,
  UserCheck,
  Building2,
  Users,
  FileSignature,
  Percent,
  Globe,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  ArtistDoc,
  ArtistMemberDoc,
  AudioFormat,
  ContributorDoc,
  ContributorRole,
  DeliveryDoc,
  DspName,
  LabelDoc,
  ReleaseDoc,
  ReleaseType,
  RoyaltySplitDoc,
  TrackDoc,
} from '@/lib/emk-types';
import {
  GLOBAL_DSPS,
  MUSIC_GENRES,
  RELEASE_STATUS_META,
  formatNumber,
  formatUsd,
} from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  addContributorToRelease,
  addTrackToRelease,
  createArtist,
  createArtistMember,
  createLabel,
  createReleaseWithTrack,
  createRoyaltySplit,
  deleteEntityDocument,
  deleteReleaseCascade,
  deleteRoyaltySplit,
  dispatchSandboxDelivery,
  ingestAndReconcileStoreReport,
  updateArtist,
  updateArtistMember,
  updateContributor,
  updateDeliveryStatus,
  updateLabel,
  updateRelease,
  updateRoyaltySplit,
  updateTrack,
} from '@/lib/emk-store';
import { formatDuration } from '@/lib/media-inspector';

type EntityKey =
  | 'releases'
  | 'tracks'
  | 'artists'
  | 'labels'
  | 'members'
  | 'contributors'
  | 'splits'
  | 'deliveries'
  | 'reports';

interface CrudCenterModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onNavigate?: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

const ENTITY_TABS: Array<{
  key: EntityKey;
  label: string;
  icon: LucideIcon;
}> = [
  { key: 'releases', label: 'Lançamentos', icon: Disc3 },
  { key: 'tracks', label: 'Faixas', icon: Music2 },
  { key: 'artists', label: 'Artistas', icon: UserCheck },
  { key: 'labels', label: 'Editoras', icon: Building2 },
  { key: 'members', label: 'Equipa', icon: Users },
  { key: 'contributors', label: 'Créditos', icon: FileSignature },
  { key: 'splits', label: 'Divisões', icon: Percent },
  { key: 'deliveries', label: 'Entregas DSP', icon: Globe },
  { key: 'reports', label: 'Relatórios DSP', icon: FileSpreadsheet },
];

export function CrudCenterModule({
  user,
  isAdmin = false,
  data,
  onNavigate,
  onRefresh,
}: CrudCenterModuleProps) {
  const [activeEntity, setActiveEntity] = useState<EntityKey>('releases');
  const [search, setSearch] = useState('');
  const [drawerMode, setDrawerMode] = useState<'closed' | 'create' | 'edit'>(
    'closed'
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Unified form fields (reset cleanly on entity/mode change)
  const [fText1, setFText1] = useState('');
  const [fText2, setFText2] = useState('');
  const [fText3, setFText3] = useState('');
  const [fText4, setFText4] = useState('');
  const [fText5, setFText5] = useState('');
  const [fSelect1, setFSelect1] = useState('');
  const [fSelect2, setFSelect2] = useState('');
  const [fNum1, setFNum1] = useState<number>(180);
  const [fNum2, setFNum2] = useState<number>(1);
  const [fBool1, setFBool1] = useState(false);

  const counts: Record<EntityKey, number> = {
    releases: data.releases.length,
    tracks: data.tracks.length,
    artists: data.artists.length,
    labels: data.labels.length,
    members: data.members.length,
    contributors: data.contributors.length,
    splits: data.splits.length,
    deliveries: data.deliveries.length,
    reports: data.storeReports.length,
  };

  const totalRecords = Object.values(counts).reduce((a, b) => a + b, 0);

  const releaseTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of data.releases) map.set(r.id, r.title);
    return map;
  }, [data.releases]);

  const activeSub = data.subscriptions[0];
  const commissionPct = isAdmin
    ? 0
    : activeSub
      ? Math.max(0, 100 - activeSub.royaltySharePct)
      : 15;

  const closeDrawer = () => {
    setDrawerMode('closed');
    setEditingId(null);
    setErrorMsg(null);
  };

  const openCreate = (entity: EntityKey = activeEntity) => {
    setActiveEntity(entity);
    setEditingId(null);
    setErrorMsg(null);
    setFeedback(null);
    setDrawerMode('create');

    const today = new Date().toISOString().slice(0, 10);
    if (entity === 'releases') {
      setFText1('');
      setFText2('Português');
      setFText3(today);
      setFText4(data.labels[0]?.name || 'Independente EMK');
      setFText5('');
      setFSelect1(data.artists[0]?.id || '');
      setFSelect2('single');
      setFNum1(180);
    } else if (entity === 'tracks') {
      setFText1('');
      setFText2('master_audio.mp3');
      setFSelect1(data.releases[0]?.id || '');
      setFSelect2('MP3');
      setFNum1(180);
      setFNum2(1);
      setFBool1(false);
    } else if (entity === 'artists') {
      setFText1('');
      setFText2(MUSIC_GENRES[0]);
      setFText3('Angola');
      setFText4('');
      setFText5('');
      setFSelect1('');
      setFSelect2('active');
    } else if (entity === 'labels') {
      setFText1('');
      setFText2('Angola');
      setFText3('');
      setFSelect1('active');
    } else if (entity === 'members') {
      setFText1('');
      setFText2('');
      setFSelect1(data.artists[0]?.id || '');
      setFSelect2('manager');
      setFText3('active');
    } else if (entity === 'contributors') {
      setFText1('');
      setFText2('');
      setFText3('');
      setFSelect1(data.releases[0]?.id || '');
      setFSelect2('composer');
    } else if (entity === 'splits') {
      setFText1('');
      setFText2('');
      setFText3('Produtor Musical');
      setFSelect1(data.releases[0]?.id || '');
      setFSelect2('accepted');
      setFNum1(20);
    } else if (entity === 'deliveries') {
      setFSelect1(data.releases[0]?.id || '');
      setFSelect2('Spotify');
      setFText1('Mundial (190+ países)');
    } else if (entity === 'reports') {
      setFSelect1(data.releases[0]?.id || '');
      setFSelect2('Spotify');
      setFText1(today.slice(0, 7));
      setFText2('Angola / Portugal');
      setFNum1(1000);
      setFNum2(4.0);
    }
  };

  const openEditRelease = (r: ReleaseDoc) => {
    setActiveEntity('releases');
    setEditingId(r.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(r.title);
    setFText2(r.language);
    setFText3(r.releaseDate);
    setFText4(r.labelName || '');
    setFText5(r.genre);
    setFSelect1(r.coverTheme);
    setFSelect2(r.releaseType);
  };

  const openEditTrack = (t: TrackDoc) => {
    setActiveEntity('tracks');
    setEditingId(t.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(t.title);
    setFText2(t.audioFileName);
    setFSelect1(t.releaseId);
    setFSelect2(t.audioFormat);
    setFNum1(t.durationSec);
    setFNum2(t.trackNumber);
    setFBool1(t.explicit);
  };

  const openEditArtist = (a: ArtistDoc) => {
    setActiveEntity('artists');
    setEditingId(a.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(a.name);
    setFText2(a.primaryGenre);
    setFText3(a.country);
    setFText4(a.spotifyUri || '');
    setFText5(a.appleArtistId || '');
    setFSelect1(a.labelId || '');
    setFSelect2(a.status);
  };

  const openEditLabel = (l: LabelDoc) => {
    setActiveEntity('labels');
    setEditingId(l.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(l.name);
    setFText2(l.taxCountry);
    setFText3(l.registrationCode || '');
    setFSelect1(l.status);
  };

  const openEditMember = (m: ArtistMemberDoc) => {
    setActiveEntity('members');
    setEditingId(m.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(m.memberName);
    setFText2(m.memberEmail);
    setFSelect1(m.artistId);
    setFSelect2(m.role);
    setFText3(m.status);
  };

  const openEditContributor = (c: ContributorDoc) => {
    setActiveEntity('contributors');
    setEditingId(c.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(c.fullName);
    setFText2(c.ipiNumber || '');
    setFText3(c.email || '');
    setFSelect1(c.releaseId);
    setFSelect2(c.role);
  };

  const openEditSplit = (s: RoyaltySplitDoc) => {
    setActiveEntity('splits');
    setEditingId(s.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFText1(s.collaboratorName);
    setFText2(s.collaboratorEmail);
    setFText3(s.role);
    setFSelect1(s.releaseId);
    setFSelect2(s.status);
    setFNum1(s.percentage);
  };

  const openEditDelivery = (d: DeliveryDoc) => {
    setActiveEntity('deliveries');
    setEditingId(d.id);
    setDrawerMode('edit');
    setErrorMsg(null);
    setFSelect1(d.releaseId);
    setFSelect2(d.status);
    setFText1(d.dsp);
  };

  const runCrud = async (fn: () => Promise<void>, okText: string) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await fn();
      await onRefresh();
      setFeedback(okText);
      closeDrawer();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao executar a operação. Verifica os campos preenchidos.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();

    if (activeEntity === 'releases') {
      if (!fText1.trim()) {
        setErrorMsg('Preenche o título do lançamento.');
        return;
      }
      if (drawerMode === 'create') {
        await runCrud(async () => {
          let artistId = fSelect1 || data.artists[0]?.id;
          let artistName =
            data.artists.find((a) => a.id === artistId)?.name || '';
          if (!artistId) {
            artistName = user.displayName || 'Artista EMK';
            artistId = await createArtist(user, {
              name: artistName,
              primaryGenre: fText5.trim() || MUSIC_GENRES[0],
              country: 'Angola',
            });
          }
          await createReleaseWithTrack(user, {
            artistId,
            artistName,
            labelName: fText4.trim() || 'Independente EMK',
            title: fText1.trim(),
            releaseType: (fSelect2 || 'single') as ReleaseType,
            genre: fText5.trim() || MUSIC_GENRES[0],
            language: fText2.trim() || 'Português',
            releaseDate: fText3.trim() || new Date().toISOString().slice(0, 10),
            coverTheme: 'obsidian_gold',
            coverFileName: 'capa_3000x3000.jpg',
            firstTrack: {
              title: fText1.trim(),
              durationSec: Math.max(10, fNum1 || 180),
              explicit: false,
              audioFileName: 'faixa_principal.mp3',
              audioFormat: 'MP3',
              sampleRateHz: 44100,
              bitDepth: 16,
            },
          });
        }, `Lançamento "${fText1.trim()}" criado com sucesso.`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateRelease(user, editingId, {
              title: fText1.trim(),
              genre: fText5.trim() || MUSIC_GENRES[0],
              language: fText2.trim() || 'Português',
              releaseDate: fText3.trim() || '2026-12-30',
              labelName: fText4.trim(),
              coverTheme: fSelect1 || 'obsidian_gold',
            }),
          `Lançamento "${fText1.trim()}" atualizado com sucesso.`
        );
      }
      return;
    }

    if (activeEntity === 'tracks') {
      if (!fText1.trim()) {
        setErrorMsg('Preenche o título da faixa.');
        return;
      }
      const targetRelId = fSelect1 || data.releases[0]?.id;
      if (!targetRelId) {
        setErrorMsg('Cria primeiro um lançamento para associar esta faixa.');
        return;
      }
      if (drawerMode === 'create') {
        const nextNum =
          data.tracks.filter((t) => t.releaseId === targetRelId).length + 1;
        await runCrud(async () => {
          await addTrackToRelease(user, {
            releaseId: targetRelId,
            title: fText1.trim(),
            trackNumber: nextNum,
            durationSec: Math.max(10, Math.min(7200, fNum1 || 180)),
            explicit: fBool1,
            audioFileName: fText2.trim() || 'faixa_master.mp3',
            audioFormat: (fSelect2 || 'MP3') as AudioFormat,
            sampleRateHz: 44100,
            bitDepth: fSelect2 === 'MP3' ? 16 : 24,
          });
        }, `Faixa "${fText1.trim()}" adicionada com ISRC único.`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateTrack(user, editingId, {
              title: fText1.trim(),
              trackNumber: Math.max(1, Math.min(99, fNum2 || 1)),
              durationSec: Math.max(10, Math.min(7200, fNum1 || 180)),
              explicit: fBool1,
              audioFileName: fText2.trim() || 'faixa_master.mp3',
              audioFormat: (fSelect2 || 'MP3') as AudioFormat,
              sampleRateHz: 44100,
              bitDepth: fSelect2 === 'MP3' ? 16 : 24,
            }),
          `Faixa "${fText1.trim()}" atualizada.`
        );
      }
      return;
    }

    if (activeEntity === 'artists') {
      if (!fText1.trim()) {
        setErrorMsg('Preenche o nome artístico.');
        return;
      }
      if (drawerMode === 'create') {
        await runCrud(async () => {
          await createArtist(user, {
            name: fText1.trim(),
            primaryGenre: fText2.trim() || MUSIC_GENRES[0],
            country: fText3.trim() || 'Angola',
            labelId: fSelect1 || undefined,
          });
        }, `Artista "${fText1.trim()}" criado.`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateArtist(user, editingId, {
              name: fText1.trim(),
              primaryGenre: fText2.trim() || MUSIC_GENRES[0],
              country: fText3.trim() || 'Angola',
              labelId: fSelect1 || undefined,
              spotifyUri: fText4.trim() || undefined,
              appleArtistId: fText5.trim() || undefined,
              status: (fSelect2 || 'active') as 'active' | 'archived',
            }),
          `Artista "${fText1.trim()}" atualizado.`
        );
      }
      return;
    }

    if (activeEntity === 'labels') {
      if (!fText1.trim()) {
        setErrorMsg('Preenche o nome da editora.');
        return;
      }
      if (drawerMode === 'create') {
        await runCrud(async () => {
          await createLabel(user, {
            name: fText1.trim(),
            taxCountry: fText2.trim() || 'Angola',
            registrationCode: fText3.trim() || undefined,
          });
        }, `Editora "${fText1.trim()}" criada.`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateLabel(user, editingId, {
              name: fText1.trim(),
              taxCountry: fText2.trim() || 'Angola',
              registrationCode: fText3.trim() || undefined,
              status: (fSelect1 || 'active') as 'active' | 'archived',
            }),
          `Editora "${fText1.trim()}" atualizada.`
        );
      }
      return;
    }

    if (activeEntity === 'members') {
      if (!fText1.trim()) {
        setErrorMsg('Preenche o nome do colaborador.');
        return;
      }
      if (drawerMode === 'create') {
        const artist =
          data.artists.find((a) => a.id === fSelect1) || data.artists[0];
        if (!artist) {
          setErrorMsg('Regista primeiro um artista para adicionar equipa.');
          return;
        }
        if (!fText2.trim() || !fText2.includes('@')) {
          setErrorMsg('Indica um e-mail válido para o membro.');
          return;
        }
        await runCrud(async () => {
          await createArtistMember(user, {
            artistId: artist.id,
            artistName: artist.name,
            memberName: fText1.trim(),
            memberEmail: fText2.trim(),
            role: (fSelect2 || 'manager') as ArtistMemberDoc['role'],
          });
        }, `Membro "${fText1.trim()}" convidado.`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateArtistMember(user, editingId, {
              memberName: fText1.trim(),
              role: (fSelect2 || 'manager') as ArtistMemberDoc['role'],
              status: (fText3 || 'active') as ArtistMemberDoc['status'],
            }),
          `Membro "${fText1.trim()}" atualizado.`
        );
      }
      return;
    }

    if (activeEntity === 'contributors') {
      if (!fText1.trim()) {
        setErrorMsg('Preenche o nome completo do crédito.');
        return;
      }
      const targetRelId = fSelect1 || data.releases[0]?.id;
      if (!targetRelId) {
        setErrorMsg('Cria primeiro um lançamento para associar créditos.');
        return;
      }
      if (drawerMode === 'create') {
        await runCrud(async () => {
          await addContributorToRelease(user, {
            releaseId: targetRelId,
            fullName: fText1.trim(),
            role: (fSelect2 || 'composer') as ContributorRole,
            ipiNumber: fText2.trim() || undefined,
            email: fText3.trim() || undefined,
          });
        }, `Crédito "${fText1.trim()}" registado.`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateContributor(user, editingId, {
              fullName: fText1.trim(),
              role: (fSelect2 || 'composer') as ContributorRole,
              ipiNumber: fText2.trim() || undefined,
              email: fText3.trim() || undefined,
            }),
          `Crédito "${fText1.trim()}" atualizado.`
        );
      }
      return;
    }

    if (activeEntity === 'splits') {
      const targetRel =
        data.releases.find((r) => r.id === fSelect1) || data.releases[0];
      if (!targetRel) {
        setErrorMsg('Cria primeiro um lançamento para gerir divisões.');
        return;
      }
      const existingForRel = data.splits.filter(
        (s) => s.releaseId === targetRel.id && s.id !== editingId
      );
      const otherSum = existingForRel.reduce((sum, s) => sum + s.percentage, 0);
      if (otherSum + fNum1 > 100) {
        setErrorMsg(
          `A soma das divisões ultrapassaria 100% (outras divisões já somam ${otherSum}%).`
        );
        return;
      }
      if (drawerMode === 'create') {
        if (!fText1.trim() || !fText2.includes('@')) {
          setErrorMsg('Indica nome e e-mail válidos do colaborador.');
          return;
        }
        await runCrud(async () => {
          await createRoyaltySplit(user, {
            releaseId: targetRel.id,
            releaseTitle: targetRel.title,
            collaboratorName: fText1.trim(),
            collaboratorEmail: fText2.trim(),
            role: fText3.trim() || 'Produtor Musical',
            percentage: fNum1,
          });
        }, `Divisão de ${fNum1}% criada para "${fText1.trim()}".`);
      } else if (editingId) {
        await runCrud(
          () =>
            updateRoyaltySplit(user, editingId, {
              role: fText3.trim() || 'Produtor Musical',
              percentage: fNum1,
              status: (fSelect2 || 'accepted') as RoyaltySplitDoc['status'],
            }),
          `Divisão atualizada para ${fNum1}%.`
        );
      }
      return;
    }

    if (activeEntity === 'deliveries') {
      if (drawerMode === 'create') {
        const targetRel =
          data.releases.find((r) => r.id === fSelect1) || data.releases[0];
        if (!targetRel) {
          setErrorMsg('Cria primeiro um lançamento para distribuir.');
          return;
        }
        const relTracks = data.tracks.filter(
          (t) => t.releaseId === targetRel.id
        );
        await runCrud(
          () =>
            dispatchSandboxDelivery(
              user,
              targetRel,
              [(fSelect2 || 'Spotify') as DspName],
              fText1.trim() || 'Mundial (190+ países)',
              isAdmin,
              relTracks
            ),
          `Entrega DSP para ${fSelect2} concluída e publicada em Músicas Lançadas.`
        );
      } else if (editingId) {
        const targetDel = data.deliveries.find((d) => d.id === editingId);
        if (!targetDel) return;
        await runCrud(
          () =>
            updateDeliveryStatus(
              user,
              targetDel,
              (fSelect2 || 'delivered_sandbox') as
                | 'delivered_sandbox'
                | 'update_sent'
                | 'takedown_sent'
            ),
          `Estado da entrega ${targetDel.dsp} atualizado.`
        );
      }
      return;
    }

    if (activeEntity === 'reports') {
      const targetRel =
        data.releases.find((r) => r.id === fSelect1) || data.releases[0];
      if (!targetRel) {
        setErrorMsg('Cria primeiro um lançamento para registar relatórios.');
        return;
      }
      const splits = data.splits.filter((s) => s.releaseId === targetRel.id);
      await runCrud(
        () =>
          ingestAndReconcileStoreReport(user, {
            dsp: fSelect2 || 'Spotify',
            periodMonth: fText1.trim() || '2026-12',
            territory: fText2.trim() || 'Angola / Portugal',
            releaseId: targetRel.id,
            releaseTitle: targetRel.title,
            streamsCount: Math.max(0, Math.round(fNum1)),
            grossAmountUsd: Math.max(0, Number(fNum2)),
            commissionPct,
            splits,
          }),
        `Relatório DSP (${fSelect2}) registado e reconciliado no ledger.`
      );
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      if (activeEntity === 'releases') {
        await deleteReleaseCascade(user, id, {
          trackIds: data.tracks
            .filter((t) => t.releaseId === id)
            .map((t) => t.id),
          contributorIds: data.contributors
            .filter((c) => c.releaseId === id)
            .map((c) => c.id),
          splitIds: data.splits
            .filter((s) => s.releaseId === id)
            .map((s) => s.id),
          deliveryIds: data.deliveries
            .filter((d) => d.releaseId === id)
            .map((d) => d.id),
        });
      } else if (activeEntity === 'splits') {
        await deleteRoyaltySplit(id);
      } else {
        const colMap: Record<
          Exclude<EntityKey, 'releases' | 'splits'>,
          | 'tracks'
          | 'artists'
          | 'labels'
          | 'artist_members'
          | 'contributors'
          | 'distribution_deliveries'
          | 'store_reports'
        > = {
          tracks: 'tracks',
          artists: 'artists',
          labels: 'labels',
          members: 'artist_members',
          contributors: 'contributors',
          deliveries: 'distribution_deliveries',
          reports: 'store_reports',
        };
        await deleteEntityDocument(colMap[activeEntity], id);
      }
      setConfirmDeleteId(null);
      await onRefresh();
      setFeedback('Registo excluído com sucesso.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao excluir registo.'
      );
    } finally {
      setBusy(false);
    }
  };

  const q = search.trim().toLowerCase();

  const filteredReleases = useMemo(
    () =>
      data.releases.filter(
        (r) =>
          !q ||
          r.title.toLowerCase().includes(q) ||
          r.artistName.toLowerCase().includes(q) ||
          r.upc.toLowerCase().includes(q) ||
          r.genre.toLowerCase().includes(q)
      ),
    [data.releases, q]
  );

  const filteredTracks = useMemo(
    () =>
      data.tracks.filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.isrc.toLowerCase().includes(q) ||
          (releaseTitleById.get(t.releaseId) || '').toLowerCase().includes(q)
      ),
    [data.tracks, q, releaseTitleById]
  );

  const filteredArtists = useMemo(
    () =>
      data.artists.filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          a.primaryGenre.toLowerCase().includes(q) ||
          a.country.toLowerCase().includes(q)
      ),
    [data.artists, q]
  );

  const filteredLabels = useMemo(
    () =>
      data.labels.filter(
        (l) =>
          !q ||
          l.name.toLowerCase().includes(q) ||
          l.taxCountry.toLowerCase().includes(q)
      ),
    [data.labels, q]
  );

  const filteredMembers = useMemo(
    () =>
      data.members.filter(
        (m) =>
          !q ||
          m.memberName.toLowerCase().includes(q) ||
          m.memberEmail.toLowerCase().includes(q) ||
          m.artistName.toLowerCase().includes(q)
      ),
    [data.members, q]
  );

  const filteredContributors = useMemo(
    () =>
      data.contributors.filter(
        (c) =>
          !q ||
          c.fullName.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q) ||
          (releaseTitleById.get(c.releaseId) || '').toLowerCase().includes(q)
      ),
    [data.contributors, q, releaseTitleById]
  );

  const filteredSplits = useMemo(
    () =>
      data.splits.filter(
        (s) =>
          !q ||
          s.collaboratorName.toLowerCase().includes(q) ||
          s.releaseTitle.toLowerCase().includes(q) ||
          s.role.toLowerCase().includes(q)
      ),
    [data.splits, q]
  );

  const filteredDeliveries = useMemo(
    () =>
      data.deliveries.filter(
        (d) =>
          !q ||
          d.releaseTitle.toLowerCase().includes(q) ||
          d.dsp.toLowerCase().includes(q) ||
          d.externalRef.toLowerCase().includes(q)
      ),
    [data.deliveries, q]
  );

  const filteredReports = useMemo(
    () =>
      data.storeReports.filter(
        (r) =>
          !q ||
          r.releaseTitle.toLowerCase().includes(q) ||
          r.dsp.toLowerCase().includes(q) ||
          r.territory.toLowerCase().includes(q) ||
          r.periodMonth.toLowerCase().includes(q)
      ),
    [data.storeReports, q]
  );

  const activeTabMeta =
    ENTITY_TABS.find((t) => t.key === activeEntity) || ENTITY_TABS[0];

  const renderDeleteControl = (id: string, label: string) =>
    confirmDeleteId === id ? (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConfirmDelete(id)}
          className="px-2 py-1 text-[11px] font-semibold bg-rose-500 text-zinc-950 rounded cursor-pointer"
        >
          Confirmar
        </button>
        <button
          type="button"
          onClick={() => setConfirmDeleteId(null)}
          className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
          aria-label="Cancelar exclusão"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    ) : (
      <button
        type="button"
        disabled={busy}
        onClick={() => setConfirmDeleteId(id)}
        aria-label={`Excluir ${label}`}
        title="Excluir"
        className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50 flex items-center gap-2.5">
            <Database className="w-5 h-5 text-cyan-400" />
            Gestor CRUD Centralizado
          </h2>
          <p className="text-xs text-zinc-400 mt-1 max-w-2xl">
            Cria, pesquisa, edita e remove qualquer registo da plataforma num só
            centro de comando sincronizado em tempo real com a base de dados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg hover:border-cyan-500/40 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sincronizar ({formatNumber(totalRecords)})
          </button>
          <button
            type="button"
            onClick={() => openCreate(activeEntity)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo em {activeTabMeta.label}
          </button>
        </div>
      </div>

      {/* Entity Switcher Matrix */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
        {ENTITY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeEntity === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveEntity(tab.key);
                setConfirmDeleteId(null);
                closeDrawer();
              }}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                active
                  ? 'bg-cyan-500/12 border-cyan-400/50 text-cyan-200 shadow-[0_0_20px_-8px_rgba(34,211,238,0.5)]'
                  : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-cyan-400' : 'text-zinc-500'
                  }`}
                />
                <span
                  className={`text-xs font-mono font-bold tabular-nums ${
                    active ? 'text-cyan-300' : 'text-zinc-300'
                  }`}
                >
                  {counts[tab.key]}
                </span>
              </div>
              <p className="text-[11px] font-semibold mt-2 truncate">
                {tab.label}
              </p>
            </button>
          );
        })}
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
            className="text-emerald-400 hover:text-emerald-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-lg bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-400 hover:text-rose-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Slide-in Create / Edit Form Panel */}
      {drawerMode !== 'closed' && (
        <form
          onSubmit={handleSubmitForm}
          className="p-5 rounded-xl emk-glass space-y-4"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h3 className="text-sm font-bold text-cyan-200">
              {drawerMode === 'create'
                ? `Criar Novo Registo — ${activeTabMeta.label}`
                : `Editar Registo — ${activeTabMeta.label}`}
            </h3>
            <button
              type="button"
              onClick={closeDrawer}
              className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {activeEntity === 'releases' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Título do Lançamento
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  placeholder="Ex: Luanda Futura"
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
                />
              </div>
              {drawerMode === 'create' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Artista</label>
                  <select
                    value={fSelect1}
                    onChange={(e) => setFSelect1(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.artists.length === 0 && (
                      <option value="">Criar automaticamente</option>
                    )}
                    {data.artists.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {drawerMode === 'create' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Formato</label>
                  <select
                    value={fSelect2}
                    onChange={(e) => setFSelect2(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    <option value="single">Single</option>
                    <option value="ep">EP</option>
                    <option value="album">Álbum</option>
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Género</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={fText5 || MUSIC_GENRES[0]}
                  onChange={(e) => setFText5(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Idioma</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={fText2}
                  onChange={(e) => setFText2(e.target.value)}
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
                  value={fText3}
                  onChange={(e) => setFText3(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Editora</label>
                <input
                  type="text"
                  maxLength={120}
                  value={fText4}
                  onChange={(e) => setFText4(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
            </div>
          )}

          {activeEntity === 'tracks' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {drawerMode === 'create' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">
                    Lançamento
                  </label>
                  <select
                    value={fSelect1}
                    onChange={(e) => setFSelect1(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Título da Faixa
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Formato Áudio
                </label>
                <select
                  value={fSelect2}
                  onChange={(e) => setFSelect2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  <option value="MP3">MP3</option>
                  <option value="WAV">WAV</option>
                  <option value="FLAC">FLAC</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Duração (seg)
                </label>
                <input
                  type="number"
                  min={10}
                  max={7200}
                  value={fNum1}
                  onChange={(e) => setFNum1(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Ficheiro Áudio
                </label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={fText2}
                  onChange={(e) => setFText2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fBool1}
                    onChange={(e) => setFBool1(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Conteúdo explícito
                </label>
              </div>
            </div>
          )}

          {activeEntity === 'artists' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Nome Artístico
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Género Principal
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={fText2}
                  onChange={(e) => setFText2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">País</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={fText3}
                  onChange={(e) => setFText3(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              {drawerMode === 'edit' && (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Estado</label>
                    <select
                      value={fSelect2}
                      onChange={(e) => setFSelect2(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    >
                      <option value="active">Ativo</option>
                      <option value="archived">Arquivado</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">
                      Spotify Artist URI
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={fText4}
                      onChange={(e) => setFText4(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {activeEntity === 'labels' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Nome da Editora
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">País Fiscal</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={fText2}
                  onChange={(e) => setFText2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  NIF / Registo
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={fText3}
                  onChange={(e) => setFText3(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              {drawerMode === 'edit' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Estado</label>
                  <select
                    value={fSelect1}
                    onChange={(e) => setFSelect1(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    <option value="active">Ativa</option>
                    <option value="archived">Arquivada</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {activeEntity === 'members' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {drawerMode === 'create' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Artista</label>
                  <select
                    value={fSelect1}
                    onChange={(e) => setFSelect1(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.artists.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Nome</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              {drawerMode === 'create' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Email</label>
                  <input
                    type="email"
                    required
                    maxLength={200}
                    value={fText2}
                    onChange={(e) => setFText2(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Função</label>
                <select
                  value={fSelect2}
                  onChange={(e) => setFSelect2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  <option value="manager">Manager</option>
                  <option value="producer">Produtor</option>
                  <option value="accountant">Contabilista</option>
                  <option value="viewer">Consulta</option>
                </select>
              </div>
              {drawerMode === 'edit' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Estado</label>
                  <select
                    value={fText3}
                    onChange={(e) => setFText3(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    <option value="invited">Convidado</option>
                    <option value="active">Ativo</option>
                    <option value="revoked">Revogado</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {activeEntity === 'contributors' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {drawerMode === 'create' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">
                    Lançamento
                  </label>
                  <select
                    value={fSelect1}
                    onChange={(e) => setFSelect1(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Papel</label>
                <select
                  value={fSelect2}
                  onChange={(e) => setFSelect2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  <option value="composer">Compositor</option>
                  <option value="producer">Produtor</option>
                  <option value="performer">Intérprete</option>
                  <option value="lyricist">Letrista</option>
                  <option value="mixing">Mistura</option>
                  <option value="mastering">Masterização</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  IPI (Opcional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={fText2}
                  onChange={(e) => setFText2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
            </div>
          )}

          {activeEntity === 'splits' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {drawerMode === 'create' && (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">
                      Lançamento
                    </label>
                    <select
                      value={fSelect1}
                      onChange={(e) => setFSelect1(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    >
                      {data.releases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">
                      Colaborador
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={fText1}
                      onChange={(e) => setFText1(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Email</label>
                    <input
                      type="email"
                      required
                      maxLength={200}
                      value={fText2}
                      onChange={(e) => setFText2(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    />
                  </div>
                </>
              )}
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Função</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={fText3}
                  onChange={(e) => setFText3(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Quota (%)</label>
                <input
                  type="number"
                  required
                  min={0.5}
                  max={100}
                  step={0.5}
                  value={fNum1}
                  onChange={(e) => setFNum1(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              {drawerMode === 'edit' && (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Estado</label>
                  <select
                    value={fSelect2}
                    onChange={(e) => setFSelect2(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    <option value="proposed">Proposto</option>
                    <option value="accepted">Aceite</option>
                    <option value="locked">Bloqueado</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {activeEntity === 'deliveries' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {drawerMode === 'create' ? (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">
                      Lançamento
                    </label>
                    <select
                      value={fSelect1}
                      onChange={(e) => setFSelect1(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    >
                      {data.releases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">
                      Plataforma DSP
                    </label>
                    <select
                      value={fSelect2}
                      onChange={(e) => setFSelect2(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    >
                      {GLOBAL_DSPS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">
                      Territórios
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={fText1}
                      onChange={(e) => setFText1(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">
                    Novo Estado ({fText1})
                  </label>
                  <select
                    value={fSelect2}
                    onChange={(e) => setFSelect2(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    <option value="delivered_sandbox">Entregue</option>
                    <option value="update_sent">Atualização Enviada</option>
                    <option value="takedown_sent">Retirada (Takedown)</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {activeEntity === 'reports' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Lançamento</label>
                <select
                  value={fSelect1}
                  onChange={(e) => setFSelect1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  {data.releases.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Loja DSP</label>
                <select
                  value={fSelect2}
                  onChange={(e) => setFSelect2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  {GLOBAL_DSPS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Mês (AAAA-MM)
                </label>
                <input
                  type="text"
                  required
                  pattern="[0-9]{4}-[0-9]{2}"
                  value={fText1}
                  onChange={(e) => setFText1(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Países / Território
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={fText2}
                  onChange={(e) => setFText2(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Streams</label>
                <input
                  type="number"
                  min={0}
                  value={fNum1}
                  onChange={(e) => setFNum1(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">
                  Receita Bruta (USD)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={fNum2}
                  onChange={(e) => setFNum2(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold emk-cta-primary rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {busy
                ? 'A guardar...'
                : drawerMode === 'create'
                  ? 'Guardar Registo'
                  : 'Atualizar Registo'}
            </button>
            <button
              type="button"
              onClick={closeDrawer}
              className="px-3.5 py-2 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {/* Search & Data Table */}
      <div className="rounded-xl emk-glass overflow-hidden">
        <div className="p-4 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Pesquisar em ${activeTabMeta.label}...`}
              className="w-full pl-9 pr-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <span>
              Tabela:{' '}
              <strong className="text-zinc-100">{activeTabMeta.label}</strong>
            </span>
            {onNavigate && activeEntity === 'releases' && (
              <button
                type="button"
                onClick={() => onNavigate('released')}
                className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
              >
                Abrir Player
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          {activeEntity === 'releases' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Lançamento</th>
                  <th className="py-3 px-4 font-medium">Artista</th>
                  <th className="py-3 px-4 font-medium">UPC · Data</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredReleases.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhum lançamento encontrado. Clica em &quot;Novo em
                      Lançamentos&quot; para criar.
                    </td>
                  </tr>
                ) : (
                  filteredReleases.map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {r.title}{' '}
                        <span className="text-[11px] font-normal text-zinc-500">
                          · {r.releaseType.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {r.artistName}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-zinc-400">
                        {r.upc} · {r.releaseDate}
                      </td>
                      <td
                        className={`py-3 px-4 font-medium ${
                          RELEASE_STATUS_META[r.status]?.tone || 'text-zinc-300'
                        }`}
                      >
                        {RELEASE_STATUS_META[r.status]?.label || r.status}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditRelease(r)}
                            aria-label={`Editar ${r.title}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(r.id, r.title)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'tracks' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Faixa</th>
                  <th className="py-3 px-4 font-medium">Lançamento</th>
                  <th className="py-3 px-4 font-medium">ISRC</th>
                  <th className="py-3 px-4 font-medium">Formato · Duração</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredTracks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhuma faixa encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredTracks.map((t) => (
                    <tr
                      key={t.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {String(t.trackNumber).padStart(2, '0')}. {t.title}
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {releaseTitleById.get(t.releaseId) || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-400">
                        {t.isrc}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-cyan-300">
                        {t.audioFormat} · {formatDuration(t.durationSec)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditTrack(t)}
                            aria-label={`Editar ${t.title}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(t.id, t.title)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'artists' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Artista</th>
                  <th className="py-3 px-4 font-medium">Género</th>
                  <th className="py-3 px-4 font-medium">País</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredArtists.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhum artista encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredArtists.map((a) => (
                    <tr
                      key={a.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {a.name}
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {a.primaryGenre}
                      </td>
                      <td className="py-3 px-4 text-zinc-400">{a.country}</td>
                      <td
                        className={`py-3 px-4 font-medium ${
                          a.status === 'active'
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                      >
                        {a.status === 'active' ? 'Ativo' : 'Arquivado'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditArtist(a)}
                            aria-label={`Editar ${a.name}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(a.id, a.name)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'labels' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Editora</th>
                  <th className="py-3 px-4 font-medium">País Fiscal</th>
                  <th className="py-3 px-4 font-medium">NIF / Registo</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredLabels.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhuma editora encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredLabels.map((l) => (
                    <tr
                      key={l.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {l.name}
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {l.taxCountry}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-400">
                        {l.registrationCode || '—'}
                      </td>
                      <td
                        className={`py-3 px-4 font-medium ${
                          l.status === 'active'
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                      >
                        {l.status === 'active' ? 'Ativa' : 'Arquivada'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditLabel(l)}
                            aria-label={`Editar ${l.name}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(l.id, l.name)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'members' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Colaborador</th>
                  <th className="py-3 px-4 font-medium">Artista</th>
                  <th className="py-3 px-4 font-medium">Função</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhum membro de equipa encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => (
                    <tr
                      key={m.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-100">
                          {m.memberName}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {m.memberEmail}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {m.artistName}
                      </td>
                      <td className="py-3 px-4 text-cyan-300">{m.role}</td>
                      <td className="py-3 px-4 text-zinc-300">{m.status}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditMember(m)}
                            aria-label={`Editar ${m.memberName}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(m.id, m.memberName)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'contributors' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Nome Completo</th>
                  <th className="py-3 px-4 font-medium">Lançamento</th>
                  <th className="py-3 px-4 font-medium">Papel</th>
                  <th className="py-3 px-4 font-medium">IPI</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredContributors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhum crédito encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredContributors.map((c) => (
                    <tr
                      key={c.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {c.fullName}
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {releaseTitleById.get(c.releaseId) || '—'}
                      </td>
                      <td className="py-3 px-4 text-cyan-300">{c.role}</td>
                      <td className="py-3 px-4 font-mono text-zinc-400">
                        {c.ipiNumber || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditContributor(c)}
                            aria-label={`Editar ${c.fullName}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(c.id, c.fullName)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'splits' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Colaborador</th>
                  <th className="py-3 px-4 font-medium">Lançamento</th>
                  <th className="py-3 px-4 font-medium">Função · Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Quota</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredSplits.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhuma divisão contratual encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredSplits.map((s) => (
                    <tr
                      key={s.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-100">
                          {s.collaboratorName}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {s.collaboratorEmail}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-zinc-300">
                        {s.releaseTitle}
                      </td>
                      <td className="py-3 px-4 text-zinc-400">
                        {s.role} · {s.status}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-amber-400 tabular-nums">
                        {s.percentage}%
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {(s.status !== 'locked' || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => openEditSplit(s)}
                              aria-label={`Editar divisão de ${s.collaboratorName}`}
                              className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {renderDeleteControl(s.id, s.collaboratorName)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'deliveries' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Lançamento</th>
                  <th className="py-3 px-4 font-medium">Loja DSP</th>
                  <th className="py-3 px-4 font-medium">Referência</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredDeliveries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhuma entrega DSP encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredDeliveries.map((d) => (
                    <tr
                      key={d.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {d.releaseTitle}
                      </td>
                      <td className="py-3 px-4 text-cyan-300 font-medium">
                        {d.dsp}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-400">
                        {d.externalRef}
                      </td>
                      <td className="py-3 px-4 text-emerald-400">{d.status}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditDelivery(d)}
                            aria-label={`Editar entrega ${d.dsp}`}
                            className="p-1.5 text-zinc-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {renderDeleteControl(d.id, `${d.dsp} ${d.releaseTitle}`)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeEntity === 'reports' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/50">
                  <th className="py-3 px-4 font-medium">Lançamento</th>
                  <th className="py-3 px-4 font-medium">Loja · Mês</th>
                  <th className="py-3 px-4 font-medium">Território</th>
                  <th className="py-3 px-4 font-medium text-right">
                    Streams · Bruto
                  </th>
                  <th className="py-3 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredReports.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-zinc-500"
                    >
                      Nenhum relatório DSP encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((rep) => (
                    <tr
                      key={rep.id}
                      className="hover:bg-cyan-500/[0.03] transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-zinc-100">
                        {rep.releaseTitle}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-300">
                        {rep.dsp} · {rep.periodMonth}
                      </td>
                      <td className="py-3 px-4 text-zinc-400">
                        {rep.territory}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-400">
                        {formatNumber(rep.streamsCount)} ·{' '}
                        {formatUsd(rep.grossAmountUsd)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {renderDeleteControl(
                          rep.id,
                          `${rep.dsp} ${rep.periodMonth}`
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
