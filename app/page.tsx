'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/components/FirebaseProvider';
import { PublicPortal } from '@/components/PublicPortal';
import { KeilaFloatingChat } from '@/components/KeilaFloatingChat';
import { captureAffiliateRefFromUrl } from '@/lib/affiliates';

const PlatformWorkspace = dynamic(
  () =>
    import('@/components/PlatformWorkspace').then((m) => m.PlatformWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-zinc-100">EMK MUSIC PRO</p>
          <p className="text-xs text-zinc-500">
            A carregar o teu estúdio musical...
          </p>
        </div>
      </div>
    ),
  }
);

export default function HomePage() {
  const { user, authReady, signingIn, authError, login } = useAuth();
  const [forcePortal, setForcePortal] = useState(false);

  useEffect(() => {
    captureAffiliateRefFromUrl();
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-zinc-100">
            EMK MUSIC PRO
          </p>
          <p className="text-xs text-zinc-500">
            A inicializar ambiente seguro...
          </p>
        </div>
      </div>
    );
  }

  if (user && !forcePortal) {
    return <PlatformWorkspace onShowPortal={() => setForcePortal(true)} />;
  }

  return (
    <>
      <PublicPortal
        isAuthenticated={Boolean(user)}
        signingIn={signingIn}
        authError={authError}
        onEnterPlatform={() => {
          if (user) {
            setForcePortal(false);
          } else {
            login();
          }
        }}
      />
      <KeilaFloatingChat />
    </>
  );
}
