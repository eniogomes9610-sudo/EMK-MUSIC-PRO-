'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ShieldAlert,
  Disc3,
  Landmark,
  Wallet,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import type { ProfileDoc } from '@/lib/emk-types';
import { computeLedgerSummary, formatUsd } from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';

interface WorkspaceAlertsCenterProps {
  profile: ProfileDoc | null;
  data: WorkspaceSnapshot;
  onNavigate: (tab: string) => void;
}

interface WorkspaceAlertItem {
  id: string;
  title: string;
  detail: string;
  targetTab: string;
  actionLabel: string;
  tone: 'amber' | 'emerald' | 'sky';
  icon: React.ComponentType<{ className?: string }>;
}

export function WorkspaceAlertsCenter({
  profile,
  data,
  onNavigate,
}: WorkspaceAlertsCenterProps) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const alerts = useMemo<WorkspaceAlertItem[]>(() => {
    const items: WorkspaceAlertItem[] = [];
    const ledgerSummary = computeLedgerSummary(data.ledger);

    if (
      !profile?.verificationStatus ||
      profile.verificationStatus === 'unverified' ||
      profile.verificationStatus === 'rejected'
    ) {
      items.push({
        id: 'kyc_required',
        title:
          profile?.verificationStatus === 'rejected'
            ? 'KYC precisa de reenvio'
            : 'Verificação KYC pendente',
        detail:
          'Submete o teu BI, Passaporte ou NIF para habilitar levantamentos e validação formal.',
        targetTab: 'accounts',
        actionLabel: 'Verificar KYC',
        tone: 'amber',
        icon: ShieldAlert,
      });
    }

    const pendingIbanSubs = data.subscriptions.filter(
      (s) => s.status === 'pending_approval'
    );
    if (pendingIbanSubs.length > 0) {
      items.push({
        id: 'iban_pending',
        title: `${pendingIbanSubs.length} ativação IBAN a aguardar comprovativo`,
        detail:
          'Submete o comprovativo de transferência bancária na Carteira EMK para confirmação pela Keila.',
        targetTab: 'wallet',
        actionLabel: 'Validar IBAN',
        tone: 'amber',
        icon: Landmark,
      });
    }

    const draftReleases = data.releases.filter((r) => r.status === 'draft');
    if (draftReleases.length > 0) {
      items.push({
        id: 'draft_releases',
        title: `${draftReleases.length} lançamento(s) ainda em rascunho`,
        detail:
          'Confirma o master WAV/FLAC e os metadados no Estúdio antes de despachar para as DSPs.',
        targetTab: 'studio',
        actionLabel: 'Rever Estúdio',
        tone: 'sky',
        icon: Disc3,
      });
    }

    const activePayouts = data.payouts.filter(
      (p) => p.status === 'requested' || p.status === 'under_review'
    );
    if (activePayouts.length > 0) {
      items.push({
        id: 'payouts_review',
        title: `${activePayouts.length} levantamento(s) em análise`,
        detail:
          'Acompanha o estado de aprovação e referência contabilística na Carteira EMK.',
        targetTab: 'wallet',
        actionLabel: 'Ver Carteira',
        tone: 'sky',
        icon: Wallet,
      });
    }

    if (ledgerSummary.availableBalance >= 10) {
      items.push({
        id: 'balance_ready',
        title: `Saldo disponível para levantamento: ${formatUsd(ledgerSummary.availableBalance)}`,
        detail:
          'Já atingiste o mínimo de $10.00 USD para solicitar transferência por IBAN, Multicaixa ou Wise.',
        targetTab: 'wallet',
        actionLabel: 'Levantar',
        tone: 'emerald',
        icon: Wallet,
      });
    }

    return items;
  }, [profile, data.subscriptions, data.releases, data.payouts, data.ledger]);

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Abrir alertas operacionais da conta"
        aria-expanded={open}
        className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-lg hover:border-zinc-700 hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="hidden sm:inline">Alertas</span>
        <span className="font-mono tabular-nums text-amber-400 font-semibold">
          {alerts.length}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-zinc-950 border border-zinc-800 shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-100">
              Alertas Operacionais da Conta
            </span>
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
              {alerts.length} ativo(s)
            </span>
          </div>

          {alerts.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto" />
              <p className="text-xs font-medium text-zinc-200">
                Tudo em dia na tua conta EMK
              </p>
              <p className="text-[11px] text-zinc-500">
                Sem pendências de KYC, comprovativos IBAN ou lançamentos em rascunho.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80 max-h-80 overflow-y-auto">
              {alerts.map((item) => {
                const Icon = item.icon;
                const iconColor =
                  item.tone === 'emerald'
                    ? 'text-emerald-400'
                    : item.tone === 'sky'
                      ? 'text-sky-400'
                      : 'text-amber-400';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.targetTab);
                      setOpen(false);
                    }}
                    className="w-full p-4 text-left hover:bg-zinc-900/90 transition-colors flex items-start gap-3 cursor-pointer"
                  >
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-zinc-100">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        {item.detail}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 pt-0.5">
                        {item.actionLabel}
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
