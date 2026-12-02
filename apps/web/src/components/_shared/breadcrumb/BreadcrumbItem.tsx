import { Tooltip } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { UIVariant, View } from '@/application/types';
import { notify } from '@/components/_shared/notify';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import PublishIcon from '@/components/_shared/view-icon/PublishIcon';
import SpaceIcon from '@/components/_shared/view-icon/SpaceIcon';

import { useBreadcrumbTitle } from './useBreadcrumbTitle';

function BreadcrumbItem({
  crumb,
  disableClick = false,
  current = false,
  onNavigate,
  toView,
  variant,
}: {
  crumb: View;
  disableClick?: boolean;
  current?: boolean;
  onNavigate?: () => void;
  toView?: (viewId: string) => Promise<void>;
  variant?: UIVariant;
}) {
  const { view_id, extra, is_published } = crumb;
  const name = useBreadcrumbTitle(crumb, variant);

  const { t } = useTranslation();

  const canNavigate = !!toView && !disableClick && !extra?.is_space &&
    (variant !== UIVariant.Publish || is_published);
  const className = 'flex min-w-0 items-center gap-1.5 overflow-hidden text-sm max-sm:text-base';
  const testId = `breadcrumb-item-${name?.toLowerCase().replace(/\s+/g, '-')}`;
  const navigate = async () => {
    if (!canNavigate || !toView) return;
    onNavigate?.();
    try {
      // The URL's selected database tab belongs to the current page, not
      // to the ancestor that the user explicitly selected.
      await toView(view_id);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      notify.error(e.message);
    }
  };

  const content = (
    <>
      {extra && extra.is_space ? (
        <SpaceIcon
          className={'!h-5 !w-5'}
          bgColor={extra.space_icon_color}
          value={extra.space_icon || ''}
          char={extra.space_icon ? undefined : name.slice(0, 1)}
        />
      ) : (
        <PageIcon view={crumb} className={'!max-md:text-[20px] flex h-5 w-5 min-w-5 items-center justify-center'} />
      )}
      <Tooltip title={name} placement={'bottom'} enterDelay={1000} enterNextDelay={1000}>
        <span className={'min-w-[2.5rem] flex-1 overflow-hidden truncate'}>
          {name || t('menuAppHeader.defaultNewPageName')}
        </span>
      </Tooltip>
      {!(extra?.database_id && !extra?.is_database_container) && <PublishIcon variant={variant} view={crumb} />}
    </>
  );

  return canNavigate ? (
    <button
      type='button'
      data-testid={testId}
      className={`${className} cursor-pointer text-start hover:text-text-primary hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-1px]`}
      onClick={navigate}
    >
      {content}
    </button>
  ) : (
    <div data-testid={testId} className={className} aria-current={current ? 'page' : undefined}>
      {content}
    </div>
  );
}

export default BreadcrumbItem;
