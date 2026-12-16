// Keep the app's TypeScript 4.9 compiler compatible with assistant-ui's
// TypeScript 5 declaration syntax. Vite still resolves the runtime package.
import type {
  ButtonHTMLAttributes,
  ComponentType,
  HTMLAttributes,
  Ref,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';

export type ThreadMessageLike = { id?: string; role: 'user' | 'assistant' | 'system'; content: string };
export type AssistantRuntime = {
  thread: { composer: {
    getState(): { text: string };
    setText(text: string): void;
    send(): void;
    subscribe(callback: () => void): () => void;
  } };
};
export type SpeechSynthesisAdapter = {
  speak(text: string): {
    status: { type: 'starting' | 'running' } | { type: 'ended'; reason: 'finished' | 'cancelled' | 'error'; error?: unknown };
    cancel(): void;
    subscribe(callback: () => void): () => void;
  };
};

export class WebSpeechDictationAdapter {
  constructor(options?: { language?: string; continuous?: boolean; interimResults?: boolean });
  static isSupported(): boolean;
}

export function useExternalStoreRuntime(options: {
  messages: ThreadMessageLike[];
  convertMessage(message: ThreadMessageLike): ThreadMessageLike;
  isRunning: boolean;
  isSendDisabled: boolean;
  adapters?: {
    speech?: SpeechSynthesisAdapter;
    dictation?: WebSpeechDictationAdapter;
  };
  onNew(message: { content: readonly ({ type: 'text'; text: string } | { type: 'image'; image: string })[] }): Promise<void>;
}): AssistantRuntime;

export const AssistantRuntimeProvider: ComponentType<{ runtime: AssistantRuntime; children?: ReactNode }>;
type RefDivProps = HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> };
export const ThreadPrimitive: {
  Root: ComponentType<RefDivProps>;
  Viewport: ComponentType<RefDivProps & { autoScroll?: boolean }>;
  ScrollToBottom: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }>;
  Messages: ComponentType<{ children: (props: { message: { id: string; role: 'user' | 'assistant' | 'system' } }) => ReactNode }>;
};
export const ComposerPrimitive: {
  Root: ComponentType<RefDivProps>;
  Input: ComponentType<TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number; maxRows?: number; submitMode?: 'enter' | 'ctrlEnter' | 'none'; ref?: Ref<HTMLTextAreaElement> }>;
  Send: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
  Dictate: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
  StopDictation: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
};
export const ActionBarPrimitive: {
  Root: ComponentType<HTMLAttributes<HTMLDivElement> & { asChild?: boolean; hideWhenRunning?: boolean }>;
  Speak: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
  StopSpeaking: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
  ExportMarkdown: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
};
export const ActionBarMorePrimitive: {
  Root: ComponentType<HTMLAttributes<HTMLDivElement>>;
  Trigger: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children?: ReactNode }>;
  Content: ComponentType<HTMLAttributes<HTMLDivElement> & { side?: 'top' | 'right' | 'bottom' | 'left'; align?: 'start' | 'center' | 'end'; sideOffset?: number }>;
  Item: ComponentType<HTMLAttributes<HTMLDivElement>>;
};
