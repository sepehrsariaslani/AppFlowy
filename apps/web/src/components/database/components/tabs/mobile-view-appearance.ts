import { useCallback, useEffect, useState } from 'react';

export const mobileViewAppearances = ['both', 'icon', 'name'] as const;
export type MobileViewAppearance = typeof mobileViewAppearances[number];

export function mobileViewAppearanceKey(account: string, workspace: string, database: string): string | undefined {
  if (!account || !workspace || !database) return undefined;
  return 'hambaft:mobile-view-appearance:v1:' + JSON.stringify([account, workspace, database]);
}

export function desktopViewAppearanceKey(scope: string, viewId: string): string {
  return 'hambaft:desktop-tab-appearance:v1:' + JSON.stringify([scope, viewId]);
}

function readAppearance(storageKey: string): MobileViewAppearance {
  try {
    const value = window.localStorage.getItem(storageKey);

    if (value === 'icon' || value === 'name') return value;
  } catch {
    // Browser storage may be blocked, e.g. in privacy-restricted contexts.
  }
  return 'both';
}

/** This choice affects the current browser only, never the collaborative database. */
export function useMobileViewAppearance(storageKey?: string) {
  const [choice, setChoice] = useState<{ storageKey: string; mode: MobileViewAppearance }>();

  useEffect(() => {
    if (storageKey) setChoice({ storageKey, mode: readAppearance(storageKey) });
  }, [storageKey]);

  const setMode = useCallback((mode: MobileViewAppearance) => {
    if (!storageKey) return;
    try {
      if (mode === 'both') window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, mode);
    } catch {
      // Keep the choice in this mounted view if persistence is unavailable.
    }
    setChoice({ storageKey, mode });
  }, [storageKey]);

  return { mode: choice && storageKey === choice.storageKey ? choice.mode : 'both', setMode } as const;
}
