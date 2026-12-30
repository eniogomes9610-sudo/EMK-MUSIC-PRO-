'use client';

import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ShieldCheck,
  UserPlus,
  Building2,
  Users,
  CheckCircle2,
  Trash2,
  Pencil,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';
import type {
  ArtistDoc,
  ArtistMemberDoc,
  LabelDoc,
  ProfileDoc,
} from '@/lib/emk-types';
import type { WorkspaceSnapshot } from '@/lib/emk-store';
import {
  createArtist,
  createArtistMember,
  createLabel,
  deleteEntityDocument,
  submitKycVerification,
  updateArtist,
  updateArtistMember,
  updateLabel,
  updateProfileInfo,
} from '@/lib/emk-store';

interface AccountsModuleProps {
  user: User;
  profile: ProfileDoc | null;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}

const KYC_STATUS_MAP: Record<string, { label: string; tone: string }> = {
  unverified: { label: 'Não verificado', tone: 'text-zinc-400' },
  pending: { label: 'Em análise KYC', tone: 'text-amber-400' },
  verified: { label: 'Identidade Verificada', tone: 'text-emerald-400' },
  rejected: { label: 'Rejeitado — Reenviar', tone: 'text-rose-400' },
};

export function AccountsModule({
  user,
  profile,
  data,
  onRefresh,
}: AccountsModuleProps) {
  const [activeSubTab, setActiveSubTab] = useState<
    'profile' | 'artists' | 'labels' | 'team'
  >('profile');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Profile form
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [stageName, setStageName] = useState(profile?.stageName || '');
  const [country, setCountry] = useState(profile?.country || 'Angola');
  const [accountType, setAccountType] = useState<'artist' | 'label'>(
    profile?.accountType || 'artist'
  );
  const [bio, setBio] = useState(profile?.bio || '');
  const [kycRef, setKycRef] = useState(profile?.kycDocumentRef || '');

  // Artist create form
  const [artistName, setArtistName] = useState('');
  const [artistGenre, setArtistGenre] = useState('Afrobeat / Kizomba');
  const [artistCountry, setArtistCountry] = useState('Angola');
  const [artistLabelId, setArtistLabelId] = useState('');

  // Artist inline edit state
  const [editingArtistId, setEditingArtistId] = useState<string | null>(null);
  const [editArtistName, setEditArtistName] = useState('');
  const [editArtistGenre, setEditArtistGenre] = useState('');
  const [editArtistCountry, setEditArtistCountry] = useState('');
  const [editArtistLabelId, setEditArtistLabelId] = useState('');
  const [editArtistSpotify, setEditArtistSpotify] = useState('');
  const [editArtistApple, setEditArtistApple] = useState('');
  const [editArtistStatus, setEditArtistStatus] = useState<
    'active' | 'archived'
  >('active');

  // Label create form
  const [labelName, setLabelName] = useState('');
  const [labelCountry, setLabelCountry] = useState('Angola');
  const [labelCode, setLabelCode] = useState('');

  // Label inline edit state
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [editLabelName, setEditLabelName] = useState('');
  const [editLabelCountry, setEditLabelCountry] = useState('');
  const [editLabelCode, setEditLabelCode] = useState('');
  const [editLabelStatus, setEditLabelStatus] = useState<'active' | 'archived'>(
    'active'
  );

  // Member create form
  const [memberArtistId, setMemberArtistId] = useState(
    data.artists[0]?.id || ''
  );
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<
    'manager' | 'producer' | 'accountant' | 'viewer'
  >('manager');

  // Member inline edit state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberRole, setEditMemberRole] = useState<
    'manager' | 'producer' | 'accountant' | 'viewer'
  >('manager');
  const [editMemberStatus, setEditMemberStatus] = useState<
    'invited' | 'active' | 'revoked'
  >('active');

  const kycInfo =
    KYC_STATUS_MAP[profile?.verificationStatus || 'unverified'] ||
    KYC_STATUS_MAP.unverified;

  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await fn();
      await onRefresh();
      setFeedback(successMessage);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a operação. Tenta novamente.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(
      () =>
        updateProfileInfo(user, {
          displayName,
          stageName,
          country,
          bio,
          accountType,
        }),
      'Perfil da Conta EMK atualizado com sucesso.'
    );
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycRef.trim()) return;
    await runAction(
      () => submitKycVerification(user, kycRef.trim()),
      'Referência KYC submetida para validação administrativa.'
    );
  };

  const handleCreateArtist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artistName.trim()) return;
    await runAction(async () => {
      await createArtist(user, {
        name: artistName,
        primaryGenre: artistGenre,
        country: artistCountry,
        labelId: artistLabelId || undefined,
      });
      setArtistName('');
    }, `Artista "${artistName.trim()}" criado com sucesso.`);
  };

  const startEditArtist = (art: ArtistDoc) => {
    setEditingArtistId(art.id);
    setEditArtistName(art.name);
    setEditArtistGenre(art.primaryGenre);
    setEditArtistCountry(art.country);
    setEditArtistLabelId(art.labelId || '');
    setEditArtistSpotify(art.spotifyUri || '');
    setEditArtistApple(art.appleArtistId || '');
    setEditArtistStatus(art.status);
  };

  const handleSaveArtistEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArtistId || !editArtistName.trim()) return;
    await runAction(async () => {
      await updateArtist(user, editingArtistId, {
        name: editArtistName,
        primaryGenre: editArtistGenre,
        country: editArtistCountry,
        labelId: editArtistLabelId || undefined,
        spotifyUri: editArtistSpotify || undefined,
        appleArtistId: editArtistApple || undefined,
        status: editArtistStatus,
      });
      setEditingArtistId(null);
    }, `Artista "${editArtistName.trim()}" atualizado com sucesso.`);
  };

  const handleCreateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labelName.trim()) return;
    await runAction(async () => {
      await createLabel(user, {
        name: labelName,
        taxCountry: labelCountry,
        registrationCode: labelCode || undefined,
      });
      setLabelName('');
      setLabelCode('');
    }, `Editora "${labelName.trim()}" criada com sucesso.`);
  };

  const startEditLabel = (lbl: LabelDoc) => {
    setEditingLabelId(lbl.id);
    setEditLabelName(lbl.name);
    setEditLabelCountry(lbl.taxCountry);
    setEditLabelCode(lbl.registrationCode || '');
    setEditLabelStatus(lbl.status);
  };

  const handleSaveLabelEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLabelId || !editLabelName.trim()) return;
    await runAction(async () => {
      await updateLabel(user, editingLabelId, {
        name: editLabelName,
        taxCountry: editLabelCountry,
        registrationCode: editLabelCode || undefined,
        status: editLabelStatus,
      });
      setEditingLabelId(null);
    }, `Editora "${editLabelName.trim()}" atualizada com sucesso.`);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetArtist =
      data.artists.find((a) => a.id === memberArtistId) || data.artists[0];
    if (!targetArtist || !memberName.trim() || !memberEmail.trim()) return;
    await runAction(async () => {
      await createArtistMember(user, {
        artistId: targetArtist.id,
        artistName: targetArtist.name,
        memberName,
        memberEmail,
        role: memberRole,
      });
      setMemberName('');
      setMemberEmail('');
    }, `Membro "${memberName.trim()}" adicionado à equipa.`);
  };

  const startEditMember = (m: ArtistMemberDoc) => {
    setEditingMemberId(m.id);
    setEditMemberName(m.memberName);
    setEditMemberRole(m.role);
    setEditMemberStatus(m.status);
  };

  const handleSaveMemberEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMemberId || !editMemberName.trim()) return;
    await runAction(async () => {
      await updateArtistMember(user, editingMemberId, {
        memberName: editMemberName,
        role: editMemberRole,
        status: editMemberStatus,
      });
      setEditingMemberId(null);
    }, `Membro "${editMemberName.trim()}" atualizado com sucesso.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">Contas EMK</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Gestão completa (Criar, Editar e Excluir) do titular, verificação
            KYC, artistas, editoras e equipa.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-lg overflow-x-auto">
          {(
            [
              ['profile', 'Perfil & KYC'],
              ['artists', `Artistas (${data.artists.length})`],
              ['labels', `Editoras (${data.labels.length})`],
              ['team', `Equipa (${data.members.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveSubTab(key);
                setConfirmDeleteId(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubTab === key
                  ? 'emk-cta-primary font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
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

      {activeSubTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 p-6 rounded-xl emk-glass space-y-5"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <h3 className="text-sm font-semibold text-zinc-100">
                Dados da Conta
              </h3>
              <span className="text-xs font-mono text-zinc-500">
                {profile?.email}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">
                  Nome Legal Completo
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">
                  Nome Artístico / Comercial
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">
                  País de Residência Fiscal
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Tipo de Conta</label>
                <select
                  value={accountType}
                  onChange={(e) =>
                    setAccountType(e.target.value as 'artist' | 'label')
                  }
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
                >
                  <option value="artist">Artista Independente</option>
                  <option value="label">Editora / Gravadora</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Biografia / Nota Institucional
              </label>
              <textarea
                rows={3}
                maxLength={600}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Breve apresentação artística ou da editora..."
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold emk-cta-primary rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'A guardar...' : 'Guardar Perfil'}
            </button>
          </form>

          {/* KYC Identity Verification Box */}
          <div className="lg:col-span-5 p-6 rounded-xl emk-glass space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Verificação de Identidade (KYC)
                </h3>
              </div>
              <span className={`text-xs font-semibold ${kycInfo.tone}`}>
                {kycInfo.label}
              </span>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              A verificação KYC protege a titularidade dos direitos musicais e
              habilita futuros levantamentos de royalties internacionais e em
              Angola.
            </p>

            {profile?.verificationStatus === 'verified' ? (
              <div className="p-4 rounded-lg bg-emerald-950/30 border border-emerald-800/50 text-xs text-emerald-300 space-y-1">
                <p className="font-semibold">
                  Titularidade confirmada pela EMK Business
                </p>
                <p className="text-emerald-400/80 font-mono">
                  Ref: {profile.kycDocumentRef || 'Verificação Administrativa'}
                </p>
              </div>
            ) : profile?.verificationStatus === 'pending' ? (
              <div className="p-4 rounded-lg bg-amber-950/30 border border-amber-800/50 text-xs text-amber-300 space-y-1">
                <p className="font-semibold">
                  Documentação em revisão pelo Controle de Administração
                </p>
                <p className="font-mono text-amber-400/80">
                  Ref submetida: {profile.kycDocumentRef}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitKyc} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">
                    Número de BI / Passaporte ou NIF da Editora
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={kycRef}
                    onChange={(e) => setKycRef(e.target.value)}
                    placeholder="Ex: BI-004829103LA042 ou NIF-5417..."
                    className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-xs font-semibold bg-zinc-100 text-zinc-950 rounded-lg hover:bg-white transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Submeter para Verificação KYC
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'artists' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateArtist}
            className="lg:col-span-5 p-6 rounded-xl emk-glass space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <UserPlus className="w-4 h-4 text-cyan-400" />
              <span>Registar Novo Artista</span>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Nome Artístico</label>
              <input
                type="text"
                required
                maxLength={120}
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                placeholder="Ex: Nzinga Soul"
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Género Principal</label>
              <input
                type="text"
                required
                maxLength={60}
                value={artistGenre}
                onChange={(e) => setArtistGenre(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">País</label>
              <input
                type="text"
                required
                maxLength={80}
                value={artistCountry}
                onChange={(e) => setArtistCountry(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            {data.labels.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">
                  Editora Associada (Opcional)
                </label>
                <select
                  value={artistLabelId}
                  onChange={(e) => setArtistLabelId(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
                >
                  <option value="">Independente (Sem editora)</option>
                  {data.labels.map((lbl) => (
                    <option key={lbl.id} value={lbl.id}>
                      {lbl.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold emk-cta-primary rounded-lg disabled:opacity-50 cursor-pointer"
            >
              Registar Artista
            </button>
          </form>

          <div className="lg:col-span-7 p-6 rounded-xl emk-glass space-y-4">
            <h3 className="text-sm font-semibold text-zinc-100">
              Artistas Registados ({data.artists.length})
            </h3>
            {data.artists.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Ainda não registaste artistas nesta conta.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800">
                {data.artists.map((art) => {
                  const isEditing = editingArtistId === art.id;
                  const isConfirmingDelete = confirmDeleteId === art.id;

                  if (isEditing) {
                    return (
                      <form
                        key={art.id}
                        onSubmit={handleSaveArtistEdit}
                        className="py-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            maxLength={120}
                            value={editArtistName}
                            onChange={(e) => setEditArtistName(e.target.value)}
                            placeholder="Nome artístico"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-cyan-500/40 rounded-lg text-zinc-100"
                          />
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={editArtistGenre}
                            onChange={(e) => setEditArtistGenre(e.target.value)}
                            placeholder="Género principal"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={editArtistCountry}
                            onChange={(e) =>
                              setEditArtistCountry(e.target.value)
                            }
                            placeholder="País"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                          <select
                            value={editArtistStatus}
                            onChange={(e) =>
                              setEditArtistStatus(
                                e.target.value as 'active' | 'archived'
                              )
                            }
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          >
                            <option value="active">Ativo</option>
                            <option value="archived">Arquivado</option>
                          </select>
                          <input
                            type="text"
                            maxLength={160}
                            value={editArtistSpotify}
                            onChange={(e) =>
                              setEditArtistSpotify(e.target.value)
                            }
                            placeholder="Spotify Artist URI (opcional)"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                          />
                          <input
                            type="text"
                            maxLength={160}
                            value={editArtistApple}
                            onChange={(e) => setEditArtistApple(e.target.value)}
                            placeholder="Apple Music Artist ID (opcional)"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingArtistId(null)}
                            className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={art.id}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-100 truncate">
                          {art.name}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {art.primaryGenre} · {art.country}
                          {art.spotifyUri ? ` · Spotify OK` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-medium ${
                            art.status === 'active'
                              ? 'text-emerald-400'
                              : 'text-zinc-500'
                          }`}
                        >
                          {art.status === 'active' ? 'Ativo' : 'Arquivado'}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditArtist(art)}
                          aria-label={`Editar artista ${art.name}`}
                          title="Editar artista"
                          className="p-1.5 text-zinc-400 hover:text-cyan-300 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(async () => {
                                  await deleteEntityDocument('artists', art.id);
                                  setConfirmDeleteId(null);
                                }, `Artista "${art.name}" excluído.`)
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-rose-500 text-zinc-950 rounded cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Excluir artista ${art.name}`}
                            title="Excluir artista"
                            onClick={() => setConfirmDeleteId(art.id)}
                            className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'labels' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateLabel}
            className="lg:col-span-5 p-6 rounded-xl emk-glass space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Building2 className="w-4 h-4 text-cyan-400" />
              <span>Criar Editora / Gravadora</span>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Nome da Editora</label>
              <input
                type="text"
                required
                maxLength={120}
                value={labelName}
                onChange={(e) => setLabelName(e.target.value)}
                placeholder="Ex: Atlântico Sound Publishing"
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">País Fiscal</label>
              <input
                type="text"
                required
                maxLength={80}
                value={labelCountry}
                onChange={(e) => setLabelCountry(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                Registo Comercial / NIF (Opcional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={labelCode}
                onChange={(e) => setLabelCode(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold emk-cta-primary rounded-lg disabled:opacity-50 cursor-pointer"
            >
              Registar Editora
            </button>
          </form>

          <div className="lg:col-span-7 p-6 rounded-xl emk-glass space-y-4">
            <h3 className="text-sm font-semibold text-zinc-100">
              Editoras e Gravadoras ({data.labels.length})
            </h3>
            {data.labels.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Nenhuma editora criada ainda.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800">
                {data.labels.map((lbl) => {
                  const isEditing = editingLabelId === lbl.id;
                  const isConfirmingDelete = confirmDeleteId === lbl.id;

                  if (isEditing) {
                    return (
                      <form
                        key={lbl.id}
                        onSubmit={handleSaveLabelEdit}
                        className="py-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            maxLength={120}
                            value={editLabelName}
                            onChange={(e) => setEditLabelName(e.target.value)}
                            placeholder="Nome da editora"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-cyan-500/40 rounded-lg text-zinc-100"
                          />
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={editLabelCountry}
                            onChange={(e) =>
                              setEditLabelCountry(e.target.value)
                            }
                            placeholder="País fiscal"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          />
                          <input
                            type="text"
                            maxLength={80}
                            value={editLabelCode}
                            onChange={(e) => setEditLabelCode(e.target.value)}
                            placeholder="NIF / Registo comercial"
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 font-mono"
                          />
                          <select
                            value={editLabelStatus}
                            onChange={(e) =>
                              setEditLabelStatus(
                                e.target.value as 'active' | 'archived'
                              )
                            }
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          >
                            <option value="active">Ativa</option>
                            <option value="archived">Arquivada</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLabelId(null)}
                            className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={lbl.id}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-100 truncate">
                          {lbl.name}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {lbl.taxCountry}
                          {lbl.registrationCode
                            ? ` · ${lbl.registrationCode}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-medium ${
                            lbl.status === 'active'
                              ? 'text-emerald-400'
                              : 'text-zinc-500'
                          }`}
                        >
                          {lbl.status === 'active' ? 'Ativa' : 'Arquivada'}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditLabel(lbl)}
                          aria-label={`Editar editora ${lbl.name}`}
                          title="Editar editora"
                          className="p-1.5 text-zinc-400 hover:text-cyan-300 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(async () => {
                                  await deleteEntityDocument('labels', lbl.id);
                                  setConfirmDeleteId(null);
                                }, `Editora "${lbl.name}" excluída.`)
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-rose-500 text-zinc-950 rounded cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Excluir editora ${lbl.name}`}
                            title="Excluir editora"
                            onClick={() => setConfirmDeleteId(lbl.id)}
                            className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddMember}
            className="lg:col-span-5 p-6 rounded-xl emk-glass space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>Adicionar Membro à Equipa</span>
            </div>
            {data.artists.length === 0 ? (
              <p className="text-xs text-amber-400">
                Regista primeiro um artista na aba Artistas para associar
                membros de equipa.
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">Artista</label>
                  <select
                    value={memberArtistId || data.artists[0]?.id}
                    onChange={(e) => setMemberArtistId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    {data.artists.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">
                    Nome do Colaborador
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">Email</label>
                  <input
                    type="email"
                    required
                    maxLength={200}
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">Permissão</label>
                  <select
                    value={memberRole}
                    onChange={(e) =>
                      setMemberRole(
                        e.target.value as
                          | 'manager'
                          | 'producer'
                          | 'accountant'
                          | 'viewer'
                      )
                    }
                    className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                  >
                    <option value="manager">
                      Manager (Gestão de Catálogo)
                    </option>
                    <option value="producer">
                      Produtor (Faixas e Créditos)
                    </option>
                    <option value="accountant">
                      Contabilista (Extratos e Royalties)
                    </option>
                    <option value="viewer">Consulta (Somente leitura)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 text-sm font-semibold emk-cta-primary rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Convidar para Equipa
                </button>
              </>
            )}
          </form>

          <div className="lg:col-span-7 p-6 rounded-xl emk-glass space-y-4">
            <h3 className="text-sm font-semibold text-zinc-100">
              Equipas e Permissões ({data.members.length})
            </h3>
            {data.members.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Nenhum colaborador adicionado ainda.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800">
                {data.members.map((m) => {
                  const isEditing = editingMemberId === m.id;
                  const isConfirmingDelete = confirmDeleteId === m.id;

                  if (isEditing) {
                    return (
                      <form
                        key={m.id}
                        onSubmit={handleSaveMemberEdit}
                        className="py-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            required
                            maxLength={120}
                            value={editMemberName}
                            onChange={(e) => setEditMemberName(e.target.value)}
                            className="px-3 py-2 text-xs bg-zinc-950 border border-cyan-500/40 rounded-lg text-zinc-100"
                          />
                          <select
                            value={editMemberRole}
                            onChange={(e) =>
                              setEditMemberRole(
                                e.target.value as
                                  | 'manager'
                                  | 'producer'
                                  | 'accountant'
                                  | 'viewer'
                              )
                            }
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          >
                            <option value="manager">Manager</option>
                            <option value="producer">Produtor</option>
                            <option value="accountant">Contabilista</option>
                            <option value="viewer">Consulta</option>
                          </select>
                          <select
                            value={editMemberStatus}
                            onChange={(e) =>
                              setEditMemberStatus(
                                e.target.value as
                                  | 'invited'
                                  | 'active'
                                  | 'revoked'
                              )
                            }
                            className="px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100"
                          >
                            <option value="invited">Convidado</option>
                            <option value="active">Ativo</option>
                            <option value="revoked">Revogado</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold emk-cta-primary rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMemberId(null)}
                            className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-100 truncate">
                          {m.memberName}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {m.memberEmail} · {m.artistName} · {m.role}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-medium ${
                            m.status === 'active'
                              ? 'text-emerald-400'
                              : m.status === 'revoked'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {m.status === 'invited'
                            ? 'Convidado'
                            : m.status === 'active'
                              ? 'Ativo'
                              : 'Revogado'}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditMember(m)}
                          aria-label={`Editar membro ${m.memberName}`}
                          title="Editar membro"
                          className="p-1.5 text-zinc-400 hover:text-cyan-300 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(async () => {
                                  await deleteEntityDocument(
                                    'artist_members',
                                    m.id
                                  );
                                  setConfirmDeleteId(null);
                                }, `Colaborador "${m.memberName}" removido da equipa.`)
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-rose-500 text-zinc-950 rounded cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Excluir membro ${m.memberName}`}
                            title="Excluir membro"
                            onClick={() => setConfirmDeleteId(m.id)}
                            className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
