import React from 'react';
import { RotateCcw } from 'lucide-react';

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
      message: error?.message || 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#161311] px-6 text-center text-white">
          <div className="w-full max-w-sm rounded-2xl border border-white/14 bg-[#1b1816] p-6 shadow-2xl">
            <h1 className="font-display text-2xl font-extrabold text-white">Ops, algo deu errado</h1>
            <p className="mt-2 text-sm text-stone-300">
              Não foi possível continuar esta ação. Recarregue o jogo para tentar novamente.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 font-display text-base font-bold text-[#1b140d] transition-colors hover:bg-amber-400 active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Recarregar Jogo</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
