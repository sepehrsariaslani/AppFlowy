import React from 'react';
import Link from 'next/link';
import { Item } from '@/lib/config/navigation';
import { usePathname, useRouter } from 'next/navigation';
import ExpandMore from '@/components/icons/expand-nav-icon';

function NavbarItem({
  item,
  ready,
  onMouseEnter,
  onMouseLeave,
  onOpen,
  isPopoverOpen,
}: {
  item: Item;
  ready: boolean;
  onMouseEnter: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onMouseLeave: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onOpen: (anchor: HTMLButtonElement, keyboard: boolean) => void;
  isPopoverOpen?: boolean;
}) {
  const { href, children } = item;
  const router = useRouter();
  const pathname = usePathname();
  const className = `navigation-item navigation-item-${item.key} ${isPopoverOpen ? 'popover-open' : ''}`;

  if (href && !children) {
    return <Link href={href} className={className} aria-current={href === pathname ? 'page' : undefined}>{item.name}</Link>;
  }

  return (
    <button
      type='button'
      disabled={Boolean(children) && !ready}
      aria-expanded={children ? Boolean(isPopoverOpen) : undefined}
      aria-controls={children && isPopoverOpen ? `hambaft-nav-panel-${item.key}` : undefined}
      onKeyDown={(event) => {
        if (!children || event.key !== 'ArrowDown') return;
        event.preventDefault();
        onOpen(event.currentTarget, true);
      }}
      onClick={
        href
          ? () => {
            router.push(href);
          }
          : children ? (event) => onOpen(event.currentTarget, event.detail === 0) : undefined
      }
      className={className}
      onMouseEnter={children ? onMouseEnter : undefined}
      onMouseLeave={children ? onMouseLeave : undefined}
    >
      {item.name}
      {children ? (
        <span className={`${isPopoverOpen ? 'expand-icon rotated' : 'expand-icon'}`}>
          <ExpandMore />
        </span>
      ) : ''
      }
    </button>
  );
}

export default NavbarItem;
