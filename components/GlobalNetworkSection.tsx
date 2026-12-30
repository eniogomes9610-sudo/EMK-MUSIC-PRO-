'use client';

import React, { useState } from 'react';
import {
  Globe,
  Search,
  Check,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import {
  PARTNER_STORES,
  STORE_CATEGORY_TABS,
  TERRITORY_REGIONS,
  TOTAL_SUPPORTED_TERRITORIES,
  type StoreCategory,
  type TerritoryRegion,
} from '@/lib/global-network-data';

interface GlobalNetworkSectionProps {
  onEnterPlatform: () => void;
}

const PREVIEW_COUNTRY_COUNT = 24;

export function GlobalNetworkSection({
  onEnterPlatform,
}: GlobalNetworkSectionProps) {
  const [storeCategory, setStoreCategory] = useState<StoreCategory>('all');
  const [storeQuery, setStoreQuery] = useState('');
  const [activeRegionId, setActiveRegionId] =
    useState<TerritoryRegion['id']>('africa_palop');
  const [territoryQuery, setTerritoryQuery] = useState('');
  const [showAllTerritories, setShowAllTerritories] = useState(false);

  const normalizedStoreQuery = storeQuery.trim().toLowerCase();
  const filteredStores = PARTNER_STORES.filter((store) => {
    const matchesCategory =
      storeCategory === 'all' || store.category === storeCategory;
    if (!matchesCategory) return false;
    if (!normalizedStoreQuery) return true;
    return (
      store.name.toLowerCase().includes(normalizedStoreQuery) ||
      store.categoryLabel.toLowerCase().includes(normalizedStoreQuery) ||
      store.reach.toLowerCase().includes(normalizedStoreQuery) ||
      store.monetization.toLowerCase().includes(normalizedStoreQuery)
    );
  });

  const normalizedTerritoryQuery = territoryQuery.trim().toLowerCase();
  const activeRegion =
    TERRITORY_REGIONS.find((r) => r.id === activeRegionId) ||
    TERRITORY_REGIONS[0];

  // When searching territories, search across all 172 countries simultaneously
  const globalTerritoryMatches = normalizedTerritoryQuery
    ? TERRITORY_REGIONS.flatMap((region) =>
        region.countries
          .filter((c) => c.toLowerCase().includes(normalizedTerritoryQuery))
          .map((country) => ({ country, regionName: region.name }))
      )
    : [];

  const visibleRegionCountries = showAllTerritories
    ? activeRegion.countries
    : activeRegion.countries.slice(0, PREVIEW_COUNTRY_COUNT);

  return (
    <section
      id="rede-global"
      className="border-t border-zinc-800/80 py-20 bg-zinc-900/20"
    >
      <div className="max-w-7xl mx-auto px-6 space-y-12">
        {/* Section Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs text-amber-400 font-medium">
              Rede Global de Distribuição EMK MUSIC PRO
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-zinc-50 text-balance">
              {TOTAL_SUPPORTED_TERRITORIES} territórios e {PARTNER_STORES.length}{' '}
              lojas parceiras num único catálogo
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Entrega direta em padrão internacional DDEX ERN 4.3 para as principais plataformas de streaming, redes sociais, áudio Hi-Res e mercados africanos e lusófonos, com rastreabilidade por país no Royalty Manager.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-300 shrink-0">
            <Globe className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Angola · PALOP · Europa · Américas · Ásia · MENA</span>
          </div>
        </div>

        {/* Network Coverage Proof Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-6 border-y border-zinc-800/80">
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-400">
              {TOTAL_SUPPORTED_TERRITORIES}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Países e territórios listados em 5 regiões globais
            </p>
          </div>
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-100">
              {PARTNER_STORES.length}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Lojas DSP, redes sociais UGC e canais Hi-Res
            </p>
          </div>
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-100">
              24–72h
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Janela técnica de ingestão após validação de master
            </p>
          </div>
          <div>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
              DDEX 4.3
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Metadados ISRC/UPC e créditos compatíveis com lojas
            </p>
          </div>
        </div>

        {/* Part 1: Interactive Partner Stores (DSP) Directory */}
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-zinc-100">
                01. Lojas Parceiras & Redes Sociais Suportadas
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Filtra por categoria ou pesquisa qualquer loja para consultar alcance geográfico e tipo de monetização.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                placeholder="Pesquisar loja (ex: Spotify, TikTok)..."
                aria-label="Pesquisar loja parceira"
                className="w-full pl-9 pr-8 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
              {storeQuery && (
                <button
                  type="button"
                  onClick={() => setStoreQuery('')}
                  aria-label="Limpar pesquisa de lojas"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Category Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-900 border border-zinc-800 rounded-lg w-fit max-w-full">
            {STORE_CATEGORY_TABS.map((tab) => {
              const active = storeCategory === tab.id;
              const count =
                tab.id === 'all'
                  ? PARTNER_STORES.length
                  : PARTNER_STORES.filter((s) => s.category === tab.id).length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStoreCategory(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>

          {filteredStores.length === 0 ? (
            <div className="p-8 rounded-xl bg-zinc-900/60 border border-zinc-800 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-200">
                Nenhuma loja encontrada para &ldquo;{storeQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStoreQuery('');
                  setStoreCategory('all');
                }}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                Mostrar todas as {PARTNER_STORES.length} lojas parceiras
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredStores.map((store) => (
                <div
                  key={store.id}
                  className="p-5 rounded-xl bg-zinc-900/70 border border-zinc-800/90 flex flex-col justify-between gap-3 hover:border-zinc-700 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h4 className="text-sm font-semibold text-zinc-100">
                        {store.name}
                      </h4>
                      <span className="text-[11px] font-mono text-amber-400 tabular-nums whitespace-nowrap shrink-0">
                        {store.deliveryWindow}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500">
                      {store.categoryLabel}
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-zinc-300">{store.reach}</span>
                    </p>
                    <p className="text-xs text-zinc-400 leading-relaxed pt-1">
                      {store.monetization}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Part 2: Interactive 150+ Territories Explorer */}
        <div className="pt-6 border-t border-zinc-800/80 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-zinc-100">
                02. Matriz Completa de {TOTAL_SUPPORTED_TERRITORIES} Territórios
                Suportados
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Seleciona uma região geográfica ou pesquisa diretamente o país onde pretendes distribuir o teu catálogo.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={territoryQuery}
                onChange={(e) => setTerritoryQuery(e.target.value)}
                placeholder="Pesquisar país (ex: Angola, Brasil)..."
                aria-label="Pesquisar território suportado"
                className="w-full pl-9 pr-8 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
              {territoryQuery && (
                <button
                  type="button"
                  onClick={() => setTerritoryQuery('')}
                  aria-label="Limpar pesquisa de territórios"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Region Segmented Tabs */}
          {!normalizedTerritoryQuery && (
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-900 border border-zinc-800 rounded-lg w-fit max-w-full">
              {TERRITORY_REGIONS.map((region) => {
                const active = activeRegionId === region.id;
                return (
                  <button
                    key={region.id}
                    type="button"
                    onClick={() => {
                      setActiveRegionId(region.id);
                      setShowAllTerritories(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {region.name} ({region.countries.length})
                  </button>
                );
              })}
            </div>
          )}

          {/* Territories Grid Surface */}
          <div className="p-6 rounded-xl bg-zinc-900/70 border border-zinc-800/90 space-y-5">
            {normalizedTerritoryQuery ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
                  <p className="text-xs font-semibold text-zinc-200">
                    Resultados globais para &ldquo;{territoryQuery}&rdquo;
                  </p>
                  <span className="text-xs font-mono text-amber-400 tabular-nums">
                    {globalTerritoryMatches.length} território(s) encontrado(s)
                  </span>
                </div>

                {globalTerritoryMatches.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-6 text-center">
                    Nenhum território correspondente encontrado. Verifica a grafia em Português.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-2.5">
                    {globalTerritoryMatches.map((match) => (
                      <div
                        key={`${match.regionName}-${match.country}`}
                        className="flex items-center justify-between gap-2 py-1.5 border-b border-zinc-800/60 text-xs"
                      >
                        <span className="text-zinc-100 font-medium truncate">
                          {match.country}
                        </span>
                        <span className="text-[11px] text-zinc-500 whitespace-nowrap shrink-0">
                          {match.regionName}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
                  <div>
                    <h4 className="text-sm font-semibold text-zinc-100">
                      {activeRegion.name}
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {activeRegion.highlightNote}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-amber-400 tabular-nums whitespace-nowrap shrink-0">
                    {activeRegion.countries.length} países ativos
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-5 gap-y-2">
                  {visibleRegionCountries.map((country) => (
                    <div
                      key={country}
                      className="flex items-center gap-1.5 py-1 text-xs text-zinc-300"
                    >
                      <Check className="w-3 h-3 text-amber-400/80 shrink-0" />
                      <span className="truncate">{country}</span>
                    </div>
                  ))}
                </div>

                {activeRegion.countries.length > PREVIEW_COUNTRY_COUNT && (
                  <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between gap-4">
                    <span className="text-xs text-zinc-500 font-mono tabular-nums">
                      A mostrar {visibleRegionCountries.length} de{' '}
                      {activeRegion.countries.length} territórios em{' '}
                      {activeRegion.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllTerritories((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {showAllTerritories ? (
                        <>
                          Mostrar menos
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Ver todos os {activeRegion.countries.length} países
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Network Conversion Strip */}
        <div className="p-6 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-zinc-100">
              Prepara o teu lançamento para {TOTAL_SUPPORTED_TERRITORIES}{' '}
              territórios sem custos iniciais
            </h3>
            <p className="text-xs text-zinc-400">
              Valida masters WAV/FLAC, gera ISRC/UPC e seleciona as lojas DSP diretamente no Motor de Distribuição EMK.
            </p>
          </div>
          <button
            type="button"
            onClick={onEnterPlatform}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Configurar Distribuição no Estúdio
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
