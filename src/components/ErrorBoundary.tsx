import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050505] text-[#F4F4F5] flex items-center justify-center px-6 py-12">
          <div className="max-w-lg w-full bg-[#0F0F12] border border-[#27272A] rounded-2xl p-8 space-y-5">
            <p className="text-xs font-mono text-[#E11D48]">DEI Gamezone</p>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Something interrupted the library
            </h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">{this.state.message}</p>
            <div className="pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
