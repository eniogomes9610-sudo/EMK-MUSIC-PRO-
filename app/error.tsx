'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunk =
    error?.name === 'ChunkLoadError' ||
    (error?.message || '').includes('ChunkLoadError') ||
    (error?.message || '').includes('Failed to load chunk') ||
    (error?.message || '').includes('Loading chunk');

  useEffect(() => {
    if (!isChunk || typeof window === 'undefined') return;
    const key = 'emk_route_chunk_reload_at';
    const last = Number(window.sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15000) {
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  }, [isChunk]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-8 space-y-5">
        <div className="flex items-center gap-3 text-amber-400">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          <h2 className="text-lg font-semibold text-zinc-100">
            {isChunk
              ? 'Nova versão detetada na plataforma'
              : 'Ocorreu uma falha temporária'}
          </h2>
        </div>
        <p className="text-sm text-zinc-400 leading-relaxed">
          {isChunk
            ? 'Os recursos da EMK MUSIC PRO foram atualizados. Recarrega a página para sincronizar imediatamente.'
            : error?.message ||
              'Não foi possível carregar este ecrã agora. Tenta novamente.'}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (isChunk && typeof window !== 'undefined') {
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-cyan-400 text-zinc-950 rounded-lg hover:bg-cyan-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Recarregar Plataforma
          </button>
        </div>
      </div>
    </div>
  );
}
