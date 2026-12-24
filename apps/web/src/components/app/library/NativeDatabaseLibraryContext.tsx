import { createContext, useContext } from 'react';

export interface NativeDatabaseLibraryActions {
  viewId: string;
  createDatabase: () => void;
  trashDatabases: (rowIds: string[]) => Promise<string[]>;
}

export const NativeDatabaseLibraryContext = createContext<NativeDatabaseLibraryActions | null>(null);
export const useNativeDatabaseLibraryActions = () => useContext(NativeDatabaseLibraryContext);
