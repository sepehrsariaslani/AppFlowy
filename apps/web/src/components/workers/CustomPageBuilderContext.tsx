import { createContext, useContext } from 'react';

export type CustomPageTarget = { workspaceId: string; pageId: string; instanceId?: string; chatId?: string };
type InstalledPage = { workspaceId: string; pageId: string; instanceId?: string };
export type PagePreview = { workspaceId: string; pageId: string; id: string; size: 'desktop' | 'mobile' };

export const CustomPageBuilderContext = createContext<{
  target?: CustomPageTarget;
  installed?: InstalledPage;
  preview?: PagePreview;
  open: (target: CustomPageTarget) => void;
  close: () => void;
  markInstalled: (page: InstalledPage) => void;
  setPreview: (preview?: PagePreview) => void;
} | null>(null);

export function useCustomPageBuilder() {
  return useContext(CustomPageBuilderContext);
}
