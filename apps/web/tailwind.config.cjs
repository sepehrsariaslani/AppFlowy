const colors = require('./tailwind/colors.cjs');
const boxShadow = require('./tailwind/box-shadow.cjs');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    '!./src/**/node_modules/**',
    './.storybook/**/*.{js,ts,jsx,tsx}',
    '!./.storybook/**/node_modules/**',
  ],
  important: '#body',
  darkMode: 'class',
  theme: {
    extend: {
      colors,
      boxShadow,
      borderRadius: {
        100: '4px',
        200: '6px',
        300: '8px',
        400: '12px',
        500: '16px',
        600: '20px',
      },
      padding: {
        100: '4px',
        200: '6px',
        300: '8px',
        400: '12px',
        500: '16px',
        600: '20px',
        xs: '4px',
        sm: '6px',
        md: '12px',
        lg: '16px',
        xl: '20px',
      },
      keyframes: {
        blink: {
          '0%, 50%': { opacity: '1' },
          '51%, 100%': { opacity: '0' },
        },
      },
      animation: {
        blink: 'blink 1s infinite',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};

// Production builds can supply candidates extracted by the pinned Tailwind
// extractor. Keep the normal content scan if the configuration differs.
if (process.env._APPFLOWY_TAILWIND_CANDIDATES) {
  try {
    const { file, patterns, prefix, separator } = JSON.parse(process.env._APPFLOWY_TAILWIND_CANDIDATES);
    const resolved = require('tailwindcss/resolveConfig')(module.exports);
    if (
      typeof file === 'string' &&
      JSON.stringify(module.exports.content) === JSON.stringify(patterns) &&
      resolved.prefix === prefix &&
      resolved.separator === separator &&
      require('tailwindcss/package.json').version === '3.4.17'
    ) {
      module.exports.content = {
        files: [file],
        extract: { 'appflowy-candidates': (line) => [line] },
      };
    }
  } catch (error) {
    console.warn('Tailwind extraction cache unavailable:', error.message);
  }
}
