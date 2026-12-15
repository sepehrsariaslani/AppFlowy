import { Fragment, useDeferredValue, useMemo, type ReactNode } from 'react';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import type { Nodes } from 'mdast';

const parser = unified().use(remarkParse).use(remarkGfm);

function safeUrl(value: string) {
  try {
    const url = new URL(value);

    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : undefined;
  } catch { return undefined; }
}

// Render model output as React elements. Raw HTML and remote images are never inserted.
export function MessageMarkdown({ text }: { text: string }) {
  const deferred = useDeferredValue(text);
  const root = useMemo(() => parser.parse(deferred), [deferred]);
  const definitions = new Map<string, string>();

  for (const node of root.children) if (node.type === 'definition') definitions.set(node.identifier, node.url);
  const children = (nodes: Nodes[]) => nodes.map((node, i) => <Fragment key={i}>{render(node)}</Fragment>);
  const link = (url: string | undefined, content: ReactNode) => {
    const href = url && safeUrl(url);

    return href ? <a href={href} target='_blank' rel='noopener noreferrer' className='text-text-action underline'>{content}</a> : <>{content}</>;
  };

  function render(node: Nodes): ReactNode {
    switch (node.type) {
      case 'root': return children(node.children);
      case 'text': return node.value;
      case 'paragraph': return <p className='my-2 leading-7'>{children(node.children)}</p>;
      case 'heading': {
        const Tag = ('h' + node.depth) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

        return <Tag className='mb-2 mt-4 font-semibold text-text-primary'>{children(node.children)}</Tag>;
      }

      case 'strong': return <strong>{children(node.children)}</strong>;
      case 'emphasis': return <em>{children(node.children)}</em>;
      case 'delete': return <del>{children(node.children)}</del>;
      case 'break': return <br />;
      case 'thematicBreak': return <hr className='my-4 border-border-primary' />;
      case 'inlineCode': return <code dir='ltr' className='rounded-sm bg-fill-content px-1 text-sm'>{node.value}</code>;
      case 'code': return <pre dir='ltr' className='my-3 overflow-x-auto rounded-md border border-border-primary bg-fill-content p-3 text-sm'><code>{node.value}</code></pre>;
      case 'blockquote': return <blockquote className='my-3 border-s-2 border-border-primary ps-4 text-text-secondary'>{children(node.children)}</blockquote>;
      case 'list': return node.ordered
        ? <ol start={node.start ?? undefined} className='my-2 list-decimal ps-6'>{children(node.children)}</ol>
        : <ul className='my-2 list-disc ps-6'>{children(node.children)}</ul>;
      case 'listItem': return <li>{typeof node.checked === 'boolean' && <input type='checkbox' checked={node.checked} disabled aria-hidden='true' className='me-2' />}{children(node.children)}</li>;
      case 'link': return link(node.url, children(node.children));
      case 'linkReference': return link(definitions.get(node.identifier), children(node.children));
      case 'image': case 'imageReference': return node.alt ?? '';
      case 'html': return node.value;
      case 'table': return <div className='my-3 overflow-x-auto'><table className='w-full border-collapse text-sm'><tbody>{children(node.children)}</tbody></table></div>;
      case 'tableRow': return <tr>{children(node.children)}</tr>;
      case 'tableCell': return <td className='border border-border-primary px-3 py-1'>{children(node.children)}</td>;
      default: return null;
    }
  }

  return <div dir='auto' className='break-words text-text-primary'>{render(root)}</div>;
}
