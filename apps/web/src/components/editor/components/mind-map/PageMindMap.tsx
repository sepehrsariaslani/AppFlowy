import { LocateFixed, Plus, ZoomIn, ZoomOut } from 'lucide-react';
import { PointerEvent, useCallback, useEffect, useMemo, useRef, useState, WheelEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

import type { PageMindMapDocument } from './page-mind-map-data';
import { layoutPageMindMap } from './page-mind-map-layout';
import type { PageMindMapLayoutNode } from './page-mind-map-layout';

type Translate = ReturnType<typeof useTranslation>['t'];

interface Viewport {
  x: number;
  y: number;
  scale: number;
}

function allNodes(root: PageMindMapLayoutNode): PageMindMapLayoutNode[] {
  return [root, ...root.children.flatMap(allNodes)];
}

function allEdges(root: PageMindMapLayoutNode): Array<{ from: PageMindMapLayoutNode; to: PageMindMapLayoutNode }> {
  return root.children.flatMap((child) => [{ from: root, to: child }, ...allEdges(child)]);
}

function branchViewport(width: number, height: number, bounds: { width: number; height: number }): Viewport {
  const scale = Math.min(
    1.4,
    Math.max(0.12, (width - 48) / bounds.width),
    Math.max(0.12, (height - 48) / bounds.height)
  );

  return {
    x: (width - bounds.width * scale) / 2,
    y: (height - bounds.height * scale) / 2,
    scale,
  };
}

function MindMapNodeCard({
  node,
  canWrite,
  onAddBranch,
  t,
}: {
  node: PageMindMapLayoutNode;
  canWrite: boolean;
  onAddBranch?: (blockId?: string, parentLevel?: number) => void;
  t: Translate;
}) {
  const isRoot = node.kind === 'root';
  const isBranch = node.kind === 'heading';
  const title = node.text || t('pageMindMap.untitledBranch');
  const className = isRoot
    ? 'border border-border-theme-thick bg-fill-theme-thick text-text-on-fill shadow-md'
    : isBranch
    ? 'border border-border-primary bg-fill-toolbar text-text-primary shadow-sm'
    : 'border border-border-primary bg-fill-content text-text-secondary shadow-sm';

  return (
    <div
      className={`absolute flex items-center justify-center rounded-400 px-4 text-center ${className}`}
      style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
      data-testid='page-mind-map-node'
      data-node-kind={node.kind}
      data-block-id={node.blockId}
      role='group'
      aria-label={`${
        isRoot ? t('pageMindMap.pageRoot') : isBranch ? t('pageMindMap.headingBranch') : t('pageMindMap.textLeaf')
      }: ${title}`}
    >
      {isRoot || isBranch ? (
        <span
          role='heading'
          aria-level={isRoot ? 2 : Math.min((node.level ?? 1) + 2, 6)}
          dir='auto'
          className={`line-clamp-3 w-full break-words ${isRoot ? 'text-lg font-semibold' : 'font-medium'}`}
          title={title}
        >
          {title}
        </span>
      ) : (
        <p dir='auto' className='line-clamp-3 w-full break-words text-sm leading-6' title={title}>
          {title}
        </p>
      )}
      {canWrite && onAddBranch && (isRoot || (isBranch && node.blockId && (node.level ?? 1) < 6)) ? (
        <Button
          type='button'
          variant='default'
          size='icon-xl'
          className='absolute left-1/2 top-full z-10 !h-10 !w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fill-content shadow-sm'
          aria-label={t('pageMindMap.addBranchFor', { title })}
          onClick={(event) => {
            event.stopPropagation();
            onAddBranch(isRoot ? undefined : node.blockId, isRoot ? 0 : node.level ?? 1);
          }}
        >
          <Plus aria-hidden='true' size={18} />
        </Button>
      ) : null}
    </div>
  );
}

export function PageMindMapView({
  document,
  canWrite = false,
  onAddBranch,
}: {
  document: PageMindMapDocument;
  canWrite?: boolean;
  onAddBranch?: (blockId?: string, parentLevel?: number) => void;
}) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; x: number; y: number } | null>(null);
  const untitled = t('pageMindMap.untitled');
  const layout = useMemo(() => layoutPageMindMap(document, untitled), [document, untitled]);
  const nodes = useMemo(() => allNodes(layout.root), [layout.root]);
  const edges = useMemo(() => allEdges(layout.root), [layout.root]);
  const [viewport, setViewport] = useState<Viewport>({ x: 32, y: 32, scale: 0.8 });
  const viewportRef = useRef(viewport);

  const fit = useCallback(() => {
    const wrapper = wrapperRef.current;
    const width = wrapper?.clientWidth || Math.min(1100, layout.width + 64);
    const height = wrapper?.clientHeight || 560;
    const next = branchViewport(width, height, layout);

    viewportRef.current = next;
    setViewport(next);
  }, [layout]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const frame = requestAnimationFrame(fit);
    const observer = wrapper && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : undefined;

    if (wrapper && observer) observer.observe(wrapper);

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [fit]);

  const zoom = (factor: number) => {
    const current = viewportRef.current;
    const wrapper = wrapperRef.current;
    const centerX = wrapper?.clientWidth ? wrapper.clientWidth / 2 : layout.width / 2;
    const centerY = wrapper?.clientHeight ? wrapper.clientHeight / 2 : layout.height / 2;
    const scale = Math.min(2.5, Math.max(0.12, current.scale * factor));
    const ratio = scale / current.scale;
    const next = {
      x: centerX - (centerX - current.x) * ratio,
      y: centerY - (centerY - current.y) * ratio,
      scale,
    };

    viewportRef.current = next;
    setViewport(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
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
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const cursorX = event.clientX - bounds.left;
    const cursorY = event.clientY - bounds.top;
    const current = viewportRef.current;
    const scale = Math.min(2.5, Math.max(0.12, current.scale * (event.deltaY < 0 ? 1.08 : 0.92)));
    const ratio = scale / current.scale;
    const next = { x: cursorX - (cursorX - current.x) * ratio, y: cursorY - (cursorY - current.y) * ratio, scale };

    viewportRef.current = next;
    setViewport(next);
  };

  const canvasLabel = t('pageMindMap.canvasLabel');

  return (
    <section
      className='mx-auto w-full max-w-[1400px] px-[var(--row-page-inset,96px)] pb-12 max-sm:px-4'
      aria-label={canvasLabel}
      data-testid='page-mind-map'
    >
      <div
        ref={wrapperRef}
        className='relative min-h-[480px] cursor-grab overflow-hidden rounded-400 border border-border-primary bg-fill-content active:cursor-grabbing sm:min-h-[560px]'
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        style={{ touchAction: 'none' }}
      >
        <div className='bg-bg-body/90 absolute start-3 top-3 z-20 flex items-center gap-1 rounded-300 border border-border-primary p-1 shadow-sm'>
          <Button
            type='button'
            variant='ghost'
            size='icon-xl'
            aria-label={t('pageMindMap.zoomIn')}
            onClick={() => zoom(1.2)}
          >
            <ZoomIn aria-hidden='true' size={17} />
          </Button>
          <span className='min-w-12 text-center text-xs text-text-secondary'>{Math.round(viewport.scale * 100)}%</span>
          <Button
            type='button'
            variant='ghost'
            size='icon-xl'
            aria-label={t('pageMindMap.zoomOut')}
            onClick={() => zoom(0.83)}
          >
            <ZoomOut aria-hidden='true' size={17} />
          </Button>
          <Button type='button' variant='ghost' size='icon-xl' aria-label={t('pageMindMap.fit')} onClick={fit}>
            <LocateFixed aria-hidden='true' size={17} />
          </Button>
        </div>

        <div
          className='absolute left-0 top-0'
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            transformOrigin: 'top left',
          }}
          data-testid='page-mind-map-viewport'
        >
          <svg
            className='pointer-events-none absolute left-0 top-0 overflow-visible'
            width={layout.width}
            height={layout.height}
            aria-hidden='true'
          >
            {edges.map(({ from, to }) => {
              const fromX = from.x + from.width / 2;
              const fromY = from.y + from.height;
              const toX = to.x + to.width / 2;
              const middleY = fromY + Math.max(32, (to.y - fromY) / 2);

              return (
                <path
                  key={`${from.id}:${to.id}`}
                  d={`M ${fromX} ${fromY} C ${fromX} ${middleY}, ${toX} ${middleY}, ${toX} ${to.y}`}
                  fill='none'
                  stroke='var(--color-text-info)'
                  strokeWidth='2.5'
                  strokeLinecap='round'
                />
              );
            })}
          </svg>
          {nodes.map((node) => (
            <MindMapNodeCard key={node.id} node={node} canWrite={canWrite} onAddBranch={onAddBranch} t={t} />
          ))}
          {document.children.length === 0 ? (
            <p
              className='absolute left-1/2 top-[172px] w-[min(420px,80vw)] -translate-x-1/2 rounded-300 border border-border-primary bg-fill-toolbar px-4 py-3 text-center text-sm text-text-secondary'
              role='status'
            >
              {t('pageMindMap.empty')}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
