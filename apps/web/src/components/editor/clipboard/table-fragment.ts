import { Element, Node as SlateNode, Text } from 'slate';

import { BlockType } from '@/application/types';

const TABLE_BLOCK_TYPES = new Set<string>([
  BlockType.SimpleTableBlock,
  BlockType.SimpleTableRowBlock,
  BlockType.SimpleTableCellBlock,
]);

export function containsSimpleTableBlocks(nodes: SlateNode[]): boolean {
  return nodes.some(containsSimpleTableBlock);
}

export function extractTSVFromTableFragment(nodes: SlateNode[]): string | null {
  const rows: string[][] = [];

  for (const node of nodes) {
    if (!Element.isElement(node)) continue;

    if (node.type === BlockType.SimpleTableBlock) {
      rows.push(...extractRowsFromTable(node));
    } else if (node.type === BlockType.SimpleTableRowBlock) {
      const row = extractCellsFromRow(node);

      if (row.length > 0) rows.push(row);
    } else if (node.type === BlockType.SimpleTableCellBlock) {
      rows.push([SlateNode.string(node)]);
    } else {
      rows.push([SlateNode.string(node)]);
    }
  }

  return rows.length > 0 ? rows.map((row) => row.join('\t')).join('\n') : null;
}

/** Only an unambiguous table/row/cell fragment can fill a target table.
 * Keep values as a matrix so tabs or line breaks inside a cell stay literal. */
export function extractTableFragmentRows(nodes: SlateNode[]): string[][] | null {
  if (!nodes.length || !nodes.every(Element.isElement)) return null;
  const elements = nodes as Element[];
  const type = elements[0].type;
  if (!elements.every((node) => node.type === type)) return null;

  function structuralChildren(node: Element, expected: BlockType): Element[] | null {
    const children = node.children.filter((child) =>
      !(Element.isElement(child) && child.type === 'text' && SlateNode.string(child) === ''));
    if (!children.length || !children.every((child) => Element.isElement(child) && child.type === expected)) return null;
    return children as Element[];
  }

  const cellValue = (cell: Element): string | null => {
    const paragraphs = structuralChildren(cell, BlockType.Paragraph);
    if (!paragraphs || paragraphs.length !== 1) return null;
    const children = paragraphs[0].children;
    if (children.length !== 1 || !Element.isElement(children[0]) || children[0].type !== 'text' ||
        children[0].children.some((child) => !Text.isText(child) || Object.keys(child).some((key) => key !== 'text'))) return null;
    return SlateNode.string(paragraphs[0]);
  };

  let rows: Element[][];
  if (type === BlockType.SimpleTableBlock && elements.length === 1) {
    const rowNodes = structuralChildren(elements[0], BlockType.SimpleTableRowBlock);
    if (!rowNodes) return null;
    const cells = rowNodes.map((row) => structuralChildren(row, BlockType.SimpleTableCellBlock));
    if (cells.some((row) => !row)) return null;
    rows = cells as Element[][];
  } else if (type === BlockType.SimpleTableRowBlock) {
    const cells = elements.map((row) => structuralChildren(row, BlockType.SimpleTableCellBlock));
    if (cells.some((row) => !row)) return null;
    rows = cells as Element[][];
  } else if (type === BlockType.SimpleTableCellBlock && elements.length === 1) {
    rows = [elements];
  } else return null;

  const values = rows.map((row) => row.map(cellValue));
  if (values.some((row) => row.some((value) => value === null))) return null;
  return values as string[][];
}

function containsSimpleTableBlock(node: SlateNode): boolean {
  if (!Element.isElement(node)) return false;
  if (TABLE_BLOCK_TYPES.has(node.type as string)) return true;

  return node.children.some(containsSimpleTableBlock);
}

function extractRowsFromTable(table: Element): string[][] {
  const rows: string[][] = [];

  for (const row of table.children) {
    if (!Element.isElement(row) || row.type !== BlockType.SimpleTableRowBlock) continue;

    const cells = extractCellsFromRow(row);

    if (cells.length > 0) rows.push(cells);
  }

  return rows;
}

function extractCellsFromRow(row: Element): string[] {
  const cells: string[] = [];

  for (const cell of row.children) {
    if (!Element.isElement(cell) || cell.type !== BlockType.SimpleTableCellBlock) continue;

    cells.push(SlateNode.string(cell));
  }

  return cells;
}
