import { validatePackage } from '../workers/sdk/contract.js';
import { Problem } from './security.js';
import { readFile } from 'node:fs/promises';

export const workerInstructions = `Return only a JSON object containing manifest and files. Create a browser component for Hambaft.
The manifest has name, kind (customBlock, customView, or customPage), entry, databases (alias to read or write),
and optionally placements (block, view, page, row), rowAccess (read or write for row), pages (alias to read or write),
and properties (database alias to semantic keys, each with name and type such as RichText, Number, Checkbox, DateTime).
Files maps relative source paths to TypeScript, TSX, JavaScript or CSS source. The entry exports a default
mount(root, context) function or React component wrapper using createRoot from react-dom/client.
Imports may use react, react-dom/client, @hambaft/workers, @hambaft/workers/react and relative files.
The SDK provides databases.byKey, databases.query/get/create/update/subscribe, pages.get/content/rename/updateBlock, rows.current/update,
navigation.openPage/openDatabase/openRow and getContext/getTheme. React hooks include useDatabase, useCurrentRow,
useWorkerContext and useWorkerTheme. Use only declared data and permissions. Never use network requests,
external scripts, secrets or credentials. Include Persian and English labels based on document.documentElement.lang,
respect direction, theme and accessibility. Do not invent database IDs or field IDs. Do not publish or execute code.`;

export function parseWorkerDraft(output) {
  try {
    const text = output.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
    const pkg = validatePackage(JSON.parse(text));
    if (!['customBlock','customView','customPage'].includes(pkg.manifest.kind)) throw new Error();
    return pkg;
  } catch { throw new Problem(502,'invalid_output'); }
}

const examples = {
  'movie-carousel':['index.tsx','image.ts','style.css'],
  'diary-book':['index.tsx','style.css'],
  'image-map':['index.tsx','image.ts','style.css'],
};
export const workerExamples = () => Object.keys(examples);
export async function workerExample(name) {
  if (!Object.hasOwn(examples,name)) throw new Problem(404,'worker_missing');
  const root = new URL('../workers/examples/' + name + '/',import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  const files = Object.fromEntries(await Promise.all(examples[name].map(async file =>
    [file,await readFile(new URL('src/' + file,root),'utf8')])));
  return validatePackage({manifest,files});
}
