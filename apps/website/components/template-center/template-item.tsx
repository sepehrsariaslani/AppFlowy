'use client';

import CreatorAvatar from '@/components/template-center/creator-avatar';
import { useTemplateSlug } from '@/components/template-center/template-slug-context';
import { canonicalTemplatePath } from '@/components/template-center/utils';
import { TemplateSummary, TemplateCategory } from '@/lib/interface';
import { hambaftSiteOrigin } from '@/lib/hambaft-site-metadata';
import Link from 'next/link';
import React, { useId, useMemo } from 'react';

function TemplateItem({ template, category }: { template: TemplateSummary; category: TemplateCategory }) {
  const slug = useTemplateSlug(template.view_id);
  const templateHref = canonicalTemplatePath(slug);
  const unavailableId = useId();
  const iframeUrl = useMemo(() => {
    try {
      const url = new URL(template.view_url);
      if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;

      const publishInfo = template.publish_info;
      const preview = publishInfo ? new URL(url.origin) : url;
      if (publishInfo) preview.pathname = `/${publishInfo.namespace}/${publishInfo.publish_name}`;

      preview.searchParams.set('theme', 'light');
      preview.searchParams.set('template', 'true');
      preview.searchParams.set('thumbnail', 'true');
      return preview.toString();
    } catch {
      return null;
    }
  }, [template.publish_info, template.view_url]);

  // TemplatesProvider filters unresolvable templates already; this is the backstop so a card can never
  // render a link to a template the router would not resolve.
  if (!templateHref) return null;

  return (
    <>
      <Link
        aria-label={hambaftSiteOrigin ? `مشاهدهٔ قالب ${template.name}` : `View ${template.name} template`}
        aria-describedby={iframeUrl ? undefined : unavailableId}
        href={templateHref}
        className={'template-preview relative overflow-hidden'}
        style={{
          backgroundColor: category?.bg_color,
        }}
      >
        {iframeUrl ? (
          <>
            <iframe
              aria-hidden='true'
              tabIndex={-1}
              loading='lazy'
              src={iframeUrl}
              title={hambaftSiteOrigin ? `پیش‌نمایش قالب ${template.name}` : `${template.name} template preview`}
            />
            <div className='iframe-shadow' />
          </>
        ) : (
          <span id={unavailableId} className='flex aspect-video w-full items-center justify-center rounded-lg border border-border bg-background px-4 text-center text-sm text-text-secondary'>
            {hambaftSiteOrigin ? 'پیش‌نمایش در دسترس نیست' : 'Preview unavailable'}
          </span>
        )}
      </Link>
      <div className={'template-info'}>
        <div className={'template-creator'}>
          <CreatorAvatar src={template.creator.avatar_url} name={template.creator.name} />
          <div className={'right-info'}>
            <div className={'template-name'}>
              <Link href={templateHref}>{template.name}</Link>
            </div>
            <div className={'creator-name'}>
              {hambaftSiteOrigin ? `سازنده: ${template.creator.name}` : `by ${template.creator.name}`}
            </div>
          </div>
        </div>

        <div className={'template-desc'}>{template.description}</div>
      </div>
    </>
  );
}

export default TemplateItem;
