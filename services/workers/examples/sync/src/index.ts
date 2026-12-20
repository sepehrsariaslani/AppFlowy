import { sync, type Cells } from '@hambaft/workers';

export default async function run({ input }: { input: unknown }) {
  // Supply an array of { key, cells } using the destination field IDs.
  const records = input as { key: string; cells: Cells }[];
  return sync.reconcile('target', records, 'incremental');
}
