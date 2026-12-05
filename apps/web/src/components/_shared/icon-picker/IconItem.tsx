import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IconColors, renderColor } from '@/utils/color';

function IconItem({
  icon,
  onSelect,
  enableColor = true,
  container,
}: {
  icon: {
    id: string;
    name: string;
    content: string;
    cleanSvg: string;
  };
  onSelect: (icon: { value: string; color: string; content: string }) => void;
  enableColor?: boolean;
  container?: HTMLDivElement;
}) {
  const { t } = useTranslation();
  const trigger = useMemo(() => {
    const button = (
      <Button
        variant={'ghost'}
        aria-label={icon.name.replaceAll('-', ' ')}
        className='h-8 w-8 min-w-[32px] items-center p-[7px]'
        onClick={() => {
          if (!enableColor) {
            onSelect({
              value: icon.id,
              color: '',
              content: icon.content,
            });
          }
        }}
      >
        <div className={'h-5 w-5 text-text-primary'} dangerouslySetInnerHTML={{ __html: icon.cleanSvg }} />
      </Button>
    );

    return (
      <Tooltip disableHoverableContent>
        <TooltipTrigger asChild>
          {enableColor ? <PopoverTrigger asChild>{button}</PopoverTrigger> : button}
        </TooltipTrigger>
        <TooltipContent container={container} side={'bottom'}>
          {icon.name.replaceAll('-', ' ')}
        </TooltipContent>
      </Tooltip>
    );
  }, [enableColor, icon, onSelect, container]);

  if (!enableColor) {
    return trigger;
  }

  return (
    <Popover modal>
      {trigger}

      <PopoverContent className={'p-2'} container={container}>
        <div className={'grid grid-cols-6 gap-1'}>
          <Button
            variant='ghost'
            aria-label={t('emoji.defaultIconColor', { icon: icon.name })}
            className='h-9 w-9 min-w-[36px] p-1'
            onClick={() => onSelect({ value: icon.id, color: '', content: icon.content })}
          >
            <div className='h-5 w-5 text-text-primary' dangerouslySetInnerHTML={{ __html: icon.cleanSvg }} />
          </Button>
          {IconColors.map((color, index) => (
            <Button
              key={color}
              variant={'ghost'}
              aria-label={t('emoji.chooseIconColor', { number: index + 1, icon: icon.name })}
              className={'h-9 w-9 min-w-[36px] px-0 py-0'}
              onClick={() => {
                onSelect({
                  value: icon.id,
                  color,
                  content: icon.content,
                });
              }}
            >
              <div style={{ color: renderColor(color) }} className='h-5 w-5' dangerouslySetInnerHTML={{ __html: icon.cleanSvg }} />
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default IconItem;
