'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado na aplicação.',
    };
  }

  static isChunkError(error: unknown): boolean {
    if (!error) return false;
    const errObj = error as { name?: string; message?: string };
    const name = errObj.name || '';
    const msg =
      typeof error === 'string' ? error : errObj.message || String(error);
    return (
      name === 'ChunkLoadError' ||
      msg.includes('ChunkLoadError') ||
      msg.includes('Failed to load chunk') ||
      msg.includes('Loading chunk') ||
      msg.includes('Failed to fetch dynamically imported module')
    );
  }

  private tryChunkReload = (): boolean => {
    if (typeof window === 'undefined') return false;
    const key = 'emk_chunk_reload_at';
    const last = Number(window.sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15000) {
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
      return true;
    }
    return false;
  };

  private handleWindowError = (event: ErrorEvent) => {
    if (ErrorBoundary.isChunkError(event.error || event.message)) {
      this.tryChunkReload();
    }
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (ErrorBoundary.isChunkError(event.reason)) {
      event.preventDefault();
      this.tryChunkReload();
    }
  };

  componentDidMount() {
    if (typeof window !== 'undefined') {
      window.addEventListener('error', this.handleWindowError);
      window.addEventListener(
        'unhandledrejection',
        this.handleUnhandledRejection
      );
    }
  }

  componentWillUnmount() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('error', this.handleWindowError);
      window.removeEventListener(
        'unhandledrejection',
        this.handleUnhandledRejection
      );
    }
  }

  componentDidCatch(error: Error) {
    if (ErrorBoundary.isChunkError(error) && this.tryChunkReload()) {
      return;
    }
    console.error('EMK ErrorBoundary captured:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Ocorreu uma falha de permissão ou ligação ao processar o pedido.';
      if (
        this.state.message.includes('ChunkLoadError') ||
        this.state.message.includes('Loading chunk')
      ) {
        friendly =
          'A plataforma foi atualizada recentemente. Clica em recarregar para obter a versão mais recente.';
      } else {
        try {
          const parsed = JSON.parse(this.state.message);
          if (parsed?.operationType && parsed?.path) {
            friendly = `Operação bloqueada pelas regras de segurança (${parsed.operationType} em ${parsed.path}).`;
          }
        } catch {
          friendly = this.state.message;
        }
      }

      return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-zinc-900 border border-zinc-800 rounded-xl p-8 space-y-5">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-zinc-100">
                Interrupção na operação da plataforma
              </h2>
            </div>
            <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                if (typeof window !== 'undefined') window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar Plataforma
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
