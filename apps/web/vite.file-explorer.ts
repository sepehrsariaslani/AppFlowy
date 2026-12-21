import react from '@vitejs/plugin-react';
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';

import { fileExplorerDependencies } from './src/app/file-explorer/vite.shared';

// Serve the React 19 app through the web preview with its own module resolution.
export function fileExplorerDevPlugin(webRoot: string) {
  let explorer: ViteDevServer | undefined;
  let closing: Promise<void> | undefined;
  function closeExplorer() {
    if (explorer) return (closing ??= explorer.close());
  }
  return {
    name: 'file-explorer-dev',
    apply: 'serve' as const,
    async configureServer(server: ViteDevServer) {
      const root = path.resolve(webRoot, 'src/app/file-explorer');
      explorer = await createServer({
        root,
        configFile: false,
        base: '/astryx-file-explorer/',
        publicDir: false,
        plugins: [react()],
        optimizeDeps: { include: fileExplorerDependencies },
        cacheDir: path.join(root, 'node_modules/.vite-file-explorer'),
        server: {
          middlewareMode: true,
          hmr: server.httpServer ? { server: server.httpServer, path: '/file-explorer-hmr' } : false,
        },
      });
      closing = undefined;
      const currentExplorer = explorer;
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/astryx-file-explorer/')) return currentExplorer.middlewares(req, res, next);
        next();
      });
      server.httpServer?.once('close', () => { void closeExplorer(); });
    },
    async closeBundle() {
      // Middleware-mode servers have no HTTP server to emit a close event.
      await closeExplorer();
    },
  };
}
