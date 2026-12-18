import { createRequire } from 'node:module';
import path from 'node:path';

import { test as base } from '@playwright/test';

// Keep this test server independent of the application's other dev services.
export const test = base.extend<object, { interactiveURL: string }>({
  interactiveURL: [async ({ browserName }, use, workerInfo) => {
    const [{ createServer }, { default: react }, { default: svgr }] = await Promise.all([
      import('vite'), import('@vitejs/plugin-react'), import('vite-plugin-svgr'),
    ]);
    const root = path.resolve(import.meta.dirname, '../..');
    const postcss = createRequire(import.meta.url)('../../postcss.config.cjs');
    const server = await createServer({
      configFile: false, root, cacheDir: path.join(root, 'node_modules/.vite-interactive-tests', browserName + '-' + workerInfo.workerIndex),
      plugins: [react(), svgr()], logLevel: 'error', css: { postcss },
      define: { __APPFLOWY_WEB_VERSION__: '"test"' },
      resolve: { dedupe: ['react', 'react-dom'], alias: [
        { find: '@protobufjs/inquire', replacement: path.join(root, 'src/shims/protobufjs-inquire.cjs') },
        { find: /^@\//, replacement: path.join(root, 'src/') },
        { find: /^src\//, replacement: path.join(root, 'src/') },
        { find: /^\$icons\//, replacement: path.resolve(root, '../resources/flowy-flowy_icons/') },
      ] },
      optimizeDeps: { entries: ['playwright/support/interactive-blocks.fixture.tsx'] },
      server: { host: '127.0.0.1', port: 0, strictPort: false },
    });
    try { await server.listen(); await use(server.resolvedUrls!.local[0]); }
    finally { await server.close(); }
  }, { scope: 'worker', timeout: 240_000 }],
});

export function fixtureHTML() {
  return `<!doctype html><html lang="fa" dir="rtl"><head><title>آزمون بلوک‌ها</title></head>
  <body id="body"><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => (type) => type; window.__vite_plugin_react_preamble_installed__ = true;
    await import('/playwright/support/interactive-blocks.fixture.tsx');
  </script></body></html>`;
}
