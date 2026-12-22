import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

const nginxAvailable = spawnSync('nginx', ['-v']).status === 0;

test('public proxy streams studio assets and fonts', { skip: !nginxAvailable }, async () => {
  const payload = Buffer.alloc(1200000, 'worker asset ');
  const upstream = http.createServer((request, response) => {
    const compressed = request.headers['accept-encoding'] === 'gzip';
    const body = compressed ? gzipSync(payload) : payload;

    response.writeHead(200, {
      'content-length': body.length,
      'x-test-path': request.url,
      ...(compressed ? { 'content-encoding': 'gzip' } : {}),
    });
    response.end(body);
  });

  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const reserve = http.createServer();

  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;

  await new Promise(resolve => reserve.close(resolve));
  const directory = await mkdtemp(path.join(os.tmpdir(), 'hambaft-static-proxy-'));
  let nginx;
  let output = '';

  try {
    const snippet = (await readFile(new URL('../docker/hambaft-static-proxy.conf', import.meta.url), 'utf8'))
      .replace('https://127.0.0.1:8450', 'http://127.0.0.1:' + upstream.address().port);

    await writeFile(path.join(directory, 'nginx.conf'), `
      pid ${directory}/nginx.pid;
      error_log stderr;
      events {}
      http {
        access_log off;
        server {
          listen 127.0.0.1:${port};
          ${snippet}
          location / { return 404; }
        }
      }
    `);
    nginx = spawn('nginx', ['-p', directory + '/', '-c', path.join(directory, 'nginx.conf'), '-g', 'daemon off;']);
    nginx.stderr.on('data', chunk => { output += chunk; });
    const origin = 'http://127.0.0.1:' + port;

    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (nginx.exitCode !== null) throw new Error(output);
      try { await fetch(origin); ready = true; break; } catch { await delay(50); }
    }
    assert.ok(ready, output);
    for (const asset of ['/worker-studio/assets/index-test.js', '/worker-studio/assets/index-test.css',
      '/fonts/peyda/Peyda-Regular.ttf', '/static/test.js']) {
      for (const encoding of ['identity', 'gzip']) {
        const response = await fetch(origin + asset, { headers: { 'accept-encoding': encoding } });

        assert.equal(response.status, 200, asset);
        assert.equal(response.headers.get('x-test-path'), asset);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), payload, asset + ' ' + encoding);
      }
    }
    assert.equal((await fetch(origin + '/worker-studio/index.html')).status, 404);
    assert.equal((await fetch(origin + '/agent-api/example')).status, 404);
  } finally {
    if (nginx && nginx.exitCode === null) {
      nginx.kill('SIGTERM');
      await once(nginx, 'exit');
    }
    await new Promise(resolve => upstream.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
