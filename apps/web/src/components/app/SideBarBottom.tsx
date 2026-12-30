import { IconButton, Tooltip } from '@mui/material';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ReactComponent as TrashIcon } from '@/assets/icons/delete.svg';
import { ReactComponent as MoonIcon } from '@/assets/icons/moon.svg';
import { ReactComponent as SunIcon } from '@/assets/icons/sun.svg';
import { ReactComponent as TemplateIcon } from '@/assets/icons/template.svg';
import { useIsOfficialHosted } from '@/components/app/hooks/useServerInfo';
import { SidebarUpdates } from '@/components/app/SidebarUpdates';
import { ThemeModeContext } from '@/components/main/useAppThemeMode';
import { QuickNote } from '@/components/quick-note';
import { getConfigValue } from '@/utils/runtime-config';

function SideBarBottom({ showWorkspaceActions = true }: { showWorkspaceActions?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isDark, setDark } = useContext(ThemeModeContext) || {};
  const isOfficial = useIsOfficialHosted();
  const configuredWebsiteUrl = getConfigValue('APPFLOWY_WEBSITE_URL', 'https://hambaft.ir');
  const websiteOrigin = (() => {
    try {
      return new URL(configuredWebsiteUrl).origin;
    } catch {
      return 'https://hambaft.ir';
    }
  })();
  const websiteHost = new URL(websiteOrigin).hostname.toLowerCase();
  const usesHambaftWebsite =
    websiteHost !== 'appflowy.com' &&
    !websiteHost.endsWith('.appflowy.com') &&
    websiteHost !== 'appflowy.io' &&
    !websiteHost.endsWith('.appflowy.io');
  const templateGalleryUrl = `${websiteOrigin}/templates`;
  const themeActionLabel = isDark ? t('settings.appearance.themeMode.light') : t('settings.appearance.themeMode.dark');

  return (
    <div className={'sticky bottom-0 bg-surface-container-layer-00 px-4'}>
      <div className={'flex items-center  justify-around gap-1 border-t border-border-primary py-4'}>
        <SidebarUpdates />
        <Tooltip title={themeActionLabel}>
          <IconButton
            data-haf-analytics-target='theme-toggle'
            data-testid='sidebar-theme-toggle'
            aria-label={themeActionLabel}
            size={'small'}
            onClick={() => setDark?.(!isDark)}
          >
            {isDark ? <SunIcon /> : <MoonIcon />}
          </IconButton>
        </Tooltip>
        {showWorkspaceActions && (isOfficial || usesHambaftWebsite) && (
          <Tooltip title={t('template.label')}>
            <IconButton
              data-haf-analytics-target='template-gallery'
              size={'small'}
              onClick={() => {
                window.open(templateGalleryUrl, '_blank', 'noopener,noreferrer');
              }}
            >
              <TemplateIcon />
            </IconButton>
          </Tooltip>
        )}

        {showWorkspaceActions && (
          <Tooltip title={t('trash.text')}>
            <IconButton
              data-haf-analytics-target='trash'
              data-testid='sidebar-trash-button'
              size={'small'}
              onClick={() => {
                navigate('/app/trash');
              }}
            >
              <TrashIcon />
            </IconButton>
          </Tooltip>
        )}

        {showWorkspaceActions && <QuickNote />}
      </div>
    </div>
  );
}

export default SideBarBottom;
