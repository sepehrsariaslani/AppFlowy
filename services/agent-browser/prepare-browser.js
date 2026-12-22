import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createBrotliDecompress } from 'node:zlib';

// Expand at image build time so disposable browser sessions start quickly.
await pipeline(createReadStream(new URL('./node_modules/@sparticuz/chromium/bin/chromium.br',import.meta.url)),
  createBrotliDecompress(),createWriteStream(new URL('./chromium',import.meta.url),{mode:0o555}));
