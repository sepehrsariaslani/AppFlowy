import { describe, expect, it } from 'vitest';

import { enhanceLegacyActionIcons } from './legacy-actions';

describe('enhanceLegacyActionIcons', () => {
  it('adds hidden Lucide icons without changing the existing HTMX form controls', () => {
    const root = document.createElement('section');
    root.innerHTML = `
      <button class="admin-detail-back" hx-get="../../web/components/admin/users">بازگشت به کاربران</button>
      <form hx-post="../../web-api/admin/workspaces/1/invite"><button type="submit">ارسال دعوت</button></form>
      <button id="copyInviteLinkBtn" type="button">کپی پیوند</button>
      <button id="astryx-button"><svg class="lucide lucide-x" aria-hidden="true"></svg>لغو</button>
      <button hidden hx-get="../../web/components/admin/users">پنهان</button>
    `;

    const back = root.querySelector<HTMLButtonElement>('.admin-detail-back');
    const inviteForm = root.querySelector<HTMLFormElement>('form');
    const invite = inviteForm?.querySelector<HTMLButtonElement>('button');
    const copy = root.querySelector<HTMLButtonElement>('#copyInviteLinkBtn');
    if (!back || !inviteForm || !invite || !copy) throw new Error('test buttons were not rendered');

    const cleanup = enhanceLegacyActionIcons(root);

    expect(back.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(invite.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(copy.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('#astryx-button')?.querySelectorAll('svg')).toHaveLength(1);
    expect(inviteForm.getAttribute('hx-post')).toBe('../../web-api/admin/workspaces/1/invite');
    expect(invite.textContent).toContain('ارسال دعوت');
    expect(root.querySelector('button[hidden]')?.querySelector('svg')).toBeNull();

    cleanup();
    expect(back.querySelector('svg')).toBeNull();
    expect(invite.querySelector('svg')).toBeNull();
    expect(inviteForm.getAttribute('hx-post')).toBe('../../web-api/admin/workspaces/1/invite');
  });
});
