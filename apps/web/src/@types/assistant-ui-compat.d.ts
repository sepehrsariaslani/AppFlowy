// Keep the app's TypeScript 4.9 compiler compatible with assistant-ui's
// TypeScript 5 declaration syntax. Vite still resolves the runtime package.
import type {
  ButtonHTMLAttributes,
  ComponentType,
  HTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';

export type ThreadMessageLike = { id?: string; role: 'user' | 'assistant' | 'system'; content: string };
export type AssistantRuntime = {
  thread: { composer: { getState(): { text: string }; setText(text: string): void } };
};

export function useExternalStoreRuntime(options: {
  messages: ThreadMessageLike[];
  convertMessage(message: ThreadMessageLike): ThreadMessageLike;
  isRunning: boolean;
  isSendDisabled: boolean;
  onNew(message: { content: readonly ({ type: 'text'; text: string } | { type: 'image'; image: string })[] }): Promise<void>;
}): AssistantRuntime;

export const AssistantRuntimeProvider: ComponentType<{ runtime: AssistantRuntime; children?: ReactNode }>;
export const ThreadPrimitive: {
  Root: ComponentType<HTMLAttributes<HTMLDivElement>>;
  Viewport: ComponentType<HTMLAttributes<HTMLDivElement> & { autoScroll?: boolean }>;
  ScrollToBottom: ComponentType<ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }>;
  Messages: ComponentType<{ children: (props: { message: { id: string; role: 'user' | 'assistant' | 'system' } }) => ReactNode }>;
};
export const ComposerPrimitive: {
  Root: ComponentType<HTMLAttributes<HTMLDivElement>>;
  Input: ComponentType<TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number; maxRows?: number }>;
  Send: ComponentType<{ asChild?: boolean; children?: ReactNode }>;
};
