import dayjs from 'dayjs';

import { FieldType } from '@/application/database-yjs/database.type';

import { evaluateFormulaCell } from '../evaluate';
import { readFormulaSchema } from '../schema';

import { createFields, createRow } from './fixture';

// Date-only cells can retain timestamps after the user hides the time.
// Exercise the Yjs cell adapter as well as dateBetween (AppFlowy #9042).
function between(start: string, end: string, startTime: boolean, endTime: boolean, unit = 'days') {
  const fields = createFields([
    { id: 'in', name: 'Check in', type: FieldType.DateTime },
    { id: 'out', name: 'Check out', type: FieldType.DateTime },
    {
      id: 'nights',
      name: 'Duration (nights)',
      type: FieldType.Formula,
      typeOption: { expression: `dateBetween(prop("Check out"), prop("Check in"), "${unit}")` },
    },
  ]);
  const { row } = createRow('reservation', {
    in: { type: FieldType.DateTime, data: String(dayjs(start).unix()), extra: { include_time: startTime } },
    out: { type: FieldType.DateTime, data: String(dayjs(end).unix()), extra: { include_time: endTime } },
  });

  return evaluateFormulaCell({
    schema: readFormulaSchema(fields),
    field: fields.get('nights'),
    fieldId: 'nights',
    row,
    rowId: 'reservation',
  }).rawNumeric;
}

describe('dateBetween with stored date cells', () => {
  it.each<[string, string, number]>([
    ['2026-09-24T18:00', '2026-09-26T09:00', 2],
    ['2026-09-24T23:59:59', '2026-10-03T00:00', 9],
    ['2026-09-01T00:00', '2026-09-10T00:00', 9],
    ['2026-09-24T06:00', '2026-09-26T09:00', 2],
    ['2026-09-24T00:00', '2026-09-24T23:59:59', 0],
    ['2024-03-09T23:00', '2024-03-11T01:00', 2],
    ['2024-11-02T23:00', '2024-11-04T01:00', 2],
  ])('counts calendar days with hidden times: %s → %s', (start, end, expected) => {
    expect(between(start, end, false, false)).toBe(expected);
    expect(between(end, start, false, false)).toBe(-expected || 0);
  });

  it.each<[string, string, string, number]>([
    ['2026-09-24T18:00', '2026-09-26T09:00', 'hours', 48],
    ['2026-09-24T18:00', '2026-10-01T09:00', 'weeks', 1],
    ['2026-09-24T18:00', '2026-10-24T09:00', 'months', 1],
  ])('uses midnight for hidden times: %s → %s in %s', (start, end, unit, expected) => {
    expect(between(start, end, false, false, unit)).toBe(expected);
  });

  it('counts completed quarters across the year boundary without hidden times', () => {
    const start = '2026-11-15T21:40';
    const end = '2027-02-15T07:20';

    expect(between(start, end, false, false, 'quarters')).toBe(1);
    expect(between(end, start, false, false, 'quarters')).toBe(-1);
    expect(between(start, '2027-02-14T23:59', false, false, 'quarters')).toBe(0);
  });

  it.each<[boolean, boolean, number, number]>([
    [true, true, 1, 39],
    [false, true, 2, 57],
    [true, false, 1, 30],
  ])('preserves visible times: includeTime=%s/%s', (startTime, endTime, days, hours) => {
    const start = '2026-09-24T18:00';
    const end = '2026-09-26T09:00';

    expect(between(start, end, startTime, endTime)).toBe(days);
    expect(between(end, start, endTime, startTime)).toBe(-days);
    expect(between(start, end, startTime, endTime, 'hours')).toBe(hours);
  });

  it('ignores hidden times in date range endpoints', () => {
    const fields = createFields([
      { id: 'stay', name: 'Stay', type: FieldType.DateTime },
      {
        id: 'nights',
        name: 'Nights',
        type: FieldType.Formula,
        typeOption: { expression: 'dateBetween(dateEnd(prop("Stay")), dateStart(prop("Stay")), "days")' },
      },
    ]);
    const { row } = createRow('reservation', {
      stay: {
        type: FieldType.DateTime,
        data: String(dayjs('2026-09-24T18:00').unix()),
        extra: { include_time: false, is_range: true, end_timestamp: String(dayjs('2026-09-26T09:00').unix()) },
      },
    });

    expect(
      evaluateFormulaCell({
        schema: readFormulaSchema(fields),
        field: fields.get('nights'),
        fieldId: 'nights',
        row,
        rowId: 'reservation',
      }).rawNumeric
    ).toBe(2);
  });
});

function storedShift(expression: string, includeTime: boolean, includeRange = false) {
  const fields = createFields([
    { id: 'due', name: 'Due', type: FieldType.DateTime },
    { id: 'computed', name: 'Computed', type: FieldType.Formula, typeOption: { expression } },
  ]);
  const rawStart = dayjs('2026-09-24T18:40').unix();
  const { row } = createRow('task', {
    due: {
      type: FieldType.DateTime,
      data: String(rawStart),
      extra: {
        include_time: includeTime,
        ...(includeRange ? { is_range: true, end_timestamp: String(dayjs('2026-09-26T09:15').unix()) } : {}),
      },
    },
  });
  return evaluateFormulaCell({
    schema: readFormulaSchema(fields),
    field: fields.get('computed'),
    fieldId: 'computed',
    row,
    rowId: 'task',
  });
}

describe('date shifts on real stored date properties', () => {
  it('ignores hidden time for hourly shifts and preserves an explicitly visible time', () => {
    const expression = 'formatDate(dateAdd(prop("Due"), 2, "hours"), "YYYY-MM-DD HH:mm")';

    expect(storedShift(expression, false).text).toBe('2026-09-24 02:00');
    expect(storedShift(expression, true).text).toBe('2026-09-24 20:40');
  });

  it('subtracts minutes from midnight across a day boundary for date-only cells', () => {
    const expression = 'formatDate(dateSubtract(prop("Due"), 30, "minutes"), "YYYY-MM-DD HH:mm")';

    expect(storedShift(expression, false).text).toBe('2026-09-23 23:30');
    expect(storedShift(expression, true).text).toBe('2026-09-24 18:10');
  });

  it('starts both date-only endpoints at midnight and keeps visible endpoints intact', () => {
    const start = 'formatDate(dateStart(dateAdd(prop("Due"), 2, "hours")), "YYYY-MM-DD HH:mm")';
    const end = 'formatDate(dateEnd(dateAdd(prop("Due"), 2, "hours")), "YYYY-MM-DD HH:mm")';

    expect(storedShift(start, false, true).text).toBe('2026-09-24 02:00');
    expect(storedShift(end, false, true).text).toBe('2026-09-26 02:00');
    expect(storedShift(end, true, true).text).toBe('2026-09-26 11:15');
    expect(storedShift('dateAdd(prop("Due"), 1, "days")', false).value).toMatchObject({
      type: 'date',
      value: { start: dayjs('2026-09-25T00:00').valueOf(), includeTime: false },
    });
  });
});

describe('visible formula output from stored date properties', () => {
  it('formats a date-only deadline at local midnight without changing its timestamp', () => {
    const format = 'formatDate(prop("Due"), "YYYY-MM-DD HH:mm")';

    expect(storedShift(format, false).text).toBe('2026-09-24 00:00');
    expect(storedShift(format, true).text).toBe('2026-09-24 18:40');
    expect(storedShift('timestamp(prop("Due"))', false).rawNumeric).toBe(dayjs('2026-09-24T18:40').valueOf());
  });

  it('extracts hours and minutes only when they are enabled', () => {
    expect(storedShift('hour(prop("Due"))', false).rawNumeric).toBe(0);
    expect(storedShift('minute(prop("Due"))', false).rawNumeric).toBe(0);
    expect(storedShift('hour(prop("Due"))', true).rawNumeric).toBe(18);
    expect(storedShift('minute(prop("Due"))', true).rawNumeric).toBe(40);
  });

  it('preserves the range calendar end and strips only hidden clocks', () => {
    const format = 'formatDate(dateEnd(prop("Due")), "YYYY-MM-DD HH:mm")';

    expect(storedShift(format, false, true).text).toBe('2026-09-26 00:00');
    expect(storedShift(format, true, true).text).toBe('2026-09-26 09:15');
  });
});

describe('mixed date-only and timed endpoints in dateRange', () => {
  it('uses midnight for a hidden start time and retains an explicit end time', () => {
    const range = 'dateRange(prop("Due"), parseDate("2026-09-26T09:15"))';

    expect(storedShift(`formatDate(dateStart(${range}), "YYYY-MM-DD HH:mm")`, false).text)
      .toBe('2026-09-24 00:00');
    expect(storedShift(`formatDate(dateEnd(${range}), "YYYY-MM-DD HH:mm")`, false).text)
      .toBe('2026-09-26 09:15');
    expect(storedShift(`formatDate(dateStart(dateAdd(${range}, 2, "hours")), "HH:mm")`, false).text)
      .toBe('02:00');
    expect(storedShift(`formatDate(dateStart(${range}), "HH:mm")`, true).text).toBe('18:40');
  });

  it('uses midnight at the other end without rewriting the raw source instant', () => {
    const range = 'dateRange(parseDate("2026-09-23T09:15"), prop("Due"))';

    expect(storedShift(`formatDate(dateStart(${range}), "HH:mm")`, false).text).toBe('09:15');
    expect(storedShift(`formatDate(dateEnd(${range}), "YYYY-MM-DD HH:mm")`, false).text)
      .toBe('2026-09-24 00:00');
    expect(storedShift('timestamp(prop("Due"))', false).rawNumeric).toBe(dayjs('2026-09-24T18:40').valueOf());
  });
});
