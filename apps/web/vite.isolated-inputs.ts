import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Record dependencies outside an isolated application's own source directory. */
export function isolatedBuildInputs() {
  return {
    name: 'isolated-build-inputs',
    apply: 'build' as const,
    async writeBundle(this: { getModuleIds(): IterableIterator<string> }) {
      const destination = process.env.APPFLOWY_ISOLATED_INPUTS_FILE;
      if (!destination) return;
      try {
        const files = new Set<string>();
        for (const id of this.getModuleIds()) {
          const file = id.split(/[?#]/, 1)[0];
          if (path.isAbsolute(file) && !file.split(/[\\/]/).includes('node_modules')) files.add(path.normalize(file));
        }
        // Stylesheets can reference files outside the module graph. Disable
        // caching for styles that may have such dependencies.
        for (const file of files) {
          if (/\.(scss|sass|less)$/i.test(file)) return;
          if (!/\.css$/i.test(file)) continue;
          const css = await readFile(file, 'utf8');
          if (/@(?:import|tailwind|use|forward)\b/i.test(css)) return;
          for (const match of css.matchAll(/url\(\s*['"]?([^'"\)]+)['"]?\s*\)/gi)) {
            if (!/^(?:\/|#|data:|https?:)/i.test(match[1].trim())) return;
          }
        }
        await writeFile(destination, JSON.stringify([...files].sort()));
      } catch (error) {
        console.warn('Could not record isolated build inputs:', error);
      }
    },
  };
}
