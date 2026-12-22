// Compare served asset bytes with the release files, including gzip responses.
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const [origin, root, ...assets] = process.argv.slice(2);
if (!origin || !root || !assets.length) {
  throw new Error('Usage: node check-static-delivery.mjs <origin> <release-root> <asset-path>...');
}
const base = new URL(origin);
if (!['http:', 'https:'].includes(base.protocol)) throw new Error('Expected HTTP origin');

function receive(url, encoding) {
  return new Promise((resolve, reject) => {
    const get = url.protocol === 'https:' ? httpsGet : httpGet;
    const request = get(url, { headers: { 'accept-encoding': encoding } }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks),
      }));
    });
    request.setTimeout(30000, () => request.destroy(new Error('Asset request timed out')));
    request.on('error', reject);
  });
}

for (const asset of assets) {
  if (!asset.startsWith('/') || asset.includes('..')) throw new Error('Expected an absolute asset path');
  const expected = await readFile(path.join(root, asset.slice(1)));
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const encoding of ['identity', 'gzip']) {
      const { status, headers, body } = await receive(new URL(asset, base), encoding);
      assert.equal(status, 200, asset);
      if (headers['content-length'] !== undefined) {
        assert.equal(body.length, Number(headers['content-length']), asset + ' content length');
      }
      const contentEncoding = headers['content-encoding'] ?? 'identity';
      assert.ok(['identity', 'gzip'].includes(contentEncoding), asset + ' encoding');
      const decoded = contentEncoding === 'gzip' ? gunzipSync(body) : body;
      assert.ok(decoded.equals(expected), asset + ' differs from release');
    }
  }
  console.log('Verified', asset);
}
