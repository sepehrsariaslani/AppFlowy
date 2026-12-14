import { TemplateSummary } from '@/lib/interface';

type TemplateLinkSource = Pick<TemplateSummary, 'publish_info' | 'view_url'>;

export function getTemplateViewUrl(template: TemplateLinkSource) {
  let publishedUrl: URL;
  try {
    publishedUrl = new URL(template.view_url);
  } catch {
    return null;
  }
  if ((publishedUrl.protocol !== 'https:' && publishedUrl.protocol !== 'http:') ||
      publishedUrl.username || publishedUrl.password) return null;

  const publishInfo = template.publish_info;

  if (!publishInfo) {
    return publishedUrl.toString();
  }

  publishedUrl.pathname = `/${publishInfo.namespace}/${publishInfo.publish_name}`;
  publishedUrl.search = '';

  return publishedUrl.toString();
}

export function getUseTemplateUrl(template: TemplateLinkSource) {
  const viewUrl = getTemplateViewUrl(template);
  if (!viewUrl) return null;
  const url = new URL(viewUrl);

  url.searchParams.set('action', 'duplicate');

  return url.toString();
}

export function getTemplateIframeUrl(template: TemplateLinkSource) {
  const viewUrl = getTemplateViewUrl(template);
  if (!viewUrl) return null;
  const url = new URL(viewUrl);

  url.searchParams.delete('v');
  url.searchParams.set('theme', 'light');
  url.searchParams.set('template', 'true');

  return url.toString();
}
