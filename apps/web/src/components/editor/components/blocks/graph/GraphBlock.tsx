import * as Y from 'yjs';
import { Database, LocateFixed, Network, RefreshCw, Search, Settings2, ZoomIn, ZoomOut } from 'lucide-react';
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
import { FieldType } from '@/application/database-yjs/database.type';
import { YDocWithMeta } from '@/application/types';
import {
  refreshWorkspaceDatabaseCatalog,
  getWorkspaceDatabaseCatalog,
} from '@/application/services/js-services/workspace-database-catalog';
import { WorkspaceDatabaseWithViews } from '@/application/services/services.type';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Log } from '@/utils/log';

import { buildGraphModel, GraphEdgeType, GraphModel, GraphNode, GraphNodeType } from './graph-data';
import { GraphBlockMarker, GraphViewport, normalizeGraphBlockMarker, saveGraphBlockSettings } from './graph-block-data';
import { fitGraphViewport, layoutGraph } from './graph-layout';

const EDGE_TYPES: GraphEdgeType[] = ['contains', 'relation', 'backlink', 'dependency'];
const NODE_TYPES: GraphNodeType[] = ['database', 'record'];
const COLOR_TOKENS = [
  'var(--color-accent)',
  'var(--color-text-info)',
  'var(--color-text-success)',
  'var(--color-text-warning)',
  'var(--color-text-error)',
];

type NodeData = { hambaftGraphBlock?: Partial<GraphBlockMarker> };

function selectClassName() {
  return 'h-8 min-w-0 rounded-300 border border-border-primary bg-fill-content px-2 text-sm text-text-primary outline-none focus-visible:border-border-theme-thick focus-visible:ring-1 focus-visible:ring-border-theme-thick disabled:text-text-tertiary';
}

function fieldValue(node: GraphNode, fieldId?: string) {
  return fieldId ? node.values[fieldId] : undefined;
}

function valueColor(node: GraphNode, fieldId?: string) {
  const value = fieldValue(node, fieldId);

  if (value === undefined || value === '') return 'var(--color-border-primary)';
  const text = String(value);
  let hash = 0;

  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) | 0;
  return COLOR_TOKENS[((hash % COLOR_TOKENS.length) + COLOR_TOKENS.length) % COLOR_TOKENS.length];
}

function nodeRadius(node: GraphNode, fieldId: string | undefined, numericRange: [number, number]) {
  const value = fieldValue(node, fieldId);

  if (typeof value !== 'number' || !Number.isFinite(value)) return node.type === 'database' ? 25 : 19;
  const [minimum, maximum] = numericRange;

  if (minimum === maximum) return 29;
  return 17 + ((value - minimum) / (maximum - minimum)) * 17;
}

function edgeColor(type: GraphEdgeType) {
  switch (type) {
    case 'contains':
      return 'var(--color-border-primary)';
    case 'relation':
      return 'var(--color-text-info)';
    case 'backlink':
      return 'var(--color-text-accent)';
    case 'dependency':
      return 'var(--color-text-warning)';
  }
}

function GraphCanvas({
  model,
  marker,
  onViewportChange,
  onSelectNode,
  search,
  t,
}: {
  model: GraphModel;
  marker: GraphBlockMarker;
  onViewportChange: (viewport: GraphViewport) => void;
  onSelectNode: (node: GraphNode) => void;
  search: string;
  t: (key: string) => string;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const markerId = useId().replaceAll(':', '');
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; x: number; y: number } | null>(null);
  const layout = useMemo(() => layoutGraph(model.nodes), [model.nodes]);
  const [viewport, setViewport] = useState<GraphViewport>(marker.viewport ?? { x: 12, y: 12, scale: 0.7 });
  const viewportRef = useRef(viewport);
  const wheelTimer = useRef<number | undefined>(undefined);
  const query = search.trim().toLocaleLowerCase();
  const visibleNodes = useMemo(
    () => model.nodes.filter((node) => marker.nodeTypes.includes(node.type)),
    [marker.nodeTypes, model.nodes]
  );
  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () =>
      model.edges.filter(
        (edge) => marker.edgeTypes.includes(edge.type) && visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to)
      ),
    [marker.edgeTypes, model.edges, visibleNodeIds]
  );
  const numericRange = useMemo<[number, number]>(() => {
    const values = visibleNodes
      .map((node) => fieldValue(node, marker.sizeFieldId))
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

    return values.length ? [Math.min(...values), Math.max(...values)] : [0, 0];
  }, [marker.sizeFieldId, visibleNodes]);

  useEffect(() => {
    const saved = marker.viewport;

    if (saved) {
      viewportRef.current = saved;
      setViewport(saved);
      return;
    }

    const element = wrapperRef.current;

    if (!element) return;
    const frame = requestAnimationFrame(() => {
      const next = fitGraphViewport(layout.width, layout.height, element.clientWidth, element.clientHeight);

      viewportRef.current = next;
      setViewport(next);
    });

    return () => cancelAnimationFrame(frame);
  }, [layout.height, layout.width, marker.viewport]);

  useEffect(
    () => () => {
      if (wheelTimer.current !== undefined) window.clearTimeout(wheelTimer.current);
    },
    []
  );

  const zoom = useCallback(
    (factor: number) => {
      const current = viewportRef.current;
      const nextScale = Math.min(4, Math.max(0.02, current.scale * factor));
      const centerX = wrapperRef.current?.clientWidth ? wrapperRef.current.clientWidth / 2 : 0;
      const centerY = wrapperRef.current?.clientHeight ? wrapperRef.current.clientHeight / 2 : 0;
      const ratio = nextScale / current.scale;
      const next = {
        x: centerX - (centerX - current.x) * ratio,
        y: centerY - (centerY - current.y) * ratio,
        scale: nextScale,
      };

      viewportRef.current = next;
      setViewport(next);
      onViewportChange(next);
    },
    [onViewportChange]
  );

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('[data-graph-node],button,input,select')) return;
    if (event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: viewportRef.current.x,
      y: viewportRef.current.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = {
      ...viewportRef.current,
      x: drag.x + event.clientX - drag.startX,
      y: drag.y + event.clientY - drag.startY,
    };

    viewportRef.current = next;
    setViewport(next);
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const next = {
      ...viewportRef.current,
      x: drag.x + event.clientX - drag.startX,
      y: drag.y + event.clientY - drag.startY,
    };

    viewportRef.current = next;
    setViewport(next);
    onViewportChange(next);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const cursorX = event.clientX - rect.left;
    const cursorY = event.clientY - rect.top;
    const factor = event.deltaY < 0 ? 1.08 : 0.92;
    const current = viewportRef.current;
    const scale = Math.min(4, Math.max(0.02, current.scale * factor));
    const ratio = scale / current.scale;
    const next = { x: cursorX - (cursorX - current.x) * ratio, y: cursorY - (cursorY - current.y) * ratio, scale };

    viewportRef.current = next;
    setViewport(next);
    if (wheelTimer.current !== undefined) window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => onViewportChange(next), 180);
  };

  const fit = () => {
    const element = wrapperRef.current;

    if (!element) return;
    const next = fitGraphViewport(layout.width, layout.height, element.clientWidth, element.clientHeight);

    viewportRef.current = next;
    setViewport(next);
    onViewportChange(next);
  };

  return (
    <div
      className='relative min-h-[420px] overflow-hidden rounded-300 border border-border-primary bg-fill-content sm:min-h-[480px]'
      ref={wrapperRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      style={{ touchAction: 'none' }}
    >
      <div className='bg-bg-body/90 absolute start-2 top-2 z-10 flex items-center gap-1 rounded-300 border border-border-primary p-1 shadow-sm'>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          aria-label={t('graphBlock.zoomIn')}
          onClick={() => zoom(1.2)}
        >
          <ZoomIn size={16} />
        </Button>
        <span className='min-w-10 text-center text-xs text-text-secondary'>{Math.round(viewport.scale * 100)}%</span>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          aria-label={t('graphBlock.zoomOut')}
          onClick={() => zoom(0.83)}
        >
          <ZoomOut size={16} />
        </Button>
        <Button type='button' variant='ghost' size='icon-sm' aria-label={t('graphBlock.fit')} onClick={fit}>
          <LocateFixed size={16} />
        </Button>
      </div>
      <svg
        className='absolute left-0 top-0'
        role='group'
        aria-label={t('graphBlock.canvasLabel')}
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
          transformOrigin: 'top left',
        }}
      >
        <defs>
          <marker
            id={`${markerId}-arrow`}
            markerWidth='8'
            markerHeight='8'
            refX='7'
            refY='3'
            orient='auto'
            markerUnits='strokeWidth'
          >
            <path d='M0,0 L0,6 L7,3 z' fill='context-stroke' />
          </marker>
        </defs>
        <g>
          {visibleEdges.map((edge) => {
            const from = layout.points.get(edge.from);
            const to = layout.points.get(edge.to);

            if (!from || !to) return null;
            const fromNode = model.nodes.find((node) => node.id === edge.from);
            const toNode = model.nodes.find((node) => node.id === edge.to);
            const active =
              !query ||
              `${fromNode?.title ?? ''} ${toNode?.title ?? ''} ${edge.label ?? ''}`.toLocaleLowerCase().includes(query);

            return (
              <line
                key={edge.id}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={edgeColor(edge.type)}
                strokeWidth={edge.type === 'contains' ? 1 : 2}
                strokeDasharray={edge.type === 'backlink' ? '7 5' : undefined}
                opacity={active ? 0.65 : 0.12}
                markerEnd={edge.type === 'contains' ? undefined : `url(#${markerId}-arrow)`}
              />
            );
          })}
          {visibleNodes.map((node) => {
            const point = layout.points.get(node.id);

            if (!point) return null;
            const matched =
              !query || `${node.title} ${Object.values(node.values).join(' ')}`.toLocaleLowerCase().includes(query);
            const radius = nodeRadius(node, marker.sizeFieldId, numericRange);
            const stroke = node.type === 'database' ? 'var(--color-text-accent)' : valueColor(node, marker.colorFieldId);
            const label = node.title.length > 30 ? `${node.title.slice(0, 29)}…` : node.title;

            return (
              <g
                key={node.id}
                data-graph-node='true'
                role='button'
                tabIndex={0}
                aria-label={`${node.type === 'database' ? t('graphBlock.databaseNode') : t('graphBlock.recordNode')}: ${
                  node.title
                }`}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectNode(node);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectNode(node);
                  }
                }}
                className='focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
                style={{ cursor: 'pointer', opacity: matched ? 1 : 0.22 }}
              >
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={radius}
                  fill='var(--color-background-card)'
                  stroke={stroke}
                  strokeWidth={node.type === 'database' ? 3 : 2}
                />
                {node.type === 'database' ? (
                  <text x={point.x} y={point.y + 6} textAnchor='middle' fill='var(--color-text-accent)' fontSize='17'>
                    ▦
                  </text>
                ) : null}
                <text
                  x={point.x}
                  y={point.y + radius + 20}
                  textAnchor='middle'
                  fill='var(--color-text-primary)'
                  fontSize='14'
                >
                  {label}
                </text>
                <text
                  x={point.x}
                  y={point.y + radius + 38}
                  textAnchor='middle'
                  fill='var(--color-text-secondary)'
                  fontSize='11'
                >
                  {node.type === 'database' ? t('graphBlock.databaseNode') : t('graphBlock.recordNode')}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

export const GraphBlock = memo(
  forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>((props, ref) => {
    const { node, children, ...attributes } = props;
    const { t } = useTranslation();
    const editor = useSlateStatic() as YjsEditor;
    const { workspaceId, navigateToView, loadView, bindViewSync, scheduleDeferredCleanup } = useEditorContext();
    const readOnly = useReadOnly() || editor.isElementReadOnly(node as never);
    const markerFromNode = useMemo(
      () => normalizeGraphBlockMarker((node.data as NodeData).hambaftGraphBlock),
      [node.data]
    );
    const [marker, setMarker] = useState(markerFromNode);
    const markerRef = useRef(markerFromNode);
    const [catalog, setCatalog] = useState<WorkspaceDatabaseWithViews[]>([]);
    const [catalogLoaded, setCatalogLoaded] = useState(false);
    const [model, setModel] = useState<GraphModel | null>(null);
    const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
    const [search, setSearch] = useState('');
    const [settingsOpen, setSettingsOpen] = useState(!markerFromNode.sourceDatabaseId);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const syncCleanups = useRef(new Map<string, () => void>());
    const syncDocs = useRef(new Map<string, Y.Doc>());
    const syncObservers = useRef(new Map<string, () => void>());
    const reloadRef = useRef<() => void>(() => undefined);
    const buildRequest = useRef(0);
    const mountedRef = useRef(false);

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    useEffect(() => {
      markerRef.current = marker;
    }, [marker]);

    useEffect(() => {
      if (markerFromNode.revision === markerRef.current.revision) return;
      markerRef.current = markerFromNode;
      setMarker(markerFromNode);
    }, [markerFromNode]);

    const persist = useCallback(
      (update: Partial<Omit<GraphBlockMarker, 'version' | 'revision'>>) => {
        if (readOnly) return;
        try {
          const next = saveGraphBlockSettings(editor, node.blockId, markerRef.current.revision, update);

          markerRef.current = next;
          setMarker(next);
        } catch (error) {
          Log.warn('[GraphBlock] settings could not be saved', { blockId: node.blockId, error });
          setLoadError(true);
        }
      },
      [editor, node.blockId, readOnly]
    );

    useEffect(() => {
      let active = true;

      void getWorkspaceDatabaseCatalog(workspaceId)
        .then((databases) => {
          if (active) {
            setCatalog(databases);
            setCatalogLoaded(true);
          }
        })
        .catch((error) => {
          Log.warn('[GraphBlock] could not load database catalog', { workspaceId, error });
          if (active) {
            setCatalogLoaded(true);
            setLoadError(true);
          }
        });
      return () => {
        active = false;
      };
    }, [workspaceId]);

    const source = useMemo(
      () => catalog.find((database) => database.database_id === marker.sourceDatabaseId),
      [catalog, marker.sourceDatabaseId]
    );
    const sourceView = useMemo(
      () =>
        source?.views.find((view) => view.view_id === marker.sourceViewId) ??
        source?.views.find((view) => !view.is_container && !view.embedded) ??
        source?.views[0],
      [marker.sourceViewId, source]
    );

    const loadDatabase = useCallback(
      async (databaseId: string, requestedViewId: string) => {
        if (!loadView) throw new Error('Database loading is unavailable');
        const doc = await loadView(requestedViewId, false, false, {
          databaseId,
          databaseMetadataOnly: true,
          preserveViewMetadata: true,
        });
        if (!mountedRef.current) return doc;
        const docWithMeta = doc as YDocWithMeta;
        const syncId = docWithMeta.object_id ?? doc.guid;

        if (bindViewSync && !syncDocs.current.has(syncId)) {
          const wasBound = docWithMeta._syncBound === true;
          const bindWithRetention = bindViewSync as unknown as (
            document: Y.Doc,
            options?: { retain?: boolean }
          ) => { doc: Y.Doc } | null;
          const syncContext = bindWithRetention(doc, { retain: true });

          if (syncContext && scheduleDeferredCleanup && (wasBound || !docWithMeta._syncBound)) {
            syncCleanups.current.set(syncId, () => scheduleDeferredCleanup(syncContext.doc.guid));
          }

          const refresh = () => reloadRef.current();

          doc.on('update', refresh);
          syncDocs.current.set(syncId, doc);
          syncObservers.current.set(syncId, refresh);
        }

        return doc;
      },
      [bindViewSync, loadView, scheduleDeferredCleanup]
    );

    const build = useCallback(async () => {
      const requestId = buildRequest.current + 1;

      buildRequest.current = requestId;
      if (!source || !sourceView) {
        setModel(null);
        if (catalogLoaded && markerRef.current.sourceDatabaseId) setLoadError(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(false);
      try {
        const next = await buildGraphModel({
          workspaceId,
          source,
          sourceViewId: sourceView.view_id,
          depth: markerRef.current.depth,
          databases: catalog,
          loadDatabase,
          untitled: t('graphBlock.untitledRecord'),
        });

        if (requestId === buildRequest.current) setModel(next);
      } catch (error) {
        if (requestId === buildRequest.current) {
          Log.warn('[GraphBlock] graph data could not be loaded', {
            workspaceId,
            sourceDatabaseId: source.database_id,
            error,
          });
          setModel(null);
          setLoadError(true);
        }
      } finally {
        if (requestId === buildRequest.current) setLoading(false);
      }
    }, [catalog, catalogLoaded, loadDatabase, source, sourceView, t, workspaceId]);

    reloadRef.current = () => {
      setRefreshKey((value) => value + 1);
    };

    useEffect(() => {
      void build();
    }, [build, refreshKey, marker.depth]);

    useEffect(() => {
      if (!source) return;
      const timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') setRefreshKey((value) => value + 1);
      }, 15000);

      return () => window.clearInterval(timer);
    }, [source]);

    useEffect(
      () => () => {
        buildRequest.current += 1;
        syncDocs.current.forEach((doc, id) => {
          const observer = syncObservers.current.get(id);

          if (observer) doc.off('update', observer);
        });
        syncCleanups.current.forEach((cleanup) => cleanup());
        syncDocs.current.clear();
        syncObservers.current.clear();
        syncCleanups.current.clear();
      },
      []
    );

    useEffect(() => {
      if (!model || !selectedNode) return;
      if (!marker.nodeTypes.includes(selectedNode.type)) {
        setSelectedNode(null);
        return;
      }
      const refreshedNode = model.nodes.find((nodeItem) => nodeItem.id === selectedNode.id);

      if (!refreshedNode) setSelectedNode(null);
      else if (refreshedNode !== selectedNode) setSelectedNode(refreshedNode);
    }, [marker.nodeTypes, model, selectedNode]);

    const onViewportChange = useCallback(
      (viewport: GraphViewport) => {
        if (readOnly) return;
        const last = markerRef.current.viewport;

        if (
          last &&
          Math.abs(last.x - viewport.x) < 2 &&
          Math.abs(last.y - viewport.y) < 2 &&
          Math.abs(last.scale - viewport.scale) < 0.01
        )
          return;
        persist({ viewport });
      },
      [persist, readOnly]
    );

    const selectSource = (value: string) => {
      const [databaseId, selectedViewId] = value.split('|');

      persist({
        sourceDatabaseId: databaseId,
        sourceViewId: selectedViewId,
        colorFieldId: undefined,
        sizeFieldId: undefined,
        viewport: undefined,
      });
      setSelectedNode(null);
    };

    const toggleNodeType = (type: GraphNodeType) => {
      const selected = marker.nodeTypes.includes(type)
        ? marker.nodeTypes.filter((item) => item !== type)
        : [...marker.nodeTypes, type];

      if (selected.length === 0) return;
      persist({ nodeTypes: selected });
    };

    const toggleEdgeType = (type: GraphEdgeType) => {
      const selected = marker.edgeTypes.includes(type)
        ? marker.edgeTypes.filter((item) => item !== type)
        : [...marker.edgeTypes, type];

      persist({ edgeTypes: selected });
    };

    const numericFields = model?.fields.filter((field) => field.type === FieldType.Number) ?? [];
    const colorFields = model?.fields.filter((field) => field.type !== FieldType.Relation) ?? [];
    const visibleNodeIds = new Set(
      model?.nodes.filter((item) => marker.nodeTypes.includes(item.type)).map((item) => item.id) ?? []
    );
    const visibleEdgeCount =
      model?.edges.filter(
        (item) => marker.edgeTypes.includes(item.type) && visibleNodeIds.has(item.from) && visibleNodeIds.has(item.to)
      ).length ?? 0;
    const graphEmpty = model?.nodes.filter((graphNode) => graphNode.type === 'record').length === 0;
    const openSelected = () => {
      if (!selectedNode) return;
      void navigateToView?.(selectedNode.viewId, selectedNode.rowId);
    };

    const fieldName = (fieldId: string) => model?.fields.find((field) => field.id === fieldId)?.name ?? fieldId;

    return (
      <div {...attributes} ref={ref} className='relative w-full'>
        <div
          contentEditable={false}
          className='my-2 rounded-400 border border-border-primary bg-fill-content p-3 text-text-primary sm:p-4'
        >
          <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
            <div className='flex min-w-0 items-center gap-2'>
              <Network size={18} className='text-text-accent shrink-0' aria-hidden='true' />
              <div className='min-w-0'>
                <h3 className='truncate text-sm font-semibold'>{t('graphBlock.title')}</h3>
                <p className='text-xs text-text-secondary'>{t('graphBlock.description')}</p>
              </div>
            </div>
            <div className='flex items-center gap-1'>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={String(t('graphBlock.refresh'))}
                onClick={() => setRefreshKey((value) => value + 1)}
                disabled={loading}
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={String(t(settingsOpen ? 'graphBlock.hideSettings' : 'graphBlock.showSettings'))}
                onClick={() => setSettingsOpen((open) => !open)}
              >
                <Settings2 size={16} />
              </Button>
            </div>
          </div>

          {settingsOpen && (
            <section
              aria-label={String(t('graphBlock.settings'))}
              className='mb-3 grid grid-cols-1 gap-3 rounded-300 border border-border-primary bg-bg-body p-3 sm:grid-cols-2 lg:grid-cols-4'
            >
              <label className='flex min-w-0 flex-col gap-1 text-xs text-text-secondary'>
                <span>{t('graphBlock.source')}</span>
                <select
                  className={selectClassName()}
                  value={source && sourceView ? `${source.database_id}|${sourceView.view_id}` : ''}
                  onChange={(event) => selectSource(event.target.value)}
                  disabled={readOnly || catalog.length === 0}
                >
                  <option value=''>{t(catalog.length ? 'graphBlock.chooseSource' : 'graphBlock.noSources')}</option>
                  {catalog.map((database) =>
                    database.views
                      .filter((view) => !view.embedded && !view.is_container)
                      .map((view) => (
                        <option
                          key={`${database.database_id}|${view.view_id}`}
                          value={`${database.database_id}|${view.view_id}`}
                        >
                          {view.name || t('graphBlock.untitledDatabase')}
                        </option>
                      ))
                  )}
                </select>
              </label>
              <label className='flex min-w-0 flex-col gap-1 text-xs text-text-secondary'>
                <span>{t('graphBlock.depth')}</span>
                <select
                  className={selectClassName()}
                  value={marker.depth}
                  onChange={(event) =>
                    persist({ depth: Number(event.target.value) as GraphBlockMarker['depth'], viewport: undefined })
                  }
                  disabled={readOnly}
                >
                  {[0, 1, 2, 3].map((depth) => (
                    <option key={depth} value={depth}>
                      {t('graphBlock.depthValue', { depth })}
                    </option>
                  ))}
                </select>
              </label>
              <label className='flex min-w-0 flex-col gap-1 text-xs text-text-secondary'>
                <span>{t('graphBlock.colorBy')}</span>
                <select
                  className={selectClassName()}
                  value={marker.colorFieldId ?? ''}
                  onChange={(event) => persist({ colorFieldId: event.target.value || undefined })}
                  disabled={readOnly || colorFields.length === 0}
                >
                  <option value=''>{t('graphBlock.defaultColor')}</option>
                  {colorFields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className='flex min-w-0 flex-col gap-1 text-xs text-text-secondary'>
                <span>{t('graphBlock.sizeBy')}</span>
                <select
                  className={selectClassName()}
                  value={marker.sizeFieldId ?? ''}
                  onChange={(event) => persist({ sizeFieldId: event.target.value || undefined })}
                  disabled={readOnly || numericFields.length === 0}
                >
                  <option value=''>{t('graphBlock.defaultSize')}</option>
                  {numericFields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.name}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className='flex flex-wrap gap-x-3 gap-y-2 text-xs text-text-primary sm:col-span-2'>
                <legend className='mb-1 text-text-secondary'>{t('graphBlock.nodeTypes')}</legend>
                {NODE_TYPES.map((type) => (
                  <label key={type} className='flex items-center gap-1.5'>
                    <input
                      type='checkbox'
                      checked={marker.nodeTypes.includes(type)}
                      disabled={readOnly}
                      onChange={() => toggleNodeType(type)}
                    />
                    {t(type === 'database' ? 'graphBlock.databaseNode' : 'graphBlock.recordNode')}
                  </label>
                ))}
              </fieldset>
              <fieldset className='flex flex-wrap gap-x-3 gap-y-2 text-xs text-text-primary sm:col-span-2'>
                <legend className='mb-1 text-text-secondary'>{t('graphBlock.edgeTypes')}</legend>
                {EDGE_TYPES.map((type) => (
                  <label key={type} className='flex items-center gap-1.5'>
                    <input
                      type='checkbox'
                      checked={marker.edgeTypes.includes(type)}
                      disabled={readOnly}
                      onChange={() => toggleEdgeType(type)}
                    />
                    {t(`graphBlock.edge.${type}`)}
                  </label>
                ))}
              </fieldset>
            </section>
          )}

          <div className='mb-3 flex flex-wrap items-center gap-2'>
            <div className='relative min-w-[180px] flex-1 sm:max-w-sm'>
              <Search
                size={15}
                className='pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-text-tertiary'
                aria-hidden='true'
              />
              <Input
                type='search'
                size='sm'
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={String(t('graphBlock.search'))}
                aria-label={String(t('graphBlock.search'))}
                className='ps-8'
              />
            </div>
            {model && (
              <span className='text-xs text-text-secondary'>
                {t('graphBlock.stats', { nodes: visibleNodeIds.size, edges: visibleEdgeCount })}
              </span>
            )}
          </div>

          {loadError ? (
            <div
              role='alert'
              className='flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-300 border border-border-primary bg-bg-body p-6 text-center'
            >
              <p className='text-sm text-text-secondary'>{t('graphBlock.loadError')}</p>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => {
                  setLoadError(false);
                  void refreshWorkspaceDatabaseCatalog(workspaceId)
                    .then((databases) => {
                      setCatalog(databases);
                      setCatalogLoaded(true);
                      setRefreshKey((value) => value + 1);
                    })
                    .catch(() => setLoadError(true));
                }}
              >
                {t('graphBlock.retry')}
              </Button>
            </div>
          ) : !marker.sourceDatabaseId ? (
            <div className='flex min-h-[300px] flex-col items-center justify-center gap-2 rounded-300 border border-dashed border-border-primary bg-bg-body p-6 text-center'>
              <Database size={24} className='text-text-tertiary' aria-hidden='true' />
              <p className='text-sm text-text-secondary'>{t('graphBlock.chooseSourceHelp')}</p>
            </div>
          ) : loading || !catalogLoaded || !model ? (
            <div role='status' className='flex min-h-[300px] items-center justify-center text-sm text-text-secondary'>
              {t('graphBlock.loading')}
            </div>
          ) : graphEmpty ? (
            <div
              role='status'
              className='flex min-h-[300px] flex-col items-center justify-center gap-2 rounded-300 border border-dashed border-border-primary bg-bg-body p-6 text-center'
            >
              <p className='text-sm text-text-secondary'>{t('graphBlock.empty')}</p>
            </div>
          ) : model ? (
            <>
              {model.truncated && (
                <p
                  className='mb-2 rounded-300 bg-fill-content-hover px-3 py-2 text-xs text-text-secondary'
                  role='status'
                >
                  {t('graphBlock.truncated', { count: model.nodes.length })}
                </p>
              )}
              <div className='grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_250px]'>
                <GraphCanvas
                  model={model}
                  marker={marker}
                  onViewportChange={onViewportChange}
                  onSelectNode={setSelectedNode}
                  search={search}
                  t={t}
                />
                {selectedNode ? (
                  <aside
                    className='rounded-300 border border-border-primary bg-bg-body p-3'
                    aria-label={String(t('graphBlock.nodeDetails'))}
                  >
                    <div className='mb-2 flex items-start justify-between gap-2'>
                      <div className='min-w-0'>
                        <p className='text-xs text-text-secondary'>
                          {t(selectedNode.type === 'database' ? 'graphBlock.databaseNode' : 'graphBlock.recordNode')}
                        </p>
                        <h4 className='break-words text-sm font-semibold'>{selectedNode.title}</h4>
                      </div>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon-sm'
                        aria-label={String(t('graphBlock.closeDetails'))}
                        onClick={() => setSelectedNode(null)}
                      >
                        <span aria-hidden='true'>×</span>
                      </Button>
                    </div>
                    {Object.keys(selectedNode.values).length > 0 && (
                      <dl className='mb-3 space-y-2'>
                        {Object.entries(selectedNode.values)
                          .slice(0, 12)
                          .map(([fieldId, value]) => (
                            <div key={fieldId} className='text-xs'>
                              <dt className='text-text-secondary'>
                                {selectedNode.fieldNames[fieldId] ?? fieldName(fieldId)}
                              </dt>
                              <dd className='break-words text-text-primary'>{String(value)}</dd>
                            </div>
                          ))}
                      </dl>
                    )}
                    <Button type='button' variant='outline' size='sm' className='w-full' onClick={openSelected}>
                      {t(selectedNode.type === 'database' ? 'graphBlock.openDatabase' : 'graphBlock.openRecord')}
                    </Button>
                  </aside>
                ) : null}
              </div>
              {visibleNodeIds.size > 1 && visibleEdgeCount === 0 && (
                <p className='mt-2 text-xs text-text-secondary' role='status'>
                  {t('graphBlock.noRelations')}
                </p>
              )}
            </>
          ) : null}
          <p className='mt-2 text-xs text-text-tertiary'>{t('graphBlock.liveNotice')}</p>
        </div>
        {children}
      </div>
    );
  })
);

GraphBlock.displayName = 'GraphBlock';
