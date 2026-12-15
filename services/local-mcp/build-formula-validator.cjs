// Run from the repository with npm run build:formula --prefix services/local-mcp.
// The checked-in bundle lets the service image build without the web toolchain.
const path = require('node:path');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '../..');
esbuild.build({
  absWorkingDir: root,
  entryPoints: ['services/local-mcp/formula-validator.ts'],
  outfile: 'services/local-mcp/formula-validator.js',
  tsconfig: 'apps/web/tsconfig.json',
  bundle: true, platform: 'node', format: 'esm', minify: true,
  legalComments: 'eof',
}).catch(() => { process.exitCode = 1; });
