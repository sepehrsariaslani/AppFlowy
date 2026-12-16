import { createDragPlugin } from '@dayflow/plugin-drag';
import { createLocalizationPlugin, fa } from '@dayflow/plugin-localization';
import {
  createAgendaView,
  createAllDayEvent,
  createDayView,
  createMonthView,
  createTimezoneEvent,
  createWeekView,
  createYearView,
  type CalendarSearchProps,
  type CalendarType,
  type DragService,
  type Event as DayFlowEvent,
} from '@dayflow/react';
import { DayFlowCalendar, useCalendarApp } from '@dayflow/react';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import TodayOutlined from '@mui/icons-material/TodayOutlined';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { boardColumnTint, BOARD_COLUMN_BASE_COLORS } from '@/application/database-yjs/board-column-color';
import { SelectOptionColor } from '@/application/database-yjs/fields/select-option/select_option.type';
import { AccessService, UserService, ViewService } from '@/application/services/domains';
import { Types, UIVariant } from '@/application/types';
import { MetadataKey } from '@/application/user-metadata';
import { useAppOperations, useCurrentWorkspaceId, useScheduleDeferredCleanup, useToView } from '@/components/app/app.hooks';
import { Database } from '@/components/database';
import type { CalendarDataSourceActions, CalendarDataSourceSnapshot } from '@/components/database/Database';
import { useAppConfig } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { dateToUnixTimestamp } from '@/utils/time';

import {
  buildPersonalCalendarCandidates,
  dayFlowDateToDate,
  PERSONAL_CALENDAR_METADATA_KEY,
  PERSONAL_CALENDAR_VIEW_TYPES,
  readWorkspacePersonalCalendarPreferences,
  selectedPersonalCalendarSources,
  writeWorkspacePersonalCalendarPreferences,
  type PersonalCalendarCandidate,
  type PersonalCalendarPreferences,
  type PersonalCalendarSourcePreference,
  type PersonalCalendarViewType,
} from './personal-calendar';
import './workspace-calendar.css';

type SourceStatus = 'loading' | 'ready' | 'denied' | 'error';
type SourceSnapshots = Record<string, CalendarDataSourceSnapshot>;
type SourceActions = Record<string, CalendarDataSourceActions>;

const COLOR_KEYS: Record<SelectOptionColor, string> = {
  [SelectOptionColor.OptionColor1]: 'purple',
  [SelectOptionColor.OptionColor2]: 'pink',
  [SelectOptionColor.OptionColor3]: 'lightPink',
  [SelectOptionColor.OptionColor4]: 'orange',
  [SelectOptionColor.OptionColor5]: 'yellow',
  [SelectOptionColor.OptionColor6]: 'lime',
  [SelectOptionColor.OptionColor7]: 'green',
  [SelectOptionColor.OptionColor8]: 'aqua',
  [SelectOptionColor.OptionColor9]: 'blue',
  [SelectOptionColor.OptionColor10]: 'cream',
  [SelectOptionColor.OptionColor11]: 'mint',
  [SelectOptionColor.OptionColor12]: 'sky',
  [SelectOptionColor.OptionColor13]: 'lilac',
  [SelectOptionColor.OptionColor14]: 'pearl',
  [SelectOptionColor.OptionColor15]: 'sunset',
  [SelectOptionColor.OptionColor16]: 'coral',
  [SelectOptionColor.OptionColor17]: 'sapphire',
  [SelectOptionColor.OptionColor18]: 'moss',
  [SelectOptionColor.OptionColor19]: 'sand',
  [SelectOptionColor.OptionColor20]: 'charcoal',
};

function colorName(color: SelectOptionColor, translate: (key: string) => string) {
  return translate(`personalCalendar.colors.${COLOR_KEYS[color]}`);
}

function timezoneForUser(value: unknown): string {
  const raw = typeof value === 'string'
    ? value
    : value && typeof value === 'object'
      ? (value as { timezone?: unknown; default_timezone?: unknown }).timezone ?? (value as { default_timezone?: unknown }).default_timezone
      : undefined;
  const timezone = typeof raw === 'string' && raw ? raw : 'Asia/Tehran';

  try {
    new Intl.DateTimeFormat('fa-IR', { timeZone: timezone });
    return timezone;
  } catch {
    return 'Asia/Tehran';
  }
}

function isSmallCalendarScreen() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
}

function useSmallCalendarScreen() {
  const [small, setSmall] = useState(isSmallCalendarScreen);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setSmall(media.matches);

    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  return small;
}

function makeCalendarColor(source: PersonalCalendarSourcePreference): CalendarType['colors'] {
  const tint = boardColumnTint(source.color) ?? boardColumnTint(SelectOptionColor.OptionColor9)!;

  return {
    eventColor: tint.label,
    eventSelectedColor: tint.label,
    lineColor: tint.label,
    textColor: tint.text,
  };
}

function makeDayFlowEvent(
  event: NonNullable<CalendarDataSourceSnapshot['events'][number]>,
  source: PersonalCalendarCandidate & PersonalCalendarSourcePreference,
  timeZone: string,
  untitled: string
): DayFlowEvent | undefined {
  if (!event.start || Number.isNaN(event.start.getTime())) return undefined;
  const id = `${source.databaseId}:${event.rowId}`;
  const title = event.title.trim() || untitled;
  const meta = { databaseId: source.databaseId, viewId: source.viewId, rowId: event.rowId, isRange: event.isRange };

  if (event.allDay) {
    const end = event.isRange && event.end && event.end >= event.start ? event.end : event.start;

    return createAllDayEvent({ id, title, start: event.start, end, calendarId: source.databaseId, meta });
  }

  const end = event.end && event.end > event.start ? event.end : new Date(event.start.getTime() + 30 * 60 * 1000);

  return createTimezoneEvent({ id, title, start: event.start, end, timeZone, calendarId: source.databaseId, meta });
}

function normalizeCalendarSearchText(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim()
    .toLocaleLowerCase();
}

function SourceColorPicker({
  source,
  disabled,
  onColorChange,
}: {
  source: PersonalCalendarCandidate & PersonalCalendarSourcePreference;
  disabled?: boolean;
  onColorChange: (databaseId: string, color: SelectOptionColor) => void;
}) {
  const { t } = useTranslation();
  const translate = t as unknown as (key: string) => string;

  return (
    <div className='personal-calendar-color-picker' role='group' aria-label={t('personalCalendar.sourceColor', { name: source.name })}>
      {BOARD_COLUMN_BASE_COLORS.map((color) => {
        const tint = boardColumnTint(color);
        const label = colorName(color, translate);

        return (
          <button
            key={color}
            type='button'
            aria-label={t('personalCalendar.setColor', { color: label })}
            aria-pressed={source.color === color}
            title={label}
            className='personal-calendar-color-swatch'
            style={{ backgroundColor: tint?.label, borderColor: tint?.text }}
            disabled={disabled}
            onClick={() => onColorChange(source.databaseId, color)}
          />
        );
      })}
    </div>
  );
}

export function WorkspaceCalendar() {
  const { t, i18n } = useTranslation();
  const workspaceId = useCurrentWorkspaceId() ?? '';
  const { currentUser, updateCurrentUser } = useAppConfig();
  const { loadView, bindViewSync, createRow } = useAppOperations();
  const scheduleDeferredCleanup = useScheduleDeferredCleanup();
  const toView = useToView();
  const isSmall = useSmallCalendarScreen();

  useEffect(() => {
    const stylesheet = document.createElement('link');

    stylesheet.rel = 'stylesheet';
    stylesheet.href = `${import.meta.env.BASE_URL}vendor/dayflow-calendar-3.8.1.css`;
    stylesheet.dataset.dayflowCalendarStyles = 'true';
    document.head.append(stylesheet);

    return () => stylesheet.remove();
  }, []);
  const [candidates, setCandidates] = useState<PersonalCalendarCandidate[]>([]);
  const [preferences, setPreferences] = useState<PersonalCalendarPreferences>({ version: 1, sources: [] });
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [sourceStatuses, setSourceStatuses] = useState<Record<string, SourceStatus>>({});
  const [sourceCanWrite, setSourceCanWrite] = useState<Record<string, boolean>>({});
  const [snapshots, setSnapshots] = useState<SourceSnapshots>({});
  const [loadedDocs, setLoadedDocs] = useState<Record<string, import('@/application/types').YDoc>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<DayFlowEvent | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [writeError, setWriteError] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const userRef = useRef(currentUser);
  const sourceActionsRef = useRef<SourceActions>({});
  const calendarRef = useRef<ReturnType<typeof useCalendarApp> | null>(null);

  useEffect(() => {
    userRef.current = currentUser;
  }, [currentUser]);

  const userScope = `${workspaceId}:${currentUser?.uuid ?? currentUser?.uid ?? ''}`;

  useEffect(() => {
    if (!workspaceId) {
      setPreferences({ version: 1, sources: [] });
      return;
    }

    setPreferences(readWorkspacePersonalCalendarPreferences(currentUser?.metadata, workspaceId));
  }, [currentUser?.metadata, userScope, workspaceId]);

  useEffect(() => {
    let active = true;

    setCandidates([]);
    setCatalogError(false);
    setCatalogLoading(Boolean(workspaceId));
    if (!workspaceId) return () => { active = false; };

    setCatalogLoading(true);
    void ViewService.refreshWorkspaceDatabaseCatalog(workspaceId)
      .then((databases) => {
        if (active) setCandidates(buildPersonalCalendarCandidates(databases));
      })
      .catch(() => {
        if (active) setCatalogError(true);
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });

    return () => {
      active = false;
    };
  }, [workspaceId]);

  const selectedSources = useMemo(
    () => selectedPersonalCalendarSources(candidates, preferences),
    [candidates, preferences]
  );
  const visibleSources = useMemo(() => selectedSources.filter((source) => source.visible), [selectedSources]);
  const sourceSignature = visibleSources.map((source) => `${source.databaseId}:${source.viewId}`).join('|');
  const visibleSourcesRef = useRef(visibleSources);
  const localizationPlugin = useMemo(() => createLocalizationPlugin({ locales: [fa] }), []);

  visibleSourcesRef.current = visibleSources;

  const persistPreferences = useCallback(async (next: PersonalCalendarPreferences) => {
    const user = userRef.current;

    if (!user || !workspaceId) {
      setSaveError(true);
      return;
    }

    setSaving(true);
    setSaveError(false);
    saveQueue.current = saveQueue.current
      .catch(() => undefined)
      .then(async () => {
        const latestUser = userRef.current;

        if (!latestUser) throw new Error('Current user is unavailable');
        const metadataPatch = writeWorkspacePersonalCalendarPreferences(latestUser.metadata, workspaceId, next);

        await UserService.updateProfile({ [PERSONAL_CALENDAR_METADATA_KEY]: metadataPatch });
        const updatedUser = {
          ...latestUser,
          metadata: { ...(latestUser.metadata ?? {}), [PERSONAL_CALENDAR_METADATA_KEY]: metadataPatch },
        };

        userRef.current = updatedUser;
        await updateCurrentUser(updatedUser);
        setPreferences(next);
      })
      .catch(() => {
        setSaveError(true);
      })
      .finally(() => setSaving(false));

    await saveQueue.current;
  }, [updateCurrentUser, workspaceId]);

  const updateSource = useCallback((databaseId: string, update: Partial<PersonalCalendarSourcePreference>) => {
    const candidate = candidates.find((item) => item.databaseId === databaseId);

    if (!candidate) return;
    const existing = preferences.sources.find((source) => source.databaseId === databaseId);
    const nextSource: PersonalCalendarSourcePreference = {
      databaseId,
      viewId: candidate.viewId,
      color: existing?.color ?? SelectOptionColor.OptionColor9,
      visible: existing?.visible ?? true,
      ...update,
    };
    const sources = existing
      ? preferences.sources.map((source) => source.databaseId === databaseId ? nextSource : source)
      : [...preferences.sources, nextSource];

    void persistPreferences({ version: 1, sources });
  }, [candidates, persistPreferences, preferences]);

  const toggleSource = useCallback((candidate: PersonalCalendarCandidate, enabled: boolean) => {
    if (enabled) {
      updateSource(candidate.databaseId, { visible: true });
      return;
    }

    void persistPreferences({
      version: 1,
      sources: preferences.sources.filter((source) => source.databaseId !== candidate.databaseId),
    });
  }, [persistPreferences, preferences.sources, updateSource]);

  useEffect(() => {
    let active = true;
    const retainedDocs: string[] = [];
    const sourcesToLoad = visibleSourcesRef.current;

    setSnapshots({});
    setSourceStatuses(Object.fromEntries(sourcesToLoad.map((source) => [source.databaseId, 'loading' as const])));
    setSourceCanWrite(Object.fromEntries(sourcesToLoad.map((source) => [source.databaseId, false])));

    if (!workspaceId || !sourcesToLoad.length) return undefined;

    sourcesToLoad.forEach((source) => {
      void (async () => {
        try {
          const permission = await AccessService.getObjectPermission(workspaceId, source.databaseId, Types.Database);

          if (!active) return;
          if (!permission.can_read) {
            setSourceStatuses((current) => ({ ...current, [source.databaseId]: 'denied' }));
            return;
          }

          setSourceCanWrite((current) => ({ ...current, [source.databaseId]: permission.can_write === true }));
          const doc = await loadView(source.viewId, false, false, { databaseId: source.databaseId });

          if (!active) return;
          const binding = bindViewSync?.(doc, { retain: true });

          if (binding) retainedDocs.push(binding.doc.guid);
          setSourceStatuses((current) => ({ ...current, [source.databaseId]: 'ready' }));
          setSnapshots((current) => ({ ...current, [source.databaseId]: { events: [], loading: true } }));
          setLoadedDocs((current) => ({ ...current, [source.databaseId]: doc }));
        } catch {
          if (active) setSourceStatuses((current) => ({ ...current, [source.databaseId]: 'error' }));
        }
      })();
    });

    return () => {
      active = false;
      retainedDocs.forEach((docId) => scheduleDeferredCleanup?.(docId));
    };
  }, [bindViewSync, loadView, scheduleDeferredCleanup, sourceSignature, workspaceId]);

  useEffect(() => {
    const visibleIds = new Set(visibleSourcesRef.current.map((source) => source.databaseId));

    setLoadedDocs((current) => Object.fromEntries(Object.entries(current).filter(([id]) => visibleIds.has(id))));
    setSnapshots((current) => Object.fromEntries(Object.entries(current).filter(([id]) => visibleIds.has(id))));
  }, [sourceSignature]);

  const timeZone = timezoneForUser(currentUser?.metadata?.[MetadataKey.Timezone]);
  const views = useMemo(() => [
    createDayView({ label: t('personalCalendar.views.day') }),
    createWeekView({ label: t('personalCalendar.views.week'), startOfWeek: 6, gridDateDoubleClick: 'none' }),
    createMonthView({ label: t('personalCalendar.views.month'), startOfWeek: 6, gridDateDoubleClick: 'none' }),
    createAgendaView({ label: t('personalCalendar.views.agenda'), showEmptyDays: false, gridDateDoubleClick: 'none' }),
    createYearView({ label: t('personalCalendar.views.year'), mode: 'grid', showTimedEventsInYearView: true, startOfWeek: 6 }),
  ], [t]);
  const calendars = useMemo(() => visibleSources.map((source) => {
    const colors = makeCalendarColor(source);

    return {
      id: source.databaseId,
      name: source.name || t('personalCalendar.untitledDatabase'),
      colors,
      darkColors: colors,
      isVisible: true,
      readOnly: sourceCanWrite[source.databaseId] !== true,
      source: t('personalCalendar.databaseSource'),
    } satisfies CalendarType;
  }), [sourceCanWrite, t, visibleSources]);
  const dayFlowEvents = useMemo(() => visibleSources.flatMap((source) => {
    const snapshot = snapshots[source.databaseId];

    return (snapshot?.events ?? []).flatMap((event) => {
      const converted = makeDayFlowEvent(event, source, timeZone, t('personalCalendar.untitled'));

      return converted ? [converted] : [];
    });
  }), [snapshots, t, timeZone, visibleSources]);
  const goToRecord = useCallback((event: DayFlowEvent) => {
    const meta = event.meta;

    if (typeof meta?.viewId === 'string' && typeof meta.rowId === 'string') {
      void toView(meta.viewId, meta.rowId);
    }
  }, [toView]);
  const onEventClick = useCallback((event: DayFlowEvent) => {
    setSelectedEvent(event);
  }, []);
  const onSourceActions = useCallback((databaseId: string, actions: CalendarDataSourceActions | undefined) => {
    if (actions) sourceActionsRef.current = { ...sourceActionsRef.current, [databaseId]: actions };
    else {
      const { [databaseId]: _removed, ...remaining } = sourceActionsRef.current;

      sourceActionsRef.current = remaining;
    }
  }, []);
  const requireWritableSource = useCallback(async (databaseId: string) => {
    const actions = sourceActionsRef.current[databaseId];

    if (!workspaceId || !actions?.canWrite) throw new Error('Calendar database is read-only');

    const permission = await AccessService.getObjectPermission(workspaceId, databaseId, Types.Database);

    if (!permission.can_write) {
      setSourceCanWrite((current) => ({ ...current, [databaseId]: false }));
      throw new Error('Calendar database is read-only');
    }

    return actions;
  }, [workspaceId]);
  const persistEventTime = useCallback(async (updated: DayFlowEvent, original: DayFlowEvent) => {
    const databaseId = typeof updated.meta?.databaseId === 'string' ? updated.meta.databaseId : updated.calendarId;
    const rowId = updated.meta?.rowId;

    try {
      if (!databaseId || typeof rowId !== 'string' || !rowId) throw new Error('Calendar event source is unavailable');
      const actions = await requireWritableSource(databaseId);
      const start = dayFlowDateToDate(updated.start, timeZone);
      const end = dayFlowDateToDate(updated.end, timeZone, updated.allDay ? '23:59' : '00:00');

      if (!start) throw new Error('Calendar event start date is unavailable');
      const allDay = updated.allDay === true;
      const isRange = original.meta?.isRange !== false;
      const storedEnd = isRange && end && end > start ? end : undefined;

      await actions.updateEventTime(
        rowId,
        dateToUnixTimestamp(start),
        storedEnd ? dateToUnixTimestamp(storedEnd) : undefined,
        allDay
      );
      setWriteError(false);
    } catch {
      setWriteError(true);
      await calendarRef.current?.updateEvent(updated.id, {
        start: original.start,
        end: original.end,
        allDay: original.allDay,
      }, false);
    }
  }, [requireWritableSource, timeZone]);
  const createAppFlowyEvent = useCallback(async (event: DayFlowEvent) => {
    const databaseId = event.calendarId ?? visibleSources.find((source) => sourceCanWrite[source.databaseId])?.databaseId;

    try {
      if (!databaseId) throw new Error('No writable calendar is selected');
      const actions = await requireWritableSource(databaseId);
      const allDay = event.allDay === true;
      const start = dayFlowDateToDate(event.start, timeZone);
      const end = dayFlowDateToDate(event.end, timeZone, allDay ? '23:59' : '00:00');

      if (!start) throw new Error('Calendar event start date is unavailable');
      const hasRange = Boolean(end && (allDay
        ? String(event.start).slice(0, 10) !== String(event.end).slice(0, 10)
        : end > start));
      const storedEnd = hasRange ? end : undefined;
      const rowId = await actions.createEvent({
        startTimestamp: dateToUnixTimestamp(start),
        endTimestamp: storedEnd ? dateToUnixTimestamp(storedEnd) : undefined,
        includeTime: !allDay,
        title: event.title.trim() || t('personalCalendar.untitled'),
      });

      await calendarRef.current?.deleteEvent(event.id);
      if (!rowId) throw new Error('Calendar event was not created');
      setWriteError(false);
    } catch {
      setWriteError(true);
      await calendarRef.current?.deleteEvent(event.id);
    }
  }, [requireWritableSource, sourceCanWrite, t, timeZone, visibleSources]);
  const onSearchResultClick = useCallback<NonNullable<CalendarSearchProps['onResultClick']>>(({ event, closeSearch }) => {
    setSelectedEvent(event);
    closeSearch();
  }, []);
  const search = useMemo<CalendarSearchProps>(() => ({
    emptyText: t('personalCalendar.searchEmpty'),
    customSearch: ({ keyword, events }) => {
      const query = normalizeCalendarSearchText(keyword);

      if (!query) return [];
      return events.filter((event) => {
        const calendarName = visibleSources.find((source) => source.databaseId === event.calendarId)?.name ?? '';

        return normalizeCalendarSearchText(`${event.title} ${calendarName}`).includes(query);
      });
    },
    onResultClick: onSearchResultClick,
    timeFormat: Number(currentUser?.metadata?.[MetadataKey.TimeFormat]) === 1 ? '24h' as const : '12h' as const,
  }), [currentUser?.metadata, onSearchResultClick, t, visibleSources]);
  const appLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isPersian = appLanguage.startsWith('fa');
  const hasWritableVisibleSource = visibleSources.some((source) => sourceCanWrite[source.databaseId] === true);
  const dragPlugin = useMemo(() => createDragPlugin({
    enableDrag: true,
    enableResize: true,
    enableCreate: true,
    enableAllDayCreate: true,
    onEventDrop: persistEventTime,
    onEventResize: persistEventTime,
  }), [persistEventTime]);
  const config = useMemo(() => ({
    views,
    events: dayFlowEvents,
    calendars,
    callbacks: { onEventClick, onEventCreate: createAppFlowyEvent },
    defaultCalendar: visibleSources.find((source) => sourceCanWrite[source.databaseId])?.databaseId,
    defaultView: isSmall ? 'day' : 'week',
    switcherMode: 'buttons' as const,
    locale: isPersian ? 'fa-IR' : 'en-US',
    calendarSystem: 'jalali' as const,
    timeZone,
    timeFormat: Number(currentUser?.metadata?.[MetadataKey.TimeFormat]) === 1 ? '24h' as const : '12h' as const,
    theme: { mode: 'auto' as const },
    plugins: [localizationPlugin, dragPlugin],
    readOnly: false,
    eventDetailTrigger: 'click' as const,
    useEventDetailDialog: false,
    useEventDetailPanel: false,
    useCalendarHeader: true,
    useViewHeader: true,
  }), [calendars, createAppFlowyEvent, currentUser?.metadata, dayFlowEvents, dragPlugin, isPersian, isSmall, localizationPlugin, onEventClick, sourceCanWrite, timeZone, views, visibleSources]);
  const calendar = useCalendarApp(config);

  calendarRef.current = calendar;

  useEffect(() => {
    const dragService = calendar.app.getPlugin<DragService>('drag');

    dragService?.updateConfig({
      enableDrag: hasWritableVisibleSource,
      enableResize: hasWritableVisibleSource,
      enableCreate: hasWritableVisibleSource,
      enableAllDayCreate: hasWritableVisibleSource,
      onEventDrop: persistEventTime,
      onEventResize: persistEventTime,
    });
  }, [calendar.app, hasWritableVisibleSource, persistEventTime]);

  const onSourceEvents = useCallback((databaseId: string, snapshot: CalendarDataSourceSnapshot) => {
    setSnapshots((current) => {
      const previous = current[databaseId];

      if (previous?.events === snapshot.events && previous.loading === snapshot.loading) return current;
      return { ...current, [databaseId]: snapshot };
    });
  }, []);

  const enabledSourceIds = new Set(preferences.sources.map((source) => source.databaseId));
  const statusMessages = selectedSources.flatMap((source) => {
    const status = sourceStatuses[source.databaseId];

    if (status === 'denied') return [t('personalCalendar.sourceDenied', { name: source.name })];
    if (status === 'error') return [t('personalCalendar.sourceLoadError', { name: source.name })];
    return [];
  });

  return (
    <section className='workspace-calendar' dir={isPersian ? 'rtl' : 'ltr'} aria-label={t('personalCalendar.title')}>
      <header className='workspace-calendar-heading'>
        <div className='flex min-w-0 items-center gap-3'>
          <CalendarMonthOutlined className='text-icon-primary' aria-hidden='true' />
          <div className='min-w-0'>
            <h1 className='text-xl font-semibold text-text-primary'>{t('personalCalendar.title')}</h1>
            <p className='mt-0.5 text-sm text-text-secondary'>{t('personalCalendar.jalaliCalendar')}</p>
          </div>
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Button type='button' variant='outline' size='sm' onClick={() => calendar.goToToday()}>
            <TodayOutlined fontSize='small' aria-hidden='true' />{t('personalCalendar.today')}
          </Button>
          <Button type='button' variant='outline' size='sm' onClick={() => setSettingsOpen(true)}>
            <SettingsOutlined fontSize='small' aria-hidden='true' />{t('personalCalendar.manageSources')}
          </Button>
        </div>
      </header>

      {catalogError && <p className='workspace-calendar-notice' role='alert'>{t('personalCalendar.catalogError')}</p>}
      {saveError && <p className='workspace-calendar-notice' role='alert'>{t('personalCalendar.saveError')}</p>}
      {writeError && <p className='workspace-calendar-notice' role='alert'>{t('personalCalendar.writeError')}</p>}
      {statusMessages.map((message) => <p key={message} className='workspace-calendar-notice' role='alert'>{message}</p>)}

      <div className='workspace-calendar-layout'>
        <aside className='workspace-calendar-sources' aria-label={t('personalCalendar.selectedSources')}>
          <div className='workspace-calendar-sources-heading'>
            <h2 className='text-sm font-semibold text-text-primary'>{t('personalCalendar.selectedSources')}</h2>
            <span className='text-xs text-text-tertiary'>{selectedSources.length}</span>
          </div>
          {catalogLoading ? <p className='px-3 py-4 text-sm text-text-secondary' role='status'>{t('personalCalendar.loadingSources')}</p> : null}
          {!catalogLoading && selectedSources.length === 0 ? (
            <p className='px-3 py-4 text-sm text-text-secondary'>{t('personalCalendar.noSelectedSources')}</p>
          ) : null}
          {selectedSources.map((source) => {
            const tint = boardColumnTint(source.color);
            const status = sourceStatuses[source.databaseId];

            return (
              <div key={source.databaseId} className='workspace-calendar-source-row'>
                <input
                  type='checkbox'
                  checked={source.visible}
                  aria-label={t('personalCalendar.toggleSource', { name: source.name })}
                  disabled={saving}
                  onChange={(event) => updateSource(source.databaseId, { visible: event.target.checked })}
                />
                <span className='workspace-calendar-source-dot' style={{ backgroundColor: tint?.label }} aria-hidden='true' />
                <span className='min-w-0 flex-1 truncate text-sm text-text-primary'>{source.name || t('personalCalendar.untitledDatabase')}</span>
                {status === 'loading' ? <span className='workspace-calendar-source-status' role='status'>{t('personalCalendar.loadingShort')}</span> : null}
              </div>
            );
          })}
          {selectedSources.length > 0 ? (
            <p className='px-3 pb-3 pt-1 text-xs text-text-tertiary'>{t('personalCalendar.eventsAreReadOnly')}</p>
          ) : null}
        </aside>

        <div className='workspace-calendar-canvas'>
          {catalogLoading ? (
            <div className='workspace-calendar-empty' role='status'>{t('personalCalendar.loading')}</div>
          ) : selectedSources.length === 0 ? (
            <div className='workspace-calendar-empty'>
              <CalendarMonthOutlined className='mb-3 text-icon-tertiary' fontSize='large' aria-hidden='true' />
              <h2 className='text-base font-semibold text-text-primary'>{candidates.length ? t('personalCalendar.chooseSourceTitle') : t('personalCalendar.noCalendarDatabases')}</h2>
              <p className='mt-2 max-w-md text-sm text-text-secondary'>{candidates.length ? t('personalCalendar.chooseSourceDescription') : t('personalCalendar.noCalendarDatabasesDescription')}</p>
              {candidates.length > 0 && <Button className='mt-4' onClick={() => setSettingsOpen(true)}>{t('personalCalendar.manageSources')}</Button>}
            </div>
          ) : (
            <>
              <nav className='workspace-calendar-view-picker' aria-label={t('personalCalendar.chooseView')} role='group'>
                {PERSONAL_CALENDAR_VIEW_TYPES.map((view) => (
                  <Button
                    key={view}
                    type='button'
                    size='sm'
                    variant={calendar.currentView === view ? 'outline' : 'ghost'}
                    aria-pressed={calendar.currentView === view}
                    onClick={() => calendar.changeView(view satisfies PersonalCalendarViewType)}
                  >
                    {t(`personalCalendar.views.${view}`)}
                  </Button>
                ))}
              </nav>
              <DayFlowCalendar calendar={calendar} search={search} />
            </>
          )}
        </div>
      </div>

      <Dialog open={selectedEvent !== null} onOpenChange={(open) => { if (!open) setSelectedEvent(null); }}>
        {selectedEvent ? (() => {
          const meta = selectedEvent.meta;
          const databaseId = typeof meta?.databaseId === 'string' ? meta.databaseId : '';
          const rowId = typeof meta?.rowId === 'string' ? meta.rowId : '';
          const source = selectedSources.find((item) => item.databaseId === databaseId);
          const record = snapshots[databaseId]?.events.find((item) => item.rowId === rowId);
          const dateLocale = isPersian ? 'fa-IR-u-ca-persian' : 'en-US-u-ca-persian';
          const dateOptions: Intl.DateTimeFormatOptions = record?.allDay
            ? { dateStyle: 'full', timeZone }
            : { dateStyle: 'full', timeStyle: 'short', timeZone };
          const formatDate = (value: Date | undefined) => value && !Number.isNaN(value.getTime())
            ? new Intl.DateTimeFormat(dateLocale, dateOptions).format(value)
            : '';
          const startText = formatDate(record?.start);
          const endText = record?.isRange && record.end && record.end > (record.start ?? new Date(0))
            ? formatDate(record.end)
            : '';

          return (
            <DialogContent size='sm' dir={isPersian ? 'rtl' : 'ltr'} aria-describedby='personal-calendar-event-description'>
              <DialogHeader>
                <DialogTitle>{selectedEvent.title}</DialogTitle>
                <DialogDescription id='personal-calendar-event-description'>
                  {t('personalCalendar.eventDetailsDescription')}
                </DialogDescription>
              </DialogHeader>
              <dl className='personal-calendar-event-details'>
                <div>
                  <dt>{t('personalCalendar.eventDate')}</dt>
                  <dd>{startText || t('personalCalendar.eventDateUnavailable')}{endText ? ` – ${endText}` : ''}</dd>
                </div>
                <div>
                  <dt>{t('personalCalendar.eventCalendar')}</dt>
                  <dd className='flex min-w-0 items-center gap-2'>
                    <span className='workspace-calendar-source-dot' style={{ backgroundColor: source ? boardColumnTint(source.color)?.label : undefined }} aria-hidden='true' />
                    <span className='truncate'>{source?.name || t('personalCalendar.untitledDatabase')}</span>
                  </dd>
                </div>
              </dl>
              <DialogFooter>
                <Button type='button' variant='outline' onClick={() => setSelectedEvent(null)}>{t('personalCalendar.done')}</Button>
                <Button type='button' onClick={() => { setSelectedEvent(null); goToRecord(selectedEvent); }} disabled={!rowId || typeof meta?.viewId !== 'string'}>
                  {t('personalCalendar.openDatabaseRow')}
                </Button>
              </DialogFooter>
            </DialogContent>
          );
        })() : null}
      </Dialog>

      <div className='workspace-calendar-data-sources' aria-hidden='true'>
        {visibleSources.map((source) => {
          const doc = loadedDocs[source.databaseId];

          if (!doc || !workspaceId || sourceStatuses[source.databaseId] !== 'ready') return null;
          return (
            <Database
              key={`${source.databaseId}:${source.viewId}`}
              workspaceId={workspaceId}
              doc={doc}
              databasePageId={source.viewId}
              activeViewId={source.viewId}
              databaseName={source.name}
              readOnly={sourceCanWrite[source.databaseId] !== true}
              canWrite={sourceCanWrite[source.databaseId] === true}
              loadReadOnlyRows
              createRow={createRow}
              bindViewSync={bindViewSync}
              scheduleDeferredCleanup={scheduleDeferredCleanup}
              variant={UIVariant.App}
              calendarDataSourceOnly
              onCalendarEvents={(snapshot) => onSourceEvents(source.databaseId, snapshot)}
              onCalendarActions={onSourceActions}
              calendarDataSourceId={source.databaseId}
              onChangeView={() => undefined}
            />
          );
        })}
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent size='md' dir={isPersian ? 'rtl' : 'ltr'} aria-describedby='personal-calendar-dialog-description'>
          <DialogHeader>
            <DialogTitle>{t('personalCalendar.manageSources')}</DialogTitle>
            <DialogDescription id='personal-calendar-dialog-description'>{t('personalCalendar.manageDescription')}</DialogDescription>
          </DialogHeader>
          {catalogLoading ? <p role='status' className='py-6 text-sm text-text-secondary'>{t('personalCalendar.loadingSources')}</p> : null}
          {catalogError ? <p role='alert' className='py-4 text-sm text-text-error'>{t('personalCalendar.catalogError')}</p> : null}
          {!catalogLoading && candidates.length === 0 ? <p className='py-6 text-sm text-text-secondary'>{t('personalCalendar.noCalendarDatabases')}</p> : null}
          <div className='personal-calendar-source-options appflowy-scroll-container'>
            {candidates.map((candidate) => {
              const selected = preferences.sources.find((source) => source.databaseId === candidate.databaseId);
              const value = selected ?? {
                databaseId: candidate.databaseId,
                viewId: candidate.viewId,
                color: SelectOptionColor.OptionColor9,
                visible: true,
              };

              return (
                <div key={candidate.databaseId} className='personal-calendar-source-option'>
                  <label className='flex min-h-10 items-center gap-3 text-sm text-text-primary'>
                    <input
                      type='checkbox'
                      checked={enabledSourceIds.has(candidate.databaseId)}
                      disabled={saving}
                      onChange={(event) => toggleSource(candidate, event.target.checked)}
                    />
                    <span className='min-w-0 flex-1 truncate'>{candidate.name || t('personalCalendar.untitledDatabase')}</span>
                  </label>
                  {selected ? <SourceColorPicker source={{ ...candidate, ...value }} disabled={saving} onColorChange={(databaseId, color) => updateSource(databaseId, { color })} /> : null}
                </div>
              );
            })}
          </div>
          {saveError && <p className='pt-2 text-sm text-text-error' role='alert'>{t('personalCalendar.saveError')}</p>}
          <DialogFooter>
            <Button type='button' variant='outline' disabled={saving} onClick={() => setSettingsOpen(false)}>{t('personalCalendar.done')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
