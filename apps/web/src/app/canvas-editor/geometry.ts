export type Box = { x: number; y: number; width: number; height: number };
export type AlignAction = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distributeX' | 'distributeY';

export function alignBoxes(boxes: Box[], page: { width: number; height: number }, action: AlignAction): Box[] {
  if (!boxes.length || (action.startsWith('distribute') && boxes.length < 3)) return boxes.map((box) => ({ ...box }));
  const left = boxes.length === 1 ? 0 : Math.min(...boxes.map((b) => b.x));
  const top = boxes.length === 1 ? 0 : Math.min(...boxes.map((b) => b.y));
  const right = boxes.length === 1 ? page.width : Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = boxes.length === 1 ? page.height : Math.max(...boxes.map((b) => b.y + b.height));
  const result = boxes.map((box) => ({ ...box }));

  if (action === 'distributeX' || action === 'distributeY') {
    const horizontal = action === 'distributeX';
    const order = boxes.map((_, index) => index).sort((a, b) => horizontal ? boxes[a].x - boxes[b].x : boxes[a].y - boxes[b].y);
    const total = boxes.reduce((sum, box) => sum + (horizontal ? box.width : box.height), 0);
    const gap = ((horizontal ? right - left : bottom - top) - total) / (boxes.length - 1);
    let position = horizontal ? left : top;

    order.forEach((index) => {
      if (horizontal) result[index].x = position;
      else result[index].y = position;
      position += (horizontal ? boxes[index].width : boxes[index].height) + gap;
    });
    return result;
  }

  return result.map((box) => ({
    ...box,
    x: action === 'left' ? left : action === 'center' ? (left + right - box.width) / 2 : action === 'right' ? right - box.width : box.x,
    y: action === 'top' ? top : action === 'middle' ? (top + bottom - box.height) / 2 : action === 'bottom' ? bottom - box.height : box.y,
  }));
}

export function canFitPage(boxes: Box[], width: number, height: number): boolean {
  return Number.isFinite(width) && Number.isFinite(height) && width >= 40 && height >= 40 && width <= 2000 && height <= 2000 &&
    boxes.every((box) => box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
}

export function anchorBoxes(boxes: Box[], page: { width: number; height: number }, horizontal: 'left' | 'center' | 'right', vertical: 'top' | 'middle' | 'bottom'): Box[] {
  if (!boxes.length) return [];
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  const dx = horizontal === 'left' ? -left : horizontal === 'center' ? (page.width - right - left) / 2 : page.width - right;
  const dy = vertical === 'top' ? -top : vertical === 'middle' ? (page.height - bottom - top) / 2 : page.height - bottom;

  return boxes.map((box) => ({ ...box, x: box.x + dx, y: box.y + dy }));
}

export function reorderLayers<T extends { name: string }>(layers: T[], name: string, delta: number): T[] {
  const index = layers.findIndex((layer) => layer.name === name);
  const target = index + delta;

  if (index < 0 || target < 0 || target >= layers.length) return [...layers];
  const result = [...layers];
  const [layer] = result.splice(index, 1);

  result.splice(target, 0, layer);
  return result;
}

export function toggleLayerSelection(names: string[], name: string, additive: boolean): string[] {
  if (!additive) return [name];
  return names.includes(name) ? names.filter((item) => item !== name) : [...names, name];
}
