import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ViewLayout, type View } from '@/application/types';
import { buildInitialAIChatSettings } from '@/components/ai-chat/chat-settings';
import { isSpaceView } from '@/components/ai-chat/rag-scope';
import { useAIEnabled, useAppOperations, useCurrentWorkspaceId, useToView } from '@/components/app/app.hooks';
import { findAncestors } from '@/components/_shared/outline/utils';
import { DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from '@/components/ui/dropdown-menu';

export function PageAIAction({ view, disabled, onClose }: { view?: View; disabled: boolean; onClose?: () => void }) {
  const { t } = useTranslation();
  const enabled = useAIEnabled();
  const workspaceId = useCurrentWorkspaceId();
  const { addPage } = useAppOperations();
  const toView = useToView();
  const [creating, setCreating] = useState(false);
  const available = enabled && view?.layout === ViewLayout.Document && Boolean(workspaceId && addPage) && !disabled && !creating;

  const ask = async (prompt?: string) => {
    if (!available || !view || !workspaceId || !addPage) return;
    setCreating(true);
    const loadingId = toast.loading(t('pageActions.aiCreating'));

    try {
      const [{ ChatRequest }, { getAxiosInstance }] = await Promise.all([
        import('@/components/chat/request'),
        import('@/application/services/js-services/http'),
      ]);
      const axiosInstance = getAxiosInstance();

      if (!axiosInstance) throw new Error('AI chat service unavailable');

      const scopeRequest = new ChatRequest(workspaceId, view.view_id, axiosInstance);
      const navigation = await scopeRequest.getViewNavigation(view.view_id);
      const ancestors = findAncestors([navigation], view.view_id);
      const parentViewId = ancestors?.find(isSpaceView)?.view_id || ancestors?.[0]?.view_id;

      if (!parentViewId) throw new Error('Page parent unavailable');

      const parent = await scopeRequest.fetchCompleteView(parentViewId, true);
      const settings = buildInitialAIChatSettings({ parent, query: prompt, sourceIds: [view.view_id] });

      if (!settings.rag_ids?.includes(view.view_id)) throw new Error('Page is outside the available AI scope');

      const created = await addPage(parent.view_id, {
        layout: ViewLayout.AIChat,
        name: prompt || t('pageActions.askAboutPage'),
        prev_view_id: parent.children?.[parent.children.length - 1]?.view_id,
      });
      const chatRequest = new ChatRequest(workspaceId, created.view_id, axiosInstance);

      await chatRequest.updateChatSettings(settings);
      await toView(created.view_id);
      onClose?.();
    } catch {
      toast.error(t('pageActions.aiCreateError'));
    } finally {
      toast.dismiss(loadingId);
      setCreating(false);
    }
  };

  const disabledReason = !enabled
    ? t('pageActions.aiUnavailable')
    : view?.layout !== ViewLayout.Document
      ? t('pageActions.aiDocumentOnly')
      : undefined;

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="page-use-ai" disabled={disabled || !enabled} title={disabledReason}>
        <span aria-hidden="true" className="w-5 text-center">✧</span>
        {t('pageActions.useWithAI')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuItem data-testid="page-ai-ask" disabled={!available} title={disabledReason} onSelect={() => void ask()}>
          {t('pageActions.askAboutPage')}
        </DropdownMenuItem>
        <DropdownMenuItem
          data-testid="page-ai-summarize"
          disabled={!available}
          title={disabledReason}
          onSelect={() => void ask(t('pageActions.summarizePrompt'))}
        >
          {t('pageActions.summarizePage')}
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
