// eslint-disable-next-line @typescript-eslint/no-var-requires
const { defineConfig } = require('cypress');

module.exports = defineConfig({
  e2e: {
    baseUrl: 'http://localhost:3000',
  },
  // Exercise the real docs-host rewrite on the local server, not the live site.
  hosts: { 'docs.hambaft.ir': '127.0.0.1' },
  viewportWidth: 1400,
  viewportHeight: 800,
  component: {
    devServer: {
      framework: 'next',
      bundler: 'webpack',
    },
  },
});
