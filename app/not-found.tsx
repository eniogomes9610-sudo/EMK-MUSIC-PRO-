import React from 'react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#040711] text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-slate-900/90 border border-slate-800 p-8 text-center space-y-4">
        <p className="text-xs font-mono text-cyan-400">404</p>
        <h1 className="text-xl font-bold text-slate-50">
          Página não encontrada
        </h1>
        <p className="text-sm text-slate-400">
          O endereço solicitado não existe ou foi movido na plataforma EMK MUSIC PRO.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-xs font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 transition-colors"
          >
            Voltar à EMK MUSIC PRO
          </Link>
        </div>
      </div>
    </div>
  );
}
