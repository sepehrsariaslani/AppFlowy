'use client';

import { useState } from 'react';
import { ChunkLoadErrorBoundary } from '@/components/error-boundary/chunk-load-error-boundary';

function Trigger() {
  const [broken, setBroken] = useState(false);

  if (broken) {
    const error = new Error('Hambaft smoke fixture chunk failure');
    error.name = 'ChunkLoadError';
    throw error;
  }

  return (
    <button type='button' onClick={() => setBroken(true)} data-testid='hambaft-test-chunk-trigger'>
      Trigger chunk failure
    </button>
  );
}

// This module becomes a route only in the temporary CI checkout.
export default function ChunkRecoveryTestPage() {
  return (
    <div className='px-8 pb-12 pt-32'>
      <ChunkLoadErrorBoundary><Trigger /></ChunkLoadErrorBoundary>
    </div>
  );
}
