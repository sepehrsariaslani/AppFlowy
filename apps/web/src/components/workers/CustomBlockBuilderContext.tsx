import { createContext, useContext } from 'react';

export type CustomBlockTarget = {
  workspaceId: string;
  pageId: string;
  blockId: string;
  onCreated: (id: string, name: string) => Promise<void> | void;
};

export const CustomBlockBuilderContext = createContext<{
  target?: CustomBlockTarget;
  open: (target: CustomBlockTarget) => void;
  close: (force?: boolean) => boolean;
} | null>(null);

export function useCustomBlockBuilder() {
  return useContext(CustomBlockBuilderContext);
}
