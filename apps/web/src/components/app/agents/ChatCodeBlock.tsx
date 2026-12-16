import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import { useMemo, useState, type ReactNode } from 'react';

import { useAgentTranslation } from './i18n';

for (const [name, grammar] of Object.entries({ bash, css, javascript, json, python, sql, typescript, xml })) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, grammar);
}

// Only text and spans produced by the highlighter become React elements.
function highlightedCode(text: string, language?: string): ReactNode {
  if (!language || !hljs.getLanguage(language) || typeof DOMParser === 'undefined') return text;
  try {
    const html = hljs.highlight(text, { language, ignoreIllegals: true }).value;
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    const renderNode = (node: ChildNode, key: number): ReactNode => {
      if (node.nodeType === 3) return node.textContent;
      if (node instanceof Element && node.tagName === 'SPAN') {
        return <span key={key} className={node.className}>{Array.from(node.childNodes, renderNode)}</span>;
      }

      return node.textContent;
    };

    return Array.from(doc.body.firstChild?.childNodes ?? [], renderNode);
  } catch { return text; }
}

export function ChatCodeBlock({ text, language }: { text: string; language?: string | null }) {
  const { t } = useAgentTranslation();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const code = useMemo(() => highlightedCode(text, language ?? undefined), [text, language]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopyState('copied'); }
    catch { setCopyState('failed'); }
  };

  return <div dir='ltr' className='my-3 overflow-hidden rounded-lg border border-border-primary bg-fill-content'>
    <div dir='auto' className='flex items-center justify-between gap-2 border-b border-border-primary px-3 py-1 text-xs text-text-secondary'>
      <span>{language || t('agentStudio.codeBlock')}</span>
      <button type='button' className='min-h-8 rounded-md px-2 hover:bg-fill-content-hover' onClick={() => void copy()}>
        {t(copyState === 'copied' ? 'agentStudio.messageCopied' : copyState === 'failed' ? 'agentStudio.copyFailed' : 'agentStudio.copyCode')}
      </button>
    </div>
    <pre className='overflow-x-auto p-3 text-sm text-text-primary [&_.hljs-keyword]:text-text-action [&_.hljs-string]:text-text-secondary [&_.hljs-number]:text-text-action [&_.hljs-comment]:text-text-tertiary'><code>{code}</code></pre>
  </div>;
}
