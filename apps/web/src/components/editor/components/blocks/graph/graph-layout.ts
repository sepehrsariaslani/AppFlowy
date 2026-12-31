import { GraphNode } from './graph-data';

export interface GraphPoint {
  x: number;
  y: number;
}
export interface GraphLayout {
  points: Map<string, GraphPoint>;
  width: number;
  height: number;
}

const CELL_WIDTH = 190;
const CELL_HEIGHT = 90;

/** Stable layered layout: nodes keep their positions as long as the graph order is unchanged. */
export function layoutGraph(nodes: GraphNode[]): GraphLayout {
  const points = new Map<string, GraphPoint>();
  const databaseNodes = nodes.filter((node) => node.type === 'database');
  const records = nodes.filter((node) => node.type === 'record');
  const groups = new Map<number, GraphNode[]>();

  records.forEach((node) => groups.set(node.depth, [...(groups.get(node.depth) ?? []), node]));

  const groupMetrics = [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([depth, group]) => {
      const columns = Math.max(1, Math.ceil(Math.sqrt(group.length * 1.5)));
      const rows = Math.ceil(group.length / columns);

      return {
        depth,
        group,
        columns,
        rows,
        width: columns * CELL_WIDTH + 250,
        height: Math.max(360, rows * CELL_HEIGHT + 100),
      };
    });
  const maxHeight = Math.max(360, ...groupMetrics.map((item) => item.height));
  let x = 40;

  groupMetrics.forEach(({ depth, group, rows, width, height }) => {
    const startY = Math.max(60, (maxHeight - height) / 2 + 40);
    const dbs = databaseNodes.filter((node) => node.depth === depth);

    dbs.forEach((node, index) => {
      const sourcePoint = { x: x + 100, y: startY + (rows * CELL_HEIGHT) / 2 + (index - (dbs.length - 1) / 2) * 100 };

      points.set(node.id, sourcePoint);
    });
    group.forEach((node, index) => {
      const column = Math.floor(index / rows);
      const row = index % rows;

      points.set(node.id, { x: x + 300 + column * CELL_WIDTH, y: startY + row * CELL_HEIGHT });
    });
    x += width;
  });

  databaseNodes
    .filter((node) => !points.has(node.id))
    .forEach((node, index) => {
      points.set(node.id, { x: 120, y: maxHeight / 2 + index * 100 });
    });

  // A source view with no records still has a useful, centered source marker.
  if (records.length === 0 && databaseNodes[0]) points.set(databaseNodes[0].id, { x: 240, y: maxHeight / 2 });

  const all = [...points.values()];
  const maxX = Math.max(640, ...all.map((point) => point.x + 120));
  const maxY = Math.max(420, ...all.map((point) => point.y + 90));

  return { points, width: maxX, height: maxY };
}

export function fitGraphViewport(width: number, height: number, containerWidth: number, containerHeight: number) {
  const scale = Math.min(1, Math.max(240, containerWidth - 32) / width, Math.max(220, containerHeight - 32) / height);

  return {
    x: (containerWidth - width * scale) / 2,
    y: (containerHeight - height * scale) / 2,
    scale: Math.max(0.02, scale),
  };
}
