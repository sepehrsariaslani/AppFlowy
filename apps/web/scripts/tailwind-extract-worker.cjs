const { readFileSync, statSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');

const requireFromRoot = createRequire(path.join(workerData.root, 'package.json'));
const { defaultExtractor } = requireFromRoot('tailwindcss/lib/lib/defaultExtractor');
const extract = defaultExtractor({ tailwindConfig: workerData.config });
const metadata = (stat) => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');

const results = [];
for (const input of workerData.files) {
  const contents = readFileSync(input.file, 'utf8');
  if (metadata(statSync(input.file, { bigint: true })) !== input.metadata) {
    throw new Error('Tailwind input changed during extraction');
  }
  const candidates = new Set();
  for (const line of contents.split('\n')) {
    // Match Tailwind 3.4's built-in extraction, including its exclusion.
    for (const candidate of extract(line.trim())) if (candidate !== '!*') candidates.add(candidate);
  }
  results.push([input.relative, { metadata: input.metadata, candidates: [...candidates] }]);
}
parentPort.postMessage(results);
