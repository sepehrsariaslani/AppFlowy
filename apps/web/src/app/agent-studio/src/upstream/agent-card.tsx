// Adapted from OpenBot app/src/components/agents/agent-card.tsx (MIT).
// Copyright (c) 2026 CopilotKit. See licenses/openbot/LICENSE.
import { Avatar } from '@astryxdesign/core/Avatar';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { ArrowRight as IconArrowRight } from 'lucide-react';
type AgentProfile = { id: string; name: string; description: string };
function AbstractAvatar({ name, size }: { name: string; seed: string; size: number }) {
  return <Avatar name={name} size={size >= 48 ? "lg" : "sm"} />;
}
export function AgentCard({
  agent,
  appearance = "compact",
  onSelect, details,
}: {
  agent: AgentProfile;
  onSelect: () => void; details: string;
  appearance?: "compact" | "row";
}) {
  if (appearance === "row") {
    return (
      /*
       * The avatar beside the name rather than above it: a tall card left most of its height empty
       * between the two, and a row reads the name and what the Bot is for in one glance. Every card
       * is as tall as two lines of what the Bot does, so a row of them lines up.
       */
      <Card className="agent-card agent-card-row">
        <div aria-hidden="true" className="agent-avatar">
          <AbstractAvatar name={agent.name} seed={agent.id} size={48} />
        </div>
        <div className="agent-card-text">
          <span className="agent-name" title={agent.name}>
            {agent.name}
          </span>
          <span className="agent-description">
            {agent.description}
          </span>
        </div>
      </Card>
    );
  }

  return (
    <Card className="agent-card">
      <div aria-hidden="true" className="agent-avatar">
        <AbstractAvatar name={agent.name} seed={agent.id} size={28} />
      </div>
      <div className="agent-card-text">
        <span
          className="agent-name"
          title={agent.name}
        >
          {agent.name}
        </span>
        <span className="agent-description">
          {agent.description}
        </span>
      </div>
      <div className="agent-card-footer">
        {/* Extend the details link across the card without nesting interactive elements. */}
        <Button
          label={details}
          variant="ghost"
          size="sm"
          aria-label={details + ": " + agent.name}
          className="agent-details"
          onClick={onSelect}
        />
        <IconArrowRight
          aria-hidden="true"
          size={16}
          strokeWidth={1.5}
        />
      </div>
    </Card>
  );
}
