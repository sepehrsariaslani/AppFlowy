import { Settings2 } from 'lucide-react';
import { createContext, forwardRef, memo, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element } from 'slate';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType } from '@/application/types';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { notify } from '@/components/_shared/notify';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

import { canEditInteractiveBlock, TabData } from './block-data';
import { addTab, movePageContentToTab, removeTab } from './tabs-data';

const ActiveTab = createContext<string | undefined>(undefined);

export const useActiveTab = () => useContext(ActiveTab);

export const TabsBlock = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(
  ({ node, children, className, ...attributes }, ref) => {
    const { t } = useTranslation();
    const editor = useSlateStatic() as YjsEditor;
    const readOnly = useReadOnly() || editor.isElementReadOnly(node as unknown as Element);
    const tabs = node.children.filter((child) => (child as BlockNode).type === BlockType.TabBlock) as BlockNode[];
    const [active, setActive] = useState<string>();
    const [editing, setEditing] = useState<string>();
    const [name, setName] = useState('');
    const activeId = tabs.some((tab) => tab.blockId === active) ? active : tabs[0]?.blockId;
    const label = (tab: BlockNode, index: number) => (tab.data as TabData)?.label || t('interactiveBlocks.tabName', { number: index + 1 });
    const editable = () => !readOnly && canEditInteractiveBlock(editor, node.blockId, BlockType.TabsBlock);
    const saveName = () => {
      if (editing && name.trim() && editable() && canEditInteractiveBlock(editor, editing, BlockType.TabBlock))
        CustomEditor.setBlockData(editor, editing, { label: name.trim().slice(0, 120) });
      setEditing(undefined);
    };

    return (
      <div {...attributes} ref={ref} className={cn('my-2 rounded-xl border border-border-primary p-3', className)}>
        <div contentEditable={false} className='flex flex-wrap items-center gap-1 border-b border-border-primary pb-2'>
          <div role='tablist' aria-label={t('interactiveBlocks.tabs')} className='flex flex-wrap items-center gap-1'>
            {tabs.map((tab, index) => (
              <button key={tab.blockId} type='button' role='tab' id={'tab-' + tab.blockId}
                aria-selected={activeId === tab.blockId} aria-controls={'panel-' + tab.blockId}
                tabIndex={activeId === tab.blockId ? 0 : -1}
                className={cn('rounded-full px-3 py-1.5 text-sm text-text-secondary focus-visible:ring-2 focus-visible:ring-border-theme-thick',
                  activeId === tab.blockId && 'bg-fill-content-hover font-medium text-text-primary')}
                onClick={() => setActive(tab.blockId)}
                onKeyDown={(event) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
                  const step = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1);
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + step + tabs.length) % tabs.length;

                  setActive(tabs[next].blockId);
                  document.getElementById('tab-' + tabs[next].blockId)?.focus();
                }}>
                {label(tab, index)}
              </button>
            ))}
          </div>
          {!readOnly && <>
            <Button type='button' variant='ghost' size='sm' onClick={() => {
              if (!editable()) return;
              const id = addTab(editor, node.blockId, t('interactiveBlocks.tabName', { number: tabs.length + 1 }));

              if (id) setActive(id);
            }}>+ {t('interactiveBlocks.addTab')}</Button>
            {activeId && <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type='button' variant='ghost' size='icon-sm' aria-label={t('interactiveTabs.tabSettings')}>
                    <Settings2 size={16} aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  {([true, false] as const).map(intoTab => <DropdownMenuItem key={String(intoTab)} onSelect={() => {
                    if (editable() && window.confirm(t(intoTab ? 'interactiveTabs.moveIntoConfirm' : 'interactiveTabs.moveOutConfirm'))) {
                      if (!movePageContentToTab(editor, node.blockId, activeId, intoTab)) notify.error(t('interactiveTabs.moveFailed'));
                    }
                  }}>{t(intoTab ? 'interactiveTabs.moveIntoTab' : 'interactiveTabs.moveOutTab')}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type='button' variant='ghost' size='sm' onClick={() => {
                const tab = tabs.find((item) => item.blockId === activeId);

                if (tab) { setName(label(tab, tabs.indexOf(tab))); setEditing(tab.blockId); }
              }}>{t('interactiveBlocks.rename')}</Button>
              <Button type='button' variant='ghost' size='sm' disabled={tabs.length < 2} onClick={() => {
                if (editable() && canEditInteractiveBlock(editor, activeId, BlockType.TabBlock) &&
                    window.confirm(t('interactiveBlocks.deleteTabConfirm'))) {
                  if (removeTab(editor, node.blockId, activeId)) setActive(undefined);
                }
              }}>{t('interactiveBlocks.deleteTab')}</Button>
            </>}
          </>}
          {editing && <form className='flex items-center gap-1' onSubmit={(event) => { event.preventDefault(); saveName(); }}>
            <input autoFocus aria-label={t('interactiveBlocks.tabTitle')} value={name} maxLength={120}
              className='rounded border border-border-primary bg-surface-primary px-2 py-1 text-text-primary'
              onChange={(event) => setName(event.target.value)} />
            <Button type='submit' size='sm'>{t('interactiveBlocks.save')}</Button>
            <Button type='button' variant='ghost' size='sm' onClick={() => setEditing(undefined)}>{t('interactiveBlocks.cancel')}</Button>
          </form>}
        </div>
        <ActiveTab.Provider value={activeId}>{children}</ActiveTab.Provider>
      </div>
    );
  }
));
TabsBlock.displayName = 'TabsBlock';

export const TabBlock = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(
  ({ node, children, ...attributes }, ref) => {
    const active = useContext(ActiveTab);
    const visible = !active || active === node.blockId;

    return <div {...attributes} ref={ref} role='tabpanel' id={'panel-' + node.blockId}
      aria-labelledby={'tab-' + node.blockId} hidden={!visible} style={{ ...attributes.style, display: visible ? undefined : 'none' }}
      className={cn('min-w-0 pt-3', attributes.className)}>{children}</div>;
  }
));
TabBlock.displayName = 'TabBlock';
