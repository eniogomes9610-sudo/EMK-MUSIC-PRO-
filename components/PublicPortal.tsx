'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Disc3,
  Globe,
  ShieldCheck,
  Wallet,
  Scale,
  Layers,
  Building2,
  Check,
  Lock,
  Facebook,
  Instagram,
} from 'lucide-react';
import { EMK_PLANS, formatNumber, formatUsd } from '@/lib/emk-types';
import { GlobalNetworkSection } from './GlobalNetworkSection';
import { PublicReleasedShowcase } from './PublicReleasedShowcase';

interface PublicPortalProps {
  isAuthenticated: boolean;
  signingIn: boolean;
  authError: string | null;
  onEnterPlatform: () => void;
}

const SEVEN_MODULES = [
  {
    index: '01.',
    title: 'Contas EMK',
    summary:
      'Registo autenticado, perfis de artista e editora, gestão de equipas com permissões granulares e fluxo de verificação de identidade (KYC).',
    tables: 'profiles · artists · labels · artist_members',
    icon: Building2,
    span: 'lg:col-span-2',
  },
  {
    index: '02.',
    title: 'Estúdio de Artista',
    summary:
      'Catálogo completo de singles, EPs e álbuns com validação técnica de masters (WAV/FLAC 44.1kHz+), capas, códigos ISRC/UPC e créditos de compositores.',
    tables: 'releases · tracks · contributors',
    icon: Disc3,
    span: 'lg:col-span-1',
  },
  {
    index: '03.',
    title: 'Motor de Distribuição',
    summary:
      'Validação pré-envio de metadados, fila de entregas multi-DSP em ambiente Sandbox, atualizações e gestão formal de retiradas (Takedowns).',
    tables: 'distribution_deliveries',
    icon: Globe,
    span: 'lg:col-span-1',
  },
  {
    index: '04.',
    title: 'Royalty Manager',
    summary:
      'Contratos de divisão percentual por faixa ou lançamento, importação de relatórios das lojas e reconciliação contabilística automática.',
    tables: 'royalty_splits · store_reports',
    icon: Scale,
    span: 'lg:col-span-2',
  },
  {
    index: '05.',
    title: 'Carteira EMK & Ledger Imutável',
    summary:
      'Cada receita, comissão, divisão e levantamento gera um movimento contabilístico imutável. O saldo é sempre calculado por reconciliação verificável.',
    tables: 'royalty_ledger · payout_requests',
    icon: Wallet,
    span: 'lg:col-span-2',
  },
  {
    index: '06.',
    title: 'Gerenciador de Assinaturas',
    summary:
      'Modelo híbrido flexível com planos de assinatura ou pagamento avulso por lançamento, preparado para canais locais de Angola e internacionais.',
    tables: 'subscriptions · transactions',
    icon: Layers,
    span: 'lg:col-span-1',
  },
  {
    index: '07.',
    title: 'Controle de Administração',
    summary:
      'Consola executiva EMK Business para aprovação de KYC, liquidação ou estorno de levantamentos, moderação de catálogo e auditoria imutável.',
    tables: 'audit_logs · admins',
    icon: ShieldCheck,
    span: 'lg:col-span-3',
  },
];

const INFRASTRUCTURE_COSTS = [
  {
    service: 'Código-fonte & Repositório (EMK Business)',
    initial: '$0',
    production: '$0 plano base',
    note: 'Propriedade tecnológica integral e controlo de versões',
  },
  {
    service: 'Aplicação Web / API (Next.js + TypeScript)',
    initial: '$0',
    production: 'Desde $20/mês',
    note: 'Arquitetura escalável preparada para alto volume global',
  },
  {
    service: 'Base de Dados & Autenticação (Cloud / Firestore)',
    initial: '$0 (Spark)',
    production: 'Conforme utilização',
    note: 'Regras de segurança Zero-Trust e ledger imutável ativo',
  },
  {
    service: 'Agregador de Distribuição (ex: LabelGrid API)',
    initial: 'Modo Sandbox ($0)',
    production: 'A negociar',
    note: 'Distribuição comercial ativada apenas após acordo formal',
  },
  {
    service: 'Gateway de Pagamentos (Angola + Internacional)',
    initial: 'Simulação ($0)',
    production: 'Por transação',
    note: 'Análise dedicada para canais angolanos e recebimento global',
  },
];

export function PublicPortal({
  isAuthenticated,
  signingIn,
  authError,
  onEnterPlatform,
}: PublicPortalProps) {
  const [streams, setStreams] = useState(0);
  const [planSharePct, setPlanSharePct] = useState<85 | 95 | 100>(100);
  const [collaboratorSplitPct, setCollaboratorSplitPct] = useState(0);
  const [copiedPortalLink, setCopiedPortalLink] = useState(false);
  const portalOrigin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin || 'https://emk-music-pro.app',
    () => 'https://emk-music-pro.app'
  );

  const facebookPortalShare = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    `${portalOrigin}/?utm_source=facebook&utm_medium=social`
  )}&quote=${encodeURIComponent(
    'EMK MUSIC PRO — Distribuição musical mundial em 150+ territórios e gestão transparente de royalties.'
  )}`;

  const handleCopyPortalForInstagram = async () => {
    try {
      await navigator.clipboard.writeText(
        `EMK MUSIC PRO — Distribuição musical mundial em 150+ territórios.\n\n🔗 ${portalOrigin}/?utm_source=instagram&utm_medium=social`
      );
      setCopiedPortalLink(true);
      setTimeout(() => setCopiedPortalLink(false), 1800);
    } catch {
      setCopiedPortalLink(false);
    }
  };

  // Average blended global DSP rate (~$0.0038/stream)
  const grossUsd = streams * 0.0038;
  const platformFeeUsd = grossUsd * ((100 - planSharePct) / 100);
  const netAfterFeeUsd = grossUsd - platformFeeUsd;
  const collaboratorUsd = netAfterFeeUsd * (collaboratorSplitPct / 100);
  const artistNetUsd = netAfterFeeUsd - collaboratorUsd;

  return (
    <div className="min-h-screen text-zinc-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-zinc-950/80 backdrop-blur-xl border-b border-cyan-500/15">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className="text-base font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0"
          >
            EMK MUSIC <span className="text-cyan-400">PRO</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
            <a
              href="#lancamentos"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Lançamentos
            </a>
            <a
              href="#modulos"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Módulos
            </a>
            <a
              href="#rede-global"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Rede Global
            </a>
            <a
              href="#simulador"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Royalties
            </a>
            <a
              href="#planos"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onEnterPlatform}
              disabled={signingIn}
              className="emk-cta-primary px-4 py-2 text-sm rounded-lg disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn
                ? 'A autenticar...'
                : isAuthenticated
                  ? 'Abrir Estúdio'
                  : 'Entrar com Google'}
            </button>
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-7xl mx-auto px-6 pt-4">
          <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-800/70 text-sm text-rose-200">
            {authError}
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section id="inicio" className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7 flex flex-col justify-center space-y-6"
          >
            <div className="flex items-center gap-2 text-xs text-cyan-400 font-medium tracking-wide">
              <span>EMK Business</span>
              <span aria-hidden="true">·</span>
              <span>Distribuição Mundial</span>
              <span aria-hidden="true">·</span>
              <span>Construção Tecnológica $0</span>
            </div>

            <h1 className="text-[clamp(2.25rem,4vw,3.65rem)] font-bold leading-[1.08] tracking-tight text-zinc-50 text-balance">
              Distribuição musical mundial.{' '}
              <span className="text-cyan-400">Gestão inteligente de royalties.</span>
            </h1>

            <p className="text-base lg:text-lg text-zinc-400 leading-relaxed max-w-2xl">
              Independência real para artistas e editoras. Uma plataforma própria controlada pela EMK Business com catálogo técnico, contratos de divisão, ledger financeiro imutável e separação rigorosa entre ambiente de construção tecnológica e ativação comercial.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onEnterPlatform}
                disabled={signingIn}
                className="emk-cta-primary inline-flex items-center gap-2.5 px-6 py-3 text-sm rounded-lg disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <span>
                  {isAuthenticated
                    ? 'Aceder ao Painel EMK'
                    : 'Iniciar no Estúdio de Artista'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <a
                href="#modulos"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-zinc-200 border border-cyan-500/25 bg-zinc-900/50 rounded-lg hover:border-cyan-400/50 hover:bg-zinc-900 transition-colors whitespace-nowrap"
              >
                Explorar os 7 Módulos
              </a>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="lg:col-span-5"
          >
            <div className="relative h-full min-h-[340px] lg:min-h-[420px] rounded-xl overflow-hidden border border-cyan-500/20 bg-zinc-900 shadow-[0_24px_60px_rgba(3,10,28,0.65)]">
              <Image
                src="/assets/aistudio/emk_music_pro_1878afad.jpg"
                alt="EMK MUSIC PRO — Identidade institucional EMK Business"
                fill
                sizes="(max-width: 1024px) 100vw, 42vw"
                priority
                referrerPolicy="no-referrer"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-cyan-400 font-medium">
                    Produto Tecnológico Próprio
                  </p>
                  <p className="text-base font-semibold text-zinc-50 mt-0.5">
                    EMK MUSIC PRO
                  </p>
                </div>
                <p className="text-xs font-mono text-zinc-300 tabular-nums">
                  7 Módulos · 15 Tabelas
                </p>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Full-Width Key Architectural Proof Strip */}
        <div className="mt-14 pt-8 border-t border-cyan-500/15 grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-cyan-400">
              190+
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Territórios preparados na matriz de entrega DSP
            </p>
          </div>
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-400">
              100%
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Rastreabilidade contabilística no ledger imutável
            </p>
          </div>
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-50">
              15
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Entidades estruturadas com controlo de acesso RBAC
            </p>
          </div>
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
              $0
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Custo inicial de subscrição na fase de construção
            </p>
          </div>
        </div>
      </section>

      {/* Public Showcase of Launched Releases */}
      <PublicReleasedShowcase onEnterPlatform={onEnterPlatform} />

      {/* 7 Modules Architecture Grid */}
      <section id="modulos" className="border-t border-cyan-500/15 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl space-y-3 mb-12">
            <p className="text-xs text-cyan-400 font-medium">
              Arquitetura Modular EMK
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-zinc-50 text-balance">
              Sete módulos integrados do estúdio à auditoria financeira
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Cada módulo opera sobre a mesma fundação de dados com validação rigorosa, separando a operação do artista, a contabilidade de royalties e a governação administrativa.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {SEVEN_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.index}
                  className={`${mod.span} p-6 rounded-xl emk-glass hover:border-cyan-400/35 transition-colors flex flex-col justify-between gap-6`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-mono font-semibold text-cyan-400 tabular-nums">
                        {mod.index}
                      </span>
                      <Icon className="w-4 h-4 text-cyan-400/70" />
                    </div>
                    <h3 className="text-lg font-semibold text-zinc-50">
                      {mod.title}
                    </h3>
                    <p className="text-sm text-zinc-400 leading-relaxed">
                      {mod.summary}
                    </p>
                  </div>
                  <p className="text-xs font-mono text-zinc-500 pt-3 border-t border-zinc-800/70">
                    {mod.tables}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Global Distribution Network: 150+ Territories & Partner Stores */}
      <GlobalNetworkSection onEnterPlatform={onEnterPlatform} />

      {/* Interactive Royalty Split & Ledger Simulator */}
      <section id="simulador" className="border-t border-cyan-500/15 py-20 bg-zinc-900/25">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-xs text-cyan-400 font-medium">
                Segurança Financeira e Transparência
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-zinc-50 text-balance">
                Simule a divisão e os lançamentos no ledger imutável
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Na EMK MUSIC PRO nunca guardamos apenas um número editável de saldo. Cada relatório de loja gera movimentos rastreáveis de receita bruta, comissão aplicável e alocação contratual a produtores ou compositores.
              </p>

              <div className="space-y-5 pt-2">
                <div>
                  <div className="flex items-center justify-between text-sm mb-2">
                    <label htmlFor="sim-streams" className="text-zinc-300 font-medium">
                      Volume mensal estimado de streams
                    </label>
                    <span className="font-mono font-semibold text-cyan-400 tabular-nums">
                      {formatNumber(streams)}
                    </span>
                  </div>
                  <input
                    id="sim-streams"
                    type="range"
                    min={0}
                    max={2000000}
                    step={10000}
                    value={streams}
                    onChange={(e) => setStreams(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>

                <div>
                  <span className="block text-sm text-zinc-300 font-medium mb-2">
                    Retenção de royalties do plano
                  </span>
                  <div className="grid grid-cols-3 gap-2 p-1 bg-zinc-950/90 border border-zinc-800 rounded-lg">
                    {([85, 95, 100] as const).map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setPlanSharePct(pct)}
                        className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          planSharePct === pct
                            ? 'bg-cyan-400 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                      >
                        {pct}% Artista
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-sm mb-2">
                    <label htmlFor="sim-split" className="text-zinc-300 font-medium">
                      Quota de produtores / co-autores
                    </label>
                    <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                      {collaboratorSplitPct}%
                    </span>
                  </div>
                  <input
                    id="sim-split"
                    type="range"
                    min={0}
                    max={80}
                    step={5}
                    value={collaboratorSplitPct}
                    onChange={(e) => setCollaboratorSplitPct(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 emk-glass rounded-xl p-6 lg:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                <div>
                  <h3 className="text-base font-semibold text-zinc-50">
                    Pré-visualização do Ledger Contabilístico
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Taxa média global de referência: $0,0038 por stream
                  </p>
                </div>
                <span className="text-xs font-mono text-cyan-400">
                  USD · Imutável
                </span>
              </div>

              <div className="divide-y divide-zinc-800/80 text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-zinc-200">
                      Crédito bruto DSP reconciliado
                    </p>
                    <p className="text-xs text-zinc-500">
                      royalty_credit · {formatNumber(streams)} streams
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    +{formatUsd(grossUsd)}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-zinc-200">
                      Comissão operacional EMK ({100 - planSharePct}%)
                    </p>
                    <p className="text-xs text-zinc-500">
                      platform_commission
                    </p>
                  </div>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    -{formatUsd(platformFeeUsd)}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-zinc-200">
                      Alocação contratual a colaboradores ({collaboratorSplitPct}%)
                    </p>
                    <p className="text-xs text-zinc-500">
                      split_allocation
                    </p>
                  </div>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    -{formatUsd(collaboratorUsd)}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-zinc-400">
                    Saldo líquido disponível na Carteira EMK
                  </p>
                  <p className="text-3xl font-bold font-mono text-amber-400 tabular-nums mt-1">
                    {formatUsd(artistNetUsd)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onEnterPlatform}
                  className="emk-cta-primary px-5 py-2.5 text-sm rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Testar na Carteira Real
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing & Hybrid Model */}
      <section id="planos" className="border-t border-cyan-500/15 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl space-y-3 mb-12">
            <p className="text-xs text-cyan-400 font-medium">
              Modelo Híbrido: Assinatura + Pagamento por Lançamento
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-zinc-50 text-balance">
              Planos desenhados para independência real
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Durante a fase de construção tecnológica nenhuma cobrança comercial é ativada automaticamente. Todos os fluxos operam em modo gratuito/simulação até autorização expressa da EMK Business.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {EMK_PLANS.map((plan) => (
              <div
                key={plan.code}
                className={`p-6 rounded-xl border flex flex-col justify-between gap-6 ${
                  plan.code === 'artist_pro'
                    ? 'emk-glass border-cyan-400/50 shadow-[0_12px_40px_rgba(34,211,238,0.12)]'
                    : 'emk-glass border-zinc-800/90'
                }`}
              >
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-50">
                      {plan.name}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">{plan.audience}</p>
                  </div>
                  <p className="text-2xl font-bold font-mono text-zinc-50 tabular-nums">
                    {plan.priceLabel}
                  </p>
                  <ul className="space-y-2.5 pt-2 border-t border-zinc-800/80">
                    {plan.limits.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed"
                      >
                        <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onEnterPlatform}
                  className={`w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    plan.code === 'artist_pro'
                      ? 'emk-cta-primary'
                      : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                  }`}
                >
                  {plan.priceUsd === 0
                    ? 'Começar Gratuitamente'
                    : 'Simular Plano no Painel'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Infrastructure & Financial Governance */}
      <section id="infraestrutura" className="border-t border-cyan-500/15 py-20 bg-zinc-900/20">
        <div className="max-w-7xl mx-auto px-6 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs text-amber-400 font-medium">
                Regra Financeira EMK Business
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-zinc-50 text-balance">
                Construção tecnológica separada da distribuição comercial
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Nenhum serviço pago, contrato de agregador ou gateway comercial é ativado sem apresentação prévia de custos e aprovação explícita.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <Lock className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Gate comercial ativo — $0 comprometido nesta etapa</span>
            </div>
          </div>

          <div className="overflow-x-auto emk-glass rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                  <th className="py-3.5 px-5 font-medium">Componente</th>
                  <th className="py-3.5 px-5 font-medium">Fase Inicial</th>
                  <th className="py-3.5 px-5 font-medium">Escala / Produção</th>
                  <th className="py-3.5 px-5 font-medium">Diretriz Comercial</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-sm">
                {INFRASTRUCTURE_COSTS.map((row) => (
                  <tr key={row.service} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3.5 px-5 font-medium text-zinc-100">
                      {row.service}
                    </td>
                    <td className="py-3.5 px-5 font-mono text-emerald-400 tabular-nums">
                      {row.initial}
                    </td>
                    <td className="py-3.5 px-5 font-mono text-zinc-300 tabular-nums">
                      {row.production}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-zinc-400">
                      {row.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Quiet Executive Footer */}
      <footer className="border-t border-zinc-800/80 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2 text-zinc-300 font-medium">
            <span>EMK MUSIC PRO</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-500 font-normal">
              Tecnologia própria controlada pela EMK Business
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={facebookPortalShare}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-blue-500/60 hover:text-blue-300 transition-colors"
            >
              <Facebook className="w-3.5 h-3.5 text-blue-400" />
              <span>Partilhar no Facebook</span>
            </a>
            <button
              type="button"
              onClick={handleCopyPortalForInstagram}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-pink-500/60 hover:text-pink-300 transition-colors cursor-pointer"
            >
              {copiedPortalLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Link Copiado p/ Instagram</span>
                </>
              ) : (
                <>
                  <Instagram className="w-3.5 h-3.5 text-pink-400" />
                  <span>Copiar Link p/ Instagram</span>
                </>
              )}
            </button>
          </div>

          <p>
            © {new Date().getFullYear()} EMK Business. Distribuição mundial e gestão de royalties.
          </p>
        </div>
      </footer>
    </div>
  );
}
