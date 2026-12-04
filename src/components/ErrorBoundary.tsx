import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
  };

  render() {
    if (this.state.hasError) {
      let friendlyDetail = 'Please refresh or try your last action again.';
      if (this.state.errorMessage) {
        try {
          const parsed = JSON.parse(this.state.errorMessage) as { error?: string };
          if (parsed?.error) {
            friendlyDetail = parsed.error;
          }
        } catch {
          friendlyDetail = this.state.errorMessage;
        }
      }

      return (
        <div className="min-h-screen bg-[#FAF4EC] text-[#1F1614] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-[#E7DACB] p-6 sm:p-8 shadow-sm text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#6B1A1E]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#5A423B] leading-relaxed break-words">
              {friendlyDetail}
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="flex-1 min-h-[44px] rounded-xl bg-[#6B1A1E] hover:bg-[#541216] text-white text-sm font-semibold transition-colors"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 min-h-[44px] rounded-xl border border-[#DFD0C0] hover:bg-[#FAF4EC] text-sm font-semibold text-[#5A423B] transition-colors"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
