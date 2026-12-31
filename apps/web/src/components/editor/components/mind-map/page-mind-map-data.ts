import { Descendant, Element, Node, Text } from 'slate';

import { BlockType, YjsEditorKey } from '@/application/types';

export type PageMindMapNodeKind = 'heading' | 'text';

export interface PageMindMapNode {
  id: string;
  blockId?: string;
  text: string;
  kind: PageMindMapNodeKind;
  level?: number;
  children: PageMindMapNode[];
}

export interface PageMindMapDocument {
  title: string;
  children: PageMindMapNode[];
}

interface MindMapBlock extends Element {
  blockId?: string;
  type: BlockType;
  data?: { level?: unknown };
  children: Descendant[];
}

const blockTypes = new Set<string>(Object.values(BlockType));

function isMindMapBlock(node: Descendant): node is MindMapBlock {
  return Element.isElement(node) && typeof node.type === 'string' && blockTypes.has(node.type);
}

function getDirectText(block: MindMapBlock): string {
  return block.children
    .map((child) => {
      if (Text.isText(child)) return child.text;
      if (Element.isElement(child) && child.type === YjsEditorKey.text) return Node.string(child);
      return '';
    })
    .join('')
    .trim();
}

function headingLevel(block: MindMapBlock): number | undefined {
  if (block.type !== BlockType.HeadingBlock && block.type !== BlockType.ToggleListBlock) return undefined;

  const level = block.data?.level;

  return typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6 ? level : undefined;
}

/** Build a read-only tree projection without changing or reordering Slate/Yjs blocks. */
export function buildPageMindMap(title: string, blocks: Descendant[]): PageMindMapDocument {
  const root: PageMindMapDocument = { title: title.trim(), children: [] };
  const headingStack: Array<{ level: number; node: PageMindMapNode }> = [];
  let generatedId = 0;

  const visit = (block: MindMapBlock) => {
    const directText = getDirectText(block);
    const nestedBlocks = block.children.filter(isMindMapBlock);
    const text = directText || (nestedBlocks.length === 0 ? Node.string(block).trim() : '');
    const level = headingLevel(block);
    let parent = headingStack.at(-1)?.node;

    if (level !== undefined) {
      while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= level) headingStack.pop();
      parent = headingStack.at(-1)?.node;
      const heading: PageMindMapNode = {
        id: block.blockId || `mind-map-node-${generatedId++}`,
        blockId: block.blockId,
        text,
        kind: 'heading',
        level,
        children: [],
      };

      (parent?.children ?? root.children).push(heading);
      headingStack.push({ level, node: heading });
      parent = heading;
    } else if (text) {
      const textNode: PageMindMapNode = {
        id: block.blockId || `mind-map-node-${generatedId++}`,
        blockId: block.blockId,
        text,
        kind: 'text',
        children: [],
      };

      (parent?.children ?? root.children).push(textNode);
    }

    nestedBlocks.forEach(visit);
  };

  blocks.filter(isMindMapBlock).forEach(visit);

  return root;
}
