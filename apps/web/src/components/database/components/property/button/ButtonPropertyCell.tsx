import { Settings2 } from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { readButtonProperty } from '@/application/database-yjs/button-property';
import { useDatabaseContext } from '@/application/database-yjs/context';
import { useFieldSelector } from '@/application/database-yjs/selector';
import { type YDatabase, YjsDatabaseKey as K, YjsEditorKey } from '@/application/types';
import { agentApi } from '@/components/app/agents/api';
import { buttonFormulaContext } from '@/components/editor/components/blocks/interactive/button-formula';
import { confirmButtonAction } from '@/components/editor/components/blocks/interactive/button-confirm';
import { getButtonIcon } from '@/components/editor/components/blocks/interactive/button-icons';
import { readButtonActions, validAction } from '@/components/editor/components/blocks/interactive/button-data';
import { runConfiguredButtonActions } from '@/components/editor/components/blocks/interactive/button-runner';
import { Button } from '@/components/ui/button';

const ButtonPropertySettings = lazy(() => import('./ButtonPropertySettings').then(module => ({ default: module.ButtonPropertySettings })));

export function ButtonPropertyCell({ fieldId, rowId, disabled = false }: { fieldId: string; rowId: string; disabled?: boolean }) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const database = context.databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase;
  const { field } = useFieldSelector(fieldId);
  const current = useRef({ context, database, disabled });
  current.current = { context, database, disabled };
  const busy = useRef(false);
  const [running, setRunning] = useState(false);
  const [settings, setSettings] = useState(false);
  const [notice, setNotice] = useState('');
  const data = readButtonProperty(field);
  const canWrite = () => {
    const { context: ctx, database: db } = current.current;
    return Boolean(db && !current.current.disabled && !ctx.readOnly && ctx.canWrite !== false && !ctx.dataSource &&
      !ctx.templateEditingRowId && (!ctx.rowIdScope || ctx.rowIdScope.rowIds.includes(rowId)) &&
      readButtonProperty(db.get(K.fields)?.get(fieldId)));
  };
  const Icon = getButtonIcon(data?.icon);
  const run = async () => {
    if (busy.current || !canWrite()) return;
    const configured = readButtonActions(data || {});
    if (!configured.length || configured.some(action => !validAction(action))) { setSettings(true); return; }
    const snapshot = JSON.stringify(data);
    const databaseId = database.get(K.id);
    if (!databaseId) { setNotice(t('interactiveBlocks.unavailable')); return; }
    const workspaceId = context.workspaceId;
    const stillCurrent = () => canWrite() && JSON.stringify(readButtonProperty(
      current.current.database.get(K.fields)?.get(fieldId)
    )) === snapshot;
    busy.current = true; setRunning(true); setNotice('');
    let count = 0;
    try {
      const result = await runConfiguredButtonActions({
        canRun: stillCurrent, row: { databaseId, rowId },
        formula: buttonFormulaContext(database, context.rowMap?.[rowId]),
        insertContent: async markdown => {
          await agentApi(workspaceId, 'block-actions', 'POST', {
            type: 'append_row_content', args: { database_id: databaseId, row_id: rowId, markdown },
          });
        },
      }, { workspaceId, viewId: context.databasePageId, navigateToView: context.navigateToView }, configured,
      (message, reason) => confirmButtonAction(t, message, reason), n => { count = n; });
      setNotice(result === 'completed' ? t('interactiveBlocks.completed') : t('interactiveBlocks.cancelled', { count }));
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : '';
      if (code === 'action_uncertain') { setNotice(t('interactiveTabs.actionUncertain')); return; }
      if (!count && ['invalidFormula', 'filterLimit'].includes(code)) { setNotice(t('interactiveButtonExtras.' + code)); return; }
      setNotice(!count && ['invalidUrl', 'undefinedVariable', 'invalidAction'].includes(code)
        ? t('interactiveBlocks.' + code) : t('interactiveTabs.rowFailed', { count }));
    } finally { busy.current = false; setRunning(false); }
  };

  return <div className='group flex min-w-0 items-center gap-1 px-1 py-0.5' contentEditable={false}
    onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <Button type='button' variant='outline' size='sm' loading={running} disabled={!canWrite()}
      onClick={() => { void run(); }}><Icon size={14} className='shrink-0' aria-hidden /><span className='truncate'>{data?.label || t('interactiveBlocks.newButton')}</span></Button>
    {canWrite() && <Button type='button' variant='ghost' size='icon-sm' className='shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100' aria-label={t('interactiveBlocks.configure')}
      onClick={() => setSettings(true)}><Settings2 size={14} aria-hidden /></Button>}
    {notice && <span role='status' className='text-xs text-text-secondary'>{notice}</span>}
    {settings && <Suspense fallback={null}><ButtonPropertySettings fieldId={fieldId} onClose={() => setSettings(false)} /></Suspense>}
  </div>;
}
