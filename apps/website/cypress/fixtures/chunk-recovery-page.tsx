import GuideIndexPage from '@/app/guide/page';
import GuideArticlePage from '@/app/guide/[slug]/page';
import { ChunkLoadErrorBoundary } from '@/components/error-boundary/chunk-load-error-boundary';
import { ChunkRecoveryTrigger } from '@/cypress/fixtures/chunk-recovery-trigger';

// This module becomes a route only in the temporary CI checkout.
export default function ChunkRecoveryTestPage({ searchParams }: { searchParams?: { guide?: string } }) {
  if (searchParams?.guide === 'index') return <GuideIndexPage />;
  if (searchParams?.guide === 'article') {
    return <GuideArticlePage params={{ slug: 'getting-started-with-appflowy' }} />;
  }
  if (searchParams?.guide === 'sections') {
    return <GuideArticlePage params={{ slug: 'create-your-first-page' }} />;
  }

  return (
    <div className='px-8 pb-12 pt-32'>
      <ChunkLoadErrorBoundary><ChunkRecoveryTrigger /></ChunkLoadErrorBoundary>
    </div>
  );
}
