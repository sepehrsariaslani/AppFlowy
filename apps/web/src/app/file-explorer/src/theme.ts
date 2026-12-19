// The web app and the isolated Astryx app share an origin. Read only the
// semantic web tokens needed here so custom themes and dark mode stay in sync.
const webColors: Record<string, string> = {
  '--color-background-surface': '--bg-body',
  '--color-background-body': '--bg-body',
  '--color-background-card': '--surface-primary',
  '--color-background-popover': '--surface-layer-01',
  '--color-background-muted': '--fill-primary',
  '--color-text-primary': '--text-primary',
  '--color-text-secondary': '--text-secondary',
  '--color-text-disabled': '--text-tertiary',
  '--color-text-accent': '--text-action',
  '--color-text-error': '--text-error',
  '--color-icon-primary': '--icon-primary',
  '--color-icon-secondary': '--icon-secondary',
  '--color-border': '--border-primary',
  '--color-border-control': '--border-primary',
  '--color-border-emphasized': '--border-primary-hover',
  '--color-border-error': '--border-error-thick',
  '--color-accent': '--fill-theme-thick',
  '--color-accent-muted': '--fill-theme-select',
  '--color-on-accent': '--text-on-fill',
  '--color-error': '--fill-error-thick',
  '--color-on-error': '--text-on-fill',
  '--color-overlay': '--fill-content',
  '--color-overlay-hover': '--fill-content-hover',
  '--color-overlay-pressed': '--fill-content-visible-hover',
};

export function explorerThemeTokens(hostTokens: Record<string, string>): Record<string, string> {
  const tokens = { ...hostTokens };
  try {
    const host = window.parent.getComputedStyle(window.parent.document.documentElement);
    for (const [astryx, web] of Object.entries(webColors)) {
      const value = host.getPropertyValue(web).trim();
      if (value) tokens[astryx] = value;
    }
  } catch {
    // Keep the tokens supplied by the host if its document is unavailable.
  }
  const font = '"Peyda", "Inter", system-ui, sans-serif';
  tokens['--font-family-body'] = font;
  tokens['--font-family-heading'] = font;
  return tokens;
}
