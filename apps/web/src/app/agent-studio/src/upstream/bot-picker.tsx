// Adapted from OpenMausBot src/components/BotPickerList.tsx (Apache-2.0).
// Copyright 2026 Supamaus Software Private Limited and OpenMausBot contributors.
// See licenses/openmausbot/LICENSE and NOTICE.
import { Avatar } from '@astryxdesign/core/Avatar';
import { Check } from 'lucide-react';
type Bot = { id: string; name: string };
export function BotPickerList({
  bots: offered,
  picked,
  onToggle,
  emptyHint,
}: {
  bots: Bot[];
  picked: Set<string>;
  onToggle: (id: string) => void;
  emptyHint: string;
}) {

  const bots = offered;
  return (
    <div className="bot-picker">
      {bots.length === 0 && <div className="empty">{emptyHint}</div>}
      {bots.map((b) => (
        <button
          key={b.id}
          onClick={() => onToggle(b.id)}
          role="checkbox"
          aria-label={b.name}
          aria-checked={picked.has(b.id)}
          className="bot-picker-row"
        >
          <Avatar name={b.name} size="sm" />
          <span className="agent-name">{b.name}</span>
          <span className="bot-picker-check" aria-hidden="true">
            {picked.has(b.id) && <Check size={16} strokeWidth={3} />}
          </span>
        </button>
      ))}
    </div>
  );
}
