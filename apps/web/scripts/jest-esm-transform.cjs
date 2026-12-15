const { createRequire } = require('node:module');
const esbuild = createRequire(require.resolve('vite'))('esbuild');

module.exports = {
  process(source, filename) {
    if (!/^\s*(?:import|export)\s/m.test(source)) return { code: source };
    const result = esbuild.transformSync(source, { format:'cjs', platform:'node', target:'node20', sourcefile:filename });
    return { code: result.code };
  },
};
