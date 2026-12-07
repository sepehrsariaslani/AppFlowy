import { Button } from '@mui/material';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { ReactComponent as TemplateIcon } from '@/assets/icons/template.svg';
import { useAppView } from '@/components/app/app.hooks';
import { useLoadPublishInfo } from '@/components/app/share/publish.hooks';
import { useCurrentUser } from '@/components/main/app.hooks';

function AsTemplateButton({ viewId }: { viewId: string }) {
  const { t } = useTranslation();

  const { url: publishUrl } = useLoadPublishInfo(viewId);
  const view = useAppView(viewId);

  const handleClick = useCallback(() => {
    window.open(
      `${window.origin}/as-template?viewUrl=${encodeURIComponent(publishUrl)}&viewName=${view?.name || ''}&viewId=${
        view?.view_id || ''
      }`,
      '_blank'
    );
  }, [view, publishUrl]);

  const currentUser = useCurrentUser();

  if (!currentUser) return null;

  const email = currentUser.email?.toLowerCase();
  const isTemplateManager = email?.endsWith('@appflowy.io') || email === 'admin@hambaft.ir';

  if (!isTemplateManager) return null;

  if (!view?.is_published) return null;
  return (
    <>
      <Button
        onClick={handleClick}
        className={'w-full justify-start text-left'}
        variant={'contained'}
        startIcon={<TemplateIcon />}
      >
        {t('template.asTemplate')}
      </Button>
    </>
  );
}

export default AsTemplateButton;
