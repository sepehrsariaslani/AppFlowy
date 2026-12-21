const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { deserialize, serialize } = require('node:v8');

const hash = (value) => createHash('sha256').update(value).digest();

// Tailwind's private APIs are used only with the pinned version and the
// production candidate file. All other builds use the original plugin.
module.exports = function cachedStyles(plugins) {
  let options;
  try {
    options = JSON.parse(process.env._APPFLOWY_TAILWIND_CANDIDATES || 'null');
    if (
      !options ||
      typeof options.file !== 'string' ||
      !/^[a-f0-9]{64}$/.test(options.configDigest) ||
      require('tailwindcss/package.json').version !== '3.4.17' ||
      require('tailwindcss/lib/lib/sharedState').env.DEBUG ||
      !Array.isArray(plugins)
    )
      return plugins;
  } catch {
    return plugins;
  }

  const rootDirectory = path.resolve(__dirname, '..');
  const globalFile = path.join(rootDirectory, 'src/styles/global.css');
  const cacheFile = path.join(rootDirectory, 'node_modules/.cache/appflowy-postcss-v1/global.bin');
  let fingerprint;
  try {
    const environment = Object.entries(process.env)
      .filter(
        ([name]) =>
          !['_APPFLOWY_TAILWIND_CANDIDATES', 'PWD', 'OLDPWD', 'SHLVL', '_', 'WEB_BUILD_SNAPSHOT_FILE'].includes(name)
      )
      .sort(([a], [b]) => a.localeCompare(b, 'en'));
    const files = new Set([
      __filename,
      path.join(rootDirectory, 'postcss.config.cjs'),
      path.join(rootDirectory, 'postcss/unwrap-sibling-is.cjs'),
      path.join(rootDirectory, 'postcss/scope-scrollbar-hover.cjs'),
      path.join(rootDirectory, 'package.json'),
      path.join(rootDirectory, 'tools/web-compiler/pnpm-lock.yaml'),
    ]);
    const visited = new Set();
    function collectModules(module) {
      if (!module || visited.has(module)) return;
      visited.add(module);
      for (const child of module?.children || []) {
        const file = child.filename;
        if (!file?.startsWith(rootDirectory + path.sep) || file.includes(path.sep + 'node_modules' + path.sep)) continue;
        files.add(file);
        collectModules(child);
      }
    }
    collectModules(require.cache[require.resolve('../postcss.config.cjs')]);
    const browserslist = require('node:module').createRequire(require.resolve('autoprefixer/package.json'))(
      'browserslist'
    );
    fingerprint = hash(
      JSON.stringify([
        process.version,
        process.platform,
        process.arch,
        rootDirectory,
        process.cwd(),
        options.configDigest,
        [...files].sort().map((file) => [file, hash(fs.readFileSync(file)).toString('hex')]),
        browserslist(undefined, { path: globalFile }),
        environment,
      ])
    );
  } catch {
    // Missing configuration or an unsupported environment uses the normal plugins.
    return plugins;
  }

  function candidates() {
    // Match Tailwind 3.4's getClassCandidates for the prepared extractor.
    return new Set(
      fs
        .readFileSync(options.file, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '!*')
    );
  }

  function hasNewOrRemovedUtility(previous, current, root) {
    const changed = [];
    for (const candidate of previous) if (!current.has(candidate)) changed.push(candidate);
    for (const candidate of current) if (!previous.has(candidate)) changed.push(candidate);
    if (!changed.length) return false;
    // Large changes cost more to inspect and are best handled by Tailwind.
    if (changed.length > 200) return true;

    const config = require('tailwindcss/resolveConfig')(require('../tailwind.config.cjs'));
    const { validateConfig } = require('tailwindcss/lib/util/validateConfig');
    const { createContext } = require('tailwindcss/lib/lib/setupContextUtils');
    const normalize = require('tailwindcss/lib/lib/normalizeTailwindDirectives').default;
    const partition = require('tailwindcss/lib/lib/partitionApplyAtRules').default;
    const { resolveMatches } = require('tailwindcss/lib/lib/generateRules');
    const copy = root.clone();
    normalize(copy);
    partition()(copy, { messages: [], opts: { from: globalFile } });
    const context = createContext(validateConfig(config), [], copy);
    try {
      return changed.some((candidate) => !resolveMatches(candidate, context).next().done);
    } finally {
      for (const dispose of context.disposables) dispose();
    }
  }

  function readCache() {
    const data = fs.readFileSync(cacheFile);
    const payload = data.subarray(32);
    if (!data.subarray(0, 32).equals(hash(payload))) throw new Error('Invalid PostCSS cache');
    return deserialize(payload);
  }

  function writeCache(entry) {
    const payload = serialize(entry);
    const temporary = cacheFile + '.' + randomUUID();
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(temporary, Buffer.concat([hash(payload), payload]), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, cacheFile);
    } finally {
      try {
        fs.unlinkSync(temporary);
      } catch {
        /* Already renamed or unavailable. */
      }
    }
  }

  async function runPlugins(root, result, postcss) {
    const pending = postcss(plugins).process(root, { ...result.opts, map: false });
    const start = result.messages.length;
    pending.result.messages.push(...result.messages);
    const compiled = await pending;
    result.messages.push(...compiled.messages.slice(start));
  }

  return [
    {
      postcssPlugin: 'appflowy-cached-styles',
      async Once(root, { result, postcss }) {
        // Only cache the application stylesheet. Other stylesheets and @config
        // overrides run the original plugins.
        let hasConfig = false;
        root.walkAtRules('config', () => {
          hasConfig = true;
        });
        if (root.type !== 'root' || result.opts.from !== globalFile || hasConfig) {
          await runPlugins(root, result, postcss);
          return;
        }

        let current;
        let key;
        try {
          current = candidates();
          key = hash(Buffer.concat([fingerprint, hash(JSON.stringify(root.toJSON()))])).toString('hex');
          const cached = readCache();
          if (
            cached.key === key &&
            Array.isArray(cached.candidates) &&
            !hasNewOrRemovedUtility(new Set(cached.candidates), current, root) &&
            Array.isArray(cached.messages)
          ) {
            // PostCSS's constructor normalizes sibling whitespace while loading
            // JSON. Restore the original raws after hydration for byte parity.
            const restored = postcss.fromJSON(structuredClone(cached.root));
            function restoreRaws(node, json) {
              node.raws = json.raws;
              if (node.nodes) node.nodes.forEach((child, index) => restoreRaws(child, json.nodes[index]));
            }
            restoreRaws(restored, cached.root);
            const messages = cached.messages.map((message) => ({
              ...message,
              file: message.file === cached.candidateFile ? options.file : message.file,
            }));
            root.removeAll();
            root.nodes = restored.nodes;
            for (const node of root.nodes) node.parent = root;
            root.raws = restored.raws;
            root.source = restored.source;
            if (restored.rawCache) root.rawCache = restored.rawCache;
            else delete root.rawCache;
            result.messages.push(...messages);
            console.log('PostCSS cache hit.');
            return;
          }
        } catch {
          // Missing, invalid, or unsupported cache entries use normal Tailwind.
        }

        const messageStart = result.messages.length;
        await runPlugins(root, result, postcss);
        if (!current || !key) return;
        const messages = result.messages.slice(messageStart);
        if (!messages.every((message) => message.type === 'dependency' && typeof message.file === 'string')) return;
        try {
          writeCache({
            key,
            candidateFile: options.file,
            candidates: [...current],
            messages,
            root: root.toJSON(),
          });
        } catch {
          // Cache storage is optional and must not hide a successful build.
        }
      },
    },
  ];
};
