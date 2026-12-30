'use client';

import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Globe,
  Send,
  RefreshCw,
  Ban,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Trash2,
  Search,
  RotateCcw,
  X,
  FileJson,
  Code2,
  Download,
  ShieldCheck,
} from 'lucide-react';
import type { DeliveryStatus, DspName, ReleaseDoc } from '@/lib/emk-types';
import { GLOBAL_DSPS, MUSIC_GENRES } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  deleteEntityDocument,
  dispatchSandboxDelivery,
  updateDeliveryStatus,
} from '@/lib/emk-store';
import {
  buildDdexManifest,
  downloadDdexManifestJson,
} from '@/lib/industry-exports';

interface DistributionModuleProps {
  user: User;
  isAdmin?: boolean;
  data: WorkspaceSnapshot;
  onNavigate?: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

interface DistributionCheckItem {
  id: string;
  label: string;
  ok: boolean;
  missingReason: string;
  fixStep: string;
  actionTab?: string;
  actionLabel?: string;
}

const DELIVERY_STATUS_META: Record<string, { label: string; tone: string }> = {
  queued: { label: 'Em Fila', tone: 'text-zinc-400' },
  validating: { label: 'A Validar', tone: 'text-amber-400' },
  delivered_sandbox: { label: 'Entregue (Sandbox)', tone: 'text-emerald-400' },
  update_sent: { label: 'Atualização Enviada', tone: 'text-sky-400' },
  takedown_sent: { label: 'Retirada Emitida', tone: 'text-rose-400' },
};

export function DistributionModule({
  user,
  isAdmin = false,
  data,
  onNavigate,
  onRefresh,
}: DistributionModuleProps) {
  const [releaseId, setReleaseId] = useState(data.releases[0]?.id || '');
  const [selectedDsps, setSelectedDsps] = useState<DspName[]>([
    'Spotify',
    'Apple Music',
    'YouTube Music',
    'Boomplay',
    'Audiomack',
  ]);
  const [territoryScope, setTerritoryScope] = useState('Mundial (190+ países)');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showMissingDiagnostics, setShowMissingDiagnostics] = useState(false);
  const [showDdexPreview, setShowDdexPreview] = useState(false);

  // Advanced delivery queue filters
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DeliveryStatus>('all');
  const [dspFilter, setDspFilter] = useState<'all' | DspName>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const releasesById = useMemo(() => {
    const map = new Map<string, ReleaseDoc>();
    for (const rel of data.releases) {
      map.set(rel.id, rel);
    }
    return map;
  }, [data.releases]);

  const deliveryGenres = useMemo(() => {
    const set = new Set<string>(MUSIC_GENRES);
    for (const rel of data.releases) {
      if (rel.genre.trim()) set.add(rel.genre.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [data.releases]);

  const filteredDeliveries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.deliveries.filter((del) => {
      const linkedRelease = releasesById.get(del.releaseId);
      const genre = linkedRelease?.genre || '';
      const releaseDate =
        linkedRelease?.releaseDate ||
        (del.createdAt && typeof del.createdAt.toDate === 'function'
          ? del.createdAt.toDate().toISOString().slice(0, 10)
          : '');

      if (
        genreFilter !== 'all' &&
        genre.trim().toLowerCase() !== genreFilter.trim().toLowerCase()
      ) {
        return false;
      }

      if (statusFilter !== 'all' && del.status !== statusFilter) {
        return false;
      }

      if (dspFilter !== 'all' && del.dsp !== dspFilter) {
        return false;
      }

      if (dateFrom && (!releaseDate || releaseDate < dateFrom)) {
        return false;
      }
      if (dateTo && (!releaseDate || releaseDate > dateTo)) {
        return false;
      }

      if (q) {
        const haystacks = [
          del.releaseTitle,
          del.dsp,
          del.externalRef,
          linkedRelease?.artistName || '',
          genre,
        ];
        if (!haystacks.some((v) => v.toLowerCase().includes(q))) {
          return false;
        }
      }

      return true;
    });
  }, [
    data.deliveries,
    releasesById,
    searchQuery,
    genreFilter,
    statusFilter,
    dspFilter,
    dateFrom,
    dateTo,
  ]);

  const hasDeliveryFilters = Boolean(
    searchQuery.trim() ||
      genreFilter !== 'all' ||
      statusFilter !== 'all' ||
      dspFilter !== 'all' ||
      dateFrom ||
      dateTo
  );

  const resetDeliveryFilters = () => {
    setSearchQuery('');
    setGenreFilter('all');
    setStatusFilter('all');
    setDspFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const activeRelease = useMemo(
    () =>
      data.releases.find((r) => r.id === releaseId) || data.releases[0] || null,
    [data.releases, releaseId]
  );

  const releaseTracks = useMemo(
    () =>
      activeRelease
        ? data.tracks.filter((t) => t.releaseId === activeRelease.id)
        : [],
    [data.tracks, activeRelease]
  );

  const validationChecks = useMemo<DistributionCheckItem[]>(() => {
    if (!activeRelease) {
      return [
        {
          id: 'release',
          label: 'Lançamento criado no Estúdio',
          ok: false,
          missingReason: 'Ainda não existe nenhum lançamento musical selecionado ou registado na conta.',
          fixStep: 'Vai ao Estúdio de Artista e cria um Single, EP ou Álbum com pelo menos 1 faixa (WAV, FLAC ou MP3).',
          actionTab: 'studio',
          actionLabel: 'Criar no Estúdio',
        },
      ];
    }

    const validIsrcTracks = releaseTracks.every((t) => t.isrc.length >= 6);
    const supportedAudioTracks = releaseTracks.filter(
      (t) =>
        (t.audioFormat === 'WAV' ||
          t.audioFormat === 'FLAC' ||
          t.audioFormat === 'MP3') &&
        t.sampleRateHz >= 22050
    );
    const hasSupportedAudio = supportedAudioTracks.length > 0;
    const missingDate = !activeRelease.releaseDate?.trim();
    const missingCover = !activeRelease.coverTheme?.trim();

    return [
      {
        id: 'upc',
        label: 'UPC atribuído ao lançamento',
        ok: activeRelease.upc.length >= 6,
        missingReason: 'O código de barras digital (UPC) do lançamento está ausente ou incompleto.',
        fixStep: 'Abre este lançamento no Estúdio e guarda novamente os metadados para validar o UPC.',
        actionTab: 'studio',
        actionLabel: 'Abrir Estúdio',
      },
      {
        id: 'tracks',
        label: 'Pelo menos 1 faixa com ISRC válido',
        ok: releaseTracks.length > 0 && validIsrcTracks,
        missingReason:
          releaseTracks.length === 0
            ? `O lançamento "${activeRelease.title}" ainda não tem nenhuma faixa associada.`
            : 'Uma ou mais faixas deste lançamento não possuem código ISRC válido.',
        fixStep: 'Adiciona pelo menos 1 faixa de áudio (MP3, WAV ou FLAC) no Estúdio de Artista.',
        actionTab: 'studio',
        actionLabel: 'Adicionar Faixa',
      },
      {
        id: 'audio',
        label: 'Áudio pronto para envio (WAV, FLAC ou MP3 ≥ 22.05kHz)',
        ok: hasSupportedAudio,
        missingReason:
          releaseTracks.length === 0
            ? 'Nenhuma faixa de áudio foi carregada ainda.'
            : 'O ficheiro de áudio registado não está num formato suportado (WAV, FLAC ou MP3) ou tem taxa de amostragem inferior a 22.05kHz.',
        fixStep: 'No Estúdio, edita a faixa ou carrega um ficheiro de áudio em formato MP3, WAV ou FLAC.',
        actionTab: 'studio',
        actionLabel: 'Carregar Áudio',
      },
      {
        id: 'artwork_date',
        label: 'Arte de capa e data de lançamento definidas',
        ok: !missingDate && !missingCover,
        missingReason:
          missingDate && missingCover
            ? 'Faltam a data de lançamento prevista e a capa oficial da obra.'
            : missingDate
              ? 'A data de lançamento prevista não foi preenchida.'
              : 'A capa visual do lançamento não foi selecionada.',
        fixStep: 'Edita o lançamento no Estúdio para definir a data de lançamento e a arte de capa.',
        actionTab: 'studio',
        actionLabel: 'Definir no Estúdio',
      },
      {
        id: 'dsps',
        label: 'Pelo menos 1 loja digital (DSP) selecionada',
        ok: selectedDsps.length > 0,
        missingReason: 'Nenhuma plataforma digital (Spotify, Apple Music, TikTok, etc.) foi selecionada para receber o lançamento.',
        fixStep: 'Seleciona pelo menos uma loja na secção "2. Lojas Digitais Alvo (DSPs)" ao lado.',
      },
    ];
  }, [activeRelease, releaseTracks, selectedDsps.length]);

  const pendingChecks = useMemo(
    () => validationChecks.filter((c) => !c.ok),
    [validationChecks]
  );

  const blockingIssues = useMemo(() => {
    if (!activeRelease) return pendingChecks;
    if (isAdmin) {
      // Admin can bypass metadata holds, but still requires at least 1 selected DSP and 1 release
      return pendingChecks.filter((c) => c.id === 'dsps' || c.id === 'release');
    }
    return pendingChecks;
  }, [activeRelease, isAdmin, pendingChecks]);

  const allValid = pendingChecks.length === 0;

  const ddexManifest = activeRelease
    ? buildDdexManifest({
        release: activeRelease,
        tracks: releaseTracks,
        contributors: data.contributors.filter(
          (c) => c.releaseId === activeRelease.id
        ),
        splits: data.splits.filter((s) => s.releaseId === activeRelease.id),
        deliveries: data.deliveries.filter(
          (d) => d.releaseId === activeRelease.id
        ),
        targetDsps: selectedDsps,
        territoryScope,
      })
    : null;

  const handleDownloadManifest = () => {
    if (!activeRelease) return;
    downloadDdexManifestJson({
      release: activeRelease,
      tracks: releaseTracks,
      contributors: data.contributors.filter(
        (c) => c.releaseId === activeRelease.id
      ),
      splits: data.splits.filter((s) => s.releaseId === activeRelease.id),
      deliveries: data.deliveries.filter(
        (d) => d.releaseId === activeRelease.id
      ),
      targetDsps: selectedDsps,
      territoryScope,
    });
    setFeedback(
      `Manifesto técnico DDEX/LabelGrid exportado para ${activeRelease.title}.`
    );
  };

  const toggleDsp = (dsp: DspName) => {
    setSelectedDsps((prev) =>
      prev.includes(dsp) ? prev.filter((d) => d !== dsp) : [...prev, dsp]
    );
  };

  const formatRuntimeError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED')) {
      return 'Sem permissão no servidor para concluir o envio. Verifica se a tua sessão está autenticada e com o e-mail confirmado.';
    }
    if (raw.includes('network') || raw.includes('unavailable') || raw.includes('offline')) {
      return 'Falha de ligação ao servidor durante o envio. Verifica a tua ligação à internet e tenta novamente.';
    }
    return raw
      ? `Não foi possível concluir o envio: ${raw}`
      : 'Ocorreu um erro inesperado ao enviar o pacote de distribuição. Tenta novamente.';
  };

  const handleDispatch = async () => {
    setFeedback(null);
    setSubmitError(null);

    if (blockingIssues.length > 0 || !activeRelease) {
      setShowMissingDiagnostics(true);
      const count = Math.max(1, blockingIssues.length);
      setSubmitError(
        `O envio não foi concluído porque ${
          count === 1
            ? 'falta concluir 1 requisito obrigatório'
            : `faltam concluir ${count} requisitos obrigatórios`
        }. Consulta a lista detalhada abaixo para corrigir.`
      );
      return;
    }

    setShowMissingDiagnostics(false);
    setBusy(true);
    try {
      await dispatchSandboxDelivery(
        user,
        activeRelease,
        selectedDsps,
        territoryScope,
        isAdmin,
        releaseTracks
      );
      await onRefresh();
      setFeedback(
        isAdmin
          ? `Distribuição gratuita de Administrador ($0) enviada para ${selectedDsps.length} plataformas DSP e publicada em Músicas Lançadas.`
          : `Entrega Sandbox despachada para ${selectedDsps.length} plataformas DSP e publicada em Músicas Lançadas.`
      );
    } catch (err) {
      setSubmitError(formatRuntimeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">
            Motor de Distribuição
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Validação de metadados, despacho multi-DSP, atualizações e retirada formal (distribution_deliveries).
          </p>
        </div>
        {isAdmin ? (
          <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Passe Livre Admin: Distribuição Gratuita ($0 · Ilimitado)</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Agregador Comercial: Aguardando Acordo (Sandbox Ativo)</span>
          </div>
        )}
      </div>

      {/* Admin Free Distribution Banner OR Commercial Governance Notice */}
      {isAdmin ? (
        <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-200">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-emerald-300">Isenção Total de Administrador Ativa:</strong>{' '}
              Como administrador da EMK MUSIC PRO, podes distribuir todas as tuas músicas para todas as lojas parceiras sem pagar qualquer assinatura, taxa por lançamento ou comissão (0% comissão · 100% royalties · $0).
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-zinc-300">
          <p className="leading-relaxed">
            <strong className="text-zinc-100">Separação Tecnológica vs Comercial:</strong>{' '}
            As entregas abaixo simulam o protocolo de agregador autorizado (ex: LabelGrid API Sandbox) com custo $0. O envio comercial real às lojas só será ligado após aprovação financeira e contrato assinado pela EMK Business.
          </p>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('released')}
                className="px-2.5 py-1 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-md hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                Ouvir em Músicas Lançadas
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Fechar aviso"
              className="text-emerald-400/70 hover:text-emerald-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-950/35 border border-rose-800/70 text-xs text-rose-200 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-rose-100">
                  Envio não concluído — verifica o que falta completar
                </p>
                <p className="text-rose-200/90 leading-relaxed">{submitError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setShowMissingDiagnostics(false);
              }}
              aria-label="Fechar diagnóstico de erro"
              className="text-rose-300/70 hover:text-rose-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {showMissingDiagnostics && blockingIssues.length > 0 && (
            <div className="pt-2.5 border-t border-rose-900/60 space-y-2.5">
              {blockingIssues.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-rose-100">
                      • {item.label}:{' '}
                      <span className="font-normal text-rose-200">
                        {item.missingReason}
                      </span>
                    </p>
                    <p className="text-[11px] text-rose-300/80 pl-3">
                      Como resolver: {item.fixStep}
                    </p>
                  </div>
                  {item.actionTab && onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.actionTab!)}
                      className="px-3 py-1.5 text-[11px] font-semibold bg-rose-500/20 border border-rose-500/40 text-rose-100 rounded-lg hover:bg-rose-500/30 transition-colors whitespace-nowrap self-start sm:self-center cursor-pointer"
                    >
                      {item.actionLabel || 'Corrigir agora'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pre-Flight Validation & Sandbox Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
          <h3 className="text-sm font-semibold text-zinc-100">
            1. Seleção e Validação Pré-Envio
          </h3>

          {data.releases.length === 0 ? (
            <div className="space-y-3">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Ainda não existe nenhum lançamento criado. Cria primeiro um lançamento no Estúdio de Artista com faixa em MP3, WAV ou FLAC para validar e distribuir.
              </p>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('studio')}
                  className="px-3.5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  Criar Lançamento no Estúdio
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Lançamento</label>
                <select
                  value={activeRelease?.id || ''}
                  onChange={(e) => {
                    setReleaseId(e.target.value);
                    setSubmitError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  {data.releases.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} — {r.artistName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Abrangência Territorial</label>
                <select
                  value={territoryScope}
                  onChange={(e) => setTerritoryScope(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                >
                  <option value="Mundial (190+ países)">Mundial (190+ países)</option>
                  <option value="PALOP & Lusofonia">PALOP & Lusofonia</option>
                  <option value="África & Europa">África & Europa</option>
                </select>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Verificação Automática DDEX / Metadados
                  </p>
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      allValid ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {validationChecks.filter((c) => c.ok).length}/{validationChecks.length} OK
                  </span>
                </div>
                <div className="divide-y divide-zinc-800/70">
                  {validationChecks.map((chk) => (
                    <div key={chk.id} className="py-2 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={chk.ok ? 'text-zinc-300' : 'text-amber-200 font-medium'}
                        >
                          {chk.label}
                        </span>
                        {chk.ok ? (
                          <span className="text-emerald-400 flex items-center gap-1 font-medium shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            OK
                          </span>
                        ) : (
                          <span className="text-amber-400 flex items-center gap-1 font-medium shrink-0">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Pendente
                          </span>
                        )}
                      </div>
                      {!chk.ok && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                          <span>{chk.missingReason}</span>
                          {chk.actionTab && onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate(chk.actionTab!)}
                              className="text-amber-400 hover:text-amber-300 font-medium underline underline-offset-2 cursor-pointer"
                            >
                              {chk.actionLabel || 'Corrigir'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="lg:col-span-7 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-100">
                2. Lojas Digitais Alvo (DSPs)
              </h3>
              <button
                type="button"
                onClick={() =>
                  setSelectedDsps(
                    selectedDsps.length === GLOBAL_DSPS.length
                      ? ['Spotify', 'Apple Music']
                      : [...GLOBAL_DSPS]
                  )
                }
                className="text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                {selectedDsps.length === GLOBAL_DSPS.length
                  ? 'Reduzir seleção'
                  : `Selecionar todas (${GLOBAL_DSPS.length})`}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {GLOBAL_DSPS.map((dsp) => {
                const active = selectedDsps.includes(dsp);
                return (
                  <button
                    key={dsp}
                    type="button"
                    onClick={() => toggleDsp(dsp)}
                    className={`px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    {dsp}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-800 space-y-3">
            {blockingIssues.length > 0 && (
              <div className="p-3 rounded-lg bg-amber-950/25 border border-amber-800/50 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p>
                  <strong className="text-amber-300">
                    {blockingIssues.length === 1
                      ? '1 requisito pendente antes de enviar:'
                      : `${blockingIssues.length} requisitos pendentes antes de enviar:`}
                  </strong>{' '}
                  {blockingIssues.map((i) => i.label).join(' · ')}. Clica em enviar para ver o guia completo ou corrige acima.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-zinc-400">
                {selectedDsps.length} plataforma(s) selecionada(s) ·{' '}
                {isAdmin ? 'Isenção Admin ($0)' : 'Protocolo Sandbox'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!activeRelease}
                  onClick={() => setShowDdexPreview((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5 text-amber-400" />
                  {showDdexPreview ? 'Ocultar DDEX' : 'Inspecionar DDEX'}
                </button>
                <button
                  type="button"
                  disabled={!activeRelease}
                  onClick={handleDownloadManifest}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:bg-zinc-800 transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 text-amber-400" />
                  Manifesto JSON
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDispatch}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer ${
                    blockingIssues.length > 0
                      ? 'bg-amber-500/80 text-zinc-950 hover:bg-amber-400'
                      : 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  {busy
                    ? 'A enviar pacote...'
                    : isAdmin
                      ? 'Distribuir Gratuitamente (Admin · $0)'
                      : 'Enviar para Distribuição (Sandbox)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* DDEX / LabelGrid Technical Manifest Inspector */}
      {showDdexPreview && activeRelease && ddexManifest && (
        <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2">
              <FileJson className="w-4 h-4 text-amber-400" />
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Manifesto Técnico DDEX ERN 4.3 / LabelGrid — {activeRelease.title}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  UPC <span className="font-mono text-zinc-200">{activeRelease.upc}</span> ·{' '}
                  {ddexManifest.readiness.readyForAggregator ? (
                    <span className="text-emerald-400 font-medium">
                      Pronto para ingestão de agregador
                    </span>
                  ) : (
                    <span className="text-amber-400 font-medium">
                      {ddexManifest.readiness.issues.length} ponto(s) técnico(s) pendente(s)
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadManifest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Descarregar JSON
              </button>
              <button
                type="button"
                onClick={() => setShowDdexPreview(false)}
                aria-label="Fechar pré-visualização DDEX"
                className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!ddexManifest.readiness.readyForAggregator && (
            <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 space-y-1">
              {ddexManifest.readiness.issues.map((issue) => (
                <div key={issue} className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{issue}</span>
                </div>
              ))}
            </div>
          )}

          <pre className="p-4 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] leading-relaxed text-zinc-300 font-mono overflow-auto max-h-80">
            {JSON.stringify(ddexManifest, null, 2)}
          </pre>
        </div>
      )}

      {/* Delivery Queue Table */}
      <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100 tabular-nums">
              Fila de Entregas & Retiradas ({filteredDeliveries.length}
              {hasDeliveryFilters ? ` / ${data.deliveries.length}` : ''})
            </h3>
          </div>
          {hasDeliveryFilters && (
            <button
              type="button"
              onClick={resetDeliveryFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-700 rounded-lg hover:border-amber-500/60 hover:text-amber-300 transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          )}
        </div>

        {/* Advanced Delivery Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2 border-t border-zinc-800/80">
          <div className="lg:col-span-3 relative">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar lançamento, ref..."
              aria-label="Pesquisar na fila de distribuição"
              className="w-full pl-8 pr-7 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar pesquisa"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={genreFilter}
            onChange={(e) => setGenreFilter(e.target.value)}
            aria-label="Filtrar entregas por género"
            className="lg:col-span-2 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
          >
            <option value="all">Todos os géneros</option>
            {deliveryGenres.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | DeliveryStatus)
            }
            aria-label="Filtrar entregas por estado"
            className="lg:col-span-2 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
          >
            <option value="all">Todos os estados</option>
            {Object.entries(DELIVERY_STATUS_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>

          <select
            value={dspFilter}
            onChange={(e) => setDspFilter(e.target.value as 'all' | DspName)}
            aria-label="Filtrar entregas por loja DSP"
            className="lg:col-span-1 px-2 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
          >
            <option value="all">DSP</option>
            {GLOBAL_DSPS.map((dsp) => (
              <option key={dsp} value={dsp}>
                {dsp}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Data inicial de distribuição"
            title="Data inicial"
            className="lg:col-span-2 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Data final de distribuição"
            title="Data final"
            className="lg:col-span-2 px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono tabular-nums focus:outline-none focus:border-amber-500/70"
          />
        </div>

        {data.deliveries.length === 0 ? (
          <p className="text-xs text-zinc-500 py-8 text-center">
            Nenhuma entrega DSP registada até ao momento.
          </p>
        ) : filteredDeliveries.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-xs text-zinc-400">
              Nenhuma entrega corresponde aos filtros aplicados.
            </p>
            <button
              type="button"
              onClick={resetDeliveryFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2.5 pr-4 font-medium">Lançamento</th>
                  <th className="py-2.5 pr-4 font-medium">Género</th>
                  <th className="py-2.5 pr-4 font-medium">Data</th>
                  <th className="py-2.5 pr-4 font-medium">Loja DSP</th>
                  <th className="py-2.5 pr-4 font-medium">Referência Externa</th>
                  <th className="py-2.5 pr-4 font-medium">Estado</th>
                  <th className="py-2.5 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredDeliveries.map((del) => {
                  const meta =
                    DELIVERY_STATUS_META[del.status] || DELIVERY_STATUS_META.queued;
                  const linked = releasesById.get(del.releaseId);
                  return (
                    <tr key={del.id} className="hover:bg-zinc-800/30">
                      <td className="py-3 pr-4 font-medium text-zinc-100">
                        {del.releaseTitle}
                      </td>
                      <td className="py-3 pr-4 text-zinc-400">
                        {linked?.genre || '—'}
                      </td>
                      <td className="py-3 pr-4 font-mono text-zinc-400 tabular-nums">
                        {linked?.releaseDate || '—'}
                      </td>
                      <td className="py-3 pr-4 text-zinc-300">{del.dsp}</td>
                      <td className="py-3 pr-4 font-mono text-zinc-400">
                        {del.externalRef}
                      </td>
                      <td className={`py-3 pr-4 font-medium ${meta.tone}`}>
                        {meta.label}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setSubmitError(null);
                              try {
                                await updateDeliveryStatus(user, del, 'update_sent');
                                await onRefresh();
                              } catch (err) {
                                setSubmitError(formatRuntimeError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-200 bg-zinc-800 rounded hover:bg-zinc-700 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Atualizar
                          </button>
                          <button
                            type="button"
                            disabled={busy || del.status === 'takedown_sent'}
                            onClick={async () => {
                              setBusy(true);
                              setSubmitError(null);
                              try {
                                await updateDeliveryStatus(user, del, 'takedown_sent');
                                await onRefresh();
                              } catch (err) {
                                setSubmitError(formatRuntimeError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-rose-300 bg-rose-950/60 border border-rose-900/60 rounded hover:bg-rose-900/60 disabled:opacity-40 cursor-pointer"
                          >
                            <Ban className="w-3 h-3" />
                            Retirar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Excluir entrega ${del.dsp}`}
                            title="Excluir entrega"
                            onClick={async () => {
                              setBusy(true);
                              setSubmitError(null);
                              try {
                                await deleteEntityDocument('distribution_deliveries', del.id);
                                await onRefresh();
                                setFeedback(`Entrega ${del.dsp} excluída.`);
                              } catch (err) {
                                setSubmitError(formatRuntimeError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="p-1 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
