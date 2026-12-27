import { Bold, Italic, Plus, Redo2, Strikethrough, Underline, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Range } from 'slate';
import { ReactEditor, useFocused, useSlate } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { YHistoryEditor } from '@/application/slate-yjs/plugins/withHistory';
import { EditorMarkFormat } from '@/application/slate-yjs/types';
import { useMobileContext } from '@/components/_shared/hooks/useMobileContext';
import { isCodeSelection } from '@/components/editor/components/blocks/code/code-keyboard';
import { usePanelContext } from '@/components/editor/components/panels/Panels.hooks';
import { PanelType } from '@/components/editor/components/panels/PanelsContext';
import { getRangeRect } from '@/components/editor/components/toolbar/selection-toolbar/utils';
import { guardTextRange } from '@/components/editor/utils/structural-selection';

/** Use the existing editor commands while keeping the selection and mobile keyboard focused. */
export function MobileEditorToolbar({ readOnly }: { readOnly: boolean }) {
  const editor = useSlate() as YjsEditor;
  const focused = useFocused();
  const mobile = useMobileContext();
  const { activePanel, openPanel } = usePanelContext();
  const { t } = useTranslation();
  const [placement, setPlacement] = useState<{ top: number; container: HTMLElement }>();

  useEffect(() => {
    if (!mobile || !focused || readOnly) return;
    const viewport = window.visualViewport;
    const dialog = ReactEditor.toDOMNode(editor, editor).closest<HTMLElement>('[role="dialog"]');
    const update = () => {
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const nav = dialog ? null : document.querySelector<HTMLElement>('[data-testid="mobile-bottom-navigation"]');
      const navRect = nav?.getBoundingClientRect();
      const visibleBottom = navRect && navRect.height > 0 ? Math.min(bottom, navRect.top) : bottom;
      const dialogRect = dialog?.getBoundingClientRect();
      const top = dialog && dialogRect
        ? Math.max(0, Math.min(visibleBottom, dialogRect.bottom) - dialogRect.top + dialog.scrollTop - 48)
        : Math.max(0, visibleBottom - 48);

      setPlacement({ top, container: dialog ?? document.body });
    };

    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    dialog?.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    const nav = document.querySelector<HTMLElement>('[data-testid="mobile-bottom-navigation"]');

    if (nav) observer?.observe(nav);
    return () => {
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      dialog?.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [editor, focused, mobile, readOnly]);

  const insertBlock = useCallback(() => {
    if (readOnly || !editor.selection || !Range.isCollapsed(editor.selection) ||
        isCodeSelection(editor) || !guardTextRange(editor)) return;
    const rect = getRangeRect();

    if (rect) openPanel(PanelType.Slash, { top: rect.top, left: rect.left });
  }, [editor, openPanel, readOnly]);

  const toggleMark = useCallback((key: EditorMarkFormat) => {
    if (readOnly || !editor.selection || isCodeSelection(editor) || !guardTextRange(editor)) return;
    CustomEditor.toggleMark(editor, { key, value: true });
  }, [editor, readOnly]);

  const historyEditor = YHistoryEditor.isYHistoryEditor(editor) ? editor : undefined;
  const canUndo = Boolean(historyEditor && (YHistoryEditor.canUndo(historyEditor) || YjsEditor.localChanges(editor).length));
  const canRedo = Boolean(historyEditor && YHistoryEditor.canRedo(historyEditor));
  const applyHistory = (direction: 'undo' | 'redo') => {
    if (readOnly || !historyEditor || !guardTextRange(editor)) return;
    historyEditor[direction]();
  };

  if (!mobile || !focused || readOnly || activePanel || !placement) return null;

  const buttonClass = 'flex h-11 min-w-11 items-center justify-center rounded-md text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick disabled:opacity-40';

  return createPortal(
    <div
      role='toolbar'
      aria-label={t('mobileNavigation.editorToolbar')}
      data-testid='mobile-editor-toolbar'
      className={`${placement.container === document.body ? 'fixed' : 'absolute'} inset-x-0 z-[100] flex h-12 items-center gap-1 overflow-x-auto border-t border-border-primary bg-background-primary px-2 shadow-lg`}
      style={{ top: placement.top }}
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
    >
      <button type='button' className={buttonClass} aria-label={t('mobileNavigation.insertBlock')}
        disabled={!editor.selection || Range.isExpanded(editor.selection)} onClick={insertBlock}>
        <Plus aria-hidden='true' className='h-5 w-5' />
      </button>
      <button type='button' className={buttonClass} aria-label={t('toolbar.bold')}
        aria-pressed={CustomEditor.isMarkActive(editor, EditorMarkFormat.Bold)} onClick={() => toggleMark(EditorMarkFormat.Bold)}>
        <Bold aria-hidden='true' className='h-5 w-5' />
      </button>
      <button type='button' className={buttonClass} aria-label={t('toolbar.italic')}
        aria-pressed={CustomEditor.isMarkActive(editor, EditorMarkFormat.Italic)} onClick={() => toggleMark(EditorMarkFormat.Italic)}>
        <Italic aria-hidden='true' className='h-5 w-5' />
      </button>
      <button type='button' className={buttonClass} aria-label={t('toolbar.underline')}
        aria-pressed={CustomEditor.isMarkActive(editor, EditorMarkFormat.Underline)} onClick={() => toggleMark(EditorMarkFormat.Underline)}>
        <Underline aria-hidden='true' className='h-5 w-5' />
      </button>
      <button type='button' className={buttonClass} aria-label={t('toolbar.strike')}
        aria-pressed={CustomEditor.isMarkActive(editor, EditorMarkFormat.StrikeThrough)} onClick={() => toggleMark(EditorMarkFormat.StrikeThrough)}>
        <Strikethrough aria-hidden='true' className='h-5 w-5' />
      </button>
      <button type='button' className={buttonClass} aria-label={t('toolbar.undo')} disabled={!canUndo} onClick={() => applyHistory('undo')}>
        <Undo2 aria-hidden='true' className='h-5 w-5 rtl:scale-x-[-1]' />
      </button>
      <button type='button' className={buttonClass} aria-label={t('toolbar.redo')} disabled={!canRedo} onClick={() => applyHistory('redo')}>
        <Redo2 aria-hidden='true' className='h-5 w-5 rtl:scale-x-[-1]' />
      </button>
    </div>, placement.container
  );
}
