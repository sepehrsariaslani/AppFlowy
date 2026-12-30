export function handleBundledErrorCatalogRequest(request, response, path) {
  if (request.method !== 'GET' || path !== '/api/error-messages') return false;

  // Hambaft ships its reviewed error copy with the web client. A 204 tells the
  // optional client catalog loader to keep that bundled fallback without
  // treating the Cloud-only catalog endpoint as an unauthenticated request.
  response.writeHead(204, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  response.end();
  return true;
}
