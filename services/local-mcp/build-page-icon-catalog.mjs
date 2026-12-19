import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../../apps/web/public/af_icons/icons.json', import.meta.url);
const destination = new URL('./page-icons.json', import.meta.url);
const groups = JSON.parse(readFileSync(source, 'utf8'));
const rows = Object.entries(groups).flatMap(([group, icons]) => icons.map(({ id, name, keywords }) => {
  if (id !== group + '/' + name || !/^[a-z0-9_]+\/[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid icon: ' + id);
  return [id, keywords];
}));
if (new Set(rows.map(([id]) => id)).size !== rows.length) throw new Error('Duplicate icon ID');
const output = JSON.stringify(rows) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(destination, 'utf8') !== output) throw new Error('Page icon catalog is out of date');
} else {
  writeFileSync(destination, output);
}
