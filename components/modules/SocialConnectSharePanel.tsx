'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Share2,
  Link2,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  Send,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Instagram,
  Facebook,
  Save,
  Settings,
} from 'lucide-react';
import type { ReleaseDoc } from '@/lib/emk-types';

interface PublicMetaInstagram {
  id: string;
  username: string;
  name?: string;
}

interface PublicMetaPage {
  id: string;
  name: string;
  instagramAccount?: PublicMetaInstagram;
}

interface PublicMetaStatus {
  configured: boolean;
  connected: boolean;
  appUrl: string;
  callbackUrl: string;
  userName?: string;
  connectedAt?: string;
  pages: PublicMetaPage[];
}

interface SavedSocialProfiles {
  instagramHandle: string;
  facebookPageUrl: string;
}

interface SocialConnectSharePanelProps {
  releases: ReleaseDoc[];
  artistDisplayName?: string;
}

const SOCIAL_PROFILES_KEY = 'emk_social_profiles_v1';

function loadSavedSocialProfiles(): SavedSocialProfiles {
  if (typeof window === 'undefined') {
    return { instagramHandle: '', facebookPageUrl: '' };
  }
  try {
    const raw = window.localStorage.getItem(SOCIAL_PROFILES_KEY);
    if (!raw) return { instagramHandle: '', facebookPageUrl: '' };
    const parsed = JSON.parse(raw) as Partial<SavedSocialProfiles>;
    return {
      instagramHandle:
        typeof parsed.instagramHandle === 'string' ? parsed.instagramHandle : '',
      facebookPageUrl:
        typeof parsed.facebookPageUrl === 'string' ? parsed.facebookPageUrl : '',
    };
  } catch {
    return { instagramHandle: '', facebookPageUrl: '' };
  }
}

function sanitizeInstagramHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '').slice(0, 30);
}

function sanitizeFacebookUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function buildReleaseSlug(release: ReleaseDoc): string {
  const base = `${release.artistName}-${release.title}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return base || release.id;
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export function SocialConnectSharePanel({
  releases,
  artistDisplayName,
}: SocialConnectSharePanelProps) {
  const [status, setStatus] = useState<PublicMetaStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [refreshingPages, setRefreshingPages] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [publishing, setPublishing] = useState<'facebook' | 'instagram' | 'both' | null>(null);

  const [selectedPageId, setSelectedPageId] = useState('');
  const [linkMode, setLinkMode] = useState<'app' | 'release'>('app');
  const [selectedReleaseId, setSelectedReleaseId] = useState(releases[0]?.id || '');
  const [includeUtm, setIncludeUtm] = useState(true);
  const [utmChannel, setUtmChannel] = useState<'instagram' | 'facebook'>('instagram');

  const [caption, setCaption] = useState(
    `Lança a tua música no Spotify, Apple Music, TikTok, Boomplay e 150+ territórios com a EMK MUSIC PRO. Transparência total nos royalties e independência para artistas.`
  );

  const [profiles, setProfiles] = useState<SavedSocialProfiles>(() =>
    loadSavedSocialProfiles()
  );
  const [profilesSaved, setProfilesSaved] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/status', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as PublicMetaStatus;
      setStatus(data);
      if (data.pages.length > 0) {
        setSelectedPageId((prev) =>
          data.pages.some((p) => p.id === prev) ? prev : data.pages[0].id
        );
      } else {
        setSelectedPageId('');
      }
    } catch {
      // Ignore transient status fetch error
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch('/api/auth/status', {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as PublicMetaStatus;
        if (cancelled) return;
        setStatus(data);
        if (data.pages.length > 0) {
          setSelectedPageId((prev) =>
            data.pages.some((p) => p.id === prev) ? prev : data.pages[0].id
          );
        } else {
          setSelectedPageId('');
        }
      } catch {
        // Ignore transient initial status fetch error
      } finally {
        if (!cancelled) setLoadingStatus(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setFeedback({
          type: 'success',
          text: 'Conta Meta (Facebook & Instagram) ligada com sucesso!',
        });
        void fetchStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setFeedback({
          type: 'error',
          text:
            typeof event.data.error === 'string'
              ? event.data.error
              : 'Não foi possível ligar a conta Meta.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchStatus, stopPolling]);

  const baseAppOrigin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return window.location.origin;
    }
    return status?.appUrl || '';
  }, [status?.appUrl]);

  const selectedRelease = useMemo(
    () => releases.find((r) => r.id === selectedReleaseId) || releases[0] || null,
    [releases, selectedReleaseId]
  );

  const buildTargetUrl = useCallback(
    (source: 'instagram' | 'facebook') => {
      const origin = baseAppOrigin || 'https://emk-music-pro.app';
      const url =
        linkMode === 'release' && selectedRelease
          ? new URL(`/release/${selectedRelease.id}`, origin)
          : new URL(origin);
      if (includeUtm) {
        url.searchParams.set('utm_source', source);
        url.searchParams.set('utm_medium', 'social');
        url.searchParams.set('utm_campaign', 'emk_music_pro_share');
      }
      return url.toString();
    },
    [baseAppOrigin, linkMode, selectedRelease, includeUtm]
  );

  const activeShareUrl = useMemo(
    () => buildTargetUrl(utmChannel),
    [buildTargetUrl, utmChannel]
  );
  const facebookShareUrl = useMemo(() => buildTargetUrl('facebook'), [buildTargetUrl]);
  const instagramShareUrl = useMemo(() => buildTargetUrl('instagram'), [buildTargetUrl]);

  const selectedPage = useMemo(
    () => status?.pages.find((p) => p.id === selectedPageId) || null,
    [status?.pages, selectedPageId]
  );

  const applyTemplate = (preset: 'app' | 'release' | 'bio') => {
    const igTag = sanitizeInstagramHandle(profiles.instagramHandle);
    const mention = igTag ? ` · @${igTag}` : '';

    if (preset === 'release' && selectedRelease) {
      setLinkMode('release');
      setCaption(
        `Novo lançamento disponível: "${selectedRelease.title}" de ${selectedRelease.artistName}! Ouve agora e acompanha a distribuição global na EMK MUSIC PRO${mention}.\n\n#EMKMusicPro #NovaMusica #MusicaAngolana #Afrobeats`
      );
      return;
    }
    if (preset === 'bio') {
      setLinkMode('app');
      setUtmChannel('instagram');
      setCaption(
        `Link na bio! Distribui as tuas músicas no Spotify, Apple Music, TikTok e Boomplay com a EMK MUSIC PRO${mention}. Toca no link abaixo para entrar no portal oficial.\n\n#EMKMusicPro #DistribuicaoMusical #ArtistasIndependentes`
      );
      return;
    }
    setLinkMode('app');
    setCaption(
      `Descobre a EMK MUSIC PRO${artistDisplayName ? ` com ${artistDisplayName}` : ''}: distribuição musical para 150+ territórios, gestão de royalties em tempo real e pagamentos simplificados${mention}.\n\n#EMKMusicPro #EMKBusiness #MusicaGlobal`
    );
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Não foi possível copiar automaticamente. Seleciona o link manualmente.',
      });
    }
  };

  const handleConnectMeta = async () => {
    setFeedback(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await resp.json()) as {
        url?: string;
        configured?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.url) {
        setConnecting(false);
        setShowSetupGuide(true);
        setFeedback({
          type: 'error',
          text:
            data.error ||
            'Configura META_APP_ID e META_APP_SECRET em Settings > Secrets para ligar via OAuth.',
        });
        return;
      }

      // Open Meta's OAuth dialog URL directly from user click
      const popup = window.open(data.url, 'oauth_popup', 'width=620,height=740');
      if (!popup) {
        setConnecting(false);
        setFeedback({
          type: 'error',
          text: 'O navegador bloqueou a janela popup. Permite popups para este site e tenta novamente.',
        });
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await fetchStatus();
      }, 500);
    } catch {
      setConnecting(false);
      setFeedback({
        type: 'error',
        text: 'Erro de rede ao iniciar ligação com o Meta.',
      });
    }
  };

  const handleRefreshPages = async () => {
    setRefreshingPages(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/meta/refresh-pages', {
        method: 'POST',
        credentials: 'include',
      });
      if (resp.ok) {
        const data = (await resp.json()) as PublicMetaStatus;
        setStatus(data);
        setFeedback({
          type: 'success',
          text: `Lista atualizada: ${data.pages.length} página(s) do Facebook encontrada(s).`,
        });
      }
    } finally {
      setRefreshingPages(false);
    }
  };

  const handleDisconnectMeta = async () => {
    setDisconnecting(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (resp.ok) {
        await fetchStatus();
        setFeedback({
          type: 'success',
          text: 'Conta Facebook & Instagram desligada desta sessão.',
        });
      }
    } finally {
      setDisconnecting(false);
    }
  };

  const handlePublishMeta = async (target: 'facebook' | 'instagram' | 'both') => {
    if (!selectedPage) {
      setFeedback({
        type: 'error',
        text: 'Seleciona primeiro uma Página do Facebook ligada.',
      });
      return;
    }
    setPublishing(target);
    setFeedback(null);
    try {
      const targetLink = target === 'instagram' ? instagramShareUrl : facebookShareUrl;
      const resp = await fetch('/api/meta/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target,
          pageId: selectedPage.id,
          message: caption,
          shareUrl: targetLink,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        results?: {
          facebook?: { ok: boolean; postId?: string; error?: string };
          instagram?: { ok: boolean; postId?: string; error?: string };
        };
      };

      if (!resp.ok && !data.results) {
        setFeedback({
          type: 'error',
          text: data.error || 'Falha ao publicar nas redes sociais.',
        });
        return;
      }

      const parts: string[] = [];
      let hadError = false;
      if (data.results?.facebook) {
        if (data.results.facebook.ok) {
          parts.push('Facebook: publicado com sucesso');
        } else {
          hadError = true;
          parts.push(`Facebook: ${data.results.facebook.error || 'erro'}`);
        }
      }
      if (data.results?.instagram) {
        if (data.results.instagram.ok) {
          parts.push('Instagram: publicado com sucesso');
        } else {
          hadError = true;
          parts.push(`Instagram: ${data.results.instagram.error || 'erro'}`);
        }
      }

      setFeedback({
        type: data.ok && !hadError ? 'success' : 'error',
        text: parts.join(' · ') || data.error || 'Publicação concluída.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Erro de ligação ao enviar publicação para o Meta.',
      });
    } finally {
      setPublishing(null);
    }
  };

  const handleSaveProfiles = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: SavedSocialProfiles = {
      instagramHandle: sanitizeInstagramHandle(profiles.instagramHandle),
      facebookPageUrl: sanitizeFacebookUrl(profiles.facebookPageUrl),
    };
    setProfiles(cleaned);
    try {
      window.localStorage.setItem(SOCIAL_PROFILES_KEY, JSON.stringify(cleaned));
      setProfilesSaved(true);
      setTimeout(() => setProfilesSaved(false), 2000);
    } catch {
      // Ignore storage quota errors
    }
  };

  const fbDialogHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    facebookShareUrl
  )}&quote=${encodeURIComponent(caption)}`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `${caption}\n\n${activeShareUrl}`
  )}`;

  const cleanIgHandle = sanitizeInstagramHandle(profiles.instagramHandle);
  const instagramProfileHref = cleanIgHandle
    ? `https://www.instagram.com/${encodeURIComponent(cleanIgHandle)}/`
    : 'https://www.instagram.com/';

  const safeFacebookProfileHref = sanitizeFacebookUrl(profiles.facebookPageUrl);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
              : 'bg-rose-950/40 border-rose-800/60 text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{feedback.text}</span>
        </div>
      )}

      {/* Top Grid: Official Meta Connection + Direct Publisher / Instant Share */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 cols: Official Meta OAuth Connection & Saved Profiles */}
        <div className="lg:col-span-5 space-y-5">
          {/* Meta OAuth Connection Card */}
          <div className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Ligação Oficial Meta (Facebook & Instagram)</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Liga a tua conta Meta para publicar o link da EMK MUSIC PRO diretamente na tua Página do Facebook e no Instagram Profissional.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupGuide((prev) => !prev)}
                aria-label="Mostrar instruções de configuração Meta"
                className="p-1.5 text-zinc-400 hover:text-amber-400 rounded-lg border border-zinc-800 hover:border-zinc-700 cursor-pointer shrink-0"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            {loadingStatus ? (
              <div className="h-20 rounded-lg bg-zinc-950/80 border border-zinc-800 animate-pulse" />
            ) : status?.connected ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg bg-emerald-950/30 border border-emerald-800/50 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Ligado como {status.userName || 'Conta Meta'}
                    </span>
                    <button
                      type="button"
                      onClick={handleRefreshPages}
                      disabled={refreshingPages}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-amber-400 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${refreshingPages ? 'animate-spin' : ''}`}
                      />
                      Atualizar
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
                    {status.pages.length} Página(s) Facebook ·{' '}
                    {status.pages.filter((p) => Boolean(p.instagramAccount)).length}{' '}
                    Instagram Profissional
                  </p>
                </div>

                {status.pages.length > 0 ? (
                  <div className="space-y-2">
                    <label className="text-xs text-zinc-400 block">
                      Página de Facebook & Instagram vinculado
                    </label>
                    <select
                      value={selectedPageId}
                      onChange={(e) => setSelectedPageId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                    >
                      {status.pages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.instagramAccount
                            ? ` (+ @${p.instagramAccount.username})`
                            : ' (sem Instagram Business vinculado)'}
                        </option>
                      ))}
                    </select>
                    {selectedPage && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400 pt-1">
                        <span className="inline-flex items-center gap-1.5 text-zinc-200">
                          <Facebook className="w-3.5 h-3.5 text-blue-400" />
                          {selectedPage.name}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Instagram className="w-3.5 h-3.5 text-pink-400" />
                          {selectedPage.instagramAccount
                            ? `@${selectedPage.instagramAccount.username}`
                            : 'Vincula o Instagram Profissional à Página no Meta Business'}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-amber-300/90 leading-relaxed">
                    Nenhuma Página do Facebook foi autorizada. Garante que selecionaste a tua Página e a conta Instagram Profissional ao aprovar o login do Facebook.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={handleConnectMeta}
                    disabled={connecting}
                    className="px-3 py-2 text-xs font-medium text-zinc-200 border border-zinc-700 rounded-lg hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                  >
                    Reautorizar Páginas
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectMeta}
                    disabled={disconnecting}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 border border-rose-900/60 rounded-lg hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Desligar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleConnectMeta}
                  disabled={connecting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Facebook className="w-4 h-4" />
                  <Instagram className="w-4 h-4" />
                  <span>
                    {connecting
                      ? 'A aguardar autorização Meta...'
                      : 'Ligar Facebook & Instagram (OAuth)'}
                  </span>
                </button>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  {status?.configured
                    ? 'Credenciais Meta detetadas. Clica acima para abrir a janela segura de autorização.'
                    : 'Podes usar já a Partilha Imediata à direita. Para publicação automática via API, adiciona META_APP_ID e META_APP_SECRET em Settings > Secrets.'}
                </p>
              </div>
            )}

            {(showSetupGuide || (status && !status.configured)) && (
              <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5 text-[11px] text-zinc-400">
                <p className="font-semibold text-zinc-200">
                  Configuração Meta for Developers (Publicação Automática)
                </p>
                <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                  <li>
                    Cria uma app em{' '}
                    <a
                      href="https://developers.facebook.com/apps/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-amber-400 hover:underline"
                    >
                      developers.facebook.com/apps
                    </a>{' '}
                    e adiciona <strong>Facebook Login</strong>.
                  </li>
                  <li>Regista este URI de redirecionamento OAuth válido:</li>
                </ol>
                <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-md px-2.5 py-1.5">
                  <code className="text-[11px] font-mono text-amber-300 truncate flex-1">
                    {status?.callbackUrl || `${baseAppOrigin}/auth/callback`}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'callback',
                        status?.callbackUrl || `${baseAppOrigin}/auth/callback`
                      )
                    }
                    className="text-zinc-300 hover:text-amber-400 shrink-0 cursor-pointer"
                    aria-label="Copiar URL de callback"
                  >
                    {copiedKey === 'callback' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <p>
                  Guarda <code className="text-zinc-200">META_APP_ID</code> e{' '}
                  <code className="text-zinc-200">META_APP_SECRET</code> em{' '}
                  <strong className="text-zinc-200">Settings &gt; Secrets</strong>.
                </p>
              </div>
            )}
          </div>

          {/* Saved Artist Social Handles Card */}
          <form
            onSubmit={handleSaveProfiles}
            className="p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Os Teus Perfis Oficiais
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Guarda o teu @Instagram e Página do Facebook para atalhos rápidos e menções nas legendas.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400 flex items-center gap-1.5">
                  <Instagram className="w-3.5 h-3.5 text-pink-400" />
                  Utilizador Instagram
                </label>
                <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-lg px-3">
                  <span className="text-xs text-zinc-500 mr-1">@</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={profiles.instagramHandle}
                    onChange={(e) =>
                      setProfiles((prev) => ({
                        ...prev,
                        instagramHandle: e.target.value,
                      }))
                    }
                    placeholder="emkmusicpro"
                    className="w-full py-2 text-xs bg-transparent text-zinc-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-400 flex items-center gap-1.5">
                  <Facebook className="w-3.5 h-3.5 text-blue-400" />
                  Link da Página do Facebook
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={profiles.facebookPageUrl}
                  onChange={(e) =>
                    setProfiles((prev) => ({
                      ...prev,
                      facebookPageUrl: e.target.value,
                    }))
                  }
                  placeholder="https://facebook.com/emkmusicpro"
                  className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-amber-500/70"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
              <div className="flex items-center gap-3 text-xs">
                <a
                  href={instagramProfileHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-300 hover:text-pink-400"
                >
                  Instagram
                  <ExternalLink className="w-3 h-3" />
                </a>
                {safeFacebookProfileHref && (
                  <a
                    href={safeFacebookProfileHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-zinc-300 hover:text-blue-400"
                  >
                    Facebook
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 cursor-pointer"
              >
                {profilesSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Guardado
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5 text-amber-400" />
                    Guardar Perfis
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right 7 cols: Link Builder, Direct Publisher & 1-Click Share Kit */}
        <div className="lg:col-span-7 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Espalhar Link do App no Instagram & Facebook
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Gera o teu link oficial com cartão de pré-visualização OpenGraph e publica ou partilha num clique.
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg p-1 shrink-0">
              <button
                type="button"
                onClick={() => setLinkMode('app')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  linkMode === 'app'
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Link do App
              </button>
              <button
                type="button"
                disabled={releases.length === 0}
                onClick={() => setLinkMode('release')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                  linkMode === 'release'
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Lançamento
              </button>
            </div>
          </div>

          {/* Release selector when in release mode */}
          {linkMode === 'release' && releases.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Escolher lançamento para divulgar
              </label>
              <select
                value={selectedRelease?.id || ''}
                onChange={(e) => setSelectedReleaseId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
              >
                {releases.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} — {r.artistName} ({r.releaseType.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Shareable Link Box + UTM Controls */}
          <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-amber-400" />
                Link Pronto para Espalhar
              </span>
              <div className="flex items-center gap-3 text-[11px]">
                <label className="inline-flex items-center gap-1.5 text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeUtm}
                    onChange={(e) => setIncludeUtm(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Rastreio UTM
                </label>
                {includeUtm && (
                  <div className="inline-flex items-center border border-zinc-800 rounded-md overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setUtmChannel('instagram')}
                      className={`px-2 py-0.5 cursor-pointer ${
                        utmChannel === 'instagram'
                          ? 'bg-zinc-800 text-amber-400 font-medium'
                          : 'text-zinc-500'
                      }`}
                    >
                      Instagram
                    </button>
                    <button
                      type="button"
                      onClick={() => setUtmChannel('facebook')}
                      className={`px-2 py-0.5 cursor-pointer ${
                        utmChannel === 'facebook'
                          ? 'bg-zinc-800 text-amber-400 font-medium'
                          : 'text-zinc-500'
                      }`}
                    >
                      Facebook
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-amber-300 truncate">
                {activeShareUrl}
              </div>
              <button
                type="button"
                onClick={() => handleCopy('link', activeShareUrl)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Link Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Link
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Caption Presets & Editor */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-300">
                Legenda da Publicação
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyTemplate('app')}
                  className="px-2.5 py-1 text-[11px] bg-zinc-950 border border-zinc-800 text-zinc-300 rounded-md hover:border-amber-500/60 cursor-pointer"
                >
                  Divulgar App
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('bio')}
                  className="px-2.5 py-1 text-[11px] bg-zinc-950 border border-zinc-800 text-zinc-300 rounded-md hover:border-amber-500/60 cursor-pointer"
                >
                  Link na Bio (IG)
                </button>
                {selectedRelease && (
                  <button
                    type="button"
                    onClick={() => applyTemplate('release')}
                    className="px-2.5 py-1 text-[11px] bg-zinc-950 border border-zinc-800 text-zinc-300 rounded-md hover:border-amber-500/60 cursor-pointer"
                  >
                    Novo Lançamento
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={4}
              maxLength={2000}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 leading-relaxed focus:outline-none focus:border-amber-500/70"
            />
            <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono tabular-nums">
              <span>Cartão OpenGraph ativo com imagem oficial EMK MUSIC PRO</span>
              <span>{caption.length} / 2000</span>
            </div>
          </div>

          {/* Direct Publishing via Meta API (when connected) */}
          {status?.connected && selectedPage && (
            <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/30 space-y-3">
              <p className="text-xs font-semibold text-amber-300">
                Publicação Direta na Conta Ligada ({selectedPage.name})
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={publishing !== null || !caption.trim()}
                  onClick={() => handlePublishMeta('facebook')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 border border-zinc-700 rounded-lg hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  <Facebook className="w-3.5 h-3.5 text-blue-400" />
                  {publishing === 'facebook'
                    ? 'A publicar...'
                    : 'Publicar no Facebook'}
                </button>
                <button
                  type="button"
                  disabled={
                    publishing !== null ||
                    !caption.trim() ||
                    !selectedPage.instagramAccount
                  }
                  onClick={() => handlePublishMeta('instagram')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-zinc-800 text-zinc-100 border border-zinc-700 rounded-lg hover:bg-zinc-700 cursor-pointer disabled:opacity-40"
                >
                  <Instagram className="w-3.5 h-3.5 text-pink-400" />
                  {publishing === 'instagram'
                    ? 'A publicar...'
                    : 'Publicar no Instagram'}
                </button>
                {selectedPage.instagramAccount && (
                  <button
                    type="button"
                    disabled={publishing !== null || !caption.trim()}
                    onClick={() => handlePublishMeta('both')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {publishing === 'both'
                      ? 'A publicar em ambos...'
                      : 'Publicar em Ambos'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Instant 1-Click Share Actions (Always Available) */}
          <div className="space-y-2.5 pt-2 border-t border-zinc-800">
            <p className="text-xs font-semibold text-zinc-200">
              Partilha Imediata (Facebook, Instagram Stories/Bio & WhatsApp)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <a
                href={fbDialogHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold bg-zinc-950 border border-zinc-800 text-zinc-100 rounded-lg hover:border-blue-500/60 hover:text-blue-300 transition-colors"
              >
                <Facebook className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Partilhar no Facebook</span>
                <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" />
              </a>

              <button
                type="button"
                onClick={() =>
                  handleCopy('ig_kit', `${caption}\n\n🔗 ${instagramShareUrl}`)
                }
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold bg-zinc-950 border border-zinc-800 text-zinc-100 rounded-lg hover:border-pink-500/60 hover:text-pink-300 transition-colors cursor-pointer"
              >
                {copiedKey === 'ig_kit' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Copiado p/ Instagram</span>
                  </>
                ) : (
                  <>
                    <Instagram className="w-4 h-4 text-pink-400 shrink-0" />
                    <span>Copiar p/ Instagram</span>
                  </>
                )}
              </button>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold bg-zinc-950 border border-zinc-800 text-zinc-100 rounded-lg hover:border-emerald-500/60 hover:text-emerald-300 transition-colors"
              >
                <Share2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Enviar no WhatsApp</span>
                <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
