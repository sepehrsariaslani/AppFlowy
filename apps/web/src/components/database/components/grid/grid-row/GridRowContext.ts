import { createContext, useContext } from 'react';

type GridRowContextType = {
  isSticky?: boolean;
  groupId?: string;
  subItem?: { depth: number; childCount: number; expanded: boolean };
};

export const GridRowContext = createContext<GridRowContextType | undefined>(undefined);

export function useGridRowContext() {
  const context = useContext(GridRowContext);

  if (!context) {
    throw new Error('useGridRowContext must be used within a GridRowProvider');
  }

  return context;
}

export const GridSubItemToggleContext = createContext<((rowId: string, groupId?: string) => void) | undefined>(undefined);

export const GridRowProvider = GridRowContext.Provider;
