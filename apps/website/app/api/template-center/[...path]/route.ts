import { webApplicationUrl } from '@/lib/web-application';

interface RouteContext {
  params: { path: string[] };
}

export async function GET(request: Request, { params }: RouteContext) {
  const cloudOrigin = process.env.APPFLOWY_CLOUD_URL || process.env.NEXT_PUBLIC_HAMBAFT_API_URL || webApplicationUrl;

  if (!cloudOrigin) {
    return Response.json({ message: 'Template service is not configured' }, { status: 503 });
  }

  const path = params.path.map((part) => encodeURIComponent(part)).join('/');
  const incoming = new URL(request.url);
  const target = `${cloudOrigin.replace(/\/$/, '')}/api/template-center/${path}${incoming.search}`;

  try {
    const response = await fetch(target, { cache: 'no-store' });
    const headers = new Headers();
    const contentType = response.headers.get('content-type');

    if (contentType) headers.set('content-type', contentType);
    headers.set('cache-control', 'no-store');
    return new Response(await response.arrayBuffer(), { status: response.status, headers });
  } catch {
    return Response.json({ message: 'Template service is unavailable' }, { status: 502 });
  }
}
