type Listener = () => void;

export function createRowSelection() {
  let selected = new Set<string>();
  const listeners = new Set<Listener>();
  const publish = () => listeners.forEach((listener) => listener());

  return {
    has: (id: string) => selected.has(id),
    count: () => selected.size,
    ids: () => Array.from(selected),
    select: (ids: string[]) => {
      const next = new Set([...selected, ...ids]);

      if (next.size === selected.size) return;
      selected = next;
      publish();
    },
    remove: (ids: string[]) => {
      const next = new Set(selected);

      ids.forEach((id) => next.delete(id));
      if (next.size === selected.size) return;
      selected = next;
      publish();
    },
    toggle: (id: string) => {
      selected = new Set(selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      publish();
    },
    clear: () => {
      if (!selected.size) return;
      selected = new Set();
      publish();
    },
    retain: (ids: Set<string>) => {
      const next = new Set([...selected].filter((id) => ids.has(id)));

      if (next.size === selected.size) return;
      selected = next;
      publish();
    },
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
