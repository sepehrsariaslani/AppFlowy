import { CalendarDays, Mic, Plus, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { newNotetakerPage } from '@/application/integrations/meeting-page';
import { checkLocalMeetingASR, readLocalMeetingASRConfig } from '@/application/integrations/local-meeting-asr';
import { Role, SpaceVisibility, View, ViewLayout } from '@/application/types';
import { useAppOperations, useAppOutline, useCurrentWorkspaceId, useLoadViewChildren, useLoadedViewIds, useToView, useUserWorkspaceInfo } from '@/components/app/app.hooks';
import { Button } from '@/components/ui/button';
import { MeetingSettingsDialog } from '@/components/app/meetings/MeetingSettingsDialog';
import { defaultSpacePermissionSettings } from '@/components/app/view-actions/spaceVisibilityOptions';

const MEETINGS_SPACE_ICON = '🎙️';

function findMeetingsSpace(outline: View[] | undefined) {
  return outline?.find((view) => view.extra?.is_space === true && view.extra.space_icon === MEETINGS_SPACE_ICON);
}

function formatEditedDate(view: View, locale: string) {
  const date = view.last_edited_time ?? view.created_at;
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(parsed);
}

export function MeetingsPage() {
  const { t, i18n } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const outline = useAppOutline();
  const loadedViewIds = useLoadedViewIds();
  const loadViewChildren = useLoadViewChildren();
  const { addPage, createSpaceWithInitialPage } = useAppOperations();
  const toView = useToView();
  const userWorkspaceInfo = useUserWorkspaceInfo();
  const [search, setSearch] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [createError, setCreateError] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [localASRReady, setLocalASRReady] = useState(false);
  const createRequestHandled = useRef(false);
  const mounted = useRef(false);
  const meetingSpace = useMemo(() => findMeetingsSpace(outline), [outline]);
  const meetingNotes = useMemo(
    () => (meetingSpace?.children ?? []).filter((view) => view.layout === ViewLayout.Document),
    [meetingSpace?.children]
  );
  const canCreate = userWorkspaceInfo?.selectedWorkspace.role !== Role.Guest && Boolean(workspaceId);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const refreshLocalASRReady = useCallback(async () => {
    const config = readLocalMeetingASRConfig();
    if (!config) {
      if (mounted.current) setLocalASRReady(false);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5_000);
    try {
      await checkLocalMeetingASR(config, controller.signal);
      if (mounted.current) setLocalASRReady(true);
    } catch {
      if (mounted.current) setLocalASRReady(false);
    } finally {
      window.clearTimeout(timeout);
    }
  }, []);

  useEffect(() => {
    void refreshLocalASRReady();
  }, [refreshLocalASRReady]);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    if (!meetingSpace || loadedViewIds?.has(meetingSpace.view_id) || !loadViewChildren) return;
    void loadViewChildren(meetingSpace.view_id).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [loadViewChildren, loadedViewIds, meetingSpace]);

  const createMeetingNote = useCallback(async () => {
    if (busy || !workspaceId || !canCreate || (meetingSpace ? !addPage : !createSpaceWithInitialPage)) return;
    setBusy(true);
    setCreateError(false);
    const now = new Date();
    const page = newNotetakerPage(t('meetings.defaultTitle'), now);
    try {
      let viewId: string;
      if (meetingSpace) {
        const lastChild = meetingSpace.children?.[meetingSpace.children.length - 1];
        const created = await addPage!(meetingSpace.view_id, { ...page, prev_view_id: lastChild?.view_id });
        viewId = created.view_id;
      } else {
        const created = await createSpaceWithInitialPage!({
          name: t('meetings.spaceName'),
          space_icon: MEETINGS_SPACE_ICON,
          space_icon_color: '',
          // Use the structured permission API so the creator is recorded as
          // an owner. The legacy atomic endpoint only stores the binary
          // private flag and can leave the initial page without a writable ACL.
          permission: defaultSpacePermissionSettings(SpaceVisibility.Private),
          initial_page: page,
        });
        viewId = created.page.view_id;
      }
      await toView(viewId);
    } catch {
      setCreateError(true);
    } finally {
      setBusy(false);
    }
  }, [addPage, busy, canCreate, createSpaceWithInitialPage, meetingSpace, t, toView, workspaceId]);

  const createRequested = search.get('newMeeting') === '1';
  useEffect(() => {
    if (!createRequested) {
      createRequestHandled.current = false;
      return;
    }
    if (createRequestHandled.current) return;
    createRequestHandled.current = true;
    setSearch((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('newMeeting');
      return next;
    }, { replace: true });
    void createMeetingNote();
  }, [createMeetingNote, createRequested, setSearch]);

  return (
    <div className='mx-auto flex w-full max-w-5xl flex-col gap-7 px-5 py-8 md:px-8' data-testid='meetings-page'>
      <header className='flex flex-wrap items-start justify-between gap-4'>
        <div className='flex items-center gap-3'>
          <CalendarDays className='h-7 w-7 text-text-secondary' aria-hidden='true' />
          <div>
            <h1 className='text-2xl font-semibold text-text-primary'>{t('meetings.nav')}</h1>
            <p className='mt-1 text-sm text-text-secondary'>{t('meetings.subtitle')}</p>
          </div>
        </div>
        <div className='flex items-center gap-2'>
          <Button type='button' variant='ghost' size='icon' aria-label={t('meetings.settings.open')} title={t('meetings.settings.open')}
            onClick={() => setSettingsOpen(true)}>
            <Settings2 className='h-5 w-5' aria-hidden='true' />
          </Button>
          <Button type='button' disabled={!canCreate || busy} onClick={() => void createMeetingNote()}>
            <Plus className='me-1 h-4 w-4' aria-hidden='true' />{busy ? t('meetings.creating') : t('meetings.newNote')}
          </Button>
        </div>
      </header>

      <section aria-labelledby='upcoming-meetings-heading'>
        <h2 id='upcoming-meetings-heading' className='mb-3 text-base font-semibold text-text-primary'>{t('meetings.upcomingEvents')}</h2>
        <div className='rounded-xl border border-border-primary bg-bg-body px-4 py-5 text-sm text-text-secondary'>
          <CalendarDays className='me-2 inline h-4 w-4 align-text-bottom' aria-hidden='true' />{t('meetings.noUpcomingEvents')}
        </div>
      </section>

      <section aria-labelledby='meeting-notes-heading'>
        <div className='mb-3 flex items-center justify-between gap-3'>
          <h2 id='meeting-notes-heading' className='text-base font-semibold text-text-primary'>{t('meetings.notes')}</h2>
          <span className='text-xs text-text-secondary'>{meetingNotes.length}</span>
        </div>
        {loadError && <p role='alert' className='mb-3 text-sm text-text-error'>{t('meetings.loadFailed')}</p>}
        {createError && <p role='alert' className='mb-3 text-sm text-text-error'>{t('meetings.createFailed')}</p>}
        {localASRReady ? (
          <p className='mb-3 text-xs text-text-secondary'>{t('meetings.localModelReady')}</p>
        ) : (
          <button type='button' className='mb-3 text-start text-xs text-text-theme hover:underline' onClick={() => setSettingsOpen(true)}>
            {t('meetings.configureLocalModel')}
          </button>
        )}
        {meetingNotes.length ? (
          <ul className='flex flex-col gap-1'>
            {meetingNotes.map((note) => (
              <li key={note.view_id}>
                <button type='button' onClick={() => void toView(note.view_id)}
                  className='flex min-h-14 w-full items-center gap-3 rounded-lg px-3 text-start text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'>
                  <Mic className='h-5 w-5 shrink-0 text-text-secondary' aria-hidden='true' />
                  <span className='min-w-0 flex-1 truncate'>{note.name || t('meetings.defaultTitle')}</span>
                  <time className='shrink-0 text-xs text-text-secondary'>{formatEditedDate(note, i18n.language)}</time>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className='rounded-xl border border-dashed border-border-primary px-4 py-8 text-center'>
            <Mic className='mx-auto mb-2 h-6 w-6 text-text-secondary' aria-hidden='true' />
            <p className='text-sm text-text-secondary'>{t('meetings.emptyNotes')}</p>
            <Button className='mt-4' type='button' disabled={!canCreate || busy} onClick={() => void createMeetingNote()}>
              <Plus className='me-1 h-4 w-4' aria-hidden='true' />{t('meetings.newNote')}
            </Button>
          </div>
        )}
      </section>
      <MeetingSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onSaved={() => void refreshLocalASRReady()}
      />
    </div>
  );
}
