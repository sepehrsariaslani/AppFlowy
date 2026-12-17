import { alignBoxes, anchorBoxes, canFitPage, reorderLayers, toggleLayerSelection } from '../geometry';

describe('print layout geometry', () => {
  const page = { width: 210, height: 297 };
  const boxes = [
    { x: 10, y: 20, width: 20, height: 10 },
    { x: 50, y: 40, width: 40, height: 20 },
    { x: 130, y: 100, width: 10, height: 30 },
  ];

  it('aligns a single element to the page and multiple elements to their bounds', () => {
    expect(alignBoxes([boxes[0]], page, 'center')[0].x).toBe(95);
    expect(alignBoxes(boxes, page, 'right').map((box) => box.x + box.width)).toEqual([140, 140, 140]);
    expect(alignBoxes(boxes, page, 'top').map((box) => box.y)).toEqual([20, 20, 20]);
  });

  it('distributes gaps equally and keeps the first and last edges fixed', () => {
    const [first, second, last] = alignBoxes(boxes, page, 'distributeX');

    expect(first.x).toBe(10);
    expect(last.x + last.width).toBe(140);
    expect(second.x - (first.x + first.width)).toBe(last.x - (second.x + second.width));
    expect(alignBoxes(boxes.slice(0, 2), page, 'distributeY')).toEqual(boxes.slice(0, 2));
  });

  it('anchors the selection as a group and rejects page sizes that crop elements', () => {
    const anchored = anchorBoxes(boxes, page, 'right', 'bottom');

    expect(Math.max(...anchored.map((box) => box.x + box.width))).toBe(210);
    expect(Math.max(...anchored.map((box) => box.y + box.height))).toBe(297);
    expect(anchored[1].x - anchored[0].x).toBe(40);
    expect(canFitPage(boxes, 100, 297)).toBe(false);
    expect(canFitPage(boxes, 210, 297)).toBe(true);
  });

  it('changes the actual layer order while preserving field bindings', () => {
    const layers = [{ name: 'first', field: 'a' }, { name: 'second', field: 'b' }];

    expect(reorderLayers(layers, 'first', 1)).toEqual([layers[1], layers[0]]);
    expect(reorderLayers(layers, 'first', -1)).toEqual(layers);
    expect(layers[0].field).toBe('a');
  });

  it('supports selecting and deselecting layers with Shift', () => {
    expect(toggleLayerSelection(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(toggleLayerSelection(['a', 'b'], 'a', true)).toEqual(['b']);
    expect(toggleLayerSelection(['a', 'b'], 'c', false)).toEqual(['c']);
  });
});
