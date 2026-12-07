import { IconButton, Tooltip } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ReactComponent as TrashIcon } from '@/assets/icons/delete.svg';
import { ReactComponent as TemplateIcon } from '@/assets/icons/template.svg';
import { useIsOfficialHosted } from '@/components/app/hooks/useServerInfo';
import { QuickNote } from '@/components/quick-note';
import { SidebarUpdates } from '@/components/app/SidebarUpdates';
import { getConfigValue } from '@/utils/runtime-config';

function SideBarBottom({ showWorkspaceActions = true }: { showWorkspaceActions?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isOfficial = useIsOfficialHosted();
  const configuredWebsiteUrl = getConfigValue('APPFLOWY_WEBSITE_URL', 'https://appflowy.com');
  const websiteOrigin = (() => {
    try {
      return new URL(configuredWebsiteUrl).origin;
    } catch {
      return 'https://appflowy.com';
    }
  })();
  const websiteHost = new URL(websiteOrigin).hostname.toLowerCase();
  const usesHambaftWebsite =
    websiteHost !== 'appflowy.com' &&
    !websiteHost.endsWith('.appflowy.com') &&
    websiteHost !== 'appflowy.io' &&
    !websiteHost.endsWith('.appflowy.io');
  const templateGalleryUrl = `${websiteOrigin}/templates`;

  return (
    <div className={'sticky bottom-0 bg-surface-container-layer-00 px-4'}>
      <div className={'flex items-center  justify-around gap-1 border-t border-border-primary py-4'}>
        <SidebarUpdates />
        {showWorkspaceActions && (isOfficial || usesHambaftWebsite) && (
          <Tooltip title={t('template.label')}>
            <IconButton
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
