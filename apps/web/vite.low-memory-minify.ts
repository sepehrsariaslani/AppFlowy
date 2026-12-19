import { transformWithEsbuild, type Plugin } from 'vite';

/**
 * Minify output chunks one at a time for memory-constrained production builds.
 * Rollup can render many chunks concurrently, so keep the esbuild work queued.
 */
export function lowMemoryMinification(): Plugin {
  let pending: Promise<void> = Promise.resolve();

  return {
    name: 'low-memory-production-minification',
    apply: 'build',
    enforce: 'post',
    renderChunk(code, chunk) {
      const result = pending.then(() =>
        transformWithEsbuild(code, chunk.fileName, {
          format: 'esm',
          target: 'esnext',
          minify: true,
          keepNames: true,
          charset: 'utf8',
          legalComments: 'inline',
          sourcemap: false,
        })
      );
      pending = result.then(() => undefined, () => undefined);
      return result.then(({ code: minified }) => ({ code: minified, map: null }));
    },
  };
}
