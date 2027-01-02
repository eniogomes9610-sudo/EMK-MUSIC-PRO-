'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  Building2,
  Disc3,
  Globe,
  Scale,
  Wallet,
  Layers,
  ShieldCheck,
  Megaphone,
  Headphones,
  Database,
  LogOut,
  ExternalLink,
  Menu,
  X,
  Plus,
  Search,
  Share2,
  Mail,
  Bot,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from './FirebaseProvider';
import {
  claimPendingAffiliateReferral,
  fetchUserWorkspace,
  seedSandboxCatalog,
  type WorkspaceSnapshot,
} from '@/lib/emk-store';
import {
  clearPendingAffiliateRef,
  getPendingAffiliateRef,
} from '@/lib/affiliates';
import { KeilaFloatingChat } from './KeilaFloatingChat';
import { CommandPaletteModal } from './CommandPaletteModal';
import { WorkspaceAlertsCenter } from './modules/WorkspaceAlertsCenter';
import dynamic from 'next/dynamic';
import { OverviewModule } from './modules/OverviewModule';

const ModuleLoadingFallback = () => (
  <div className="emk-glass rounded-2xl border border-slate-800/80 p-8 text-center">
    <p className="text-xs text-slate-400">A carregar módulo EMK MUSIC PRO...</p>
  </div>
);

const CrudCenterModule = dynamic(
  () => import('./modules/CrudCenterModule').then((m) => m.CrudCenterModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const AccountsModule = dynamic(
  () => import('./modules/AccountsModule').then((m) => m.AccountsModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const StudioModule = dynamic(
  () => import('./modules/StudioModule').then((m) => m.StudioModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const DistributionModule = dynamic(
  () =>
    import('./modules/DistributionModule').then((m) => m.DistributionModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const ReleasedMusicModule = dynamic(
  () =>
    import('./modules/ReleasedMusicModule').then((m) => m.ReleasedMusicModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const RoyaltiesModule = dynamic(
  () => import('./modules/RoyaltiesModule').then((m) => m.RoyaltiesModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const WalletModule = dynamic(
  () => import('./modules/WalletModule').then((m) => m.WalletModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const SubscriptionsModule = dynamic(
  () =>
    import('./modules/SubscriptionsModule').then((m) => m.SubscriptionsModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const AdminModule = dynamic(
  () => import('./modules/AdminModule').then((m) => m.AdminModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const PromoPitchModule = dynamic(
  () => import('./modules/PromoPitchModule').then((m) => m.PromoPitchModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const AffiliatesModule = dynamic(
  () => import('./modules/AffiliatesModule').then((m) => m.AffiliatesModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const GmailModule = dynamic(
  () => import('./modules/GmailModule').then((m) => m.GmailModule),
  { ssr: false, loading: ModuleLoadingFallback }
);
const AiAgentsModule = dynamic(
  () => import('./modules/AiAgentsModule').then((m) => m.AiAgentsModule),
  { ssr: false, loading: ModuleLoadingFallback }
);

interface PlatformWorkspaceProps {
  onShowPortal: () => void;
}

const EMPTY_WORKSPACE: WorkspaceSnapshot = {
  artists: [],
  labels: [],
  members: [],
  releases: [],
  tracks: [],
  contributors: [],
  splits: [],
  deliveries: [],
  storeReports: [],
  ledger: [],
  payouts: [],
  subscriptions: [],
  transactions: [],
  trackPlays: [],
};

interface NavItemDef {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

interface NavGroupDef {
  group: string;
  items: NavItemDef[];
}

export function PlatformWorkspace({ onShowPortal }: PlatformWorkspaceProps) {
  const { user, profile, isAdmin, authReady, authError, logout, refreshProfile } =
    useAuth();
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(EMPTY_WORKSPACE);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const uid = user?.uid;

  const loadWorkspace = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    setLoadError(null);
    try {
      const snap = await fetchUserWorkspace(uid);
      setWorkspace(snap);
    } catch {
      setLoadError(
        'Não foi possível carregar os dados da tua conta EMK. Verifica a ligação e tenta novamente.'
      );
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await fetchUserWorkspace(uid);
        if (!cancelled) {
          setWorkspace(snap);
          setLoadError(null);
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            'Não foi possível carregar os dados da tua conta EMK. Verifica a ligação e tenta novamente.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  // Automatically attribute a pending ?ref= affiliate code after Google Sign-In
  useEffect(() => {
    if (!authReady || !user) return;
    const pendingRef = getPendingAffiliateRef();
    if (!pendingRef) return;
    let cancelled = false;
    claimPendingAffiliateReferral(user, pendingRef).then((res) => {
      if (!cancelled && res.claimed) {
        clearPendingAffiliateRef();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([loadWorkspace(), refreshProfile()]);
  }, [loadWorkspace, refreshProfile]);

  const handleSeedSandbox = useCallback(async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedSandboxCatalog(user);
      await handleRefreshAll();
    } finally {
      setSeeding(false);
    }
  }, [user, handleRefreshAll]);

  const totalCrudRecords =
    workspace.artists.length +
    workspace.labels.length +
    workspace.members.length +
    workspace.releases.length +
    workspace.tracks.length +
    workspace.contributors.length +
    workspace.splits.length +
    workspace.deliveries.length +
    workspace.storeReports.length;

  const launchedCount = useMemo(
    () =>
      workspace.releases.filter((r) => r.status === 'delivered_sandbox').length,
    [workspace.releases]
  );

  const navGroups: NavGroupDef[] = useMemo(() => {
    const groups: NavGroupDef[] = [
      {
        group: 'Comando',
        items: [
          { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
          { id: 'agents', label: '6 Agentes IA', icon: Bot },
          {
            id: 'crud',
            label: 'Gestor CRUD',
            icon: Database,
            count: totalCrudRecords,
          },
        ],
      },
      {
        group: 'Catálogo & Som',
        items: [
          {
            id: 'studio',
            label: 'Estúdio de Artista',
            icon: Disc3,
            count: workspace.releases.length,
          },
          { id: 'distribution', label: 'Motor de Distribuição', icon: Globe },
          {
            id: 'released',
            label: 'Músicas Lançadas',
            icon: Headphones,
            count: launchedCount,
          },
          { id: 'promo', label: 'Redes & Promo', icon: Megaphone },
        ],
      },
      {
        group: 'Finanças',
        items: [
          { id: 'royalties', label: 'Royalty Manager', icon: Scale },
          { id: 'wallet', label: 'Carteira EMK', icon: Wallet },
          { id: 'affiliates', label: 'Afiliados', icon: Share2 },
          { id: 'subscriptions', label: 'Assinaturas', icon: Layers },
        ],
      },
      {
        group: 'Organização',
        items: [
          { id: 'gmail', label: 'Gmail EMK', icon: Mail },
          { id: 'accounts', label: 'Contas EMK', icon: Building2 },
          ...(isAdmin
            ? [{ id: 'admin', label: 'Administração', icon: ShieldCheck }]
            : []),
        ],
      },
    ];
    return groups;
  }, [isAdmin, totalCrudRecords, workspace.releases.length, launchedCount]);

  const flatNavItems = useMemo(
    () => navGroups.flatMap((g) => g.items),
    [navGroups]
  );

  const currentNavLabel =
    flatNavItems.find((item) => item.id === activeTab)?.label || 'Visão Geral';

  if (!user) return null;

  const renderNavGroups = (onPick?: () => void) => (
    <div className="space-y-5">
      {navGroups.map((section) => (
        <div key={section.group} className="space-y-1">
          <p className="px-3 text-[11px] font-medium text-zinc-500 tracking-wide">
            {section.group}
          </p>
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    onPick?.();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-cyan-500/12 text-cyan-300 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.28)]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/90'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-cyan-400' : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        active ? 'text-cyan-300' : 'text-zinc-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen text-zinc-100 flex">
      {/* Desktop Futuristic Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between bg-zinc-950/90 backdrop-blur-xl border-r border-zinc-800/90 sticky top-0 h-screen">
        <div className="p-4 flex-1 overflow-y-auto space-y-6">
          <div className="flex items-center gap-3 pb-4 border-b border-zinc-800/80">
            <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-cyan-500/40 shrink-0 shadow-[0_0_16px_-4px_rgba(34,211,238,0.45)]">
              <Image
                src="/assets/aistudio/emk_music_pro_1878afad.jpg"
                alt="EMK MUSIC PRO"
                fill
                sizes="36px"
                referrerPolicy="no-referrer"
                className="object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-zinc-50 truncate">
                EMK MUSIC PRO
              </p>
              <p className="text-[11px] text-cyan-400/90 truncate">
                {isAdmin ? 'Consola Executiva' : 'Estúdio & Royalties'}
              </p>
            </div>
          </div>

          <nav>{renderNavGroups()}</nav>
        </div>

        <div className="p-4 border-t border-zinc-800/80 space-y-3 bg-zinc-950/95">
          <div className="px-2">
            <p className="text-xs font-semibold text-zinc-100 truncate">
              {profile?.displayName || user.displayName || 'Titular EMK'}
            </p>
            <p className="text-[11px] text-zinc-500 truncate">{user.email}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onShowPortal}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg hover:border-cyan-500/40 hover:text-cyan-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Portal
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg hover:text-rose-300 hover:border-rose-800/80 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[84vw] bg-zinc-950 border-r border-zinc-800 p-5 flex flex-col justify-between z-10 overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                <span className="text-sm font-bold text-zinc-50">
                  EMK MUSIC PRO
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="p-1 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav>{renderNavGroups(() => setMobileMenuOpen(false))}</nav>
            </div>
            <div className="pt-4 mt-4 border-t border-zinc-800 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onShowPortal();
                }}
                className="py-2 text-xs font-medium text-zinc-300 border border-zinc-800 rounded-lg hover:bg-zinc-900"
              >
                Portal
              </button>
              <button
                type="button"
                onClick={logout}
                className="py-2 text-xs font-medium text-rose-300 border border-zinc-800 rounded-lg hover:bg-zinc-900"
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-6 bg-zinc-950/80 backdrop-blur-xl border-b border-zinc-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden p-2 -ml-2 text-zinc-400 hover:text-zinc-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-zinc-500 hidden sm:inline">
                EMK MUSIC PRO
              </span>
              <span className="text-zinc-700 hidden sm:inline">/</span>
              <span className="font-semibold text-zinc-50 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 bg-zinc-900/90 border border-zinc-800 rounded-lg hover:border-cyan-500/40 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden md:inline">Pesquisar</span>
              <span className="hidden md:inline text-[10px] font-mono text-zinc-500">
                Ctrl+K
              </span>
            </button>
            <WorkspaceAlertsCenter
              profile={profile}
              data={workspace}
              onNavigate={setActiveTab}
            />
            <button
              type="button"
              onClick={() => setActiveTab('crud')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-cyan-200 bg-zinc-900 border border-cyan-500/30 rounded-lg hover:bg-cyan-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5 text-cyan-400" />
              Gestor CRUD
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold emk-cta-primary rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Lançamento
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {(loadError || authError) && (
            <div className="mb-6 p-4 rounded-xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
              <span>{loadError || authError}</span>
              <button
                type="button"
                onClick={() => void handleRefreshAll()}
                className="px-3 py-1.5 text-xs font-semibold emk-cta-primary rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-6 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 rounded-xl bg-zinc-900 border border-zinc-800"
                  />
                ))}
              </div>
              <div className="h-80 rounded-xl bg-zinc-900 border border-zinc-800" />
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                {activeTab === 'overview' && (
                  <OverviewModule
                    user={user}
                    profile={profile}
                    isAdmin={isAdmin}
                    data={workspace}
                    seeding={seeding}
                    onSeedSandbox={handleSeedSandbox}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'crud' && (
                  <CrudCenterModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'accounts' && (
                  <AccountsModule
                    user={user}
                    profile={profile}
                    data={workspace}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'studio' && (
                  <StudioModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'distribution' && (
                  <DistributionModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'released' && (
                  <ReleasedMusicModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'promo' && (
                  <PromoPitchModule
                    user={user}
                    profile={profile}
                    data={workspace}
                    onNavigate={setActiveTab}
                  />
                )}
                {activeTab === 'royalties' && (
                  <RoyaltiesModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'wallet' && (
                  <WalletModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'affiliates' && (
                  <AffiliatesModule
                    user={user}
                    profile={profile}
                    isAdmin={isAdmin}
                    data={workspace}
                    onNavigate={setActiveTab}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'subscriptions' && (
                  <SubscriptionsModule
                    user={user}
                    isAdmin={isAdmin}
                    data={workspace}
                    onRefresh={handleRefreshAll}
                  />
                )}
                {activeTab === 'agents' && (
                  <AiAgentsModule
                    user={user}
                    profile={profile}
                    data={workspace}
                    onNavigate={setActiveTab}
                  />
                )}
                {activeTab === 'gmail' && (
                  <GmailModule profile={profile} data={workspace} />
                )}
                {activeTab === 'admin' && isAdmin && (
                  <AdminModule
                    user={user}
                    onRefreshParent={handleRefreshAll}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPaletteModal
        open={commandPaletteOpen}
        isAdmin={isAdmin}
        data={workspace}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={setActiveTab}
        onShowPortal={onShowPortal}
      />

      {/* Global Floating Keila AI Payment & Currency Assistant */}
      <KeilaFloatingChat
        onOpenSubscriptions={() => setActiveTab('subscriptions')}
      />
    </div>
  );
}
