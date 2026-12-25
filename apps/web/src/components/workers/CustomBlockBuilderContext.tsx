import { createContext, useContext } from 'react';

export type CustomBlockTarget = {
  kind?: 'customBlock';
  workspaceId: string;
  pageId: string;
  blockId: string;
  instanceId?: string;
  definitionId?: string;
  onCreated: (id: string, name: string) => Promise<void> | void;
};

export type CustomViewTarget = Omit<CustomBlockTarget, 'kind'> & {
  kind: 'customView';
  targetId: string;
  placement?: 'view' | 'row';
  rowId?: string;
};

export type CustomBuilderTarget = CustomBlockTarget | CustomViewTarget;

export const CustomBlockBuilderContext = createContext<{
  target?: CustomBuilderTarget;
  open: (target: CustomBuilderTarget) => void;
  close: (force?: boolean) => boolean;
  setActiveChat: (id?: string) => void;
} | null>(null);

export function useCustomBlockBuilder() {
  return useContext(CustomBlockBuilderContext);
}
