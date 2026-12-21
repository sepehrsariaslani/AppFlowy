const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createRequire } = require('node:module');

test('cached PostCSS matches a fresh compilation and invalidates real utility changes', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'appflowy-postcss-'));
  const previous = process.env._APPFLOWY_TAILWIND_CANDIDATES;
  const previousDirectory = process.cwd();
  const project = path.resolve(__dirname, '..');
  const projectRequire = createRequire(path.join(project, 'package.json'));
  const postcss = projectRequire('postcss');
  const tailwind = projectRequire('tailwindcss');
  const autoprefixer = projectRequire('autoprefixer');
  try {
    for (const dir of ['postcss', 'node_modules', 'src/styles', 'tools/web-compiler']) {
      fs.mkdirSync(path.join(directory, dir), { recursive: true });
    }
    for (const name of ['tailwindcss', 'postcss', 'autoprefixer']) {
      fs.symlinkSync(
        path.dirname(projectRequire.resolve(name + '/package.json')),
        path.join(directory, 'node_modules', name),
        process.platform === 'win32' ? 'junction' : 'dir'
      );
    }
    for (const file of [
      'postcss.config.cjs',
      'postcss/cache-postcss.cjs',
      'postcss/unwrap-sibling-is.cjs',
      'postcss/scope-scrollbar-hover.cjs',
      'package.json',
      'tools/web-compiler/pnpm-lock.yaml',
    ])
      fs.copyFileSync(path.join(project, file), path.join(directory, file));

    const candidateFile = path.join(directory, 'content.appflowy-candidates');
    process.env._APPFLOWY_TAILWIND_CANDIDATES = JSON.stringify({ file: candidateFile, configDigest: 'a'.repeat(64) });
    process.chdir(directory);
    fs.writeFileSync(
      path.join(directory, 'tailwind.config.cjs'),
      `
      const { file } = JSON.parse(process.env._APPFLOWY_TAILWIND_CANDIDATES);
      module.exports = {
        content: { files: [file], extract: { 'appflowy-candidates': line => [line] } },
        important: '#body', darkMode: 'class'
      };
    `
    );
    // Load the real configuration so its local dependencies are fingerprinted.
    require(path.join(directory, 'postcss.config.cjs'));
    const cachedStyles = require(path.join(directory, 'postcss/cache-postcss.cjs'));
    const unwrap = require(path.join(directory, 'postcss/unwrap-sibling-is.cjs'));
    const scope = require(path.join(directory, 'postcss/scope-scrollbar-hover.cjs'));
    const config = require(path.join(directory, 'tailwind.config.cjs'));
    const shared = projectRequire('tailwindcss/lib/lib/sharedState');
    const from = path.join(directory, 'src/styles/global.css');
    const cache = path.join(directory, 'node_modules/.cache/appflowy-postcss-v1/global.bin');
    const css =
      '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' +
      '#body :is(.x + .y) { user-select: none }\n' +
      '.pane:hover *::-webkit-scrollbar-thumb { color: red }\n';
    function resetContexts() {
      for (const name of ['contextMap', 'configContextMap', 'contextSourcesMap', 'sourceHashMap']) shared[name].clear();
    }
    async function compare(candidates, input = css, file = candidateFile, digest = 'a'.repeat(64)) {
      fs.writeFileSync(file, candidates.join('\n'));
      process.env._APPFLOWY_TAILWIND_CANDIDATES = JSON.stringify({ file, configDigest: digest });
      const currentConfig = { ...config, content: { ...config.content, files: [file] } };
      const plugins = () => [tailwind(currentConfig), unwrap(), scope(), autoprefixer()];
      resetContexts();
      const actual = await postcss(cachedStyles(plugins())).process(input, { from, map: false });
      resetContexts();
      const expected = await postcss(plugins()).process(input, { from, map: false });
      if (actual.css !== expected.css) {
        let index = 0;
        while (index < actual.css.length && actual.css[index] === expected.css[index]) index++;
        assert.fail('PostCSS output differs at ' + index);
      }
      assert.ok(actual.messages.some((message) => message.type === 'dependency' && message.file === file));
      return fs.readFileSync(cache);
    }
    const original = ['flex', 'text-red-500', 'hover:bg-blue-500', '495'];
    const first = await compare(original);
    const secondFile = path.join(directory, 'other.appflowy-candidates');
    const reused = await compare(['flex', 'text-red-500', 'hover:bg-blue-500', '496'], css, secondFile);
    assert.deepEqual(reused, first, 'non-utility changes should reuse the compiled CSS');
    const added = await compare([...original, 'gap-[37px]']);
    assert.notDeepEqual(added, first, 'a new utility must recompile');
    const removed = await compare(['flex', 'hover:bg-blue-500']);
    assert.notDeepEqual(removed, added, 'a removed utility must recompile');
    const changedCss = await compare(original, css + '.example { color: red }');
    assert.notDeepEqual(changedCss, removed, 'changed CSS must recompile');
    const changedConfig = await compare(original, css + '.example { color: red }', candidateFile, 'b'.repeat(64));
    assert.notDeepEqual(changedConfig, changedCss, 'changed Tailwind configuration must recompile');
    fs.appendFileSync(path.join(directory, 'postcss/scope-scrollbar-hover.cjs'), '\n// Changed configuration.\n');
    const changedPlugin = await compare(original, css + '.example { color: red }', candidateFile, 'b'.repeat(64));
    assert.notDeepEqual(changedPlugin, changedConfig, 'changed PostCSS plugins must recompile');
    fs.writeFileSync(cache, 'corrupted');
    await compare(original);
  } finally {
    process.chdir(previousDirectory);
    if (previous === undefined) delete process.env._APPFLOWY_TAILWIND_CANDIDATES;
    else process.env._APPFLOWY_TAILWIND_CANDIDATES = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
