'use client';

import { useEffect } from 'react';

export function OptionalPeydaStylesheet({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    // Install the optional stylesheet after hydration, outside Next's managed head.
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/fonts/hambaft/peyda.css';
    document.head.appendChild(stylesheet);

    return () => stylesheet.remove();
  }, [enabled]);

  return null;
}
