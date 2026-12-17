
import { Card } from '@astryxdesign/core/Card';
import { Layout } from '@astryxdesign/core/Layout';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { useEffect, useRef, useState } from 'react';

import { createPrintDesignerOptions, type PrintDesignerThemeTokens } from './designer-options';

import type { Template } from '@pdfme/common';

type InitMessage = {
  type: 'astryx-print-init';
  template: Template;
  theme: PrintDesignerThemeTokens;
  mode: 'light' | 'dark';
  language: 'fa' | 'en';
  labels: Record<string, string>;
};

type DesignerHandle = {
  getTemplate: () => Template;
  destroy: () => void;
  onChangeTemplate: (callback: (next: Template) => void) => void;
};

function sendToHost(message: Record<string, unknown>) {
  if (window.parent !== window) {
    window.parent.postMessage(message, window.location.origin);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDesignerLabels(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((label) => typeof label === 'string');
}

export default function CanvasEditorPage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const designerRef = useRef<DesignerHandle | null>(null);
  const [mode, setMode] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    let disposed = false;
    let generation = 0;

    const handleMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || !isRecord(event.data)) return;

      if (event.data.type === 'astryx-print-get-template') {
        const requestId = event.data.requestId;
        const template = designerRef.current?.getTemplate();

        if (typeof requestId === 'string' && template) {
          sendToHost({ type: 'astryx-print-current-template', requestId, template });
        }

        return;
      }

      if (event.data.type !== 'astryx-print-init') return;

      const message = event.data as unknown as InitMessage;

      if (
        !message.template ||
        !isRecord(message.template) ||
        !isRecord(message.theme) ||
        (message.language !== 'fa' && message.language !== 'en') ||
        !isDesignerLabels(message.labels)
      ) {
        sendToHost({ type: 'astryx-print-error' });
        return;
      }

      setMode(message.mode === 'dark' ? 'dark' : 'light');
      const currentGeneration = ++generation;

      designerRef.current?.destroy();
      designerRef.current = null;

      void (async () => {
        try {
          const [ui, schemas, fontResponse] = await Promise.all([
            import('@pdfme/ui'),
            import('@pdfme/schemas'),
            fetch('/fonts/peyda/Peyda-Regular.ttf', { credentials: 'same-origin' }),
          ]);

          if (!fontResponse.ok) throw new Error('font load failed');
          const fontData = await fontResponse.arrayBuffer();

          if (disposed || currentGeneration !== generation || !hostRef.current) return;

          const plugins = {
            ...schemas.builtInPlugins,
            image: schemas.image,
            qrcode: schemas.barcodes.qrcode,
            code128: schemas.barcodes.code128,
            line: schemas.line,
            rectangle: schemas.rectangle,
            ellipse: schemas.ellipse,
          };
          const designer = new ui.Designer({
            domContainer: hostRef.current,
            template: message.template,
            plugins,
            options: createPrintDesignerOptions(fontData, message.theme, message.language, message.labels),
          });

          if (disposed || currentGeneration !== generation) {
            designer.destroy();
            return;
          }

          designerRef.current = designer;
          sendToHost({ type: 'astryx-print-loaded' });
        } catch {
          if (!disposed && currentGeneration === generation) sendToHost({ type: 'astryx-print-error' });
        }
      })();
    };

    window.addEventListener('message', handleMessage);
    sendToHost({ type: 'astryx-print-ready' });

    return () => {
      disposed = true;
      generation += 1;
      window.removeEventListener('message', handleMessage);
      designerRef.current?.destroy();
      designerRef.current = null;
    };
  }, []);

  return (
    <Theme theme={neutralTheme} mode={mode}>
      <main className='canvas-editor-app' dir='rtl' lang='fa'>
          <Layout height='fill' padding={0}>
          <Card className='canvas-editor-card' height='100%' padding={0}>
            <div className='pdfme-designer-host' ref={hostRef} />
          </Card>
        </Layout>
      </main>
    </Theme>
  );
}
