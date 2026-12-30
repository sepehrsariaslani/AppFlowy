import { useEffect } from 'react';

import { Card } from '@astryxdesign/core/Card';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';

import { enhanceLegacyActionIcons } from '../legacy-actions';

export type AdminSsoDetailBlock = { id: string; title: string; html: string };
export type AdminSsoDetailModel = {
  title: string;
  description: string;
  backButtonHtml: string;
  factsHtml: string;
  blocks: AdminSsoDetailBlock[];
};

export function readAdminSsoDetail(section: HTMLElement): AdminSsoDetailModel | null {
  if (section.dataset.consoleSection !== 'sso' || !section.classList.contains('admin-user-details')) return null;
  const heading = section.querySelector<HTMLElement>('[data-console-detail-heading]');
  const backButton = section.querySelector<HTMLButtonElement>('.admin-detail-header button');
  const facts = section.querySelector<HTMLElement>('.admin-user-facts');
  if (!heading || !backButton || !facts) return null;

  const descriptionId = section.getAttribute('aria-describedby');
  const description = descriptionId
    ? [...section.querySelectorAll<HTMLElement>('[id]')].find((element) => element.id === descriptionId)?.textContent?.trim() ?? ''
    : '';
  const blocks = [...section.querySelectorAll<HTMLElement>(':scope > section')].map((block, index): AdminSsoDetailBlock => {
    const content = block.cloneNode(true) as HTMLElement;
    const blockHeading = content.querySelector<HTMLElement>(':scope > h3');
    const title = blockHeading?.textContent?.trim() ?? '';
    blockHeading?.remove();
    return { id: block.id || `sso-detail-block-${index}`, title, html: content.innerHTML };
  });

  return {
    title: heading.textContent?.trim() ?? '',
    description,
    backButtonHtml: backButton.outerHTML,
    factsHtml: facts.innerHTML,
    blocks,
  };
}

export function AdminSsoDetail({ model }: { model: AdminSsoDetailModel }) {
  useEffect(() => {
    const root = document.getElementById('admin-sso-detail');
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    if (root) {
      htmx?.process(root);
      const cleanupActionIcons = enhanceLegacyActionIcons(root);
      root.querySelector<HTMLElement>('[data-console-detail-heading]')?.focus();
      return cleanupActionIcons;
    }
  }, [model]);

  return (
    <section aria-labelledby="admin-sso-detail-heading" className="console-admin-detail" data-console-section="sso" id="admin-sso-detail">
      <VStack gap={4}>
        <div className="console-admin-detail-header">
          <div>
            <Heading accessibilityLevel={1} id="admin-sso-detail-heading" level={2} tabIndex={-1} data-console-detail-heading>{model.title}</Heading>
            {model.description && <Text color="secondary" type="body">{model.description}</Text>}
          </div>
          <div className="console-admin-detail-back" dangerouslySetInnerHTML={{ __html: model.backButtonHtml }} />
        </div>
        <Card className="console-admin-detail-facts" padding={4}>
          <dl className="console-admin-detail-facts-list" dangerouslySetInnerHTML={{ __html: model.factsHtml }} />
        </Card>
        <div className="console-admin-detail-blocks">
          {model.blocks.map((block) => (
            <Card className="console-admin-detail-block" key={block.id} padding={4}>
              <VStack gap={3}>
                <Heading level={3}>{block.title}</Heading>
                <div className="console-admin-detail-block-content" dangerouslySetInnerHTML={{ __html: block.html }} />
              </VStack>
            </Card>
          ))}
        </div>
      </VStack>
    </section>
  );
}
