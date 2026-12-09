'use client';

import { useEffect, useState } from 'react';

export function ChunkRecoveryTrigger() {
  const [broken, setBroken] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  if (broken) {
    const error = new Error('Hambaft smoke fixture chunk failure');
    error.name = 'ChunkLoadError';
    throw error;
  }

  return (
    <button type='button' disabled={!ready} onClick={() => setBroken(true)} data-testid='hambaft-test-chunk-trigger'>
      Trigger chunk failure
    </button>
  );
}

