import { ChevronDown, FileText, Network } from 'lucide-react';
import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import type { PageMindMapDocument, PageMindMapNode } from './page-mind-map-data';

export type PageDocumentViewMode = 'text' | 'tree';

export function PageViewModeSwitcher({
  mode,
  onChange,
}: {
  mode: PageDocumentViewMode;
  onChange: (mode: PageDocumentViewMode) => void;
}) {
  const { t } = useTranslation();

  const option = (value: PageDocumentViewMode, label: string, icon: ReactNode) => (
    <button
      type='button'
      aria-pressed={mode === value}
      data-testid={`page-view-${value}`}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-primary',
        mode === value
          ? 'bg-fill-toolbar text-text-primary'
          : 'text-text-secondary hover:bg-fill-content-hover hover:text-text-primary'
      )}
      onClick={() => onChange(value)}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div
      className='flex w-full justify-end px-[var(--row-page-inset,96px)] pb-3 max-sm:px-6'
      role='group'
      aria-label={t('pageMindMap.viewMode')}
    >
      <div className='inline-flex rounded-lg border border-border-primary bg-fill-toolbar p-1'>
        {option('text', t('pageMindMap.textView'), <FileText aria-hidden='true' size={16} />)}
        {option('tree', t('pageMindMap.treeView'), <Network aria-hidden='true' size={16} />)}
      </div>
    </div>
  );
}

function MindMapNode({ node }: { node: PageMindMapNode }) {
  const hasChildren = node.children.length > 0;
  const content = (
    <>
      {node.kind === 'heading' ? (
        <span role='heading' aria-level={Math.min((node.level ?? 1) + 1, 6)} className='min-w-0 flex-1 break-words'>
          {node.text}
        </span>
      ) : (
        <span className='min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-6 text-text-secondary'>
          {node.text}
        </span>
      )}
      {node.kind === 'heading' && (
        <span className='shrink-0 rounded-md border border-border-primary px-2 py-0.5 text-xs text-text-secondary'>
          H{node.level}
        </span>
      )}
    </>
  );

  return (
    <li className='min-w-0' data-testid='page-mind-map-node' data-block-id={node.blockId}>
      {hasChildren ? (
        <details className='group' open>
          <summary className='flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-border-primary bg-fill-toolbar px-3 py-2 text-text-primary transition-colors hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-primary [&::-webkit-details-marker]:hidden'>
            <ChevronDown aria-hidden='true' size={16} className='shrink-0 transition-transform group-open:rotate-180' />
            {content}
          </summary>
          <ol className='ms-3 mt-2 space-y-2 border-s border-border-primary ps-4'>
            {node.children.map((child) => (
              <MindMapNode key={child.id} node={child} />
            ))}
          </ol>
        </details>
      ) : (
        <div className='flex min-h-10 items-center gap-2 rounded-lg border border-border-primary bg-fill-toolbar px-3 py-2 text-text-primary'>
          {content}
        </div>
      )}
    </li>
  );
}

export function PageMindMapView({ document }: { document: PageMindMapDocument }) {
  const { t } = useTranslation();

  return (
    <section
      className='mx-auto w-full max-w-[900px] px-[var(--row-page-inset,96px)] pb-12 max-sm:px-6'
      aria-label={t('pageMindMap.treeView')}
      data-testid='page-mind-map'
    >
      <h2 className='mb-5 text-2xl font-semibold text-text-primary'>{document.title || t('pageMindMap.untitled')}</h2>
      {document.children.length === 0 ? (
        <p
          className='rounded-lg border border-border-primary bg-fill-toolbar px-4 py-3 text-sm text-text-secondary'
          role='status'
        >
          {t('pageMindMap.empty')}
        </p>
      ) : (
        <ol className='space-y-2 border-s-2 border-border-primary ps-4'>
          {document.children.map((node) => (
            <MindMapNode key={node.id} node={node} />
          ))}
        </ol>
      )}
    </section>
  );
}
