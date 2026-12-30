import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { App } from './App';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep error strictly local — zero telemetry or remote reporting.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF8F3] px-6 text-[#1A1A1A]">
          <div className="max-w-md border border-[#D6D1C4] p-8 text-center">
            <h1 className="font-serif text-2xl font-bold tracking-tight">
              AI DISPATCH
            </h1>
            <p className="mt-3 font-sans text-xs leading-relaxed text-[#5C584F]">
              Something interrupted today’s edition layout ({this.state.message}). Reloading usually clears it immediately.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 border border-[#1A1A1A] bg-[#1A1A1A] px-4 py-2 font-sans text-xs font-medium text-[#FAF8F3] hover:opacity-90"
            >
              Reload Edition
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
}
