import { readNativeTaskDependencies, visibleTaskDependencies } from '@/application/database-yjs/native-task-dependencies';

describe('web display of native task dependencies', () => {
  it('reads prerequisite and dependent edges with native insertion order', () => {
    const graph = readNativeTaskDependencies({ databaseTaskDependenciesV1: {
      version: 1, prerequisites: { first: ['prep'], second: ['first'], third: ['first'], final: ['third', 'second'] },
    } });
    const visible = new Set(['first', 'prep', 'second', 'third', 'final']);

    expect(visibleTaskDependencies(graph, 'first', visible)).toEqual({ before: ['prep'], after: ['second', 'third'] });
    expect(visibleTaskDependencies(graph, 'final', visible)).toEqual({ before: ['third', 'second'], after: [] });
  });

  it('does not reveal a related row or its existence outside the current authorized result', () => {
    const graph = readNativeTaskDependencies({ databaseTaskDependenciesV1: {
      version: 1, enabled: true, prerequisites: { open: ['outside', 'visible'], hidden: ['open'] },
    } });
    const visible = new Set(['open', 'visible']);

    expect(visibleTaskDependencies(graph, 'open', visible)).toEqual({ before: ['visible'], after: [] });
    expect(visibleTaskDependencies(graph, 'hidden', visible)).toEqual({ before: [], after: [] });
  });

  it.each([
    ['cycle', 1, { a: ['b'], b: ['a'] }],
    ['duplicate edge', 1, { a: ['b', 'b'] }],
    ['self-edge', 1, { a: ['a'] }],
    ['invalid ID', 1, { a: [null] }],
    ['invalid list', 1, { a: 'b' }],
    ['unknown contract', 2, { a: ['b'] }],
  ])('rejects %s', (_scenario, version, prerequisites) => {
    expect(readNativeTaskDependencies({ databaseTaskDependenciesV1: { version, prerequisites } })).toBeNull();
  });

  it('leaves the graph hidden when disabled in native settings', () => {
    const graph = readNativeTaskDependencies({ databaseTaskDependenciesV1: {
      version: 1, enabled: false, prerequisites: { a: ['b'] },
    } });

    expect(visibleTaskDependencies(graph, 'a', new Set(['a', 'b']))).toEqual({ before: [], after: [] });
  });
});
