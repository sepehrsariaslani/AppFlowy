type ActionIcon = 'back' | 'copy' | 'key' | 'link' | 'mail' | 'plus' | 'refresh' | 'save' | 'trash' | 'user' | 'userPlus' | 'close';

const icons: Record<ActionIcon, string> = {
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="M19 2v6"/><path d="M16 5h6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.64 9A7 7 0 0 1 18.36 7L20 12"/><path d="M18.36 15A7 7 0 0 1 5.64 17L4 12"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5"/><path d="M14 11v5"/>',
  user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  close: '<path d="m18 6-12 12"/><path d="m6 6 12 12"/>',
};

function actionIcon(button: HTMLButtonElement): ActionIcon | null {
  const route = [button.getAttribute('hx-get'), button.getAttribute('hx-post'), button.getAttribute('hx-put'), button.getAttribute('hx-patch'), button.getAttribute('hx-delete')]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase();
  const label = `${button.textContent ?? ''} ${button.title} ${button.getAttribute('aria-label') ?? ''}`.toLocaleLowerCase();

  if (button.classList.contains('admin-detail-back') || route.includes('/components/admin/users') || route.includes('/components/admin/sso')) return 'back';
  if (route.includes('/cancel') || label.includes('لغو') || label.includes('cancel')) return 'close';
  if (route.includes('/generate-link')) return 'link';
  if (button.id === 'copyInviteLinkBtn' || label.includes('کپی') || label.includes('copy')) return 'copy';
  if (route.includes('/promote') || label.includes('ساخت کاربر') || label.includes('create user')) return 'userPlus';
  if (route.includes('/demote') || route.includes('/remove') || label.includes('تعلیق') || label.includes('suspend')) return 'user';
  if (route.includes('/delete') || button.classList.contains('red') && !label.includes('suspend')) return 'trash';
  if (label.includes('دعوت') || label.includes('invite')) return 'mail';
  if (label.includes('رمز') || label.includes('password')) return 'key';
  if (label.includes('افزودن') || label.includes('add')) return 'plus';
  if (label.includes('بازگردانی') || label.includes('restore')) return 'refresh';
  if (button.type === 'submit') return 'save';
  return null;
}

export function enhanceLegacyActionIcons(root: HTMLElement): () => void {
  const enhanced: HTMLButtonElement[] = [];
  for (const button of root.querySelectorAll<HTMLButtonElement>('button:not([hidden])')) {
    if (button.querySelector('svg, .console-legacy-action-icon')) continue;
    const iconName = actionIcon(button);
    if (!iconName) continue;

    const icon = document.createElement('span');
    icon.className = 'console-legacy-action-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[iconName]}</svg>`;
    button.prepend(icon);
    enhanced.push(button);
  }

  return () => {
    for (const button of enhanced) button.querySelector(':scope > .console-legacy-action-icon')?.remove();
  };
}
