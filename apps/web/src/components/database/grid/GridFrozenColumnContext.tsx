import { createContext, useContext } from 'react';

export type FrozenGridColumn = {
  fieldId?: string;
  index: number;
};

export const GridFrozenColumnContext = createContext<FrozenGridColumn>({ index: -1 });

export function useGridFrozenColumn() {
  return useContext(GridFrozenColumnContext);
}
