import { render, screen } from '@testing-library/react';

import { readNativeTaskDependencies } from '@/application/database-yjs/native-task-dependencies';

import { buildDependencyGraph, buildNativeTimelineOverlay } from '../scale/dependencies';
import { TimelineArrows } from '../TimelineArrows';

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
        firstVisibleIndex={0} lastVisibleIndex={2} canvasWidth={250} bodyHeight={150} left={0} />
    );

    expect(screen.getByTestId('timeline-native-arrow').getAttribute('data-link')).toBe('before:after');
    expect(container.querySelector('[data-hit-link]')).toBeNull();
    expect(buildNativeTimelineOverlay(rows, { ...native!, enabled: false }, editable).predecessors.size).toBe(0);
  });
});
