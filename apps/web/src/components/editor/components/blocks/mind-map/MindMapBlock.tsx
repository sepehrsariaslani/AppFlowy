import * as Y from 'yjs';
import { GitBranch, Link2, Plus, Trash2, ZoomIn, ZoomOut, LocateFixed } from 'lucide-react';
import {
  forwardRef,
  memo,
  PointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  WheelEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import {
  addMindMapEdge,
  addMindMapNode,
  getMindMapStore,
  initializeMindMapStore,
  MindMapNode,
  MindMapNodeShape,
  MindMapSnapshot,
  MindMapViewport,
  MIND_MAP_NODE_HEIGHT,
  MIND_MAP_NODE_WIDTH,
  readMindMapSnapshot,
  removeMindMapEdge,
  removeMindMapNode,
  setMindMapNodeText,
  updateMindMapNode,
  updateMindMapViewport,
} from '@/application/slate-yjs/mind-map-data';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { Button } from '@/components/ui/button';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

const EMPTY_SNAPSHOT: MindMapSnapshot = { nodes: [], edges: [] };

function shapeClass(shape: MindMapNodeShape) {
  if (shape === 'start') return 'rounded-full';
  if (shape === 'data') return 'rounded-[50%/24%]';
  return 'rounded-200';
}

function fitViewport(nodes: MindMapNode[], width: number, height: number): MindMapViewport {
  if (nodes.length === 0)
    return { x: width / 2 - MIND_MAP_NODE_WIDTH / 2, y: height / 2 - MIND_MAP_NODE_HEIGHT / 2, scale: 1 };
  const minX = Math.min(...nodes.map((node) => node.x));
  const minY = Math.min(...nodes.map((node) => node.y));
  const maxX = Math.max(...nodes.map((node) => node.x + MIND_MAP_NODE_WIDTH));
  const maxY = Math.max(...nodes.map((node) => node.y + MIND_MAP_NODE_HEIGHT));
  const scale = Math.max(0.25, Math.min(1.25, (width - 96) / (maxX - minX), (height - 96) / (maxY - minY)));

  return {
    x: (width - (maxX - minX) * scale) / 2 - minX * scale,
    y: (height - (maxY - minY) * scale) / 2 - minY * scale,
    scale,
  };
}

type DragNode = { pointerId: number; nodeId: string; startX: number; startY: number; x: number; y: number };
type CanvasPan = { pointerId: number; startX: number; startY: number; x: number; y: number };

export const MindMapBlock = memo(
  forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(({ node, children, ...attributes }, ref) => {
    const { t } = useTranslation();
    const translate = (key: string, options?: Record<string, unknown>) => String(t(key, options as never));
    const editor = useSlateStatic() as YjsEditor;
    const readOnly =
      useReadOnly() ||
      editor.isElementReadOnly(node as never) ||
      !canEditInteractiveBlock(editor, node.blockId, node.type);
    const canvasRef = useRef<HTMLDivElement | null>(null);
    const storeRef = useRef<Y.Map<unknown> | null>(null);
    const nodeDragRef = useRef<DragNode | null>(null);
    const panRef = useRef<CanvasPan | null>(null);
    const viewportRef = useRef<MindMapViewport>({ x: 0, y: 0, scale: 1 });
    const wheelTimerRef = useRef<number | undefined>(undefined);
    const initialFitRef = useRef(false);
    const markerId = useId().replaceAll(':', '');
    const [snapshot, setSnapshot] = useState<MindMapSnapshot>(EMPTY_SNAPSHOT);
    const [loadFailed, setLoadFailed] = useState(false);
    const [selectedNodeId, setSelectedNodeId] = useState<string>();
    const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
    const [connectMode, setConnectMode] = useState(false);
    const [connectFrom, setConnectFrom] = useState<string>();
    const [dragPosition, setDragPosition] = useState<{ id: string; x: number; y: number }>();
    const [viewport, setViewport] = useState<MindMapViewport>({ x: 0, y: 0, scale: 1 });

    const publishSnapshot = useCallback((store: Y.Map<unknown>) => setSnapshot(readMindMapSnapshot(store)), []);

    useEffect(() => {
      let store = getMindMapStore(editor.sharedRoot, node.blockId);

      if (!store && !readOnly) {
        try {
          store = initializeMindMapStore(editor.sharedRoot, node.blockId);
        } catch {
          setLoadFailed(true);
        }
      }
      if (!store) return;
      storeRef.current = store;
      publishSnapshot(store);
      const observe = () => publishSnapshot(store!);

      store.observeDeep(observe);
      return () => {
        store?.unobserveDeep(observe);
        storeRef.current = null;
      };
    }, [editor, node.blockId, publishSnapshot, readOnly]);

    useEffect(() => {
      if (snapshot.nodes.length === 0) return;
      if (snapshot.viewport) {
        viewportRef.current = snapshot.viewport;
        setViewport(snapshot.viewport);
        initialFitRef.current = true;
        return;
      }
      if (initialFitRef.current) return;
      const frame = requestAnimationFrame(() => {
        const canvas = canvasRef.current;

        if (!canvas) return;
        const next = fitViewport(snapshot.nodes, canvas.clientWidth, canvas.clientHeight);

        viewportRef.current = next;
        setViewport(next);
        initialFitRef.current = true;
      });

      return () => cancelAnimationFrame(frame);
    }, [snapshot.nodes, snapshot.viewport]);

    useEffect(
      () => () => {
        if (wheelTimerRef.current !== undefined) window.clearTimeout(wheelTimerRef.current);
      },
      []
    );

    const saveViewport = useCallback(
      (next: MindMapViewport) => {
        const store = storeRef.current;

        if (readOnly || !store) return;
        updateMindMapViewport(store, next);
      },
      [readOnly]
    );

    const setZoom = useCallback(
      (factor: number) => {
        const current = viewportRef.current;
        const nextScale = Math.max(0.2, Math.min(2, current.scale * factor));
        const canvas = canvasRef.current;
        const centerX = canvas ? canvas.clientWidth / 2 : 0;
        const centerY = canvas ? canvas.clientHeight / 2 : 0;
        const ratio = nextScale / current.scale;
        const next = {
          x: centerX - (centerX - current.x) * ratio,
          y: centerY - (centerY - current.y) * ratio,
          scale: nextScale,
        };

        viewportRef.current = next;
        setViewport(next);
        saveViewport(next);
      },
      [saveViewport]
    );

    const fit = useCallback(() => {
      const canvas = canvasRef.current;

      if (!canvas) return;
      const next = fitViewport(snapshot.nodes, canvas.clientWidth, canvas.clientHeight);

      viewportRef.current = next;
      setViewport(next);
      saveViewport(next);
    }, [saveViewport, snapshot.nodes]);

    const onWheel = (event: WheelEvent<HTMLDivElement>) => {
      if (event.target instanceof HTMLElement && event.target.closest('textarea,button,select')) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const current = viewportRef.current;
      const scale = Math.max(0.2, Math.min(2, current.scale * (event.deltaY < 0 ? 1.08 : 0.92)));
      const ratio = scale / current.scale;
      const next = { x: cursorX - (cursorX - current.x) * ratio, y: cursorY - (cursorY - current.y) * ratio, scale };

      viewportRef.current = next;
      setViewport(next);
      if (wheelTimerRef.current !== undefined) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => saveViewport(next), 180);
    };

    const onCanvasPointerDown = (event: PointerEvent<HTMLDivElement>) => {
      if (
        event.button !== 0 ||
        (event.target as HTMLElement).closest('[data-mindmap-node], [data-mindmap-edge], button, textarea, select')
      )
        return;
      panRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: viewportRef.current.x,
        y: viewportRef.current.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    };

    const onCanvasPointerMove = (event: PointerEvent<HTMLDivElement>) => {
      const pan = panRef.current;

      if (!pan || pan.pointerId !== event.pointerId) return;
      const next = {
        ...viewportRef.current,
        x: pan.x + event.clientX - pan.startX,
        y: pan.y + event.clientY - pan.startY,
      };

      viewportRef.current = next;
      setViewport(next);
    };

    const onCanvasPointerUp = (event: PointerEvent<HTMLDivElement>) => {
      const pan = panRef.current;

      if (!pan || pan.pointerId !== event.pointerId) return;
      panRef.current = null;
      const next = {
        ...viewportRef.current,
        x: pan.x + event.clientX - pan.startX,
        y: pan.y + event.clientY - pan.startY,
      };

      viewportRef.current = next;
      setViewport(next);
      saveViewport(next);
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
    };

    const addNode = (withParent: boolean) => {
      const store = storeRef.current;

      if (!store || readOnly) return;
      const rootId = typeof store.get('rootId') === 'string' ? (store.get('rootId') as string) : undefined;
      const parentId = withParent ? selectedNodeId ?? rootId : undefined;
      const id = addMindMapNode(store, { parentId, shape: 'process' });

      if (!id) return;
      setSelectedNodeId(id);
      setSelectedEdgeId(undefined);
      setConnectMode(false);
      setConnectFrom(undefined);
    };

    const deleteSelection = useCallback(() => {
      const store = storeRef.current;

      if (!store || readOnly) return;
      if (selectedEdgeId) {
        removeMindMapEdge(store, selectedEdgeId);
        setSelectedEdgeId(undefined);
        return;
      }
      if (selectedNodeId) {
        removeMindMapNode(store, selectedNodeId);
        setSelectedNodeId(undefined);
      }
    }, [readOnly, selectedEdgeId, selectedNodeId]);

    const onNodePointerDown = (nodeData: MindMapNode, event: PointerEvent<HTMLDivElement>) => {
      if (readOnly || event.button !== 0 || (event.target as HTMLElement).closest('textarea,button,select')) return;
      event.stopPropagation();
      nodeDragRef.current = {
        pointerId: event.pointerId,
        nodeId: nodeData.id,
        startX: event.clientX,
        startY: event.clientY,
        x: nodeData.x,
        y: nodeData.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    };

    const onNodePointerMove = (event: PointerEvent<HTMLDivElement>) => {
      const drag = nodeDragRef.current;

      if (!drag || drag.pointerId !== event.pointerId) return;
      setDragPosition({
        id: drag.nodeId,
        x: drag.x + (event.clientX - drag.startX) / viewportRef.current.scale,
        y: drag.y + (event.clientY - drag.startY) / viewportRef.current.scale,
      });
    };

    const onNodePointerUp = (event: PointerEvent<HTMLDivElement>) => {
      const drag = nodeDragRef.current;

      if (!drag || drag.pointerId !== event.pointerId) return;
      const next = {
        x: drag.x + (event.clientX - drag.startX) / viewportRef.current.scale,
        y: drag.y + (event.clientY - drag.startY) / viewportRef.current.scale,
      };

      updateMindMapNode(storeRef.current!, drag.nodeId, next);
      nodeDragRef.current = null;
      setDragPosition(undefined);
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
    };

    const handleNodeClick = (nodeId: string) => {
      setSelectedEdgeId(undefined);
      if (!connectMode) {
        setSelectedNodeId(nodeId);
        return;
      }
      if (!connectFrom) {
        setConnectFrom(nodeId);
        setSelectedNodeId(nodeId);
        return;
      }
      if (connectFrom !== nodeId) addMindMapEdge(storeRef.current!, connectFrom, nodeId);
      setConnectMode(false);
      setConnectFrom(undefined);
      setSelectedNodeId(nodeId);
    };

    const nodeById = useMemo(() => new Map(snapshot.nodes.map((item) => [item.id, item])), [snapshot.nodes]);
    const bounds = useMemo(() => {
      if (snapshot.nodes.length === 0) return { x: -100, y: -100, width: 800, height: 600 };
      const left = Math.min(...snapshot.nodes.map((item) => item.x)) - 120;
      const top = Math.min(...snapshot.nodes.map((item) => item.y)) - 120;
      const right = Math.max(...snapshot.nodes.map((item) => item.x + MIND_MAP_NODE_WIDTH)) + 120;
      const bottom = Math.max(...snapshot.nodes.map((item) => item.y + MIND_MAP_NODE_HEIGHT)) + 120;

      return { x: left, y: top, width: right - left, height: bottom - top };
    }, [snapshot.nodes]);

    return (
      <div {...attributes} ref={ref} className='my-4 w-full' contentEditable={false}>
        <section
          className='overflow-hidden rounded-300 border border-border-primary bg-fill-content text-text-primary'
          aria-label={translate('mindMapBlock.title')}
        >
          <div className='flex flex-wrap items-center gap-2 border-b border-border-primary bg-surface-layer-01 px-3 py-2'>
            <div className='me-auto flex min-w-0 items-center gap-2 text-sm font-medium'>
              <GitBranch size={16} aria-hidden='true' />
              <span>{translate('mindMapBlock.title')}</span>
            </div>
            {!readOnly && (
              <>
                <Button type='button' size='sm' variant='outline' className='min-h-10' onClick={() => addNode(false)}>
                  <Plus size={15} aria-hidden='true' />
                  {translate('mindMapBlock.addNode')}
                </Button>
                <Button type='button' size='sm' variant='outline' className='min-h-10' onClick={() => addNode(true)}>
                  <GitBranch size={15} aria-hidden='true' />
                  {translate('mindMapBlock.addBranch')}
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant={connectMode ? 'default' : 'outline'}
                  className='min-h-10'
                  aria-pressed={connectMode}
                  onClick={() => {
                    setConnectMode((current) => !current);
                    setConnectFrom(undefined);
                    setSelectedEdgeId(undefined);
                  }}
                >
                  <Link2 size={15} aria-hidden='true' />
                  {translate('mindMapBlock.connect')}
                </Button>
                <label className='sr-only' htmlFor={`mind-map-shape-${markerId}`}>
                  {translate('mindMapBlock.nodeShape')}
                </label>
                <select
                  id={`mind-map-shape-${markerId}`}
                  className='h-10 max-w-32 rounded-300 border border-border-primary bg-fill-content px-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-border-theme-thick disabled:opacity-60'
                  disabled={!selectedNodeId}
                  value={selectedNodeId ? nodeById.get(selectedNodeId)?.shape ?? 'process' : 'process'}
                  onChange={(event) => {
                    if (selectedNodeId)
                      updateMindMapNode(storeRef.current!, selectedNodeId, {
                        shape: event.target.value as MindMapNodeShape,
                      });
                  }}
                >
                  <option value='process'>{translate('mindMapBlock.shapeProcess')}</option>
                  <option value='start'>{translate('mindMapBlock.shapeStart')}</option>
                  <option value='data'>{translate('mindMapBlock.shapeData')}</option>
                </select>
                <Button
                  type='button'
                  size='icon-lg'
                  variant='ghost'
                  className='h-10 w-10'
                  disabled={!selectedNodeId && !selectedEdgeId}
                  aria-label={translate('mindMapBlock.deleteSelection')}
                  onClick={deleteSelection}
                >
                  <Trash2 size={15} aria-hidden='true' />
                </Button>
              </>
            )}
            <span className='mx-1 h-5 w-px bg-border-primary' aria-hidden='true' />
            <Button
              type='button'
              size='icon-lg'
              variant='ghost'
              className='h-10 w-10'
              aria-label={translate('mindMapBlock.zoomOut')}
              onClick={() => setZoom(0.85)}
            >
              <ZoomOut size={16} aria-hidden='true' />
            </Button>
            <span className='min-w-10 text-center text-xs text-text-secondary' aria-live='polite'>
              {Math.round(viewport.scale * 100)}%
            </span>
            <Button
              type='button'
              size='icon-lg'
              variant='ghost'
              className='h-10 w-10'
              aria-label={translate('mindMapBlock.zoomIn')}
              onClick={() => setZoom(1.18)}
            >
              <ZoomIn size={16} aria-hidden='true' />
            </Button>
            <Button
              type='button'
              size='icon-lg'
              variant='ghost'
              className='h-10 w-10'
              aria-label={translate('mindMapBlock.fitView')}
              onClick={fit}
            >
              <LocateFixed size={16} aria-hidden='true' />
            </Button>
          </div>
          <div
            ref={canvasRef}
            role='region'
            aria-label={translate('mindMapBlock.canvas')}
            tabIndex={0}
            className='relative h-[560px] overflow-hidden bg-background-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick sm:h-[640px]'
            onWheel={onWheel}
            onPointerDown={onCanvasPointerDown}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={onCanvasPointerUp}
            onKeyDown={(event) => {
              if (
                (event.key === 'Delete' || event.key === 'Backspace') &&
                !(event.target instanceof HTMLTextAreaElement)
              ) {
                event.preventDefault();
                deleteSelection();
              }
              if (event.key === 'Escape') {
                setConnectMode(false);
                setConnectFrom(undefined);
                setSelectedEdgeId(undefined);
              }
            }}
          >
            {loadFailed ? (
              <div
                role='alert'
                className='flex h-full items-center justify-center px-6 text-center text-sm text-text-secondary'
              >
                {translate('mindMapBlock.loadError')}
              </div>
            ) : snapshot.nodes.length === 0 ? (
              <div className='flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-text-secondary'>
                <GitBranch size={28} aria-hidden='true' />
                <p>{translate(readOnly ? 'mindMapBlock.emptyReadOnly' : 'mindMapBlock.empty')}</p>
                {!readOnly && (
                  <Button type='button' size='sm' className='min-h-10' onClick={() => addNode(false)}>
                    <Plus size={15} aria-hidden='true' />
                    {translate('mindMapBlock.addNode')}
                  </Button>
                )}
              </div>
            ) : (
              <div
                className='absolute left-0 top-0'
                style={{
                  transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
                  transformOrigin: 'top left',
                }}
              >
                <svg
                  aria-hidden='true'
                  className='pointer-events-none absolute overflow-visible'
                  style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
                  viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
                >
                  <defs>
                    <marker
                      id={`mind-map-arrow-${markerId}`}
                      markerWidth='8'
                      markerHeight='8'
                      refX='7'
                      refY='4'
                      orient='auto'
                      markerUnits='strokeWidth'
                    >
                      <path d='M0,0 L8,4 L0,8 z' fill='var(--color-text-secondary)' />
                    </marker>
                  </defs>
                  {snapshot.edges.map((edge) => {
                    const from = nodeById.get(edge.from);
                    const to = nodeById.get(edge.to);

                    if (!from || !to) return null;
                    const fromX = from.x + MIND_MAP_NODE_WIDTH / 2;
                    const fromY = from.y + MIND_MAP_NODE_HEIGHT / 2;
                    const toX = to.x + MIND_MAP_NODE_WIDTH / 2;
                    const toY = to.y + MIND_MAP_NODE_HEIGHT / 2;
                    const dx = toX - fromX;
                    const dy = toY - fromY;
                    const divisor = Math.max(
                      Math.abs(dx) / (MIND_MAP_NODE_WIDTH / 2),
                      Math.abs(dy) / (MIND_MAP_NODE_HEIGHT / 2),
                      1
                    );
                    const sourceX = fromX + dx / divisor;
                    const sourceY = fromY + dy / divisor;
                    const targetX = toX - dx / divisor;
                    const targetY = toY - dy / divisor;
                    const bendY = (sourceY + targetY) / 2;

                    return (
                      <path
                        key={edge.id}
                        d={`M ${sourceX} ${sourceY} C ${sourceX} ${bendY}, ${targetX} ${bendY}, ${targetX} ${targetY}`}
                        fill='none'
                        stroke={selectedEdgeId === edge.id ? 'var(--color-text-accent)' : 'var(--color-border-primary)'}
                        strokeWidth={selectedEdgeId === edge.id ? 3 : 2}
                        markerEnd={`url(#mind-map-arrow-${markerId})`}
                        className='pointer-events-auto cursor-pointer'
                        data-mindmap-edge={edge.id}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedNodeId(undefined);
                          setSelectedEdgeId(edge.id);
                        }}
                      />
                    );
                  })}
                </svg>
                {snapshot.nodes.map((item, index) => {
                  const position = dragPosition?.id === item.id ? dragPosition : item;
                  const selected = selectedNodeId === item.id;

                  return (
                    <div
                      key={item.id}
                      data-mindmap-node={item.id}
                      role='group'
                      aria-label={translate('mindMapBlock.nodeNumber', { number: index + 1 })}
                      className={`absolute z-10 flex min-h-24 w-[240px] flex-col border bg-fill-content shadow-card transition-[box-shadow,border-color] ${shapeClass(
                        item.shape
                      )} ${
                        selected
                          ? 'border-border-theme-thick ring-2 ring-border-theme-thick'
                          : 'border-border-primary hover:border-border-secondary'
                      }`}
                      style={{ left: position.x, top: position.y, height: MIND_MAP_NODE_HEIGHT, touchAction: 'none' }}
                      onPointerDown={(event) => onNodePointerDown(item, event)}
                      onPointerMove={onNodePointerMove}
                      onPointerUp={onNodePointerUp}
                      onClick={() => handleNodeClick(item.id)}
                    >
                      <div
                        className='absolute inset-x-3 top-0 z-10 h-4 cursor-grab rounded-t-200 active:cursor-grabbing'
                        aria-hidden='true'
                      />
                      <textarea
                        aria-label={translate('mindMapBlock.editNode', { number: index + 1 })}
                        dir='auto'
                        rows={2}
                        maxLength={2000}
                        readOnly={readOnly}
                        placeholder={translate('mindMapBlock.nodePlaceholder')}
                        value={item.text}
                        className={`mx-2 mb-2 mt-4 min-h-12 flex-1 resize-none bg-transparent px-3 py-1 text-center text-sm leading-6 text-text-primary outline-none placeholder:text-text-tertiary ${shapeClass(
                          item.shape
                        )}`}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleNodeClick(item.id);
                        }}
                        onKeyDown={(event) => {
                          if (connectMode && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                            event.preventDefault();
                            handleNodeClick(item.id);
                          }
                        }}
                        onChange={(event) => setMindMapNodeText(storeRef.current!, item.id, event.target.value)}
                      />
                      {item.shape === 'data' && (
                        <div
                          aria-hidden='true'
                          className='pointer-events-none absolute inset-x-4 top-2 h-3 rounded-[50%] border-t border-border-secondary'
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {!loadFailed && snapshot.nodes.length > 0 && (
              <div
                aria-live='polite'
                className='bg-fill-content/90 pointer-events-none absolute bottom-3 start-3 rounded-200 border border-border-primary px-2 py-1 text-xs text-text-secondary'
              >
                {connectMode
                  ? translate(connectFrom ? 'mindMapBlock.chooseTarget' : 'mindMapBlock.chooseSource')
                  : translate(readOnly ? 'mindMapBlock.readOnlyHint' : 'mindMapBlock.canvasHint')}
              </div>
            )}
          </div>
        </section>
        {children}
      </div>
    );
  })
);

MindMapBlock.displayName = 'MindMapBlock';
