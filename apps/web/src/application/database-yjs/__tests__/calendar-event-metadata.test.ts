import {
  normalizeCalendarRecurrenceRule,
  parseCalendarEventMetadata,
  serializeCalendarEventMetadata,
} from '../calendar-event-metadata';

describe('calendar event metadata', () => {
  it('round trips descriptions and recurring rules', () => {
    const serialized = serializeCalendarEventMetadata({
      description: 'مرور هفتگی',
      recurring: true,
      recurrenceRule: 'freq=weekly;interval=2;byday=MO,WE;count=10',
    });

    expect(serialized).toBe('{"description":"مرور هفتگی","recurring":true,"recurrenceRule":"FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10"}');
    expect(parseCalendarEventMetadata(serialized)).toEqual({
      description: 'مرور هفتگی',
      recurring: true,
      recurrenceRule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10',
    });
  });

  it('keeps description when recurrence is disabled', () => {
    expect(parseCalendarEventMetadata('{"description":"یادداشت","recurring":false}')).toEqual({
      description: 'یادداشت',
      recurring: false,
    });
  });

  it('round trips location, categories, external UID and conference details', () => {
    const serialized = serializeCalendarEventMetadata({
      description: '',
      recurring: false,
      location: 'تهران',
      categories: ['کاری', 'جلسه'],
      originalUid: 'meeting-123@example.com',
      conference: {
        provider: 'google-meet',
        joinUrl: 'https://meet.google.com/abc-defg-hij',
        meetingId: 'abc-defg-hij',
      },
    });

    expect(parseCalendarEventMetadata(serialized)).toEqual({
      description: '',
      recurring: false,
      location: 'تهران',
      categories: ['کاری', 'جلسه'],
      originalUid: 'meeting-123@example.com',
      conference: {
        provider: 'google-meet',
        joinUrl: 'https://meet.google.com/abc-defg-hij',
        meetingId: 'abc-defg-hij',
      },
    });
  });

  it('drops malformed or unsupported recurrence rules', () => {
    expect(normalizeCalendarRecurrenceRule('FREQ=HOURLY')).toBeUndefined();
    expect(normalizeCalendarRecurrenceRule('FREQ=DAILY;COUNT=2;UNTIL=20270101')).toBeUndefined();
    expect(parseCalendarEventMetadata('{"recurring":true,"recurrenceRule":"FREQ=DAILY;BOGUS=1"}')).toEqual({
      description: '',
      recurring: false,
    });
  });

  it('omits empty event metadata and rejects an invalid enabled rule', () => {
    expect(serializeCalendarEventMetadata({ description: '', recurring: false })).toBeUndefined();
    expect(() => serializeCalendarEventMetadata({ description: '', recurring: true, recurrenceRule: 'invalid' })).toThrow();
  });
});
