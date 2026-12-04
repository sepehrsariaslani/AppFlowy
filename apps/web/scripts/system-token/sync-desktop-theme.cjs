const fs = require('node:fs');
const path = require('node:path');

const webDirectory = __dirname;
const projectRoot = path.resolve(__dirname, '../../../..');
const desktopTokenDirectory = path.join(
  projectRoot,
  'frontend/appflowy_flutter/packages/appflowy_ui/script'
);
const variablesDirectory = path.join(projectRoot, 'apps/web/src/styles/variables');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readPath(root, pathParts) {
  return pathParts.reduce((value, part) => value?.[part], root);
}

function resolveValue(value, primitive, semantic, references = new Set()) {
  if (typeof value !== 'string' || !value.startsWith('{') || !value.endsWith('}')) return value;

  const reference = value.slice(1, -1);

  if (references.has(reference)) throw new Error(`Circular token reference: ${reference}`);

  const nextReferences = new Set(references).add(reference);
  const tokenPath = reference.split('.');
  const token = readPath(primitive, tokenPath) ?? readPath(semantic, tokenPath);

  if (!token || typeof token !== 'object' || !('$value' in token)) {
    throw new Error(`Token reference not found: ${reference}`);
  }

  return resolveValue(token.$value, primitive, semantic, nextReferences);
}

function collectColorTokens(tokens, primitive) {
  const output = new Map();

  function visit(value, pathParts = []) {
    Object.entries(value).forEach(([key, token]) => {
      const currentPath = [...pathParts, key];

      if (token && typeof token === 'object' && '$value' in token) {
        if (token.$type === 'color') {
          const variableName = `--${currentPath.join('-').toLowerCase().replace(/_/g, '-')}`;

          output.set(variableName, resolveValue(token.$value, primitive, tokens));
        }
        return;
      }

      if (token && typeof token === 'object') visit(token, currentPath);
    });
  }

  visit(tokens);
  return output;
}

function colorToHsl(value) {
  const match = /^#([\da-f]{6})$/i.exec(value);

  if (!match) throw new Error(`Expected a six-digit hex color, received ${value}`);

  const channels = match[1].match(/[\da-f]{2}/gi).map((channel) => Number.parseInt(channel, 16) / 255);
  const max = Math.max(...channels);
  const min = Math.min(...channels);
  const difference = max - min;
  let hue = 0;
  const lightness = (max + min) / 2;
  let saturation = 0;

  if (difference !== 0) {
    saturation = difference / (1 - Math.abs(2 * lightness - 1));

    switch (max) {
      case channels[0]:
        hue = ((channels[1] - channels[2]) / difference) % 6;
        break;
      case channels[1]:
        hue = (channels[2] - channels[0]) / difference + 2;
        break;
      default:
        hue = (channels[0] - channels[1]) / difference + 4;
    }

    hue *= 60;
  }

  return `${Math.round((hue + 360) % 360)} ${Number((saturation * 100).toFixed(2))}% ${Number((lightness * 100).toFixed(2))}%`;
}

function buildLegacyColorAliases(colors, primitive) {
  const aliases = {
    'bg-selection': 'var(--fill-text-select)',
    'bg-body': 'var(--background-primary)',
    'bg-base': 'var(--surface-container-layer-01)',
    'bg-mask': 'var(--surface-overlay)',
    'bg-tips': 'var(--fill-info-light)',
    'bg-brand': 'var(--fill-theme-thick)',
    'bg-header': 'var(--surface-primary)',
    'bg-footer': 'var(--surface-primary)',
    'line-border': 'var(--border-primary)',
    'line-divider': 'var(--border-primary)',
    'line-default': 'var(--fill-primary)',
    'line-on-toolbar': 'var(--icon-secondary)',
    'line-card': 'var(--border-primary)',
    'content-on-fill-hover': 'var(--text-action)',
    'content-on-fill': 'var(--text-on-fill)',
    'content-on-tag': 'var(--text-primary)',
    'function-error': 'var(--text-error)',
    'function-error-hover': 'var(--text-error-hover)',
    'function-warning': 'var(--text-warning)',
    'function-warning-hover': 'var(--text-warning-hover)',
    'function-success': 'var(--text-success)',
    'function-success-hover': 'var(--text-success-hover)',
    'function-info': 'var(--text-info)',
    'icon-disabled': 'var(--icon-tertiary)',
    'icon-on-toolbar': 'var(--text-on-fill)',
    'text-title': 'var(--text-primary)',
    'text-caption': 'var(--text-secondary)',
    'text-placeholder': 'var(--icon-tertiary)',
    'text-disabled': 'var(--text-tertiary)',
    'text-link-default': 'var(--text-action)',
    'text-link-hover': 'var(--text-action-hover)',
    'text-link-pressed': 'var(--text-action-hover)',
    'text-link-disabled': 'var(--text-quaternary)',
    'fill-toolbar': 'var(--surface-inverse)',
    'fill-default': 'var(--fill-theme-thick)',
    'fill-hover': 'var(--fill-theme-thick-hover)',
    'fill-pressed': 'var(--fill-theme-thick-hover)',
    'fill-active': 'var(--fill-theme-select)',
    'fill-list-hover': 'var(--fill-content-hover)',
    'fill-list-active': 'var(--fill-theme-select)',
    'note-header': 'var(--surface-container-layer-01)',
    'scrollbar-thumb': 'var(--icon-tertiary)',
    'scrollbar-track': 'var(--surface-container-layer-01)',
    'writer-placeholder': 'var(--text-secondary)',
    'secondary-background': 'var(--surface-primary-hover)',
    'input-background': 'var(--surface-primary)',
    'ai-primary': 'var(--fill-featured-thick)',
    'billing-primary': 'var(--fill-featured-thick)',
    'billing-primary-hover': 'var(--fill-featured-thick-hover)',
    'tint-purple': 'var(--fill-featured-light)',
    'badge-purple': 'var(--fill-featured-thick)',
    'tint-red': 'var(--fill-error-light)',
    'badge-red': 'var(--fill-error-thick)',
    'tint-green': 'var(--fill-success-light)',
    'badge-green': 'var(--fill-success-thick)',
    'tint-blue': 'var(--fill-info-light)',
    'badge-blue': 'var(--fill-info-thick)',
    'tint-aqua': 'var(--fill-info-light)',
    'badge-aqua': 'var(--fill-info-thick)',
    'tint-orange': 'var(--fill-warning-light)',
    'badge-orange': 'var(--fill-warning-thick)',
    'tint-yellow': 'var(--fill-warning-light)',
    'badge-yellow': 'var(--fill-warning-thick)',
    'tint-pink': 'var(--fill-featured-light)',
    'badge-pink': 'var(--fill-featured-thick)',
    'tint-lime': 'var(--fill-success-light)',
    'badge-lime': 'var(--fill-success-thick)',
  };

  const blueShades = ['50', '100', '200', '300', '400', '600', '700', '800', '900'];

  blueShades.forEach((shade) => {
    const token = primitive.Blue?.[shade];

    if (token?.$value) aliases[`content-blue-${shade}`] = resolveValue(token.$value, primitive, {});
  });

  aliases['content-blue-50'] = 'var(--fill-info-light)';
  aliases['content-blue-500'] = colors.get('--fill-theme-thick');

  const hslAliases = {
    background: '--background-primary',
    foreground: '--text-primary',
    card: '--surface-primary',
    'card-foreground': '--text-primary',
    border: '--border-primary',
    icon: '--icon-primary',
    popover: '--surface-primary',
    'popover-foreground': '--text-primary',
    primary: '--fill-theme-thick',
    'primary-foreground': '--text-on-fill',
    secondary: '--fill-primary',
    'secondary-foreground': '--text-primary',
    muted: '--fill-primary',
    'muted-foreground': '--text-secondary',
    placeholder: '--icon-tertiary',
    accent: '--fill-primary',
    'accent-foreground': '--text-primary',
    destructive: '--fill-error-thick',
    'destructive-foreground': '--text-on-fill',
    input: '--border-primary',
    ring: '--border-theme-thick',
  };

  Object.entries(hslAliases).forEach(([name, tokenName]) => {
    aliases[name] = colorToHsl(colors.get(tokenName));
  });

  aliases.input += ' / 12%';

  return aliases;
}

function generateTheme(themeName) {
  const isDark = themeName === 'dark';
  const webTokens = readJson(path.join(webDirectory, `semantic.${themeName}.json`));
  const desktopTokens = readJson(path.join(desktopTokenDirectory, `Semantic.${isDark ? 'Dark' : 'Light'} Mode.tokens.json`));
  const primitive = readJson(path.join(desktopTokenDirectory, 'Primitive.Mode 1.tokens.json'));
  const webColors = collectColorTokens(webTokens, readJson(path.join(webDirectory, 'primitive.json')));
  const desktopColors = collectColorTokens(desktopTokens, primitive);
  const sharedColors = [...webColors.keys()]
    .filter((name) => desktopColors.has(name))
    .map((name) => [name, desktopColors.get(name)]);
  const legacyAliases = buildLegacyColorAliases(desktopColors, primitive);
  const rootSelector = isDark ? ':root[data-dark-mode=true]' : ':root';
  const variables = [
    ...sharedColors.map(([name, value]) => `  ${name}: ${value};`),
    ...Object.entries(legacyAliases).map(([name, value]) => `  --${name}: ${value};`),
  ].join('\n');
  const sourceName = `Semantic.${isDark ? 'Dark' : 'Light'} Mode.tokens.json`;
  const output = `/*\n * AUTO-GENERATED from the AppFlowy desktop semantic tokens.\n * Run pnpm theme:sync-desktop after updating the desktop theme.\n * Only color tokens shared with the web theme are overridden.\n */\n${rootSelector} {\n${variables}\n}\n`;

  fs.writeFileSync(path.join(variablesDirectory, `desktop-parity.${themeName}.css`), output);

  return { sourceName, count: sharedColors.length };
}

const light = generateTheme('light');
const dark = generateTheme('dark');

console.info(`Generated light (${light.count}) from ${light.sourceName}`);
console.info(`Generated dark (${dark.count}) from ${dark.sourceName}`);
