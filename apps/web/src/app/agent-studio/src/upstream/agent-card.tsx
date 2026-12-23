// Adapted from OpenBot app/src/components/agents/agent-card.tsx (MIT).
// Copyright (c) 2026 CopilotKit. See licenses/openbot/LICENSE.
import { Avatar } from '@astryxdesign/core/Avatar';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { ArrowRight as IconArrowRight } from 'lucide-react';
type AgentProfile = { id: string; name: string; description: string; model?: string };
export function AgentCard({ agent, appearance = 'compact', onSelect, details }: {
  agent: AgentProfile; onSelect: () => void; details: string; appearance?: 'compact' | 'row';
}) {
  return <Card className={'agent-card' + (appearance === 'row' ? ' agent-card-row' : '')}>
    <div className="agent-card-identity">
      <Avatar name={agent.name} size="lg" />
      <div className="agent-card-text">
        <span className="agent-name" dir="auto" title={agent.name}>{agent.name}</span>
        {appearance === 'row' && <span className="agent-description" dir="auto">{agent.description}</span>}
      </div>
    </div>
    {appearance === 'compact' && <span className="agent-description" dir="auto">{agent.description}</span>}
    <div className="agent-card-footer">
      {agent.model && <span className="agent-model" dir="auto">{agent.model}</span>}
      <Button label={details} variant="ghost" size="sm" aria-label={details + ': ' + agent.name}
        className="agent-details" onClick={onSelect} />
      <IconArrowRight aria-hidden="true" size={16} className="directional-icon" />
    </div>
  </Card>;
}
