import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { readButtonProperty, useSetButtonProperty } from '@/application/database-yjs/button-property';
import { useDatabase, useDatabaseContext } from '@/application/database-yjs/context';
import { YjsDatabaseKey as K } from '@/application/types';
import { useFieldSelector } from '@/application/database-yjs/selector';
import { buttonIcons } from '@/components/editor/components/blocks/interactive/button-icons';
import { readButtonActions, validAction } from '@/components/editor/components/blocks/interactive/button-data';
import { ButtonActionsEditor } from '@/components/editor/components/blocks/interactive/ButtonActionsEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

// Mount this editor when opened so remote changes cannot overwrite the draft.
export function ButtonPropertySettings({ fieldId, onClose }: { fieldId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { field } = useFieldSelector(fieldId);
  const context = useDatabaseContext();
  const database = useDatabase();
  const setProperty = useSetButtonProperty();
  const initial = readButtonProperty(field);
  const [snapshot] = useState(() => JSON.stringify(initial));
  const [label, setLabel] = useState(initial?.label || '');
  const [icon, setIcon] = useState(initial?.icon || 'pointer');
  const [actions, setActions] = useState(() => readButtonActions(initial || {}));
  const [error, setError] = useState('');
  const save = () => {
    if (!label.trim() || actions.length > 8 || actions.some(action => !validAction(action))) {
      setError('invalidAction'); return;
    }
    if (JSON.stringify(readButtonProperty(field)) !== snapshot) { setError('changed'); return; }
    try {
      setProperty(fieldId, { label: label.trim(), icon, actions });
      onClose();
    } catch { setError('changed'); }
  };

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent size='lg' className='gap-3 overflow-y-auto' onClick={event => event.stopPropagation()}>
      <DialogTitle>{t('interactiveBlocks.configure')}</DialogTitle>
      <label className='flex flex-col gap-1 text-sm text-text-secondary'>{t('interactiveBlocks.buttonName')}
        <input value={label} maxLength={120} dir='auto' onChange={event => setLabel(event.target.value)}
          className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
      </label>
      <div className='flex flex-wrap gap-1' aria-label={t('interactiveBlocks.icon')}>
        {(Object.keys(buttonIcons) as Array<keyof typeof buttonIcons>).map(key => {
          const Icon = buttonIcons[key];
          return <Button key={key} type='button' size='icon' variant={icon === key ? 'outline' : 'ghost'}
            aria-label={t('interactiveBlocks.iconName.' + key)} aria-pressed={icon === key} onClick={() => setIcon(key)}>
            <Icon size={16} aria-hidden />
          </Button>;
        })}
      </div>
      <div className='rounded-lg border border-border-primary p-3 text-sm text-text-primary'>
        <div className='text-text-secondary'>{t('interactiveBlocks.when')}</div>
        <div className='mt-1'>{t('interactiveBlocks.clicked')}</div>
      </div>
      <div className='text-sm text-text-secondary'>{t('interactiveBlocks.do')}</div>
      <ButtonActionsEditor workspace={context.workspaceId} actions={actions} onChange={setActions} rowMode rowDatabaseId={database?.get(K.id)} />
      <p className='text-xs text-text-secondary'>{t('interactiveTabs.rowContentHelp')}</p>
      {error && <p role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.' + error)}</p>}
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='ghost' onClick={onClose}>{t('interactiveBlocks.cancel')}</Button>
        <Button type='button' onClick={save}>{t('interactiveBlocks.save')}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
