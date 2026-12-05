'use client';

import { Component, type ReactNode } from 'react';

import { isChunkLoadFailure, markManualChunkRetry, shouldAutoRetryChunk } from '@/lib/chunk-retry';

type Props = { children: ReactNode };
type State = { failure: { error: unknown } | null };
const actionClass =
  'inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export class ChunkLoadErrorBoundary extends Component<Props, State> {
  state: State = { failure: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failure: { error } };
  }

  componentDidCatch(error: unknown) {
    if (isChunkLoadFailure(error) &&
        shouldAutoRetryChunk(() => window.sessionStorage, Date.now())) {
      window.location.reload();
    }
  }

  private handleManualReload = () => {
    markManualChunkRetry(() => window.sessionStorage, Date.now());
    window.location.reload();
  };

  render() {
    if (!this.state.failure) return this.props.children;
    // Preserve the framework's handling of unrelated runtime failures.
    if (!isChunkLoadFailure(this.state.failure.error)) throw this.state.failure.error;

    return (
      <main
        lang='fa'
        dir='rtl'
        className='mx-auto grid min-h-[70vh] max-w-[720px] place-items-center px-4 py-16 sm:px-8'
        data-testid='hambaft-chunk-recovery'
      >
        <section aria-labelledby='chunk-recovery-title' className='w-full rounded-2xl border border-border bg-white p-5 sm:p-8'>
          <h1 id='chunk-recovery-title' className='text-style-h2 font-bold text-text-primary'>
            صفحه کامل بارگذاری نشد
          </h1>
          <p role='status' className='mt-3 text-base leading-8 text-text-secondary'>
            بخشی از صفحه در دسترس نبود. دوباره بارگذاری کنید یا از خانهٔ هم‌بافت ادامه دهید.
          </p>
          <div className='mt-6 flex flex-wrap gap-3'>
            <button
              type='button'
              className={`${actionClass} bg-black text-white`}
              onClick={this.handleManualReload}
            >
              بارگذاری دوباره
            </button>
            <a href='/' className={`${actionClass} border border-border text-text-primary`}>خانهٔ هم‌بافت</a>
          </div>
        </section>
      </main>
    );
  }
}
