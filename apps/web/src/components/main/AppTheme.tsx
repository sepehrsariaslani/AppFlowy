import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import rtlPlugin from '@mui/stylis-plugin-rtl';
import React, { useMemo, useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import { prefixer } from 'stylis';

import { ThemeModeContext, useAppThemeMode } from '@/components/main/useAppThemeMode';
import { i18nInstance } from '@/i18n/config';
import { getTextDirection } from '@/i18n/document-locale';
import type { AppTextDirection } from '@/i18n/document-locale';

const ltrCache = createCache({ key: 'appflowy' });
const rtlCache = createCache({ key: 'appflowy-rtl', stylisPlugins: [prefixer, rtlPlugin] });

function subscribeToLanguage(onStoreChange: () => void) {
  const listener = () => onStoreChange();

  i18nInstance.on('languageChanged', listener);
  return () => i18nInstance.off('languageChanged', listener);
}

function getAppDirection() {
  return getTextDirection(i18nInstance.resolvedLanguage ?? i18nInstance.language);
}

function AppTheme({ children }: { children: React.ReactNode }) {
  const { isDark, setIsDark } = useAppThemeMode();
  const direction = useSyncExternalStore(subscribeToLanguage, getAppDirection, (): AppTextDirection => 'rtl');
  const emotionCache = direction === 'rtl' ? rtlCache : ltrCache;

  const theme = useMemo(
    () =>
      createTheme({
        direction,
        typography: {
          fontFamily: ['inherit'].join(','),
          fontSize: 14,
          button: {
            textTransform: 'none',
          },
        },
        components: {
          MuiOutlinedInput: {
            styleOverrides: {
              root: {
                borderColor: 'var(--border-primary)',
              },
              notchedOutline: {
                borderColor: 'var(--border-primary)',
              },
            },
          },
          MuiMenuItem: {
            defaultProps: {
              sx: {
                '&.Mui-selected.Mui-focusVisible': {
                  backgroundColor: 'var(--fill-content-hover)',
                },
                '&.Mui-focusVisible': {
                  backgroundColor: 'unset',
                },
              },
            },
          },
          MuiIconButton: {
            styleOverrides: {
              root: {
                '&:hover, &:focus': {
                  backgroundColor: 'var(--fill-content-hover)',
                },
                borderRadius: '4px',
                padding: '2px',
                '&.MuiIconButton-colorInherit': {
                  color: 'var(--icon-primary)',
                },
                '&.MuiIconButton-colorPrimary': {
                  color: 'var(--text-action)',
                },
              },
              colorSecondary: {
                color: 'var(--billing-primary)',
                '&:hover': {
                  color: 'var(--billing-primary-hover)',
                },
              },
              sizeSmall: {
                '& > *:first-of-type': { fontSize: 20 },
              },
            },
          },

          MuiButton: {
            styleOverrides: {
              text: {
                borderRadius: '8px',
                '&:hover': {
                  backgroundColor: 'var(--fill-content-hover)',
                },
              },
              contained: {
                color: 'var(--text-on-fill)',
                boxShadow: 'none',
                '&.MuiButton-containedPrimary': {
                  '&:hover': {
                    backgroundColor: 'var(--fill-theme-thick-hover)',
                  },
                },

                borderRadius: '8px',
                '&.Mui-disabled': {
                  backgroundColor: 'var(--fill-theme-thick)',
                  opacity: 0.3,
                  color: 'var(--text-on-fill)',
                },
                '&.MuiButton-containedInherit': {
                  color: 'var(--text-primary)',
                  backgroundColor: isDark ? 'rgba(0, 0, 0, 0.4)' : 'rgba(255, 255, 255, 0.4)',
                  '&:hover': {
                    backgroundColor: 'var(--surface-primary)',
                    boxShadow: 'none',
                  },
                },
                '&.MuiButton-containedSecondary': {
                  backgroundColor: 'var(--billing-primary)',
                  color: 'white',
                  '&:hover': {
                    backgroundColor: 'var(--billing-primary-hover)',
                  },
                },
              },
              outlined: {
                '&.MuiButton-outlinedInherit': {
                  borderColor: 'var(--border-primary)',
                },
                borderRadius: '8px',
                '&.MuiButton-outlinedSecondary': {
                  color: 'var(--billing-primary)',
                  borderColor: 'var(--billing-primary)',
                  '&:hover': {
                    color: 'var(--billing-primary-hover)',
                    borderColor: 'var(--billing-primary-hover)',
                  },
                },
              },
              sizeSmall: {
                '& .MuiButton-startIcon > *:first-of-type': { fontSize: 20 },
                '& .MuiButton-endIcon > *:first-of-type': { fontSize: 20 },
              },
            },
          },

          MuiButtonBase: {
            styleOverrides: {
              root: {
                '&:not(.MuiButton-contained)': {
                  '&:hover': {
                    backgroundColor: 'var(--fill-content-hover)',
                  },
                  '&:active': {
                    backgroundColor: 'var(--fill-content-hover)',
                  },
                },
                '&.MuiMenuItem-root': {
                  borderRadius: '8px',
                },

                borderRadius: '4px',
                padding: '2px',
                boxShadow: 'none !important',
              },
            },
          },
          MuiPaper: {
            styleOverrides: {
              root: {
                backgroundImage: 'none',
                boxShadow: 'var(--custom-shadow-sm)',
                borderRadius: '10px',
                backgroundColor: 'var(--background-primary)',
              },
            },
          },
          MuiDrawer: {
            styleOverrides: {
              root: {
                zIndex: 50,
              },
              paper: {
                borderRadius: 0,
              },

              paperAnchorBottom: {
                borderTopRightRadius: 16,
                borderTopLeftRadius: 16,
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
              },
            },
          },
          MuiDialog: {
            styleOverrides: {
              root: {
                zIndex: 50,
              },
              paper: {
                borderRadius: '12px',
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-primary)',
                boxShadow: 'var(--custom-shadow-md)',
              },
            },
            defaultProps: {
              sx: {
                '& .MuiBackdrop-root': {
                  backgroundColor: 'var(--surface-overlay)',
                },
              },
            },
          },

          MuiTooltip: {
            styleOverrides: {
              arrow: {
                color: 'var(--fill-toolbar)',
              },
              tooltip: {
                backgroundColor: 'var(--fill-toolbar)',
                color: 'white',
                fontSize: '0.85rem',
                borderRadius: '8px',
                fontWeight: 400,
              },
            },
          },
          MuiPopover: {
            styleOverrides: {
              root: {
                zIndex: 50,
              },
            },
          },
          MuiInputBase: {
            defaultProps: {
              sx: {
                '&.Mui-disabled, .Mui-disabled': {
                  color: 'var(--text-secondary)',
                  WebkitTextFillColor: 'var(--text-secondary) !important',
                },
                borderRadius: '8px',
              },
            },
            styleOverrides: {
              input: {
                backgroundColor: 'transparent !important',
              },
            },
          },
          MuiDivider: {
            styleOverrides: {
              root: {
                borderColor: 'var(--border-primary)',
              },
            },
          },
        },
        palette: {
          mode: isDark ? 'dark' : 'light',
          primary: {
            main: '#1B6DC2',
            dark: '#1764AE',
          },
          secondary: {
            main: '#8E63B4',
            dark: '#79529F',
          },
          error: {
            main: '#D95D54',
            dark: '#B4453D',
          },
          warning: {
            main: '#CE8B48',
            dark: '#9C591E',
          },
          info: {
            main: '#1B6DC2',
            dark: '#1764AE',
          },
          success: {
            main: '#397653',
            dark: '#2E6447',
          },
          text: {
            primary: isDark ? '#E9E9E7' : '#37352F',
            secondary: isDark ? '#B9B7B3' : '#706D68',
            disabled: isDark ? '#575550' : '#9D9A95',
          },
          divider: isDark ? '#303030' : '#E9E9E7',
          background: {
            default: isDark ? '#191919' : '#FFFFFF',
            paper: isDark ? '#202020' : '#FFFFFF',
          },
        },
      }),
    [direction, isDark]
  );
  const themeModeValue = useMemo(
    () => ({
      isDark,
      setDark: setIsDark,
    }),
    [isDark, setIsDark]
  );

  return (
    <I18nextProvider i18n={i18nInstance}>
      <CacheProvider value={emotionCache}>
        <ThemeModeContext.Provider value={themeModeValue}>
          <ThemeProvider theme={theme}>{children}</ThemeProvider>
        </ThemeModeContext.Provider>
      </CacheProvider>
    </I18nextProvider>
  );
}

export default AppTheme;
