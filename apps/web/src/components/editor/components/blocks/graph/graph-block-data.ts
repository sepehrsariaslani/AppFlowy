import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

import { GraphEdgeType, GraphNodeType } from './graph-data';

export interface GraphViewport {
  x: number;
  y: number;
  scale: number;
}

export interface GraphBlockMarker {
  version: 1;
  revision: number;
  sourceDatabaseId?: string;
  sourceViewId?: string;
  depth: 0 | 1 | 2 | 3;
  nodeTypes: GraphNodeType[];
  edgeTypes: GraphEdgeType[];
  colorFieldId?: string;
  sizeFieldId?: string;
  viewport?: GraphViewport;
}

type Data = { hambaftGraphBlock?: Partial<GraphBlockMarker> };

export const DEFAULT_GRAPH_BLOCK_MARKER: GraphBlockMarker = {
  version: 1,
  revision: 0,
  depth: 1,
  nodeTypes: ['database', 'record'],
  edgeTypes: ['contains', 'relation', 'backlink', 'dependency'],
};

const EDGE_TYPES: GraphEdgeType[] = ['contains', 'relation', 'backlink', 'dependency'];
const NODE_TYPES: GraphNodeType[] = ['database', 'record'];

export function normalizeGraphBlockMarker(value?: Partial<GraphBlockMarker>): GraphBlockMarker {
  const depth = Number(value?.depth);
  const viewport = value?.viewport;
  const scale =
    typeof viewport?.scale === 'number' && Number.isFinite(viewport.scale)
      ? Math.min(4, Math.max(0.02, viewport.scale))
      : undefined;
  const x = typeof viewport?.x === 'number' && Number.isFinite(viewport.x) ? viewport.x : 0;
  const y = typeof viewport?.y === 'number' && Number.isFinite(viewport.y) ? viewport.y : 0;
  const nodeTypes = value?.nodeTypes;
  const edgeTypes = value?.edgeTypes;

  return {
    version: 1,
    revision: Number.isSafeInteger(value?.revision) && (value?.revision ?? -1) >= 0 ? value!.revision! : 0,
    sourceDatabaseId: typeof value?.sourceDatabaseId === 'string' ? value.sourceDatabaseId : undefined,
    sourceViewId: typeof value?.sourceViewId === 'string' ? value.sourceViewId : undefined,
    depth: (Number.isInteger(depth) && depth >= 0 && depth <= 3 ? depth : 1) as 0 | 1 | 2 | 3,
    nodeTypes: Array.isArray(nodeTypes)
      ? nodeTypes.filter((type): type is GraphNodeType => NODE_TYPES.includes(type))
      : [...DEFAULT_GRAPH_BLOCK_MARKER.nodeTypes],
    edgeTypes: Array.isArray(edgeTypes)
      ? edgeTypes.filter((type): type is GraphEdgeType => EDGE_TYPES.includes(type))
      : [...DEFAULT_GRAPH_BLOCK_MARKER.edgeTypes],
    colorFieldId: typeof value?.colorFieldId === 'string' ? value.colorFieldId : undefined,
    sizeFieldId: typeof value?.sizeFieldId === 'string' ? value.sizeFieldId : undefined,
    viewport: scale === undefined ? undefined : { x, y, scale },
  };
}

export function saveGraphBlockSettings(
  editor: YjsEditor,
  blockId: string,
  expectedRevision: number,
  update: Partial<Omit<GraphBlockMarker, 'version' | 'revision'>>
): GraphBlockMarker {
  const entry = findSlateEntryByBlockId(editor, blockId);

  if (
    !entry ||
    entry[0].type !== BlockType.HtmlEmbedBlock ||
    !canEditInteractiveBlock(editor, blockId, BlockType.HtmlEmbedBlock)
  ) {
    throw new Error('Graph block is no longer editable');
  }

  const current = normalizeGraphBlockMarker((entry[0].data as Data)?.hambaftGraphBlock);

  if (current.revision !== expectedRevision) throw new Error('Graph settings changed in another session');
  const next = normalizeGraphBlockMarker({ ...current, ...update, revision: current.revision + 1 });

  CustomEditor.setBlockData(editor, blockId, { hambaftGraphBlock: next });
  return next;
}
