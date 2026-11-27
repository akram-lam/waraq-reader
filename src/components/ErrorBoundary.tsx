import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Diagnostics stay in development only; production consoles stay silent.
    if (import.meta.env.DEV) {
      console.error('[Waraq] UI error:', error, info.componentStack);
    }
  }

  private reload = (): void => {
    window.location.reload();
  };

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;

    return (
      <div
        dir="auto"
        className="flex h-full w-full items-center justify-center bg-paper p-8 text-ink"
      >
        <div className="max-w-md rounded-2xl border border-line bg-surface p-9 text-center shadow-sm">
          <div className="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-line/50 text-xl">
            !
          </div>
          <h1 className="text-lg font-semibold">Something went wrong / حدث خطأ غير متوقع</h1>
          <p className="mt-3 text-sm leading-7 text-muted">
            The reader stopped safely. Reload to continue — your files were not touched.
            <br />
            توقف القارئ بأمان. أعد التحميل للمتابعة — لم تتغير ملفاتك.
          </p>
          <button
            type="button"
            onClick={this.reload}
            className="mt-6 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-surface transition hover:opacity-85"
          >
            Reload / إعادة التحميل
          </button>
        </div>
      </div>
    );
  }
}
