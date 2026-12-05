import { fireEvent, render, screen } from '@testing-library/react';

import { TimelineDependencyType } from '@/application/database-yjs/database.type';
import { readNativeTaskDependencies } from '@/application/database-yjs/native-task-dependencies';

import { buildDependencyGraph, buildNativeTimelineOverlay, nativeTimelineConflicts, timelineConflictGraph } from '../scale/dependencies';
import { webTimelineConflicts } from '../hooks/useTimelineDrag';
import { TimelineArrows } from '../TimelineArrows';
import { TimelineNativeConflicts } from '../TimelineNativeConflicts';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('native dependency overlay', () => {
  it('draws only visible, non-duplicated native links and never exposes an editable hit path', () => {
    const rows = ['before', 'editable', 'after'];
    const editable = buildDependencyGraph(rows, new Map([['editable', ['before']]]));
    const native = readNativeTaskDependencies({
      databaseTaskDependenciesV1: {
        version: 1, enabled: true,
        prerequisites: { editable: ['before'], after: ['before', 'hidden'], hidden: ['editable'] },
      },
    });
    const overlay = buildNativeTimelineOverlay(rows, native, editable);

    expect(overlay.predecessors).toEqual(new Map([['after', ['before']]]));
    expect(editable.predecessors).toEqual(new Map([['editable', ['before']]]));
    const rects = [{ left: 10, width: 30 }, { left: 50, width: 30 }, { left: 90, width: 30 }];
    const { container } = render(
      <TimelineArrows source='native' graph={overlay} rowIds={rows} rects={rects}
        conflictKeys={new Set(['before:after'])}
        firstVisibleIndex={0} lastVisibleIndex={2} canvasWidth={250} bodyHeight={150} left={0} />
    );

    expect(screen.getByTestId('timeline-native-arrow').getAttribute('data-link')).toBe('before:after');
    expect(screen.getByTestId('timeline-native-arrow').getAttribute('data-conflict')).toBe('true');
    expect(container.querySelector('[data-hit-link]')).toBeNull();
    expect(buildNativeTimelineOverlay(rows, { ...native!, enabled: false }, editable).predecessors.size).toBe(0);
  });

  it('opens both affected tasks from the warning and hides links outside the current rows', () => {
    const rows = [{ rowId: 'before', title: 'Design' }, { rowId: 'after', title: 'Build' }];
    const graph = buildDependencyGraph(['before', 'after', 'hidden'], new Map([['after', ['before', 'hidden']]]));
    const keys = new Set(['before:after', 'hidden:after']);
    const open = jest.fn();
    const { rerender } = render(<TimelineNativeConflicts graph={graph} conflictKeys={keys} rows={rows} onOpen={open} />);

    expect(screen.getByText('nativeTaskDependencies.scheduleConflicts')).toBeTruthy();
    fireEvent.click(screen.getByText('Design'));
    fireEvent.click(screen.getByText('Build'));
    expect(open.mock.calls).toEqual([['before'], ['after']]);
    expect(screen.getAllByText('nativeTaskDependencies.conflictPredecessor')).toHaveLength(1);

    rerender(<TimelineNativeConflicts graph={graph} conflictKeys={keys} rows={rows.slice(1)} onOpen={open} />);
    expect(screen.queryByText('nativeTaskDependencies.scheduleConflicts')).toBeNull();
  });

  it('uses exact times for timed edges and inclusive dates for all-day or mixed edges', () => {
    const graph = buildDependencyGraph(['before', 'after'], new Map([['after', ['before']]]));
    const start = new Date(2026, 11, 4, 9);
    const end = new Date(2026, 11, 4, 10);
    const before = { rowId: 'before', allDay: false, start, end };
    const after = { rowId: 'after', allDay: false, start: end };

    expect(nativeTimelineConflicts(graph, [before, after]).size).toBe(0);
    expect(nativeTimelineConflicts(graph, [before, { ...after, start }])).toEqual(new Set(['before:after']));
    expect(nativeTimelineConflicts(graph, [before, { ...after, allDay: true }])).toEqual(new Set(['before:after']));
    expect(nativeTimelineConflicts(graph, [before, { ...after, allDay: true, start: new Date(2026, 11, 5) }]).size).toBe(0);
    expect(nativeTimelineConflicts(graph, [before]).size).toBe(0);
    expect(nativeTimelineConflicts(graph, [{ ...before, end: undefined }, { ...after, start }]).size).toBe(0);
  });
});

describe('web-managed schedule conflicts', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour);
  const a = { rowId: 'a', start: at(4, 9), end: at(4, 12), allDay: false };
  const b = { rowId: 'b', start: at(4, 11), end: at(4, 14), allDay: false };
  const visible = new Set(['a', 'b']);
  const graphFor = (type: TimelineDependencyType, lag = 0) => buildDependencyGraph(
    ['a', 'b'], new Map([['b', ['a']]]), { links: { 'a:b': { type, lag } } }
  );

  it('uses the link type, calendar lag and actual endpoint times', () => {
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.FinishToStart), [a, b], visible)).toEqual(new Set(['a:b']));
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.StartToStart), [a, b], visible).size).toBe(0);
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.FinishToFinish), [a, b], visible).size).toBe(0);
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.StartToFinish, 1), [a, b], visible)).toEqual(new Set(['a:b']));
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.FinishToStart, -1), [a, b], visible).size).toBe(0);
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.FinishToStart), [{ ...a, end: undefined }, b], visible).size).toBe(0);
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.FinishToStart), [
      { ...a, start: at(4, 0), end: at(4, 0), allDay: true }, b,
    ], visible)).toEqual(new Set(['a:b']));
    expect(webTimelineConflicts(graphFor(TimelineDependencyType.FinishToStart), [a, b], new Set(['b'])).size).toBe(0);
  });

  it('combines the warning once while leaving the web arrow editable', () => {
    const graph = graphFor(TimelineDependencyType.FinishToStart);
    const keys = webTimelineConflicts(graph, [a, b], visible);
    const combined = timelineConflictGraph([{ graph, keys }, { graph, keys }]);

    expect(combined.predecessors).toEqual(new Map([['b', ['a']]]));
    const { container } = render(<TimelineArrows graph={graph} rowIds={['a', 'b']}
      conflictKeys={keys} rects={[{ left: 10, width: 40 }, { left: 30, width: 30 }]}
      firstVisibleIndex={0} lastVisibleIndex={1} canvasWidth={200} bodyHeight={120} left={0} />);
    expect(screen.getByTestId('timeline-arrow').getAttribute('data-conflict')).toBe('true');
    expect(container.querySelector('[data-hit-link="a:b"]')).not.toBeNull();
  });
});
