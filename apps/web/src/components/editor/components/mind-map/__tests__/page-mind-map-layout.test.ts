import { layoutPageMindMap } from '../page-mind-map-layout';

it('centers the page root over a horizontally arranged branch tree', () => {
  const layout = layoutPageMindMap(
    {
      title: 'Plan',
      children: [
        { id: 'first', kind: 'heading', level: 1, text: 'First', children: [] },
        { id: 'second', kind: 'heading', level: 1, text: 'Second', children: [] },
      ],
    },
    'Untitled'
  );
  const rootCenter = layout.root.x + layout.root.width / 2;
  const branchBoundsCenter = (layout.root.children[0].x + layout.root.children[1].x + layout.root.children[1].width) / 2;

  expect(layout.root.children).toHaveLength(2);
  expect(layout.root.children[0].x).toBeLessThan(layout.root.children[1].x);
  expect(layout.root.y).toBeLessThan(layout.root.children[0].y);
  expect(rootCenter).toBeCloseTo(branchBoundsCenter);
});

it('allocates more horizontal room to a branch with nested children', () => {
  const layout = layoutPageMindMap(
    {
      title: 'Plan',
      children: [
        {
          id: 'large',
          kind: 'heading',
          level: 1,
          text: 'Large branch',
          children: [
            { id: 'a', kind: 'heading', level: 2, text: 'A', children: [] },
            { id: 'b', kind: 'heading', level: 2, text: 'B', children: [] },
          ],
        },
        { id: 'small', kind: 'heading', level: 1, text: 'Small branch', children: [] },
      ],
    },
    'Untitled'
  );

  expect(layout.root.children[0].children).toHaveLength(2);
  const nestedBoundsCenter =
    (layout.root.children[0].children[0].x +
      layout.root.children[0].children[1].x +
      layout.root.children[0].children[1].width) /
    2;

  expect(layout.root.children[0].x + layout.root.children[0].width / 2).toBeCloseTo(nestedBoundsCenter);
  expect(layout.width).toBeGreaterThan(layout.root.children[1].x + layout.root.children[1].width);
});
