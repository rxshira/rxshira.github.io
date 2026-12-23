import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Shown instead of the default message. */
  fallback?: ReactNode;
}

interface State {
  error: Error | null;
}

// After a new deploy, an open tab may ask for a lazily loaded chunk that no longer exists.
const isChunkError = (e: Error) =>
  /dynamically imported module|Loading chunk|Importing a module script failed|error loading dynamically/i.test(e.message);

/**
 * Catches render errors in part of the page so one broken section (or a stale
 * lazily-loaded chunk) shows a message with a reload button instead of a blank page.
 */
class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback;
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center gap-4 p-10 text-center text-ink font-grotesk">
        <h1 className="text-2xl font-semibold text-ink">Something went wrong.</h1>
        <p className="text-muted max-w-md">
          {isChunkError(error)
            ? 'The site was updated since this page was opened. Reload to get the latest version.'
            : 'This part of the page failed to load. Reloading usually fixes it.'}
        </p>
        <button
          onClick={() => window.location.reload()}
          className="bg-ink text-night px-6 py-2 font-semibold rounded hover:opacity-90"
        >
          Reload
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
