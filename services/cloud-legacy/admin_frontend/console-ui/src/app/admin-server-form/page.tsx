import { useEffect } from 'react';

import { Card } from '@astryxdesign/core/Card';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';

import { enhanceLegacyActionIcons } from '../legacy-actions';

export type AdminServerFormModel = {
  section: string;
  title: string;
  description: string;
  contentHtml: string;
};

const supportedSections = new Set(['change-password', 'create-user', 'create-sso']);

export function readAdminServerForm(section: HTMLElement): AdminServerFormModel | null {
  const sectionName = section.dataset.consoleSection;
  if (!sectionName || !supportedSections.has(sectionName)) return null;
  const heading = section.querySelector<HTMLElement>(':scope > h2');
  if (!heading) return null;

  const descriptionElement = [...section.children].find((child) => child.tagName === 'P');
  const content = section.cloneNode(true) as HTMLElement;
  content.querySelector(':scope > h2')?.remove();
  if (descriptionElement) {
    const clonedDescription = [...content.children].find((child) => child.tagName === 'P');
    clonedDescription?.remove();
  }

  return {
    section: sectionName,
    title: heading.textContent?.trim() ?? '',
    description: descriptionElement?.textContent?.trim() ?? '',
    contentHtml: content.innerHTML,
  };
}

export function AdminServerForm({ model }: { model: AdminServerFormModel }) {
  useEffect(() => {
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const root = document.getElementById(`admin-server-form-${model.section}`);
    if (!root) return;
    htmx?.process(root);
    return enhanceLegacyActionIcons(root);
  }, [model]);

  return (
    <section
      aria-labelledby={`admin-server-form-${model.section}-heading`}
      className="console-server-form"
      data-console-section={model.section}
      id={`admin-server-form-${model.section}`}
    >
      <VStack gap={4}>
        <div className="console-server-form-intro">
          <Heading accessibilityLevel={1} id={`admin-server-form-${model.section}-heading`} level={2}>{model.title}</Heading>
          {model.description && <Text color="secondary" type="body">{model.description}</Text>}
        </div>
        <Card className="console-server-form-card" padding={4}>
          <div className="console-server-form-content" dangerouslySetInnerHTML={{ __html: model.contentHtml }} />
        </Card>
      </VStack>
    </section>
  );
}
