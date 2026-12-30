import { useEffect } from 'react';

import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';

import { enhanceLegacyActionIcons } from '../legacy-actions';

export type AdminUserDetailCopy = { copyEmpty: string; copied: string; copyFallback: string };
export type AdminUserDetailModel = {
  title: string;
  backButtonHtml: string;
  factsHtml: string;
  accessHtml: string;
  passwordFormHtml: string;
  invitePanelHtml: string;
};

export function readAdminUserDetail(section: HTMLElement): AdminUserDetailModel | null {
  if (section.dataset.consoleSection !== 'users' || !section.classList.contains('admin-user-details')) return null;
  const heading = section.querySelector<HTMLElement>('[data-console-detail-heading]');
  const backButton = section.querySelector<HTMLButtonElement>('.admin-detail-header button');
  const facts = section.querySelector<HTMLElement>('.admin-user-facts');
  const access = section.querySelector<HTMLElement>('#admin-user-access');
  const passwordForm = section.querySelector<HTMLFormElement>('form[data-console-required-form="password"]');
  const invitePanel = section.querySelector<HTMLElement>('#inviteLink')?.closest<HTMLElement>('.admin-user-form');
  if (!heading || !backButton || !facts || !access || !passwordForm || !invitePanel) return null;

  return {
    title: heading.textContent?.trim() ?? '',
    backButtonHtml: backButton.outerHTML,
    factsHtml: facts.innerHTML,
    accessHtml: access.outerHTML,
    passwordFormHtml: passwordForm.outerHTML,
    invitePanelHtml: invitePanel.outerHTML,
  };
}

export function AdminUserDetail({ copy, model }: { copy: AdminUserDetailCopy; model: AdminUserDetailModel }) {
  useEffect(() => {
    const root = document.getElementById('admin-user-detail');
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    if (!root) return;
    htmx?.process(root);
    const cleanupActionIcons = enhanceLegacyActionIcons(root);
    root.querySelector<HTMLElement>('[data-console-detail-heading]')?.focus();

    const button = root.querySelector<HTMLButtonElement>('#copyInviteLinkBtn');
    const textarea = root.querySelector<HTMLTextAreaElement>('#inviteLink');
    const status = root.querySelector<HTMLElement>('#admin-invite-copy-status');
    if (!button || !textarea || !status) return cleanupActionIcons;
    let copying = false;
    const handleCopy = async () => {
      if (copying) return;
      const text = textarea.value;
      if (!text.trim()) {
        status.textContent = copy.copyEmpty;
        return;
      }
      copying = true;
      button.setAttribute('aria-busy', 'true');
      status.textContent = '';
      try {
        try {
          if (typeof navigator.clipboard?.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            if (button.isConnected && textarea.isConnected && status.isConnected && textarea.value === text) {
              status.textContent = copy.copied;
            }
            return;
          }
        } catch {
          // Clipboard permissions can fail; use the local selection fallback.
        }
        if (!button.isConnected || !textarea.isConnected || !status.isConnected || textarea.value !== text) return;
        textarea.select();
        let copied = false;
        try {
          copied = document.execCommand('copy');
        } catch {
          // Keep the text selected for a manual copy.
        }
        status.textContent = copied ? copy.copied : copy.copyFallback;
      } finally {
        copying = false;
        button.removeAttribute('aria-busy');
      }
    };
    button.addEventListener('click', handleCopy);
    return () => {
      button.removeEventListener('click', handleCopy);
      cleanupActionIcons();
    };
  }, [copy, model]);

  return (
    <section aria-labelledby="admin-user-detail-heading" className="console-admin-detail console-admin-user-detail" data-console-section="users" id="admin-user-detail">
      <VStack gap={4}>
        <div className="console-admin-detail-header">
          <div>
            <Heading accessibilityLevel={1} id="admin-user-detail-heading" level={2} tabIndex={-1} data-console-detail-heading>{model.title}</Heading>
          </div>
          <div className="console-admin-detail-back" dangerouslySetInnerHTML={{ __html: model.backButtonHtml }} />
        </div>
        <Card className="console-admin-detail-facts" padding={4}>
          <dl className="console-admin-detail-facts-list" dangerouslySetInnerHTML={{ __html: model.factsHtml }} />
        </Card>
        <Card className="console-admin-detail-access" padding={4}>
          <div dangerouslySetInnerHTML={{ __html: model.accessHtml }} />
        </Card>
        <Card className="console-admin-detail-password" padding={4}>
          <div className="console-server-form-content" dangerouslySetInnerHTML={{ __html: model.passwordFormHtml }} />
        </Card>
        <Card className="console-admin-detail-invite" padding={4}>
          <div className="console-server-form-content" dangerouslySetInnerHTML={{ __html: model.invitePanelHtml }} />
        </Card>
      </VStack>
    </section>
  );
}
