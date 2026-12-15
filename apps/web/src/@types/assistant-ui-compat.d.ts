// The installed assistant-ui declarations use TypeScript 5 syntax. This narrow
// interface covers the primitives used here until the app upgrades from 4.9.
declare module '@assistant-ui/react' {
  type ReactNode = import('react').ReactNode;
  type ComponentType<P> = import('react').ComponentType<P>;
  type HTMLProps<T> = import('react').HTMLAttributes<T>;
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
    Root: ComponentType<HTMLProps<HTMLDivElement>>;
    Messages: ComponentType<{ children: (props: { message: { id: string; role: 'user' | 'assistant' | 'system' } }) => ReactNode }>;
  };
  export const ComposerPrimitive: {
    Root: ComponentType<HTMLProps<HTMLDivElement>>;
    Input: ComponentType<import('react').TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number; maxRows?: number }>;
    Send: ComponentType<{ asChild?: boolean; children?: ReactNode }>;
  };
}
