/** @jest-environment node */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { getViteCacheDir } from '../../vite.cache';

const execFileAsync = promisify(execFile);

describe('Vite React dependency graph', () => {
  it('isolates worktrees while resolving aliases of the same root consistently', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'appflowy-vite-cache-'));
    const first = path.join(root, 'first');
    const second = path.join(root, 'second');
    const alias = path.join(root, 'alias');

    try {
      mkdirSync(first);
      mkdirSync(second);
      symlinkSync(first, alias, 'dir');
      expect(getViteCacheDir(first)).not.toBe(getViteCacheDir(second));
      expect(getViteCacheDir(alias)).toBe(getViteCacheDir(realpathSync(first)));
    } finally {
      rmSync(root, { recursive: true });
    }
  });

  it('applies React deduplication and lazy chart pre-bundling to the resolved Vite configuration', async () => {
    const script = `
      import { loadConfigFromFile } from 'vite';
      import path from 'node:path';
      const loaded = await loadConfigFromFile(
        { command: 'serve', mode: 'test' },
        path.resolve('vite.config.ts')
      );
      console.log(JSON.stringify({
        dedupe: loaded?.config.resolve?.dedupe,
        include: loaded?.config.optimizeDeps?.include,
        cacheDir: loaded?.config.cacheDir,
      }));
    `;
    const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '--eval', script], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'development', COVERAGE: 'false' },
    });
    const resolvedConfig = JSON.parse(stdout) as { dedupe?: string[]; include?: string[]; cacheDir?: string };

    expect(resolvedConfig.dedupe).toEqual(expect.arrayContaining(['react', 'react-dom']));
    expect(resolvedConfig.include).toEqual(expect.arrayContaining([
      'react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client',
      'react-beautiful-dnd', 'recharts', '@mui/material/SwipeableDrawer', '@mui/material/styles',
    ]));
    expect(resolvedConfig.cacheDir).toMatch(/\.vite-appflowy\/[a-f0-9]{16}$/);
  });

  it('resolves the timeline control separately from its similarly named data module', async () => {
    const script = `
      import { createServer } from 'vite';
      import path from 'node:path';
      const server = await createServer({
        mode: 'test', logLevel: 'silent', server: { middlewareMode: true },
      });
      try {
        const from = path.resolve('src/components/database/timeline/TimelineView.tsx');
        const control = await server.pluginContainer.resolveId('./TimelineDisplayLimitControl', from);
        const data = await server.pluginContainer.resolveId('./timelineDisplayLimit', from);
        console.log(JSON.stringify({ control: control?.id, data: data?.id }));
      } finally { await server.close(); }
    `;
    const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '--eval', script], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'development', COVERAGE: 'false' },
    });
    const result = JSON.parse(stdout) as { control: string; data: string };

    expect(result.control).toMatch(/\/TimelineDisplayLimitControl\.tsx$/);
    expect(result.data).toMatch(/\/timelineDisplayLimit\.ts$/);
  });
});
