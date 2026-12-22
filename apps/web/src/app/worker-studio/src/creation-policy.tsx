import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

import { request } from './studio';

type Member = { id: string; name: string; owner: boolean };
type Access = { restricted: boolean; revision: number; userIds: string[]; members: Member[] };

export function CreationPolicy({ labels }: { labels: Record<string, string> }) {
  const l = (key: string) => labels[key] || key;
  const [saved, setSaved] = useState<Access>();
  const [draft, setDraft] = useState<Access>();
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const changed = Boolean(saved && draft && (saved.restricted !== draft.restricted ||
    [...saved.userIds].sort().join(',') !== [...draft.userIds].sort().join(',')));

  useEffect(() => {
    let active = true;
    setLoading(true); setLoadError(false); setError('');
    void request('adminCreation').then(result => {
      if (!active) return;
      const access = result as Access;
      if (!Array.isArray(access.members) || !Array.isArray(access.userIds) ||
          typeof access.restricted !== 'boolean' || !Number.isSafeInteger(access.revision)) throw new Error();
      setSaved(access); setDraft(access);
    }).catch(() => { if (active) setLoadError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  const save = async () => {
    if (!draft || pending) return;
    setPending(true); setError('');
    try {
      const result = await request('adminCreationSet', {
        restricted:draft.restricted, userIds:draft.userIds, revision:draft.revision, confirm:true,
      }) as Omit<Access, 'members'>;
      const updated = { ...draft, ...result };
      setSaved(updated); setDraft(updated); setConfirm(false);
    } catch (failure) {
      setError(failure instanceof Error && failure.message === 'worker_conflict' ? 'conflict' : 'actionError');
      setConfirm(false);
    } finally { setPending(false); }
  };
  const reload = () => {
    if (!changed || window.confirm(l('confirmNotice'))) setRevision(value => value + 1);
  };
  const members = draft?.members.filter(member => !member.owner &&
    (member.name || member.id).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) ?? [];

  return <Card><VStack gap={3}>
    <Heading level={2}>{l('title')}</Heading>
    <Text>{l('description')}</Text>
    {loading && <Text>{l('loadingDefinitions')}</Text>}
    {loadError && <><Banner title={l('loadError')} status='error' />
      <Button label={l('retry')} onClick={reload} /></>}
    {!loading && !loadError && draft && <>
      <CheckboxInput label={l('restrict')} value={draft.restricted}
        onChange={restricted => { setDraft({ ...draft, restricted }); setError(''); }} />
      <Text>{l('ownerAlways')}</Text>
      {draft.restricted ? <>
        <TextInput label={l('search')} value={query} onChange={setQuery} />
        {members.length ? <CheckboxList label={l('selectedMembers')} value={draft.userIds}
          onChange={userIds => { setDraft({ ...draft, userIds }); setError(''); }}>
          {members.map(member => <CheckboxListItem key={member.id} value={member.id} label={member.name || member.id} />)}
        </CheckboxList> : <Text>{l('noMembers')}</Text>}
      </> : <Text>{l('allMembers')}</Text>}
      {error && <Banner title={l(error)} status='error' />}
      <Button label={l('save')} isDisabled={!changed || pending} onClick={() => setConfirm(true)} />
      <Button label={l('retry')} variant='secondary' onClick={reload} isDisabled={pending} />
    </>}
    <AlertDialog isOpen={confirm} onOpenChange={open => { if (!pending) setConfirm(open); }}
      title={l('confirmTitle')} description={l('confirmNotice')} cancelLabel={l('cancel')}
      actionLabel={l('save')} isActionLoading={pending} onAction={() => void save()} />
  </VStack></Card>;
}
