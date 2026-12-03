import { IconButton, useMediaQuery } from '@mui/material';
import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { UIVariant, View } from '@/application/types';
import { ReactComponent as RightIcon } from '@/assets/icons/alt_arrow_right.svg';
import { ReactComponent as MoreIcon } from '@/assets/icons/more.svg';
import BreadcrumbItem from '@/components/_shared/breadcrumb/BreadcrumbItem';
import BreadcrumbMoreModal from '@/components/_shared/breadcrumb/BreadcrumbMoreModal';
import { getPlatform } from '@/utils/platform';

export interface BreadcrumbProps {
  crumbs: View[];
  toView?: (viewId: string) => Promise<void>;
  variant?: UIVariant;
}

function Separator() {
  return <RightIcon aria-hidden='true' className='h-5 w-5 shrink-0 rtl:rotate-180' />;
}

export function Breadcrumb({ crumbs, toView, variant }: BreadcrumbProps) {
  const { t } = useTranslation();
  const narrow = useMediaQuery('(max-width: 640px)');
  const [openMore, setOpenMore] = useState(false);
  // Hidden workspace containers must not appear in the overflow menu either.
  const visible = crumbs.filter((crumb) => !crumb.extra?.is_hidden_space && crumb.view_id !== crumb.workspace_id);
  const pathKey = JSON.stringify(visible.map((crumb) => crumb.view_id));
  const tailCount = narrow || getPlatform().isMobile ? 1 : 2;
  const compact = visible.length > tailCount + 1;
  const lastIndex = visible.length - 1;

  useEffect(() => {
    setOpenMore(false);
  }, [pathKey, compact]);

  if (!visible.length) return null;

  const renderItem = (crumb: View, index: number) => (
    <div
      className={`${index === lastIndex ? 'text-text-primary' : 'text-text-secondary'} flex min-w-0 items-center gap-2 truncate`}
      key={crumb.view_id}
    >
      <BreadcrumbItem
        variant={variant}
        toView={toView}
        crumb={crumb}
        disableClick={index === lastIndex}
        current={index === lastIndex}
      />
      {index !== lastIndex && <Separator />}
    </div>
  );

  return (
    <nav
      aria-label={t('breadcrumbs.label')}
      data-testid='breadcrumb-navigation'
      className='relative flex h-full w-full flex-1 items-center gap-2 overflow-hidden'
    >
      {compact ? (
        <>
          {renderItem(visible[0], 0)}
          <div className='flex shrink-0 items-center gap-2 text-text-primary'>
            <IconButton
              aria-label={t('breadcrumbs.label')}
              aria-haspopup='dialog'
              aria-expanded={openMore}
              onClick={() => setOpenMore(true)}
            >
              <MoreIcon aria-hidden='true' className='h-5 w-5 shrink-0' />
            </IconButton>
            <Separator />
          </div>
          {visible.slice(-tailCount).map((crumb, index) => renderItem(crumb, visible.length - tailCount + index))}
        </>
      ) : visible.map(renderItem)}
      {compact && (
        <BreadcrumbMoreModal
          open={openMore}
          onClose={() => setOpenMore(false)}
          crumbs={visible}
          toView={toView}
          variant={variant}
        />
      )}
    </nav>
  );
}

export default memo(Breadcrumb);
