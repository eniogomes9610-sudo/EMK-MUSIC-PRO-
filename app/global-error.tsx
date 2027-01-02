'use client';

import React, { useEffect } from 'react';

export default function GlobalError({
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
    const key = 'emk_global_chunk_reload_at';
    const last = Number(window.sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15000) {
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  }, [isChunk]);

  return (
    <html lang="pt" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-zinc-100">
            {isChunk
              ? 'A sincronizar nova versão da plataforma'
              : 'Ocorreu uma falha inesperada'}
          </h2>
          <p className="text-sm text-zinc-400">
            {isChunk
              ? 'Os ficheiros da aplicação foram atualizados. Clica abaixo para recarregar.'
              : error?.message || 'Tenta recarregar a página.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (isChunk && typeof window !== 'undefined') {
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="px-4 py-2 text-sm font-semibold bg-cyan-400 text-zinc-950 rounded-lg hover:bg-cyan-300 cursor-pointer"
          >
            Recarregar Plataforma
          </button>
        </div>
      </body>
    </html>
  );
}
