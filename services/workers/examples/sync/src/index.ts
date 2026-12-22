import type { Cells } from '@hambaft/workers';

export default async function run({ input, state }: { input: unknown; state: unknown }) {
  // Replace this sample input with a read-only request to your upstream API.
  const pages = (input as { pages?: { key: string; properties: Cells }[][] } | null)?.pages ?? [];
  const index = typeof state === 'number' ? state : 0;
  const hasMore = index + 1 < pages.length;
  return {
    changes: (pages[index] ?? []).map(row => ({ type:'upsert' as const, ...row })),
    hasMore,
    ...(hasMore ? { nextState:index + 1 } : {}),
  };
}
