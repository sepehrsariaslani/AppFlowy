import { fireEvent, render, screen } from '@testing-library/react';

import { readNativeTaskDependencies } from '@/application/database-yjs/native-task-dependencies';

import { buildDependencyGraph, buildNativeTimelineOverlay, nativeTimelineConflicts } from '../scale/dependencies';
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
