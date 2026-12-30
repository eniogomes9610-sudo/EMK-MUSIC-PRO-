'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Mail,
  Send,
  Search,
  RefreshCw,
  Inbox,
  Star,
  FileText,
  Trash2,
  Archive,
  Reply,
  Plus,
  X,
  Paperclip,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  LogOut,
  MailOpen,
  MailCheck,
  RotateCcw,
  Tag,
  ChevronRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/components/FirebaseProvider';
import type { ProfileDoc } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  GmailAuthExpiredError,
  createGmailDraft,
  fetchGmailProfile,
  getGmailMessage,
  listGmailLabels,
  listGmailMessages,
  modifyGmailMessageLabels,
  sendGmailMessage,
  trashGmailMessage,
  untrashGmailMessage,
  type GmailLabel,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type GmailProfile,
} from '@/lib/gmail-client';

interface GmailModuleProps {
  profile: ProfileDoc | null;
  data: WorkspaceSnapshot;
}

interface ComposeState {
  to: string;
  cc: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

type PendingGmailAction =
  | {
      type: 'send';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'primary' | 'danger';
      payload: ComposeState;
    }
  | {
      type: 'draft';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'primary' | 'danger';
      payload: ComposeState;
    }
  | {
      type: 'trash';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'danger';
      messageId: string;
    }
  | {
      type: 'untrash';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'primary';
      messageId: string;
    }
  | {
      type: 'archive';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'primary';
      messageId: string;
    }
  | {
      type: 'toggleRead';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'primary';
      messageId: string;
      markAsRead: boolean;
    }
  | {
      type: 'toggleStar';
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'primary';
      messageId: string;
      star: boolean;
    };

const SYSTEM_FOLDERS = [
  { id: 'INBOX', label: 'Caixa de Entrada', icon: Inbox },
  { id: 'STARRED', label: 'Com Estrela', icon: Star },
  { id: 'SENT', label: 'Enviados', icon: Send },
  { id: 'DRAFT', label: 'Rascunhos', icon: FileText },
  { id: 'TRASH', label: 'Lixo', icon: Trash2 },
  { id: 'ALL', label: 'Todos os Emails', icon: Mail },
] as const;

function formatShortDate(ms: number, fallback: string): string {
  if (!ms || Number.isNaN(ms)) return fallback || '';
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (sameDay) {
    return date.toLocaleTimeString('pt-PT', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: 'short',
  });
}

function formatFullDate(ms: number, fallback: string): string {
  if (!ms || Number.isNaN(ms)) return fallback || '';
  return new Date(ms).toLocaleString('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function extractSenderName(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*<.+>$/);
  if (match && match[1]) return match[1].trim();
  return from.replace(/[<>]/g, '').trim();
}

function extractEmailAddress(from: string): string {
  const match = from.match(/<([^>]+)>/);
  if (match && match[1]) return match[1].trim();
  return from.trim();
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function GmailModule({ profile, data }: GmailModuleProps) {
  const {
    user,
    gmailAccessToken,
    gmailConnecting,
    gmailAuthError,
    connectGmail,
    clearGmailSession,
  } = useAuth();

  const [gmailProfile, setGmailProfile] = useState<GmailProfile | null>(null);
  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>('INBOX');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);

  const [apiError, setApiError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [compose, setCompose] = useState<ComposeState>({
    to: '',
    cc: '',
    subject: '',
    body: '',
  });
  const [selectedReleaseId, setSelectedReleaseId] = useState<string>('');

  const [pendingAction, setPendingAction] = useState<PendingGmailAction | null>(null);
  const [executingAction, setExecutingAction] = useState<boolean>(false);

  const userLabels = useMemo(
    () =>
      labels
        .filter((l) => l.type === 'user')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [labels]
  );

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof GmailAuthExpiredError) {
        clearGmailSession();
        setGmailProfile(null);
        setMessages([]);
        setSelectedId(null);
        setSelectedDetail(null);
        setApiError(err.message);
        return;
      }
      setApiError(
        err instanceof Error
          ? err.message
          : 'Erro inesperado ao comunicar com a API do Gmail.'
      );
    },
    [clearGmailSession]
  );

  const loadMailbox = useCallback(
    async (
      token: string,
      folder: string,
      query: string,
      opts: { pageToken?: string; append?: boolean } = {}
    ) => {
      if (opts.append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
      }
      setApiError(null);
      try {
        const res = await listGmailMessages(token, {
          labelId: folder,
          query,
          maxResults: 20,
          pageToken: opts.pageToken,
        });
        setMessages((prev) =>
          opts.append ? [...prev, ...res.messages] : res.messages
        );
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    if (!gmailAccessToken) return;
    let cancelled = false;

    Promise.all([
      fetchGmailProfile(gmailAccessToken),
      listGmailLabels(gmailAccessToken),
      listGmailMessages(gmailAccessToken, {
        labelId: activeFolder,
        query: activeQuery,
        maxResults: 20,
      }),
    ])
      .then(([prof, lbls, listRes]) => {
        if (cancelled) return;
        setGmailProfile(prof);
        setLabels(lbls);
        setMessages(listRes.messages);
        setNextPageToken(listRes.nextPageToken);
        setApiError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          handleApiError(err);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [gmailAccessToken, activeFolder, activeQuery, handleApiError]);

  const openMessage = useCallback(
    async (msg: GmailMessageSummary) => {
      if (!gmailAccessToken) return;
      setSelectedId(msg.id);
      setLoadingDetail(true);
      setApiError(null);
      try {
        const detail = await getGmailMessage(gmailAccessToken, msg.id);
        setSelectedDetail(detail);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingDetail(false);
      }
    },
    [gmailAccessToken, handleApiError]
  );

  const handleRefresh = useCallback(async () => {
    if (!gmailAccessToken) return;
    setStatusNotice(null);
    await loadMailbox(gmailAccessToken, activeFolder, activeQuery);
    if (selectedId) {
      try {
        const detail = await getGmailMessage(gmailAccessToken, selectedId);
        setSelectedDetail(detail);
      } catch (err) {
        handleApiError(err);
      }
    }
  }, [
    gmailAccessToken,
    activeFolder,
    activeQuery,
    selectedId,
    loadMailbox,
    handleApiError,
  ]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSelectedId(null);
    setSelectedDetail(null);
    setActiveQuery(searchInput.trim());
  };

  const handleSelectFolder = (folderId: string) => {
    setActiveFolder(folderId);
    setSelectedId(null);
    setSelectedDetail(null);
    setStatusNotice(null);
  };

  const openNewComposer = () => {
    setCompose({ to: '', cc: '', subject: '', body: '' });
    setComposerOpen(true);
  };

  const openReplyComposer = (detail: GmailMessageDetail) => {
    const replyTo = extractEmailAddress(detail.from);
    const subject = detail.subject.toLowerCase().startsWith('re:')
      ? detail.subject
      : `Re: ${detail.subject}`;
    setCompose({
      to: replyTo,
      cc: '',
      subject,
      body: `\n\n--- Em ${formatFullDate(detail.internalDateMs, detail.date)}, ${detail.from} escreveu: ---\n${detail.bodyText.slice(0, 800)}`,
      threadId: detail.threadId,
      inReplyTo: detail.messageIdHeader || undefined,
    });
    setComposerOpen(true);
  };

  const applyEmkTemplate = (kind: 'pitch' | 'smartlink' | 'affiliate') => {
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'https://emkmusicpro.app';
    const pickedRelease =
      data.releases.find((r) => r.id === selectedReleaseId) ||
      data.releases.find((r) => r.status === 'delivered_sandbox') ||
      data.releases[0];
    const senderDisplay =
      profile?.displayName || user?.displayName || 'Artista EMK MUSIC PRO';

    if (kind === 'pitch') {
      const title = pickedRelease?.title || 'Novo Lançamento EMK';
      const artist = pickedRelease?.artistName || senderDisplay;
      const genre = pickedRelease?.genre || 'Afrobeats / Afro-Pop';
      const smartUrl = pickedRelease
        ? `${origin}/release/${pickedRelease.id}`
        : origin;
      setCompose((prev) => ({
        ...prev,
        subject: `Pitch de Lançamento: "${title}" — ${artist} (${genre})`,
        body: `Olá equipa curatorial,\n\nPartilho o novo lançamento "${title}" de ${artist} (${genre}), distribuído oficialmente pela EMK MUSIC PRO.\n\n• Título: ${title}\n• Artista: ${artist}\n• Género: ${genre}${pickedRelease?.upc ? `\n• UPC: ${pickedRelease.upc}` : ''}\n• Smart Link oficial & Audição Direta: ${smartUrl}\n\nFicamos à disposição para press kit, entrevistas ou exclusivas em playlists.\n\nCom os melhores cumprimentos,\n${senderDisplay}\nEMK MUSIC PRO`,
      }));
    } else if (kind === 'smartlink') {
      const title = pickedRelease?.title || 'Lançamento EMK';
      const artist = pickedRelease?.artistName || senderDisplay;
      const smartUrl = pickedRelease
        ? `${origin}/release/${pickedRelease.id}`
        : origin;
      setCompose((prev) => ({
        ...prev,
        subject: `Ouve agora "${title}" de ${artist} na EMK MUSIC PRO`,
        body: `Olá!\n\nJá está disponível "${title}" de ${artist}!\n\nPodes ouvir a faixa oficial e apoiar diretamente o artista ($1.00 por audição com liquidação direta na carteira EMK) através do Smart Link:\n${smartUrl}\n\nObrigado pelo apoio à música independente!\n${senderDisplay}`,
      }));
    } else if (kind === 'affiliate') {
      const refSlug = (user?.uid || 'emk').slice(0, 8).toUpperCase();
      const affiliateLink = `${origin}/?ref=EMK-${refSlug}`;
      setCompose((prev) => ({
        ...prev,
        subject: `Convite EMK MUSIC PRO — Distribui a tua música e ganha comissões`,
        body: `Olá!\n\nConvido-te a juntar-te à EMK MUSIC PRO para distribuir as tuas músicas nas principais lojas digitais, receber $1.00 por cada audição direta na vitrine e controlar royalties em tempo real.\n\nAcede através do meu link oficial de parceiro:\n${affiliateLink}\n\nQualquer dúvida, responde diretamente a este email.\n\nAbraço,\n${senderDisplay}`,
      }));
    }
  };

  const requestSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!compose.to.trim() || !compose.subject.trim()) {
      setApiError('Preenche os campos "Para" e "Assunto" antes de enviar.');
      return;
    }
    setApiError(null);
    setPendingAction({
      type: 'send',
      title: 'Confirmar envio de email pelo Gmail',
      description: `Vais enviar um email real a partir de ${gmailProfile?.emailAddress || user?.email || 'a tua conta Gmail'} para "${compose.to.trim()}" com o assunto "${compose.subject.trim()}".`,
      confirmLabel: 'Confirmar e Enviar',
      tone: 'primary',
      payload: { ...compose },
    });
  };

  const requestSaveDraft = () => {
    if (!compose.subject.trim() && !compose.body.trim() && !compose.to.trim()) {
      setApiError('Escreve pelo menos um destinatário, assunto ou texto para guardar rascunho.');
      return;
    }
    setApiError(null);
    setPendingAction({
      type: 'draft',
      title: 'Guardar rascunho no Gmail',
      description: `Este email será guardado na pasta Rascunhos da tua conta Gmail${compose.subject ? ` ("${compose.subject.trim()}")` : ''}.`,
      confirmLabel: 'Guardar Rascunho',
      tone: 'primary',
      payload: { ...compose },
    });
  };

  const requestTrashMessage = (msg: GmailMessageSummary) => {
    setPendingAction({
      type: 'trash',
      title: 'Mover mensagem para o Lixo',
      description: `Queres mover "${msg.subject}" (de ${extractSenderName(msg.from)}) para a pasta Lixo do teu Gmail?`,
      confirmLabel: 'Mover para Lixo',
      tone: 'danger',
      messageId: msg.id,
    });
  };

  const requestUntrashMessage = (msg: GmailMessageSummary) => {
    setPendingAction({
      type: 'untrash',
      title: 'Restaurar mensagem do Lixo',
      description: `Queres restaurar "${msg.subject}" para a tua caixa Gmail?`,
      confirmLabel: 'Restaurar Mensagem',
      tone: 'primary',
      messageId: msg.id,
    });
  };

  const requestArchiveMessage = (msg: GmailMessageSummary) => {
    setPendingAction({
      type: 'archive',
      title: 'Arquivar mensagem',
      description: `Queres remover "${msg.subject}" da Caixa de Entrada e arquivá-la no Gmail?`,
      confirmLabel: 'Arquivar',
      tone: 'primary',
      messageId: msg.id,
    });
  };

  const requestToggleRead = (msg: GmailMessageSummary) => {
    const markAsRead = msg.isUnread;
    setPendingAction({
      type: 'toggleRead',
      title: markAsRead ? 'Marcar como lida' : 'Marcar como não lida',
      description: `Confirmas alterar o estado de leitura de "${msg.subject}" no Gmail?`,
      confirmLabel: markAsRead ? 'Marcar como Lida' : 'Marcar como Não Lida',
      tone: 'primary',
      messageId: msg.id,
      markAsRead,
    });
  };

  const requestToggleStar = (msg: GmailMessageSummary) => {
    const star = !msg.isStarred;
    setPendingAction({
      type: 'toggleStar',
      title: star ? 'Adicionar estrela' : 'Remover estrela',
      description: `Confirmas ${star ? 'destacar' : 'remover o destaque de'} "${msg.subject}" no Gmail?`,
      confirmLabel: star ? 'Adicionar Estrela' : 'Remover Estrela',
      tone: 'primary',
      messageId: msg.id,
      star,
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingAction || !gmailAccessToken) return;
    setExecutingAction(true);
    setApiError(null);
    setStatusNotice(null);
    try {
      if (pendingAction.type === 'send') {
        await sendGmailMessage(gmailAccessToken, pendingAction.payload);
        setComposerOpen(false);
        setCompose({ to: '', cc: '', subject: '', body: '' });
        setStatusNotice('Email enviado com sucesso através do teu Gmail.');
        if (activeFolder === 'SENT' || activeFolder === 'ALL') {
          await loadMailbox(gmailAccessToken, activeFolder, activeQuery);
        }
      } else if (pendingAction.type === 'draft') {
        await createGmailDraft(gmailAccessToken, pendingAction.payload);
        setComposerOpen(false);
        setStatusNotice('Rascunho guardado na pasta Rascunhos do Gmail.');
        if (activeFolder === 'DRAFT' || activeFolder === 'ALL') {
          await loadMailbox(gmailAccessToken, activeFolder, activeQuery);
        }
      } else if (pendingAction.type === 'trash') {
        await trashGmailMessage(gmailAccessToken, pendingAction.messageId);
        setMessages((prev) => prev.filter((m) => m.id !== pendingAction.messageId));
        if (selectedId === pendingAction.messageId) {
          setSelectedId(null);
          setSelectedDetail(null);
        }
        setStatusNotice('Mensagem movida para o Lixo do Gmail.');
      } else if (pendingAction.type === 'untrash') {
        await untrashGmailMessage(gmailAccessToken, pendingAction.messageId);
        setMessages((prev) => prev.filter((m) => m.id !== pendingAction.messageId));
        if (selectedId === pendingAction.messageId) {
          setSelectedId(null);
          setSelectedDetail(null);
        }
        setStatusNotice('Mensagem restaurada do Lixo.');
      } else if (pendingAction.type === 'archive') {
        await modifyGmailMessageLabels(gmailAccessToken, pendingAction.messageId, {
          removeLabelIds: ['INBOX'],
        });
        if (activeFolder === 'INBOX') {
          setMessages((prev) => prev.filter((m) => m.id !== pendingAction.messageId));
          if (selectedId === pendingAction.messageId) {
            setSelectedId(null);
            setSelectedDetail(null);
          }
        }
        setStatusNotice('Mensagem arquivada no Gmail.');
      } else if (pendingAction.type === 'toggleRead') {
        await modifyGmailMessageLabels(gmailAccessToken, pendingAction.messageId, {
          addLabelIds: pendingAction.markAsRead ? [] : ['UNREAD'],
          removeLabelIds: pendingAction.markAsRead ? ['UNREAD'] : [],
        });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === pendingAction.messageId
              ? { ...m, isUnread: !pendingAction.markAsRead }
              : m
          )
        );
        setSelectedDetail((prev) =>
          prev && prev.id === pendingAction.messageId
            ? { ...prev, isUnread: !pendingAction.markAsRead }
            : prev
        );
        setStatusNotice(
          pendingAction.markAsRead
            ? 'Mensagem marcada como lida.'
            : 'Mensagem marcada como não lida.'
        );
      } else if (pendingAction.type === 'toggleStar') {
        await modifyGmailMessageLabels(gmailAccessToken, pendingAction.messageId, {
          addLabelIds: pendingAction.star ? ['STARRED'] : [],
          removeLabelIds: pendingAction.star ? [] : ['STARRED'],
        });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === pendingAction.messageId
              ? { ...m, isStarred: pendingAction.star }
              : m
          )
        );
        setSelectedDetail((prev) =>
          prev && prev.id === pendingAction.messageId
            ? { ...prev, isStarred: pendingAction.star }
            : prev
        );
        setStatusNotice(
          pendingAction.star ? 'Estrela adicionada.' : 'Estrela removida.'
        );
      }
      setPendingAction(null);
    } catch (err) {
      setPendingAction(null);
      handleApiError(err);
    } finally {
      setExecutingAction(false);
    }
  };

  if (!gmailAccessToken) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-50">
              Central Gmail EMK
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Lê, responde e envia pitches, Smart Links e comunicações oficiais diretamente pela tua conta Gmail.
            </p>
          </div>
        </div>

        <div className="emk-glass rounded-2xl border border-cyan-500/25 p-8 lg:p-10 max-w-3xl mx-auto">
          <div className="flex flex-col items-center text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-cyan-500/12 border border-cyan-500/35 flex items-center justify-center shadow-[0_0_28px_-6px_rgba(34,211,238,0.5)]">
              <Mail className="w-8 h-8 text-cyan-400" />
            </div>

            <div className="space-y-2 max-w-xl">
              <h2 className="text-xl font-bold text-slate-50">
                Conecta a tua conta Gmail à EMK MUSIC PRO
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Autoriza o acesso seguro via Google OAuth para sincronizar em tempo real a tua caixa de entrada, responder a editoras e curadores de playlists, guardar rascunhos e enviar emails oficiais do teu catálogo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full text-left pt-2">
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 space-y-1">
                <p className="text-xs font-semibold text-cyan-300">
                  Caixa de Entrada Real
                </p>
                <p className="text-[11px] text-slate-400">
                  Pesquisa, filtra por etiquetas e lê mensagens diretamente da API oficial do Gmail.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 space-y-1">
                <p className="text-xs font-semibold text-amber-300">
                  Modelos EMK 1-Clique
                </p>
                <p className="text-[11px] text-slate-400">
                  Envia pitches de lançamentos, Smart Links ($1/ouvida) e convites de afiliado preenchidos com o teu catálogo.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 space-y-1">
                <p className="text-xs font-semibold text-emerald-300">
                  Controlo e Confirmação
                </p>
                <p className="text-[11px] text-slate-400">
                  Sessão mantida apenas em memória e confirmação obrigatória antes de enviar ou apagar qualquer email.
                </p>
              </div>
            </div>

            {(gmailAuthError || apiError) && (
              <div className="w-full p-3.5 rounded-xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-center gap-2.5 text-left">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{gmailAuthError || apiError}</span>
              </div>
            )}

            <div className="pt-2 flex flex-col items-center gap-3">
              <button
                type="button"
                disabled={gmailConnecting}
                onClick={() => void connectGmail()}
                className="inline-flex items-center justify-center gap-3 h-11 px-5 rounded-md bg-white text-[#1f1f1f] border border-[#747775] hover:bg-[#f8f9fa] active:bg-[#e8eaed] font-medium text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {gmailConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#1f1f1f]" />
                ) : (
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="w-5 h-5 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>
                  {gmailConnecting
                    ? 'A autorizar Gmail...'
                    : 'Sign in with Google · Conectar Gmail'}
                </span>
              </button>

              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                O token de acesso fica apenas na memória do navegador e é limpo ao terminar sessão.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">
            Central Gmail EMK
          </h1>
          <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-2">
            <span className="text-cyan-300 font-medium">
              {gmailProfile?.emailAddress || user?.email}
            </span>
            {gmailProfile && (
              <>
                <span className="text-slate-600">·</span>
                <span className="font-mono tabular-nums">
                  {gmailProfile.messagesTotal.toLocaleString('pt-PT')} mensagens
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewComposer}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Email
          </button>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg hover:border-cyan-500/40 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-cyan-400 ${loadingList ? 'animate-spin' : ''}`}
            />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => {
              clearGmailSession();
              setGmailProfile(null);
              setMessages([]);
              setSelectedId(null);
              setSelectedDetail(null);
              setStatusNotice(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:text-rose-300 hover:border-rose-800/70 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Desconectar Gmail
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/60 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {statusNotice}
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-300 hover:text-emerald-100 cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {apiError && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            {apiError}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => setApiError(null)}
              className="text-rose-300 hover:text-rose-100 cursor-pointer"
              aria-label="Fechar erro"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-cyan-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Pesquisar no Gmail (ex: from:spotify, subject:pitch, is:unread)..."
            className="w-full pl-10 pr-9 py-2.5 text-sm bg-slate-950/80 border border-slate-800 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setActiveQuery('');
              }}
              aria-label="Limpar pesquisa"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 text-xs font-semibold text-cyan-200 bg-slate-900 border border-cyan-500/35 rounded-xl hover:bg-cyan-500/10 transition-colors cursor-pointer"
        >
          Pesquisar
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <aside className="lg:col-span-3 emk-glass rounded-2xl border border-slate-800/90 p-3 space-y-4">
          <div className="space-y-1">
            <p className="px-2.5 text-[11px] font-medium text-slate-500">
              Pastas do Gmail
            </p>
            {SYSTEM_FOLDERS.map((folder) => {
              const Icon = folder.icon;
              const active = activeFolder === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => handleSelectFolder(folder.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/70 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{folder.label}</span>
                  </span>
                  {active && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>

          {userLabels.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-slate-800/80">
              <p className="px-2.5 text-[11px] font-medium text-slate-500">
                Etiquetas Personalizadas
              </p>
              <div className="max-h-48 overflow-y-auto space-y-0.5">
                {userLabels.map((lbl) => {
                  const active = activeFolder === lbl.id;
                  return (
                    <button
                      key={lbl.id}
                      type="button"
                      onClick={() => handleSelectFolder(lbl.id)}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/70 border border-transparent'
                      }`}
                    >
                      <Tag className="w-3 h-3 shrink-0" />
                      <span className="truncate">{lbl.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        <section className="lg:col-span-4 emk-glass rounded-2xl border border-slate-800/90 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">
              {SYSTEM_FOLDERS.find((f) => f.id === activeFolder)?.label ||
                userLabels.find((l) => l.id === activeFolder)?.name ||
                'Mensagens'}
            </span>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {messages.length} carregadas
            </span>
          </div>

          <div className="divide-y divide-slate-800/70 max-h-[65vh] overflow-y-auto">
            {loadingList ? (
              <div className="p-4 space-y-3 animate-pulse">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-lg bg-slate-900/90 border border-slate-800/80"
                  />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <MailOpen className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-sm font-medium text-slate-300">
                  Nenhuma mensagem encontrada
                </p>
                <p className="text-xs text-slate-500">
                  {activeQuery
                    ? `Sem resultados para "${activeQuery}".`
                    : 'Esta pasta do Gmail está vazia.'}
                </p>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const selected = selectedId === msg.id;
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => void openMessage(msg)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/12 border-l-2 border-l-cyan-400'
                          : 'hover:bg-slate-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            msg.isUnread
                              ? 'font-bold text-slate-50'
                              : 'font-medium text-slate-300'
                          }`}
                        >
                          {extractSenderName(msg.from)}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {msg.isStarred && (
                            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                          )}
                          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                            {formatShortDate(msg.internalDateMs, msg.date)}
                          </span>
                        </div>
                      </div>
                      <p
                        className={`text-xs truncate mt-1 ${
                          msg.isUnread
                            ? 'font-semibold text-cyan-200'
                            : 'text-slate-300'
                        }`}
                      >
                        {msg.subject}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                        {msg.snippet}
                      </p>
                    </button>
                  );
                })}

                {nextPageToken && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() =>
                        void loadMailbox(
                          gmailAccessToken,
                          activeFolder,
                          activeQuery,
                          { pageToken: nextPageToken, append: true }
                        )
                      }
                      className="px-4 py-1.5 text-xs font-medium text-cyan-300 bg-slate-900 border border-slate-800 rounded-lg hover:border-cyan-500/40 cursor-pointer disabled:opacity-50"
                    >
                      {loadingMore ? 'A carregar...' : 'Carregar mais emails'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 emk-glass rounded-2xl border border-slate-800/90 min-h-[420px] flex flex-col">
          {loadingDetail ? (
            <div className="p-6 space-y-4 animate-pulse">
              <div className="h-6 w-2/3 rounded bg-slate-900" />
              <div className="h-4 w-1/2 rounded bg-slate-900" />
              <div className="h-48 rounded bg-slate-900" />
            </div>
          ) : !selectedDetail ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center">
                <Mail className="w-5 h-5 text-slate-500" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-300">
                  Seleciona uma mensagem para ler
                </p>
                <p className="text-xs text-slate-500 max-w-xs">
                  Podes responder, arquivar, marcar com estrela ou criar um novo email usando os modelos da EMK MUSIC PRO.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              <div className="px-4 py-3 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openReplyComposer(selectedDetail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-cyan-200 bg-cyan-500/12 border border-cyan-500/30 rounded-lg hover:bg-cyan-500/20 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    Responder
                  </button>
                  <button
                    type="button"
                    onClick={() => requestToggleStar(selectedDetail)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:border-amber-500/40 cursor-pointer"
                    title={selectedDetail.isStarred ? 'Remover estrela' : 'Adicionar estrela'}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        selectedDetail.isStarred
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-400'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => requestToggleRead(selectedDetail)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:border-cyan-500/40 cursor-pointer"
                    title={
                      selectedDetail.isUnread
                        ? 'Marcar como lida'
                        : 'Marcar como não lida'
                    }
                  >
                    {selectedDetail.isUnread ? (
                      <MailCheck className="w-3.5 h-3.5 text-cyan-400" />
                    ) : (
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                  {selectedDetail.labelIds.includes('INBOX') && (
                    <button
                      type="button"
                      onClick={() => requestArchiveMessage(selectedDetail)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:border-cyan-500/40 cursor-pointer"
                      title="Arquivar"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeFolder === 'TRASH' ||
                selectedDetail.labelIds.includes('TRASH') ? (
                  <button
                    type="button"
                    onClick={() => requestUntrashMessage(selectedDetail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/70 rounded-lg hover:bg-emerald-900/40 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => requestTrashMessage(selectedDetail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-rose-300 bg-rose-950/30 border border-rose-800/60 rounded-lg hover:bg-rose-950/60 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Lixo
                  </button>
                )}
              </div>

              <div className="px-5 py-4 border-b border-slate-800/70 space-y-2">
                <h2 className="text-base font-bold text-slate-50 leading-snug">
                  {selectedDetail.subject}
                </h2>
                <div className="text-xs space-y-1 text-slate-400">
                  <p>
                    <span className="text-slate-500">De:</span>{' '}
                    <span className="text-slate-200 font-medium">
                      {selectedDetail.from}
                    </span>
                  </p>
                  {selectedDetail.to && (
                    <p>
                      <span className="text-slate-500">Para:</span>{' '}
                      <span className="text-slate-300">{selectedDetail.to}</span>
                    </p>
                  )}
                  {selectedDetail.cc && (
                    <p>
                      <span className="text-slate-500">Cc:</span>{' '}
                      <span className="text-slate-300">{selectedDetail.cc}</span>
                    </p>
                  )}
                  <p className="text-[11px] font-mono text-slate-500">
                    {formatFullDate(
                      selectedDetail.internalDateMs,
                      selectedDetail.date
                    )}
                  </p>
                </div>
              </div>

              <div className="p-5 flex-1 overflow-y-auto max-h-[48vh]">
                <pre className="font-sans text-sm text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                  {selectedDetail.bodyText}
                </pre>

                {selectedDetail.attachments.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-slate-800/80 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
                      Anexos ({selectedDetail.attachments.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedDetail.attachments.map((att, idx) => (
                        <div
                          key={`${att.filename}-${idx}`}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 flex items-center gap-2"
                        >
                          <span className="truncate max-w-[180px]">
                            {att.filename}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {formatBytes(att.size)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {composerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-md"
            onClick={() => setComposerOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Compor Email Gmail"
            className="relative z-10 w-full max-w-2xl emk-glass rounded-2xl border border-cyan-500/30 shadow-[0_24px_80px_rgba(3,10,28,0.95)] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-800/90 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-slate-50">
                  Nova Mensagem via Gmail
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Fechar compositor"
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={requestSendEmail} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/90 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-cyan-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Modelos Rápidos EMK MUSIC PRO
                  </span>
                  {data.releases.length > 0 && (
                    <select
                      value={selectedReleaseId}
                      onChange={(e) => setSelectedReleaseId(e.target.value)}
                      className="text-[11px] bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200 focus:outline-none focus:border-cyan-500/50"
                    >
                      <option value="">Usar lançamento mais recente</option>
                      {data.releases.map((rel) => (
                        <option key={rel.id} value={rel.id}>
                          {rel.title} — {rel.artistName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyEmkTemplate('pitch')}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-md hover:border-cyan-500/50 cursor-pointer"
                  >
                    Pitch para Curadores
                  </button>
                  <button
                    type="button"
                    onClick={() => applyEmkTemplate('smartlink')}
                    className="px-2.5 py-1 text-[11px] font-medium text-amber-200 bg-slate-900 border border-amber-500/35 rounded-md hover:bg-amber-500/10 cursor-pointer"
                  >
                    Partilhar Smart Link ($1/Ouvida)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyEmkTemplate('affiliate')}
                    className="px-2.5 py-1 text-[11px] font-medium text-emerald-200 bg-slate-900 border border-emerald-500/35 rounded-md hover:bg-emerald-500/10 cursor-pointer"
                  >
                    Convite de Afiliado
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Para *
                  </label>
                  <input
                    type="email"
                    required
                    value={compose.to}
                    onChange={(e) =>
                      setCompose((prev) => ({ ...prev, to: e.target.value }))
                    }
                    placeholder="curador@editora.com"
                    className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Cc (opcional)
                  </label>
                  <input
                    type="text"
                    value={compose.cc}
                    onChange={(e) =>
                      setCompose((prev) => ({ ...prev, cc: e.target.value }))
                    }
                    placeholder="manager@editora.com"
                    className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Assunto *
                </label>
                <input
                  type="text"
                  required
                  value={compose.subject}
                  onChange={(e) =>
                    setCompose((prev) => ({ ...prev, subject: e.target.value }))
                  }
                  placeholder="Assunto do email"
                  className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Mensagem
                </label>
                <textarea
                  rows={8}
                  value={compose.body}
                  onChange={(e) =>
                    setCompose((prev) => ({ ...prev, body: e.target.value }))
                  }
                  placeholder="Escreve a tua mensagem..."
                  className="w-full px-3 py-2 text-xs bg-slate-950/90 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={requestSaveDraft}
                  className="px-3.5 py-2 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded-lg hover:border-cyan-500/40 cursor-pointer"
                >
                  Guardar Rascunho
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Rever e Enviar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingAction && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/85 backdrop-blur-md"
            onClick={() => !executingAction && setPendingAction(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={pendingAction.title}
            className="relative z-10 w-full max-w-md emk-glass rounded-2xl border border-cyan-500/35 p-6 space-y-4 shadow-[0_24px_80px_rgba(3,10,28,0.95)]"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  pendingAction.tone === 'danger'
                    ? 'bg-rose-500/15 border border-rose-500/35 text-rose-400'
                    : 'bg-cyan-500/15 border border-cyan-500/35 text-cyan-400'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-50">
                  {pendingAction.title}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {pendingAction.description}
                </p>
              </div>
            </div>

            {pendingAction.type === 'send' && (
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                <p>
                  <span className="text-slate-500">Para:</span>{' '}
                  {pendingAction.payload.to}
                </p>
                {pendingAction.payload.cc && (
                  <p>
                    <span className="text-slate-500">Cc:</span>{' '}
                    {pendingAction.payload.cc}
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Assunto:</span>{' '}
                  {pendingAction.payload.subject}
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded-lg hover:text-slate-100 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => void executeConfirmedAction()}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 ${
                  pendingAction.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'emk-cta-primary'
                }`}
              >
                {executingAction && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                {executingAction ? 'A executar...' : pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
