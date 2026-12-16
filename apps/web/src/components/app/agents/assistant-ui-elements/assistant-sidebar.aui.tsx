import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/app/agents/assistant-ui-elements/resizable";
import type { FC, PropsWithChildren } from "react";

import { Thread } from "@/components/app/agents/assistant-ui-elements/thread.aui";

export const AssistantSidebar: FC<PropsWithChildren> = ({ children }) => {
  return (
    <ResizablePanelGroup orientation="horizontal">
      <ResizablePanel>{children}</ResizablePanel>
      <ResizableHandle />
      <ResizablePanel>
        <Thread />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
};
