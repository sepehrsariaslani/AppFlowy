
import {
  Banner,
  Button,
  ButtonGroup,
  Card,
  Heading,
  HStack,
  InfoTip,
  Layout,
  LayoutContent,
  LayoutHeader,
  TextInput,
  VStack,
} from '@astryxdesign/core';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { useEffect, useRef, useState } from 'react';

import { createPrintDesignerOptions, type PrintDesignerThemeTokens } from './designer-options';

import type { Template } from '@pdfme/common';

type EditorChrome = {
  title: string;
  designerLanguageNotice: string;
  fieldBindingNotice: string;
  templateName: string;
  saveTemplate: string;
  cancel: string;
  loadingDesigner: string;
};

type HostState = {
  name: string;
  designerStatus: 'loading' | 'ready' | 'error';
  isSaving: boolean;
  error: string;
  designerError: string;
};

type InitMessage = {
  type: 'astryx-print-init';
  template: Template;
  theme: PrintDesignerThemeTokens;
  mode: 'light' | 'dark';
  language: 'fa' | 'en';
  labels: Record<string, string>;
  chrome: EditorChrome;
  hostState: HostState;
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

function isEditorChrome(value: unknown): value is EditorChrome {
  return isRecord(value)
    && typeof value.title === 'string'
    && typeof value.designerLanguageNotice === 'string'
    && typeof value.fieldBindingNotice === 'string'
    && typeof value.templateName === 'string'
    && typeof value.saveTemplate === 'string'
    && typeof value.cancel === 'string'
    && typeof value.loadingDesigner === 'string';
}

function isHostState(value: unknown): value is HostState {
  return isRecord(value)
    && typeof value.name === 'string'
    && (value.designerStatus === 'loading' || value.designerStatus === 'ready' || value.designerStatus === 'error')
    && typeof value.isSaving === 'boolean'
    && typeof value.error === 'string'
    && typeof value.designerError === 'string';
}

export default function CanvasEditorPage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const designerRef = useRef<DesignerHandle | null>(null);
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [chrome, setChrome] = useState<EditorChrome | null>(null);
  const [hostState, setHostState] = useState<HostState>({
    name: '',
    designerStatus: 'loading',
    isSaving: false,
    error: '',
    designerError: '',
  });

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

      if (event.data.type === 'astryx-print-host-state') {
        if (isRecord(event.data) && isHostState(event.data.hostState)) setHostState(event.data.hostState);
        return;
      }

      if (event.data.type !== 'astryx-print-init') return;

      const message = event.data as unknown as InitMessage;

      if (
        !message.template ||
        !isRecord(message.template) ||
        !isRecord(message.theme) ||
        (message.language !== 'fa' && message.language !== 'en') ||
        !isDesignerLabels(message.labels) ||
        !isEditorChrome(message.chrome) ||
        !isHostState(message.hostState)
      ) {
        sendToHost({ type: 'astryx-print-error' });
        return;
      }

      setChrome(message.chrome);
      setHostState(message.hostState);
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
          setHostState((current) => ({ ...current, designerStatus: 'ready' }));
          sendToHost({ type: 'astryx-print-loaded' });
        } catch {
          if (!disposed && currentGeneration === generation) {
            setHostState((current) => ({ ...current, designerStatus: 'error' }));
            sendToHost({ type: 'astryx-print-error' });
          }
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

  const sendName = (name: string) => {
    setHostState((current) => ({ ...current, name }));
    sendToHost({ type: 'astryx-print-name-change', name });
  };

  return (
    <Theme theme={neutralTheme} mode={mode}>
      <main className='canvas-editor-app' dir='rtl' lang='fa'>
        {chrome ? (
          <Layout
            height='fill'
            padding={0}
            header={(
              <LayoutHeader hasDivider padding={3}>
                <VStack gap={0}>
                  <HStack align='center' gap={3} justify='between' width='100%' wrap='wrap'>
                    <HStack align='center' gap={2}>
                      <Heading level={2}>{chrome.title}</Heading>
                      <InfoTip content={chrome.designerLanguageNotice} label={chrome.designerLanguageNotice} />
                    </HStack>
                    <TextInput
                      isLabelHidden
                      label={chrome.templateName}
                      onChange={(name) => sendName(name.slice(0, 120))}
                      placeholder={chrome.templateName}
                      value={hostState.name}
                      width='min(24rem, 100%)'
                    />
                    <ButtonGroup label={chrome.title} size='md'>
                      <Button
                        label={chrome.cancel}
                        onClick={() => sendToHost({ type: 'astryx-print-cancel' })}
                        variant='secondary'
                      />
                      <Button
                        isDisabled={hostState.designerStatus !== 'ready' || hostState.isSaving}
                        isLoading={hostState.isSaving}
                        label={chrome.saveTemplate}
                        onClick={() => sendToHost({ type: 'astryx-print-save' })}
                        variant='primary'
                      />
                    </ButtonGroup>
                  </HStack>
                  <Banner
                    collapsible={false}
                    container='section'
                    status='info'
                    title={chrome.fieldBindingNotice}
                  />
                </VStack>
              </LayoutHeader>
            )}
            content={(
              <LayoutContent label={chrome.title} padding={0}>
                <VStack height='100%' gap={0}>
                  {hostState.error || hostState.designerError ? (
                    <Banner
                      collapsible={false}
                      container='section'
                      role='alert'
                      status='error'
                      title={hostState.error || hostState.designerError}
                    />
                  ) : null}
                  {hostState.designerStatus === 'loading' ? (
                    <Banner collapsible={false} container='section' status='info' title={chrome.loadingDesigner} />
                  ) : null}
                  <Card
                    className='pdfme-designer-host'
                    height='100%'
                    padding={0}
                    ref={hostRef}
                    variant='transparent'
                  />
                </VStack>
              </LayoutContent>
            )}
          />
        ) : null}
      </main>
    </Theme>
  );
}
