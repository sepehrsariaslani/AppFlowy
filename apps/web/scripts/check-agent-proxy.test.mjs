import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('agent requests and responses stream through both web proxy layers', async () => {
  const host = await readFile(new URL('../docker/hambaft-agent-proxy.conf', import.meta.url), 'utf8');
  const web = await readFile(new URL('../docker/nginx.conf', import.meta.url), 'utf8');
  assert.match(host, /location \^~ \/agent-api\//);
  for (const config of [host, web]) {
    assert.match(config, /proxy_http_version 1\.1;/);
    assert.match(config, /proxy_request_buffering off;/);
    assert.match(config, /proxy_buffering off;/);
  }
});
