import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

type Target = { from: string; name: string };

/** Avoid parsing entire component and icon barrels in production builds. */
export function optimizedVendorImports(webRoot: string): Plugin {
  const libraries = new Map<string, Map<string, Target>>();
  const sourceRoot = path.resolve(webRoot, 'src') + path.sep;
  let enabled = false;

  function readPackage(file: string) {
    return readFileSync(path.join(webRoot, 'node_modules', file), 'utf8');
  }

  return {
    name: 'optimized-vendor-imports',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      // Keep the original imports when generating source maps.
      if (config.build.sourcemap) return;
      enabled = true;
      // Unrecognized package layouts can still use their original barrels.
      try {
        const icons = new Map<string, Target>();
        const barrel = readPackage('lucide-react/dist/esm/lucide-react.js');
        for (const match of barrel.matchAll(/export\s*\{([^}]+)\}\s*from\s*['"]\.\/icons\/([^'"]+\.js)['"]/g)) {
          for (const specifier of match[1].split(',')) {
            const name = specifier.trim().match(/^default as (\w+)$/)?.[1];
            if (name) icons.set(name, { from: `lucide-react/dist/esm/icons/${match[2]}`, name: 'default' });
          }
        }
        libraries.set('lucide-react', icons);
      } catch {
        // Leave Lucide imports unchanged.
      }
      try {
        const components = new Map<string, Target>();
        const barrel = readPackage('@mui/material/index.js');
        for (const match of barrel.matchAll(
          /export\s*\{\s*default as (\w+)\s*\}\s*from\s*["']\.\/(\w+)\/index\.js["']/g
        )) {
          components.set(match[1], { from: `@mui/material/${match[2]}`, name: 'default' });
        }
        const styles = readPackage('@mui/material/styles/index.js');
        for (const match of styles.matchAll(/export\s*\{([^}]+)\}/g)) {
          for (const specifier of match[1].split(',')) {
            const name = specifier
              .trim()
              .split(/\s+as\s+/)
              .pop();
            if (name && !components.has(name)) components.set(name, { from: '@mui/material/styles', name });
          }
        }
        for (const match of styles.matchAll(/export\s+(?:function|const|class)\s+(\w+)/g)) {
          if (!components.has(match[1])) components.set(match[1], { from: '@mui/material/styles', name: match[1] });
        }
        libraries.set('@mui/material', components);
      } catch {
        // Leave Material imports unchanged.
      }
    },
    transform(code, id) {
      if (
        !enabled ||
        !id.startsWith(sourceRoot) ||
        (!code.includes('lucide-react') && !code.includes('@mui/material'))
      ) {
        return null;
      }
      const edits: { start: number; end: number; text: string }[] = [];
      for (const statement of this.parse(code).body) {
        if (statement.type !== 'ImportDeclaration' || typeof statement.source.value !== 'string') continue;
        const library = libraries.get(statement.source.value);
        if (!library || !statement.specifiers.length) continue;
        const imports = new Map<string, string[]>();
        for (const specifier of statement.specifiers) {
          if (specifier.type !== 'ImportSpecifier' || specifier.imported.type !== 'Identifier') return null;
          const target = library.get(specifier.imported.name);
          if (!target) return null;
          const names = imports.get(target.from) ?? [];
          names.push(`${target.name} as ${specifier.local.name}`);
          imports.set(target.from, names);
        }
        const text = [...imports]
          .map(([from, names]) => `import { ${names.join(', ')} } from ${JSON.stringify(from)};`)
          .join('\n');
        // Rollup's parser supplies offsets on every node.
        const { start, end } = statement as typeof statement & { start: number; end: number };
        edits.push({ start, end, text });
      }
      if (!edits.length) return null;
      for (const edit of edits.reverse()) code = code.slice(0, edit.start) + edit.text + code.slice(edit.end);
      return { code, map: null };
    },
  };
}
