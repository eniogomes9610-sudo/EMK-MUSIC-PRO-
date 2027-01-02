'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Disc3,
  Music,
  Users,
  Building2,
  ArrowRight,
  ExternalLink,
  LayoutDashboard,
  Database,
  Globe,
  Headphones,
  Megaphone,
  Scale,
  Wallet,
  Layers,
  ShieldCheck,
  Sparkles,
  Mail,
  Bot,
} from 'lucide-react';
import type { WorkspaceSnapshot } from '@/lib/emk-store';

interface CommandPaletteModalProps {
  open: boolean;
  isAdmin: boolean;
  data: WorkspaceSnapshot;
  onClose: () => void;
  onNavigate: (tabId: string) => void;
  onShowPortal: () => void;
}

interface CommandItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  keywords: string;
  icon: 'module' | 'action' | 'release' | 'track' | 'artist' | 'label';
  href?: string;
  onSelect: () => void;
}

export function CommandPaletteModal({
  open,
  isAdmin,
  data,
  onClose,
  onNavigate,
  onShowPortal,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleClose = () => {
    setQuery('');
    setActiveIndex(0);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [
      {
        id: 'act-new-release',
        group: 'Ações Rápidas',
        title: 'Criar Novo Lançamento / Carregar MP3 ou WAV',
        subtitle: 'Abrir Estúdio de Artista e iniciar validação DDEX',
        keywords: 'novo lancamento upload mp3 wav flac estudio musica',
        icon: 'action',
        onSelect: () => onNavigate('studio'),
      },
      {
        id: 'act-portal',
        group: 'Ações Rápidas',
        title: 'Abrir Vitrine Pública ($1.00 / Ouvida)',
        subtitle: 'Ver catálogo público e ouvir lançamentos publicados',
        keywords: 'vitrine publica portal ouvir streaming 1 usd',
        icon: 'action',
        onSelect: () => onShowPortal(),
      },
      {
        id: 'act-wallet',
        group: 'Ações Rápidas',
        title: 'Transferir Ganhos & Pedir Levantamento',
        subtitle: 'Carteira EMK · Ledger imutável · IBAN & Multicaixa Express',
        keywords: 'carteira levantar sacar dinheiro ganhos iban multicaixa',
        icon: 'action',
        onSelect: () => onNavigate('wallet'),
      },
      {
        id: 'mod-overview',
        group: 'Módulos',
        title: 'Visão Geral',
        subtitle: 'Painel executivo e indicadores em tempo real',
        keywords: 'visao geral dashboard kpis resumo',
        icon: 'module',
        onSelect: () => onNavigate('overview'),
      },
      {
        id: 'mod-agents',
        group: 'Módulos',
        title: '6 Agentes de IA · EMK Mission Control',
        subtitle: 'Orion, Aegis, Narrativa, Kinetic, Pulse e Nexus — automação completa',
        keywords: 'agentes ia automacao orion aegis narrativa kinetic pulse nexus campanha video royalties espiao',
        icon: 'module',
        onSelect: () => onNavigate('agents'),
      },
      {
        id: 'mod-crud',
        group: 'Módulos',
        title: 'Gestor CRUD Completo',
        subtitle: 'Criar, editar e remover registos de todas as coleções',
        keywords: 'crud base de dados registos editar eliminar',
        icon: 'module',
        onSelect: () => onNavigate('crud'),
      },
      {
        id: 'mod-studio',
        group: 'Módulos',
        title: 'Estúdio de Artista',
        subtitle: `${data.releases.length} lançamentos · ${data.tracks.length} faixas`,
        keywords: 'estudio catalogo capas faixas isrc upc',
        icon: 'module',
        onSelect: () => onNavigate('studio'),
      },
      {
        id: 'mod-distribution',
        group: 'Módulos',
        title: 'Motor de Distribuição',
        subtitle: 'Enviar para Spotify, Apple Music, TikTok, Boomplay e DSPs',
        keywords: 'distribuicao dsps spotify apple tiktok boomplay entregar',
        icon: 'module',
        onSelect: () => onNavigate('distribution'),
      },
      {
        id: 'mod-released',
        group: 'Módulos',
        title: 'Músicas Lançadas & Países Ouvintes',
        subtitle: 'Player $1/ouvida, receita direta e mapa de países',
        keywords: 'musicas lancadas player tocar paises ouvintes receita',
        icon: 'module',
        onSelect: () => onNavigate('released'),
      },
      {
        id: 'mod-promo',
        group: 'Módulos',
        title: 'Redes & Promo',
        subtitle: 'Smart Links, Facebook, Instagram e pitching para playlists',
        keywords: 'promo redes sociais facebook instagram pitch playlist',
        icon: 'module',
        onSelect: () => onNavigate('promo'),
      },
      {
        id: 'mod-royalties',
        group: 'Módulos',
        title: 'Royalty Manager',
        subtitle: 'Divisões contratuais (splits) e relatórios de lojas',
        keywords: 'royalties splits divisoes relatorios dsp receitas',
        icon: 'module',
        onSelect: () => onNavigate('royalties'),
      },
      {
        id: 'mod-subscriptions',
        group: 'Módulos',
        title: 'Assinaturas & Planos',
        subtitle: 'Gerir plano ativo, quotas e Passe Livre Admin',
        keywords: 'assinaturas planos preco pagar kwanza usd',
        icon: 'module',
        onSelect: () => onNavigate('subscriptions'),
      },
      {
        id: 'mod-gmail',
        group: 'Módulos',
        title: 'Gmail EMK (Caixa de Entrada & Pitches)',
        subtitle: 'Ler emails reais, enviar pitches de lançamentos e convites pelo Gmail',
        keywords: 'gmail email correio inbox enviar pitch curadores rascunhos',
        icon: 'module',
        onSelect: () => onNavigate('gmail'),
      },
      {
        id: 'mod-accounts',
        group: 'Módulos',
        title: 'Contas EMK (Artistas & Editoras)',
        subtitle: `${data.artists.length} artistas · ${data.labels.length} editoras`,
        keywords: 'contas artistas editoras selos membros kyc',
        icon: 'module',
        onSelect: () => onNavigate('accounts'),
      },
    ];

    if (isAdmin) {
      list.push(
        {
          id: 'mod-admin',
          group: 'Módulos',
          title: 'Administração Global EMK',
          subtitle: 'Teste rápido $0, KYC, aprovações IBAN e levantamentos',
          keywords: 'admin administracao teste rapido aprovar kyc',
          icon: 'module',
          onSelect: () => onNavigate('admin'),
        },
        {
          id: 'mod-admin-redotpay',
          group: 'Administração',
          title: 'Agente IA VAULT · Encaminhamento RedotPay (24h)',
          subtitle: 'Auditoria de ganhos e fila T+24h para Conta RedotPay 1650782095',
          keywords: 'redotpay 1650782095 vault tesoureiro ganhos 24h repasse cartao admin',
          icon: 'module',
          onSelect: () => onNavigate('admin'),
        }
      );
    }

    for (const rel of data.releases.slice(0, 20)) {
      const isPublished =
        rel.status === 'delivered_sandbox' || rel.status === 'ready';
      list.push({
        id: `rel-${rel.id}`,
        group: 'Lançamentos',
        title: rel.title,
        subtitle: `${rel.artistName} · ${rel.releaseType.toUpperCase()} · UPC ${rel.upc}`,
        keywords: `${rel.title} ${rel.artistName} ${rel.upc} ${rel.genre} ${rel.status}`.toLowerCase(),
        icon: 'release',
        href: isPublished ? `/release/${rel.id}` : undefined,
        onSelect: () => onNavigate(isPublished ? 'released' : 'studio'),
      });
    }

    for (const trk of data.tracks.slice(0, 20)) {
      list.push({
        id: `trk-${trk.id}`,
        group: 'Faixas',
        title: trk.title,
        subtitle: `Faixa #${trk.trackNumber} · ${trk.audioFormat} · ISRC ${trk.isrc}`,
        keywords: `${trk.title} ${trk.isrc} ${trk.audioFormat}`.toLowerCase(),
        icon: 'track',
        onSelect: () => onNavigate('studio'),
      });
    }

    for (const art of data.artists.slice(0, 15)) {
      list.push({
        id: `art-${art.id}`,
        group: 'Artistas',
        title: art.name,
        subtitle: `${art.primaryGenre} · ${art.country}`,
        keywords: `${art.name} ${art.primaryGenre} ${art.country}`.toLowerCase(),
        icon: 'artist',
        onSelect: () => onNavigate('accounts'),
      });
    }

    for (const lbl of data.labels.slice(0, 10)) {
      list.push({
        id: `lbl-${lbl.id}`,
        group: 'Editoras',
        title: lbl.name,
        subtitle: `${lbl.taxCountry} · Selo EMK`,
        keywords: `${lbl.name} ${lbl.taxCountry} editora label`.toLowerCase(),
        icon: 'label',
        onSelect: () => onNavigate('accounts'),
      });
    }

    return list;
  }, [data, isAdmin, onNavigate, onShowPortal]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    const terms = q.split(/\s+/).filter(Boolean);
    return items
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle} ${item.keywords} ${item.group}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 18);
  }, [items, query]);

  const safeActiveIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setQuery('');
        setActiveIndex(0);
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length === 0 ? 0 : (prev + 1) % filtered.length
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length === 0
            ? 0
            : (prev - 1 + filtered.length) % filtered.length
        );
      } else if (e.key === 'Enter' && filtered[safeActiveIndex]) {
        e.preventDefault();
        filtered[safeActiveIndex].onSelect();
        setQuery('');
        setActiveIndex(0);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, filtered, safeActiveIndex, onClose]);

  if (!open) return null;

  const renderIcon = (item: CommandItem) => {
    if (item.id === 'mod-overview') return <LayoutDashboard className="w-4 h-4 text-cyan-400" />;
    if (item.id === 'mod-agents') return <Bot className="w-4 h-4 text-cyan-400" />;
    if (item.id === 'mod-crud') return <Database className="w-4 h-4 text-cyan-400" />;
    if (item.id === 'mod-distribution') return <Globe className="w-4 h-4 text-cyan-400" />;
    if (item.id === 'mod-released') return <Headphones className="w-4 h-4 text-amber-400" />;
    if (item.id === 'mod-promo') return <Megaphone className="w-4 h-4 text-cyan-400" />;
    if (item.id === 'mod-royalties') return <Scale className="w-4 h-4 text-emerald-400" />;
    if (item.id === 'mod-subscriptions') return <Layers className="w-4 h-4 text-amber-400" />;
    if (item.id === 'mod-gmail') return <Mail className="w-4 h-4 text-cyan-400" />;
    if (item.id === 'mod-admin') return <ShieldCheck className="w-4 h-4 text-emerald-400" />;
    if (item.id === 'act-wallet') return <Wallet className="w-4 h-4 text-amber-400" />;
    if (item.icon === 'action') return <Sparkles className="w-4 h-4 text-cyan-400" />;
    if (item.icon === 'release') return <Disc3 className="w-4 h-4 text-amber-400" />;
    if (item.icon === 'track') return <Music className="w-4 h-4 text-cyan-300" />;
    if (item.icon === 'artist') return <Users className="w-4 h-4 text-emerald-400" />;
    if (item.icon === 'label') return <Building2 className="w-4 h-4 text-indigo-400" />;
    return <Disc3 className="w-4 h-4 text-cyan-400" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4">
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-md"
        onClick={handleClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pesquisa Rápida EMK MUSIC PRO"
        className="relative z-10 w-full max-w-2xl emk-glass rounded-2xl border border-cyan-500/30 shadow-[0_24px_80px_rgba(3,10,28,0.9)] overflow-hidden"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800/90 bg-slate-950/70">
          <Search className="w-4 h-4 text-cyan-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Pesquisar módulos, lançamentos, ISRCs, UPCs, artistas ou ações..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar pesquisa rápida"
            className="p-1 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-slate-300">
                Nenhum resultado para &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-slate-500">
                Tenta pesquisar por nome de música, artista, UPC, ISRC ou módulo (ex: Carteira, CRUD, Vitrine).
              </p>
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === safeActiveIndex;
              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors ${
                    selected
                      ? 'bg-cyan-500/15 border border-cyan-500/30'
                      : 'border border-transparent hover:bg-slate-900/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      item.onSelect();
                      handleClose();
                    }}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center shrink-0">
                      {renderIcon(item)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {item.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {item.group}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.href && (
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors"
                      >
                        Smart Link
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                    <ArrowRight
                      className={`w-3.5 h-3.5 ${
                        selected ? 'text-cyan-400' : 'text-slate-600'
                      }`}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 border-t border-slate-800/90 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
          <span>↑↓ Navegar · Enter Abrir · Esc Fechar</span>
          <span>EMK MUSIC PRO · Comando Instantâneo</span>
        </div>
      </div>
    </div>
  );
}
