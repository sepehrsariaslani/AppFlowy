import type { PageMindMapDocument, PageMindMapNode } from './page-mind-map-data';

export interface PageMindMapLayoutNode {
  id: string;
  blockId?: string;
  parentId?: string;
  text: string;
  kind: 'root' | PageMindMapNode['kind'];
  level?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  children: PageMindMapLayoutNode[];
}

export interface PageMindMapLayout {
  root: PageMindMapLayoutNode;
  width: number;
  height: number;
}

const ROOT_WIDTH = 300;
const ROOT_HEIGHT = 88;
const HEADING_WIDTH = 224;
const HEADING_HEIGHT = 76;
const TEXT_WIDTH = 196;
const TEXT_HEIGHT = 68;
const HORIZONTAL_GAP = 30;
const VERTICAL_GAP = 124;
const SIDE_PADDING = 64;
const TOP_PADDING = 48;

interface MeasuredNode {
  id: string;
  blockId?: string;
  text: string;
  kind: PageMindMapLayoutNode['kind'];
  level?: number;
  width: number;
  height: number;
  subtreeWidth: number;
  children: MeasuredNode[];
}

function measureNode(
  source: PageMindMapNode | null,
  id: string,
  text: string,
  kind: PageMindMapLayoutNode['kind'],
  level?: number
): MeasuredNode {
  const children =
    source?.children.map((child) => measureNode(child, child.id, child.text, child.kind, child.level)) ?? [];
  const width = kind === 'root' ? ROOT_WIDTH : kind === 'heading' ? HEADING_WIDTH : TEXT_WIDTH;
  const height = kind === 'root' ? ROOT_HEIGHT : kind === 'heading' ? HEADING_HEIGHT : TEXT_HEIGHT;
  const childrenWidth =
    children.reduce((total, child) => total + child.subtreeWidth, 0) + Math.max(0, children.length - 1) * HORIZONTAL_GAP;

  return {
    id,
    blockId: source?.blockId,
    text,
    kind,
    level,
    width,
    height,
    subtreeWidth: Math.max(width, childrenWidth),
    children,
  };
}

/** Lay out a top-down mind map while centering each parent over its children. */
export function layoutPageMindMap(document: PageMindMapDocument, untitled: string): PageMindMapLayout {
  const measured = measureNode(null, 'page-root', document.title || untitled, 'root');
  measured.children = document.children.map((child) =>
    measureNode(child, child.id, child.text, child.kind, child.level)
  );
  const childWidth =
    measured.children.reduce((total, child) => total + child.subtreeWidth, 0) +
    Math.max(0, measured.children.length - 1) * HORIZONTAL_GAP;
  measured.subtreeWidth = Math.max(measured.width, childWidth);
  const nodes: PageMindMapLayoutNode[] = [];

  const place = (node: MeasuredNode, left: number, depth: number, parentId?: string): PageMindMapLayoutNode => {
    const x = left + (node.subtreeWidth - node.width) / 2;
    const y = TOP_PADDING + depth * (ROOT_HEIGHT + VERTICAL_GAP);
    const placed: PageMindMapLayoutNode = {
      id: node.id,
      blockId: node.blockId,
      parentId,
      text: node.text,
      kind: node.kind,
      level: node.level,
      x,
      y,
      width: node.width,
      height: node.height,
      children: [],
    };

    nodes.push(placed);
    let childLeft =
      left +
      (node.subtreeWidth -
        (node.children.reduce((total, child) => total + child.subtreeWidth, 0) +
          Math.max(0, node.children.length - 1) * HORIZONTAL_GAP)) /
        2;

    for (const child of node.children) {
      const childNode = place(child, childLeft, depth + 1, node.id);

      placed.children.push(childNode);
      childLeft += child.subtreeWidth + HORIZONTAL_GAP;
    }

    return placed;
  };

  const root = place(measured, SIDE_PADDING, 0);
  const width = Math.max(ROOT_WIDTH + SIDE_PADDING * 2, measured.subtreeWidth + SIDE_PADDING * 2);
  const height = Math.max(...nodes.map((node) => node.y + node.height)) + TOP_PADDING;

  return { root, width, height };
}
