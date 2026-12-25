import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('./skills/', import.meta.url);
const output = new URL('../../plugins/hambaft/skills/', import.meta.url);
const pluginRoot = new URL('../../plugins/hambaft/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
const plugin = JSON.parse(readFileSync(new URL('.codex-plugin/plugin.json', pluginRoot), 'utf8'));
const packageInfo = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const connection = JSON.parse(readFileSync(new URL('.mcp.json', pluginRoot), 'utf8'));
if (plugin.version !== packageInfo.version || plugin.skills !== './skills/' || plugin.mcpServers !== './.mcp.json' ||
    connection.mcpServers?.hambaft?.url !== 'https://app.hambaft.ir/mcp/manage') {
  throw new Error('Plugin metadata does not match the MCP package');
}
const included = ['subtable-designer', 'project-management', 'workspace-icons', 'visual-designer', 'mcp-error-recovery', 'workspace-brain', 'custom-component-designer'];
for (const id of included) {
  const skill = manifest.find((entry) => entry.id === id);
  if (!skill) throw new Error('Missing skill: ' + id);
  const name = 'hambaft-' + id;
  const body = readFileSync(new URL(id + '/SKILL.md', root), 'utf8');
  const content = '---\nname: ' + name + '\ndescription: ' + JSON.stringify(skill.description) + '\n---\n\n' + body;
  const directory = new URL(name + '/', output), file = new URL('SKILL.md', directory);
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== content) throw new Error('Plugin skill is out of date: ' + id);
  } else {
    mkdirSync(directory, { recursive: true });
    writeFileSync(file, content);
  }
}
