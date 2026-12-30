'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  clearGmailAccessToken,
  connectGmailWithGoogle,
  getGmailAccessToken,
  isTransientNetworkError,
  signInWithGoogle,
  logOut,
} from '@/lib/firebase';
import { checkIsAdmin, ensureUserProfile } from '@/lib/emk-store';
import type { ProfileDoc } from '@/lib/emk-types';

interface AuthContextValue {
  user: User | null;
  profile: ProfileDoc | null;
  isAdmin: boolean;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  gmailAccessToken: string | null;
  gmailConnecting: boolean;
  gmailAuthError: string | null;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  connectGmail: () => Promise<string | null>;
  clearGmailSession: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileDoc | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(() =>
    getGmailAccessToken()
  );
  const [gmailConnecting, setGmailConnecting] = useState(false);
  const [gmailAuthError, setGmailAuthError] = useState<string | null>(null);
  const lastUidRef = useRef<string | null>(null);

  const loadProfileFor = useCallback(async (u: User) => {
    const isRootAdmin = Boolean(
      u.emailVerified && u.email === BOOTSTRAPPED_ADMIN_EMAIL
    );
    if (isRootAdmin) {
      setIsAdmin(true);
    }

    try {
      // Ensure ID token is initialized before the first Firestore REST request
      await u.getIdToken();
      const prof = await ensureUserProfile(u);
      const adminFlag = isRootAdmin ? true : await checkIsAdmin(u);
      setProfile(prof);
      setIsAdmin(adminFlag);
      setAuthError(null);
    } catch (err) {
      if (isTransientNetworkError(err)) {
        setAuthError(
          'Ligação instável ao sincronizar a conta EMK. Assim que a rede estabilizar, clica em "Tentar novamente".'
        );
      } else {
        console.error('Erro ao sincronizar perfil EMK:', err);
        setAuthError(
          'Não foi possível sincronizar o perfil da conta EMK. Tenta novamente.'
        );
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      const nextUid = nextUser?.uid ?? null;
      if (!nextUser || (lastUidRef.current && lastUidRef.current !== nextUid)) {
        clearGmailAccessToken();
        setGmailAccessToken(null);
        setGmailAuthError(null);
      }
      lastUidRef.current = nextUid;
      setUser(nextUser);
      setAuthError(null);
      if (nextUser) {
        await loadProfileFor(nextUser);
      } else {
        setProfile(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadProfileFor]);

  useEffect(() => {
    const handleOnline = () => {
      if (auth.currentUser) {
        void loadProfileFor(auth.currentUser);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [loadProfileFor]);

  const login = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Falha na autenticação Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(
          'Não foi possível concluir o início de sessão. Verifica se as janelas pop-up estão permitidas.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectGmail = useCallback(async (): Promise<string | null> => {
    setGmailConnecting(true);
    setGmailAuthError(null);
    try {
      const { accessToken } = await connectGmailWithGoogle();
      setGmailAccessToken(accessToken);
      return accessToken;
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao autorizar acesso ao Gmail.';
      if (!msg.includes('popup-closed-by-user')) {
        setGmailAuthError(
          'Não foi possível autorizar o Gmail. Verifica se os pop-ups estão ativos e concede as permissões solicitadas.'
        );
      }
      return null;
    } finally {
      setGmailConnecting(false);
    }
  }, []);

  const clearGmailSession = useCallback(() => {
    clearGmailAccessToken();
    setGmailAccessToken(null);
    setGmailAuthError(null);
  }, []);

  const logout = useCallback(async () => {
    clearGmailAccessToken();
    setGmailAccessToken(null);
    setGmailAuthError(null);
    await logOut();
    setProfile(null);
    setIsAdmin(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await loadProfileFor(auth.currentUser);
    }
  }, [loadProfileFor]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin,
        authReady,
        signingIn,
        authError,
        gmailAccessToken,
        gmailConnecting,
        gmailAuthError,
        login,
        logout,
        connectGmail,
        clearGmailSession,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de FirebaseProvider.');
  }
  return ctx;
}
