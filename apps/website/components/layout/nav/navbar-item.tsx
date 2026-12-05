import React from 'react';
import Link from 'next/link';
import { Item } from '@/lib/config/navigation';
import { useRouter } from 'next/navigation';
import ExpandMore from '@/components/icons/expand-nav-icon';

function NavbarItem({
  item,
  onMouseEnter,
  onMouseLeave,
  isPopoverOpen,
}: {
  item: Item;
  onMouseEnter: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onMouseLeave: (event: React.MouseEvent<HTMLButtonElement>) => void;
  isPopoverOpen?: boolean;
}) {
  const { href, children } = item;
  const router = useRouter();
  const className = `navigation-item navigation-item-${item.key} ${isPopoverOpen ? 'popover-open' : ''}`;

  if (href && !children) {
    return <Link href={href} className={className}>{item.name}</Link>;
  }

  return (
    <button
      type='button'
      aria-expanded={children ? Boolean(isPopoverOpen) : undefined}
      onClick={
        href
          ? () => {
            router.push(href);
          }
          : children ? onMouseEnter : undefined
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
