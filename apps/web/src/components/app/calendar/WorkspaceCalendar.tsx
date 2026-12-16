import { createDragPlugin } from '@dayflow/plugin-drag';
import { createKeyboardShortcutsPlugin } from '@dayflow/plugin-keyboard-shortcuts';
import { createLocalizationPlugin, fa } from '@dayflow/plugin-localization';
import {
  createAgendaView,
  createAllDayEvent,
  createDayView,
  downloadICS,
  importICSFile,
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
import AddOutlined from '@mui/icons-material/AddOutlined';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import ChevronLeftOutlined from '@mui/icons-material/ChevronLeftOutlined';
import ChevronRightOutlined from '@mui/icons-material/ChevronRightOutlined';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import TodayOutlined from '@mui/icons-material/TodayOutlined';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Temporal } from 'temporal-polyfill';

import { boardColumnTint, BOARD_COLUMN_BASE_COLORS } from '@/application/database-yjs/board-column-color';
import {
  parseCalendarEventMetadata,
  serializeCalendarEventMetadata,
} from '@/application/database-yjs/calendar-event-metadata';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { dateToUnixTimestamp } from '@/utils/time';

import {
  buildPersonalCalendarCandidates,
  createJalaliEventDateRange,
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
  const recurrence = event.recurring && event.recurrenceRule
    ? { recurring: true, recurrenceRule: event.recurrenceRule }
    : {};
  const meta = {
    databaseId: source.databaseId,
    viewId: source.viewId,
    rowId: event.rowId,
    isRange: event.isRange,
    ...(event.location ? { location: event.location } : {}),
    ...(event.categories ? { categories: event.categories } : {}),
    ...(event.originalUid ? { originalUid: event.originalUid } : {}),
    ...recurrence,
  };
  const description = event.description || undefined;
  const conference = event.conference;

  if (event.allDay) {
    const end = event.isRange && event.end && event.end >= event.start ? event.end : event.start;

    return createAllDayEvent({ id, title, start: event.start, end, calendarId: source.databaseId, meta, description, conference });
  }

  const end = event.end && event.end > event.start ? event.end : new Date(event.start.getTime() + 30 * 60 * 1000);

  return createTimezoneEvent({ id, title, start: event.start, end, timeZone, calendarId: source.databaseId, meta, description, conference });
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

function jalaliDateInZone(date: Date, timeZone: string) {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .withCalendar('persian');
}

function jalaliDateToDate(date: Temporal.PlainDate, timeZone: string) {
  return new Date(Number(date.toZonedDateTime({ timeZone, plainTime: '12:00' }).toInstant().epochMilliseconds));
}

function PersonalCalendarMiniMonth({
  visibleMonth,
  selectedDate,
  events,
  eventColors,
  locale,
  timeZone,
  onMonthChange,
  onDateSelect,
}: {
  visibleMonth: Date;
  selectedDate: Date;
  events: DayFlowEvent[];
  eventColors: Record<string, string>;
  locale: string;
  timeZone: string;
  onMonthChange: (date: Date) => void;
  onDateSelect: (date: Date) => void;
}) {
  const { t } = useTranslation();
  const monthStart = useMemo(
    () => jalaliDateInZone(visibleMonth, timeZone).with({ day: 1 }),
    [timeZone, visibleMonth]
  );
  const selectedKey = jalaliDateInZone(selectedDate, timeZone).toString();
  const todayKey = Temporal.Now.zonedDateTimeISO(timeZone).toPlainDate().withCalendar('persian').toString();
  const leadingDays = (monthStart.dayOfWeek - 6 + 7) % 7;
  const cellCount = Math.ceil((leadingDays + monthStart.daysInMonth) / 7) * 7;
  const dates = Array.from({ length: cellCount }, (_, index) => monthStart.add({ days: index - leadingDays }));
  const eventsByDate = new Map<string, DayFlowEvent[]>();

  events.forEach((event) => {
    const eventDate = dayFlowDateToDate(event.start, timeZone);

    if (!eventDate) return;
    const key = jalaliDateInZone(eventDate, timeZone).toString();

    eventsByDate.set(key, [...(eventsByDate.get(key) ?? []), event]);
  });

  const weekStart = new Date(Date.UTC(2025, 2, 22, 12));
  const weekdayLabels = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);

    date.setUTCDate(date.getUTCDate() + index);
    return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(date);
  });
  const monthLabel = monthStart.toLocaleString(locale, { month: 'long', year: 'numeric' });
  const rtl = locale.startsWith('fa');

  const changeMonth = (amount: number) => {
    onMonthChange(jalaliDateToDate(monthStart.add({ months: amount }), timeZone));
  };

  return (
    <section className='workspace-calendar-mini-calendar' aria-label={t('personalCalendar.miniCalendar')}>
      <header className='workspace-calendar-mini-heading'>
        <h3 className='truncate text-sm font-semibold text-text-primary'>{monthLabel}</h3>
        <div className='flex shrink-0 items-center'>
          <button type='button' aria-label={t('personalCalendar.previousMonth')} onClick={() => changeMonth(-1)}>
            {rtl ? <ChevronRightOutlined fontSize='small' aria-hidden='true' /> : <ChevronLeftOutlined fontSize='small' aria-hidden='true' />}
          </button>
          <button type='button' aria-label={t('personalCalendar.nextMonth')} onClick={() => changeMonth(1)}>
            {rtl ? <ChevronLeftOutlined fontSize='small' aria-hidden='true' /> : <ChevronRightOutlined fontSize='small' aria-hidden='true' />}
          </button>
        </div>
      </header>
      <div className='workspace-calendar-mini-grid workspace-calendar-mini-weekdays' aria-hidden='true'>
        {weekdayLabels.map((weekday, index) => <span key={`${weekday}-${index}`}>{weekday}</span>)}
      </div>
      <div className='workspace-calendar-mini-grid'>
        {dates.map((date) => {
          const key = date.toString();
          const onCurrentMonth = date.month === monthStart.month && date.year === monthStart.year;
          const dayEvents = eventsByDate.get(key) ?? [];

          return (
            <button
              key={key}
              type='button'
              className='workspace-calendar-mini-day'
              data-current-month={onCurrentMonth}
              data-selected={key === selectedKey}
              aria-current={key === todayKey ? 'date' : undefined}
              aria-label={date.toLocaleString(locale, { dateStyle: 'full' })}
              aria-pressed={key === selectedKey}
              onClick={() => onDateSelect(jalaliDateToDate(date, timeZone))}
            >
              <span>{new Intl.NumberFormat(locale).format(date.day)}</span>
              {dayEvents.length > 0 ? (
                <span className='workspace-calendar-mini-dots' aria-hidden='true'>
                  {dayEvents.slice(0, 3).map((event) => {
                    const calendarId = event.calendarId ?? '';

                    return <i key={event.id} style={{ backgroundColor: eventColors[calendarId] }} />;
                  })}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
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
  const [sourceActionsReady, setSourceActionsReady] = useState<Record<string, boolean>>({});
  const [snapshots, setSnapshots] = useState<SourceSnapshots>({});
  const [loadedDocs, setLoadedDocs] = useState<Record<string, import('@/application/types').YDoc>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<DayFlowEvent | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => new Date());
  const [miniCalendarMonth, setMiniCalendarMonth] = useState(() => new Date());
  const [importTargetId, setImportTargetId] = useState('');
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [createEventTitle, setCreateEventTitle] = useState('');
  const [createEventStartTime, setCreateEventStartTime] = useState('09:00');
  const [createEventEndTime, setCreateEventEndTime] = useState('10:00');
  const [createEventAllDay, setCreateEventAllDay] = useState(false);
  const [createEventError, setCreateEventError] = useState<string | null>(null);
  const [createEventStatus, setCreateEventStatus] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [writeError, setWriteError] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const userRef = useRef(currentUser);
  const sourceActionsRef = useRef<SourceActions>({});
  const calendarRef = useRef<ReturnType<typeof useCalendarApp> | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const createEventInFlightRef = useRef(false);
  const draftEventSourcesRef = useRef<Record<string, { databaseId: string; viewId: string; rowId: string; isRange: boolean }>>({});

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
    setSourceActionsReady(Object.fromEntries(sourcesToLoad.map((source) => [source.databaseId, false])));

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
  const calendarColors = useMemo(
    () => Object.fromEntries(calendars.map((calendar) => [calendar.id, calendar.colors.lineColor])),
    [calendars]
  );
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
    const date = dayFlowDateToDate(event.start, timeZone);

    if (date) {
      setSelectedCalendarDate(date);
      setMiniCalendarMonth(date);
    }
  }, [timeZone]);
  const onCalendarDateChange = useCallback((date: Date) => {
    setSelectedCalendarDate(date);
    setMiniCalendarMonth(date);
  }, []);
  const selectMiniCalendarDate = useCallback((date: Date) => {
    setSelectedCalendarDate(date);
    calendarRef.current?.app.setCurrentDate(date);
    calendarRef.current?.app.selectDate(date);
  }, []);
  const onSourceActions = useCallback((databaseId: string, actions: CalendarDataSourceActions | undefined) => {
    if (actions) sourceActionsRef.current = { ...sourceActionsRef.current, [databaseId]: actions };
    else {
      const { [databaseId]: _removed, ...remaining } = sourceActionsRef.current;

      sourceActionsRef.current = remaining;
    }

    setSourceActionsReady((current) => ({ ...current, [databaseId]: Boolean(actions) }));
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
  const persistEventUpdate = useCallback(async (updated: DayFlowEvent) => {
    const masterId = updated._recurrenceMasterId;
    const sourceEvent = masterId
      ? dayFlowEvents.find((item) => item.id === masterId)
      : dayFlowEvents.find((item) => item.id === updated.id);
    const occurrenceBefore = masterId
      ? calendarRef.current?.app.getAllEvents().find((item) => item.id === updated.id)
        ?? (selectedEvent?.id === updated.id ? selectedEvent : undefined)
      : sourceEvent;
    const draftSource = draftEventSourcesRef.current[updated.id];
    const baseEvent = sourceEvent ?? occurrenceBefore ?? (draftSource
      ? { ...updated, meta: { ...updated.meta, ...draftSource } }
      : updated);
    const databaseId = typeof baseEvent.meta?.databaseId === 'string' ? baseEvent.meta.databaseId : baseEvent.calendarId;
    const rowId = baseEvent.meta?.rowId;

    try {
      if (!databaseId || typeof rowId !== 'string' || !rowId) throw new Error('Calendar event source is unavailable');
      const actions = await requireWritableSource(databaseId);
      const eventMetadata = parseCalendarEventMetadata({
        description: updated.description ?? '',
        recurring: updated.meta?.recurring,
        recurrenceRule: updated.meta?.recurrenceRule,
        location: updated.meta?.location,
        categories: updated.meta?.categories,
        originalUid: updated.meta?.originalUid,
        conference: updated.conference,
      });
      const serializedMetadata = serializeCalendarEventMetadata(eventMetadata);

      if (!masterId) {
        const start = dayFlowDateToDate(updated.start, timeZone);
        const end = dayFlowDateToDate(updated.end, timeZone, updated.allDay ? '23:59' : '00:00');

        if (!start) throw new Error('Calendar event start date is unavailable');
        const allDay = updated.allDay === true;
        const isRange = baseEvent.meta?.isRange !== false;
        const storedEnd = isRange && end && end > start ? end : undefined;

        await actions.updateEventTime(
          rowId,
          dateToUnixTimestamp(start),
          storedEnd ? dateToUnixTimestamp(storedEnd) : undefined,
          allDay
        );
      } else if (occurrenceBefore && sourceEvent) {
        const oldStart = dayFlowDateToDate(occurrenceBefore.start, timeZone);
        const newStart = dayFlowDateToDate(updated.start, timeZone);
        const masterStart = dayFlowDateToDate(sourceEvent.start, timeZone);
        const masterEnd = dayFlowDateToDate(sourceEvent.end, timeZone, updated.allDay ? '23:59' : '00:00');

        if (!oldStart || !newStart || !masterStart) throw new Error('Calendar event start date is unavailable');
        let shiftedStart = new Date(masterStart);
        let shiftedEnd = masterEnd ? new Date(masterEnd) : undefined;

        if (updated.allDay) {
          const calendarDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
          const dayOffset = Math.round((calendarDay(newStart) - calendarDay(oldStart)) / 86_400_000);

          shiftedStart.setDate(shiftedStart.getDate() + dayOffset);
          shiftedEnd?.setDate(shiftedEnd.getDate() + dayOffset);
        } else {
          const timeOffset = newStart.getTime() - oldStart.getTime();

          shiftedStart = new Date(shiftedStart.getTime() + timeOffset);
          if (shiftedEnd) shiftedEnd = new Date(shiftedEnd.getTime() + timeOffset);
        }

        await actions.updateEventTime(
          rowId,
          dateToUnixTimestamp(shiftedStart),
          sourceEvent.meta?.isRange !== false && shiftedEnd && shiftedEnd > shiftedStart
            ? dateToUnixTimestamp(shiftedEnd)
            : undefined,
          updated.allDay === true
        );
      }

      const contentActions = await requireWritableSource(databaseId);

      await contentActions.updateEventContent(rowId, updated.title.trim(), serializedMetadata);
      setWriteError(false);
    } catch {
      setWriteError(true);
      const original = calendarRef.current?.app.getAllEvents().find((item) => item.id === updated.id)
        ?? dayFlowEvents.find((item) => item.id === updated.id)
        ?? (selectedEvent?.id === updated.id ? selectedEvent : undefined);

      if (original) {
        await calendarRef.current?.updateEvent(updated.id, {
          title: original.title,
          description: original.description,
          start: original.start,
          end: original.end,
          allDay: original.allDay,
          meta: original.meta,
        }, false, 'remote');
      }
    }
  }, [dayFlowEvents, requireWritableSource, selectedEvent, timeZone]);
  const persistEventDelete = useCallback(async (eventId: string) => {
    const event = calendarRef.current?.app.getAllEvents().find((item) => item.id === eventId)
      ?? dayFlowEvents.find((item) => item.id === eventId)
      ?? (selectedEvent?.id === eventId ? selectedEvent : undefined);
    const draftSource = draftEventSourcesRef.current[eventId];
    const sourceEvent = event?._recurrenceMasterId
      ? dayFlowEvents.find((item) => item.id === event._recurrenceMasterId) ?? event
      : event;
    const sourceMeta = sourceEvent?.meta ?? draftSource;
    const databaseId = typeof sourceMeta?.databaseId === 'string' ? sourceMeta.databaseId : sourceEvent?.calendarId;
    const rowId = sourceMeta?.rowId;

    try {
      if (!databaseId || typeof rowId !== 'string' || !rowId) throw new Error('Calendar event source is unavailable');
      const actions = await requireWritableSource(databaseId);

      await actions.deleteEvent(rowId);
      delete draftEventSourcesRef.current[eventId];
      setSelectedEvent(null);
      setWriteError(false);
    } catch {
      setWriteError(true);
      if (event) await calendarRef.current?.updateEvent(event.id, event, false, 'remote');
    }
  }, [dayFlowEvents, requireWritableSource, selectedEvent]);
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
      const title = event.title.trim() || t('personalCalendar.untitled');
      const metadata = serializeCalendarEventMetadata(parseCalendarEventMetadata({
        description: event.description ?? '',
        recurring: event.meta?.recurring,
        recurrenceRule: event.meta?.recurrenceRule,
        location: event.meta?.location,
        categories: event.meta?.categories,
        originalUid: event.meta?.originalUid,
        conference: event.conference,
      }));
      const rowId = await actions.createEvent({
        startTimestamp: dateToUnixTimestamp(start),
        endTimestamp: storedEnd ? dateToUnixTimestamp(storedEnd) : undefined,
        includeTime: !allDay,
        title,
      });

      if (metadata) {
        const contentActions = await requireWritableSource(databaseId);

        await contentActions.updateEventContent(rowId, title, metadata);
      }

      if (!rowId) throw new Error('Calendar event was not created');
      draftEventSourcesRef.current[event.id] = {
        databaseId,
        viewId: visibleSources.find((source) => source.databaseId === databaseId)?.viewId ?? '',
        rowId,
        isRange: hasRange,
      };
      calendarRef.current?.app.applyEventsChanges({ delete: [event.id] }, false, 'remote');
      setWriteError(false);
    } catch {
      setWriteError(true);
      calendarRef.current?.app.applyEventsChanges({ delete: [event.id] }, false, 'remote');
    }
  }, [requireWritableSource, sourceCanWrite, t, timeZone, visibleSources]);
  const onSearchResultClick = useCallback<NonNullable<CalendarSearchProps['onResultClick']>>(({ event, closeSearch }) => {
    setSelectedEvent(event);
    const date = dayFlowDateToDate(event.start, timeZone);

    if (date) {
      setSelectedCalendarDate(date);
      setMiniCalendarMonth(date);
      calendarRef.current?.app.setCurrentDate(date);
    }

    calendarRef.current?.app.selectEvent(event.id);
    closeSearch();
  }, [timeZone]);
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
  const writableVisibleSources = useMemo(
    () => visibleSources.filter((source) => sourceCanWrite[source.databaseId] === true),
    [sourceCanWrite, visibleSources]
  );
  const writableSourceSignature = writableVisibleSources.map((source) => source.databaseId).join('|');
  const hasWritableVisibleSource = writableVisibleSources.length > 0;

  useEffect(() => {
    setImportTargetId((current) => writableVisibleSources.some((source) => source.databaseId === current)
      ? current
      : writableVisibleSources[0]?.databaseId ?? '');
  }, [writableSourceSignature, writableVisibleSources]);

  const selectedDateLabel = new Intl.DateTimeFormat(
    isPersian ? 'fa-IR-u-ca-persian' : 'en-US-u-ca-persian',
    { dateStyle: 'full', timeZone }
  ).format(selectedCalendarDate);
  const openCreateEventDialog = () => {
    setCreateEventError(null);
    setCreateEventStatus(null);
    setCreateEventTitle('');
    setCreateEventAllDay(false);
    setCreateEventStartTime('09:00');
    setCreateEventEndTime('10:00');
    setCreateEventOpen(true);
  };

  const onCreateEvent = useCallback(async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (createEventInFlightRef.current) return;
    setCreateEventError(null);
    setCreateEventStatus(null);

    const title = createEventTitle.trim();

    if (!title) {
      setCreateEventError(t('personalCalendar.eventTitleRequired'));
      return;
    }

    if (!importTargetId) {
      setCreateEventError(t('personalCalendar.noWritableCalendar'));
      return;
    }

    createEventInFlightRef.current = true;
    setCreatingEvent(true);

    try {
      const { start, end } = createJalaliEventDateRange(
        selectedCalendarDate,
        createEventStartTime,
        createEventEndTime,
        createEventAllDay,
        timeZone
      );
      const actions = await requireWritableSource(importTargetId);
      const rowId = await actions.createEvent({
        startTimestamp: dateToUnixTimestamp(start),
        endTimestamp: end ? dateToUnixTimestamp(end) : undefined,
        includeTime: !createEventAllDay,
        title,
      });

      if (!rowId) throw new Error('Calendar event row was not created');
      setCreateEventOpen(false);
      setCreateEventStatus(t('personalCalendar.eventCreated', { title }));
    } catch (error) {
      const message = error instanceof Error ? error.message : '';

      setCreateEventError(message === 'Calendar event end must be after start'
        ? t('personalCalendar.endBeforeStart')
        : message === 'Calendar event time is invalid'
          ? t('personalCalendar.invalidEventTime')
          : t('personalCalendar.createEventFailed'));
    } finally {
      createEventInFlightRef.current = false;
      setCreatingEvent(false);
    }
  }, [createEventAllDay, createEventEndTime, createEventStartTime, createEventTitle, importTargetId, requireWritableSource, selectedCalendarDate, t, timeZone]);

  const onImportFile = useCallback(async (inputEvent: ChangeEvent<HTMLInputElement>) => {
    const file = inputEvent.currentTarget.files?.[0];

    if (!file) return;
    inputEvent.currentTarget.value = '';
    setImporting(true);
    setImportStatus(null);
    let importedCount = 0;
    let failedCount = 0;

    try {
      if (!importTargetId) throw new Error('No writable calendar is selected');
      const result = await importICSFile(file, { calendarId: importTargetId, defaultTimeZone: timeZone });

      if (result.events.length > 500) {
        setImportStatus(t('personalCalendar.importLimit'));
        return;
      }

      failedCount = result.errors.length;

      for (const importedEvent of result.events) {
        try {
          const allDay = importedEvent.allDay === true;
          const start = dayFlowDateToDate(importedEvent.start, timeZone);
          const end = dayFlowDateToDate(importedEvent.end, timeZone, allDay ? '23:59' : '00:00');
          const metadataValue = parseCalendarEventMetadata({
            description: importedEvent.description ?? '',
            recurring: importedEvent.meta?.recurring,
            recurrenceRule: importedEvent.meta?.recurrenceRule,
            location: importedEvent.meta?.location,
            categories: importedEvent.meta?.categories,
            originalUid: importedEvent.meta?.originalUid,
            conference: importedEvent.conference,
          });

          if (importedEvent.meta?.recurring === true && !metadataValue.recurring) {
            throw new Error('Unsupported calendar recurrence rule');
          }

          if (!start) throw new Error('Calendar event start date is unavailable');

          const sameAllDay = allDay && end
            && new Intl.DateTimeFormat('en-CA', { timeZone }).format(start) === new Intl.DateTimeFormat('en-CA', { timeZone }).format(end);
          const hasRange = Boolean(end && (allDay ? !sameAllDay : end > start));
          const metadata = serializeCalendarEventMetadata(metadataValue);
          const actions = await requireWritableSource(importTargetId);
          const title = importedEvent.title.trim() || t('personalCalendar.untitled');
          const rowId = await actions.createEvent({
            startTimestamp: dateToUnixTimestamp(start),
            endTimestamp: hasRange && end ? dateToUnixTimestamp(end) : undefined,
            includeTime: !allDay,
            title,
          });

          if (metadata) {
            const contentActions = await requireWritableSource(importTargetId);

            await contentActions.updateEventContent(rowId, title, metadata);
          }

          importedCount += 1;
        } catch {
          failedCount += 1;
        }
      }

      if (importedCount && failedCount) {
        setImportStatus(t('personalCalendar.importPartial', { imported: importedCount, failed: failedCount }));
      } else if (importedCount) {
        setImportStatus(t('personalCalendar.importSuccess', { count: importedCount }));
      } else {
        setImportStatus(t('personalCalendar.importFailed'));
      }
    } catch {
      setImportStatus(t('personalCalendar.importFailed'));
    } finally {
      setImporting(false);
    }
  }, [importTargetId, requireWritableSource, t, timeZone]);

  const exportCalendar = useCallback(() => {
    downloadICS(dayFlowEvents, {
      calendarName: t('personalCalendar.title'),
      filename: t('personalCalendar.exportFilename'),
      includeTimezone: true,
    });
  }, [dayFlowEvents, t]);
  const dragPlugin = useMemo(() => createDragPlugin({
    enableDrag: true,
    enableResize: true,
    enableCreate: true,
    enableAllDayCreate: true,
    onEventDrop: persistEventTime,
    onEventResize: persistEventTime,
  }), [persistEventTime]);
  const keyboardShortcutsPlugin = useMemo(() => createKeyboardShortcutsPlugin(), []);
  const config = useMemo(() => ({
    views,
    events: dayFlowEvents,
    calendars,
    callbacks: {
      onEventClick,
      onEventCreate: createAppFlowyEvent,
      onEventUpdate: persistEventUpdate,
      onEventDelete: persistEventDelete,
      onDateChange: onCalendarDateChange,
    },
    defaultCalendar: visibleSources.find((source) => sourceCanWrite[source.databaseId])?.databaseId,
    defaultView: isSmall ? 'day' : 'week',
    switcherMode: 'buttons' as const,
    locale: isPersian ? 'fa-IR' : 'en-US',
    calendarSystem: 'jalali' as const,
    timeZone,
    timeFormat: Number(currentUser?.metadata?.[MetadataKey.TimeFormat]) === 1 ? '24h' as const : '12h' as const,
    theme: { mode: 'auto' as const },
    plugins: [localizationPlugin, dragPlugin, keyboardShortcutsPlugin],
    readOnly: false,
    eventDetailTrigger: 'click' as const,
    useEventDetailDialog: true,
    useEventDetailPanel: false,
    useCalendarHeader: true,
    useViewHeader: true,
  }), [calendars, createAppFlowyEvent, currentUser?.metadata, dayFlowEvents, dragPlugin, isPersian, isSmall, keyboardShortcutsPlugin, localizationPlugin, onCalendarDateChange, onEventClick, persistEventDelete, persistEventUpdate, sourceCanWrite, timeZone, views, visibleSources]);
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

      <div className='workspace-calendar-transfer'>
        <Button
          type='button'
          size='sm'
          disabled={!importTargetId || sourceStatuses[importTargetId] !== 'ready' || !sourceActionsReady[importTargetId] || creatingEvent}
          onClick={openCreateEventDialog}
        >
          <AddOutlined fontSize='small' aria-hidden='true' />
          {t('personalCalendar.addEvent')}
        </Button>
        <label className='workspace-calendar-target-label' htmlFor='personal-calendar-import-target'>{t('personalCalendar.targetDatabase')}</label>
        <select
          id='personal-calendar-import-target'
          className='workspace-calendar-import-target'
          value={importTargetId}
          disabled={importing || writableVisibleSources.length === 0}
          onChange={(event) => setImportTargetId(event.target.value)}
        >
          {writableVisibleSources.map((source) => (
            <option key={source.databaseId} value={source.databaseId}>{source.name || t('personalCalendar.untitledDatabase')}</option>
          ))}
        </select>
        <input
          ref={importInputRef}
          className='hidden'
          type='file'
          accept='.ics,text/calendar'
          aria-label={t('personalCalendar.importCalendar')}
          onChange={(event) => void onImportFile(event)}
        />
        <Button type='button' variant='outline' size='sm' disabled={!importTargetId || !sourceActionsReady[importTargetId] || importing} onClick={() => importInputRef.current?.click()}>
          <FileUploadOutlined fontSize='small' aria-hidden='true' />
          {t('personalCalendar.importCalendar')}
        </Button>
        <Button type='button' variant='outline' size='sm' disabled={dayFlowEvents.length === 0} onClick={exportCalendar}>
          <FileDownloadOutlined fontSize='small' aria-hidden='true' />
          {t('personalCalendar.exportCalendar')}
        </Button>
      </div>

      {catalogError && <p className='workspace-calendar-notice' role='alert'>{t('personalCalendar.catalogError')}</p>}
      {saveError && <p className='workspace-calendar-notice' role='alert'>{t('personalCalendar.saveError')}</p>}
      {writeError && <p className='workspace-calendar-notice' role='alert'>{t('personalCalendar.writeError')}</p>}
      {importStatus && <p className='workspace-calendar-import-status' role={importStatus === t('personalCalendar.importFailed') ? 'alert' : 'status'}>{importStatus}</p>}
      {createEventStatus && <p className='workspace-calendar-import-status' role='status'>{createEventStatus}</p>}
      {statusMessages.map((message) => <p key={message} className='workspace-calendar-notice' role='alert'>{message}</p>)}
      {selectedEvent ? (
        <div className='workspace-calendar-selected-event' role='status'>
          <span className='min-w-0 flex-1 truncate text-sm text-text-primary'>{selectedEvent.title}</span>
          <Button type='button' variant='outline' size='sm' onClick={() => goToRecord(selectedEvent)}>
            {t('personalCalendar.openDatabaseRow')}
          </Button>
          <Button type='button' variant='ghost' size='sm' onClick={() => setSelectedEvent(null)}>
            {t('personalCalendar.done')}
          </Button>
        </div>
      ) : null}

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
          <PersonalCalendarMiniMonth
            visibleMonth={miniCalendarMonth}
            selectedDate={selectedCalendarDate}
            events={dayFlowEvents}
            eventColors={calendarColors}
            locale={isPersian ? 'fa-IR-u-ca-persian' : 'en-US-u-ca-persian'}
            timeZone={timeZone}
            onMonthChange={setMiniCalendarMonth}
            onDateSelect={selectMiniCalendarDate}
          />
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

      <Dialog open={createEventOpen} onOpenChange={setCreateEventOpen}>
        <DialogContent size='md' dir={isPersian ? 'rtl' : 'ltr'} aria-describedby='personal-calendar-create-description'>
          <form className='workspace-calendar-create-form' onSubmit={(event) => void onCreateEvent(event)}>
            <DialogHeader>
              <DialogTitle>{t('personalCalendar.addEvent')}</DialogTitle>
              <DialogDescription id='personal-calendar-create-description'>{t('personalCalendar.createEventDescription')}</DialogDescription>
            </DialogHeader>
            <div className='workspace-calendar-create-fields'>
              <div>
                <Label htmlFor='personal-calendar-create-title'>{t('personalCalendar.eventTitle')}</Label>
                <Input
                  id='personal-calendar-create-title'
                  autoFocus
                  required
                  maxLength={512}
                  value={createEventTitle}
                  onChange={(event) => setCreateEventTitle(event.target.value)}
                  placeholder={t('personalCalendar.eventTitlePlaceholder')}
                />
              </div>
              <div className='workspace-calendar-create-date'>
                <div>
                  <Label>{t('personalCalendar.eventDate')}</Label>
                  <p className='workspace-calendar-create-date-label'>{selectedDateLabel}</p>
                </div>
                <PersonalCalendarMiniMonth
                  visibleMonth={miniCalendarMonth}
                  selectedDate={selectedCalendarDate}
                  events={dayFlowEvents}
                  eventColors={calendarColors}
                  locale={isPersian ? 'fa-IR-u-ca-persian' : 'en-US-u-ca-persian'}
                  timeZone={timeZone}
                  onMonthChange={setMiniCalendarMonth}
                  onDateSelect={selectMiniCalendarDate}
                />
              </div>
              <label className='workspace-calendar-create-all-day'>
                <input
                  type='checkbox'
                  checked={createEventAllDay}
                  onChange={(event) => setCreateEventAllDay(event.target.checked)}
                />
                <span>{t('personalCalendar.allDay')}</span>
              </label>
              {!createEventAllDay ? (
                <div className='workspace-calendar-create-time-grid'>
                  <div>
                    <Label htmlFor='personal-calendar-create-start'>{t('personalCalendar.startTime')}</Label>
                    <Input
                      id='personal-calendar-create-start'
                      required
                      type='time'
                      value={createEventStartTime}
                      onChange={(event) => setCreateEventStartTime(event.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor='personal-calendar-create-end'>{t('personalCalendar.endTime')}</Label>
                    <Input
                      id='personal-calendar-create-end'
                      required
                      type='time'
                      value={createEventEndTime}
                      onChange={(event) => setCreateEventEndTime(event.target.value)}
                    />
                  </div>
                </div>
              ) : null}
              <div className='workspace-calendar-create-target'>
                <Label htmlFor='personal-calendar-create-target'>{t('personalCalendar.targetDatabase')}</Label>
                <select
                  id='personal-calendar-create-target'
                  className='workspace-calendar-import-target mt-2 w-full max-w-none'
                  value={importTargetId}
                  disabled={creatingEvent || !sourceActionsReady[importTargetId] || writableVisibleSources.length === 0}
                  onChange={(event) => {
                    setImportTargetId(event.target.value);
                    setCreateEventError(null);
                  }}
                >
                  {writableVisibleSources.map((source) => (
                    <option key={source.databaseId} value={source.databaseId}>{source.name || t('personalCalendar.untitledDatabase')}</option>
                  ))}
                </select>
              </div>
              {createEventError ? <p className='workspace-calendar-create-error' role='alert'>{createEventError}</p> : null}
            </div>
            <DialogFooter>
              <Button type='button' variant='outline' disabled={creatingEvent} onClick={() => setCreateEventOpen(false)}>
                {t('personalCalendar.cancel')}
              </Button>
              <Button type='submit' disabled={!importTargetId || !sourceActionsReady[importTargetId] || creatingEvent}>
                {creatingEvent ? t('personalCalendar.creatingEvent') : t('personalCalendar.saveEvent')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
