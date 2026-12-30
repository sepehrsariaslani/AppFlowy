import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';

import pg from 'pg';
import protobuf from 'protobufjs';
import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';
import { WebSocket } from 'ws';
import test from 'node:test';

const serviceDirectory = fileURLToPath(new URL('.', import.meta.url));
const databaseUrl = process.env.HAF_TEST_DATABASE_URL;
const { Pool } = pg;

function waitForProtocolMessage(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Timed out waiting for a realtime protocol message')), 5_000);
    const finish = (error, value) => {
      clearTimeout(timer);
      socket.off('message', onMessage);
      socket.off('error', onError);
      socket.off('close', onClose);
      if (error) reject(error);
      else resolve(value);
    };
    const onMessage = (data, isBinary) => {
      if (!isBinary) return;
      let decoded;
      try { decoded = RealtimeMessage.decode(data).collabMessage; } catch { return; }
      if (decoded && predicate(decoded)) finish(null, decoded);
    };
    const onError = (error) => finish(error);
    const onClose = () => finish(new Error('Realtime socket closed before the expected message'));
    socket.on('message', onMessage);
    socket.once('error', onError);
    socket.once('close', onClose);
  });
}

const proto = protobuf.loadSync(new URL('./collab-sync.proto', import.meta.url).pathname).resolveAll();
const RealtimeMessage = proto.lookupType('collab.RealtimeMessage');
const CollabBatchSyncRequest = proto.lookupType('collab.CollabBatchSyncRequest');
const CollabBatchSyncResponse = proto.lookupType('collab.CollabBatchSyncResponse');
const CollabDocStateParams = proto.lookupType('collab.CollabDocStateParams');

function availablePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function startSmtpCapture() {
  const messages = [];
  const server = createServer((socket) => {
    socket.setEncoding('utf8');
    socket.write('220 hambaft-test ESMTP\r\n');
    let buffer = '';
    let message = '';
    let inData = false;
    let authStep = 0;
    socket.on('data', (chunk) => {
      buffer += chunk;
      while (buffer.includes('\r\n')) {
        const boundary = buffer.indexOf('\r\n');
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push(message);
            message = '';
            socket.write('250 2.0.0 queued\r\n');
          } else {
            message += `${line.startsWith('..') ? line.slice(1) : line}\n`;
          }
          continue;
        }
        const command = line.split(' ')[0].toUpperCase();
        if (command === 'EHLO' || command === 'HELO') socket.write('250-hambaft-test\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
        else if (command === 'AUTH') {
          if (line.split(' ').length > 2) socket.write('235 2.7.0 authenticated\r\n');
          else {
            authStep = line.toUpperCase().includes('LOGIN') ? 1 : 2;
            socket.write(authStep === 1 ? '334 VXNlcm5hbWU6\r\n' : '334 \r\n');
          }
        } else if (authStep === 1) {
          authStep = 2;
          socket.write('334 UGFzc3dvcmQ6\r\n');
        } else if (authStep === 2) {
          authStep = 0;
          socket.write('235 2.7.0 authenticated\r\n');
        } else if (command === 'MAIL' || command === 'RCPT' || command === 'RSET' || command === 'NOOP') {
          socket.write('250 2.1.0 accepted\r\n');
        } else if (command === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (command === 'QUIT') {
          socket.write('221 2.0.0 bye\r\n');
          socket.end();
        } else socket.write('250 2.0.0 ok\r\n');
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, messages, port: server.address().port };
}

async function startConsoleGotrueCapture() {
  const server = createHttpServer((request, response) => {
    const isAdmin = request.headers.authorization === 'Bearer admin-console-token';
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({
      id: isAdmin ? '00000000-0000-4000-8000-000000000099' : '00000000-0000-4000-8000-000000000098',
      email: isAdmin ? 'admin@example.test' : 'member@example.test',
      role: isAdmin ? 'supabase_admin' : 'authenticated',
    }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function waitForServer(baseUrl, process, getLog) {
  const timeout = Date.now() + 10_000;
  while (Date.now() < timeout) {
    if (process.exitCode !== null) throw new Error(`Backend exited before readiness: ${getLog()}`);
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error(`Backend did not become ready: ${getLog()}`);
}

test('independent backend accepts separate accounts and persists an idempotent document sync', {
  skip: databaseUrl ? false : 'Set HAF_TEST_DATABASE_URL to an isolated disposable PostgreSQL database.',
}, async () => {
  const port = await availablePort();
  const smtp = await startSmtpCapture();
  const consoleGotrue = await startConsoleGotrueCapture();
  const jwtSecret = randomBytes(48).toString('base64url');
  const environment = {
    ...process.env,
    HAF_DATABASE_URL: databaseUrl,
    HAF_AUTH_JWT_SECRET: jwtSecret,
    HAF_AUTH_JWT_ISSUER: `http://127.0.0.1:${port}/gotrue`,
    HAF_AUTH_JWT_AUDIENCE: 'authenticated',
    HAF_AUTH_GOOGLE_CLIENT_ID: 'hambaft-test-google-client',
    HAF_AUTH_GOOGLE_CLIENT_SECRET: 'hambaft-test-google-secret',
    HAF_AUTH_GOOGLE_REDIRECT_URI: 'https://app.hambaft.ir/gotrue/callback',
    HAF_CONSOLE_GOTRUE_URL: consoleGotrue.url,
    HAF_MAILER_AUTOCONFIRM: 'true',
    HAF_SMTP_HOST: '127.0.0.1',
    HAF_SMTP_PORT: String(smtp.port),
    HAF_SMTP_SECURE: 'false',
    HAF_SMTP_USER: 'test-user',
    HAF_SMTP_PASSWORD: 'test-password',
    HAF_SMTP_FROM: 'Hambaft test <noreply@example.test>',
    HAF_WEB_BASE_URL: 'https://app.hambaft.ir',
    HAF_WEB_ORIGINS: 'https://app.hambaft.ir',
    PORT: String(port),
  };
  const migration = spawnSync(process.execPath, ['migrate.js'], { cwd: serviceDirectory, env: environment, encoding: 'utf8' });
  assert.equal(migration.status, 0, migration.stderr || migration.stdout);
  const repeatMigration = spawnSync(process.execPath, ['migrate.js'], { cwd: serviceDirectory, env: environment, encoding: 'utf8' });
  assert.equal(repeatMigration.status, 0, repeatMigration.stderr || repeatMigration.stdout);

  const backend = spawn(process.execPath, ['server.js'], { cwd: serviceDirectory, env: environment, stdio: ['ignore', 'ignore', 'pipe'] });
  let serverLog = '';
  backend.stderr.setEncoding('utf8');
  backend.stderr.on('data', (chunk) => { serverLog = `${serverLog}${chunk}`.slice(-4000); });
  const baseUrl = `http://127.0.0.1:${port}`;

  const api = async (path, { method = 'GET', token, body, raw, acceptLanguage, origin } = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(acceptLanguage ? { 'accept-language': acceptLanguage } : {}),
        ...(origin ? { origin } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(raw ? { 'content-type': 'application/octet-stream' } : {}),
      },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    });
    const contentType = response.headers.get('content-type') ?? '';
    return { status: response.status, data: contentType.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
  };

  try {
    await waitForServer(baseUrl, backend, () => serverLog);
    const serverInfo = await api('/api/server-info');
    assert.equal(serverInfo.status, 200);
    assert.equal(serverInfo.data.data.self_hosted, true);
    assert.equal(serverInfo.data.data.limit, undefined);
    assert.equal(serverInfo.data.data.enable_atomic_document_creation, true);
    const providers = await api('/api/server-info/auth-providers');
    assert.deepEqual(providers.data.data.providers, ['email', 'google']);
    assert.equal(providers.data.data.signup_disabled, false);
    const gotrueSettings = await api('/gotrue/settings');
    assert.equal(gotrueSettings.status, 200);
    assert.equal(gotrueSettings.data.external.google, true);

    const analyticsBefore = await api('/api/admin/analytics?days=7&group=target', { token: 'admin-console-token' });
    assert.equal(analyticsBefore.status, 200, JSON.stringify(analyticsBefore.data));
    const priorLibraryClicks = Number(analyticsBefore.data.data.rows.find((row) => row.key === 'database-library')?.clicks ?? 0);
    const routeTargetBefore = await api('/api/admin/analytics?days=7&group=route-target', { token: 'admin-console-token' });
    assert.equal(routeTargetBefore.status, 200, JSON.stringify(routeTargetBefore.data));
    const priorPairClicks = Number(routeTargetBefore.data.data.rows.find((row) => row.route_key === 'database-library' && row.target_key === 'database-library')?.clicks ?? 0);
    const namedAnalyticsClick = await api('/api/analytics/events', {
      method: 'POST',
      origin: 'https://app.hambaft.ir',
      body: {
        event_type: 'click',
        route_key: 'database-library',
        placement_key: 'navigation',
        control_type: 'button',
        target_key: 'database-library',
      },
    });
    assert.equal(namedAnalyticsClick.status, 202, JSON.stringify(namedAnalyticsClick.data));
    const analyticsAfter = await api('/api/admin/analytics?days=7&group=target', { token: 'admin-console-token' });
    assert.equal(analyticsAfter.status, 200, JSON.stringify(analyticsAfter.data));
    const libraryClicks = Number(analyticsAfter.data.data.rows.find((row) => row.key === 'database-library')?.clicks ?? 0);
    assert.equal(libraryClicks, priorLibraryClicks + 1);
    const routeTargetAnalytics = await api('/api/admin/analytics?days=7&group=route-target', { token: 'admin-console-token' });
    assert.equal(routeTargetAnalytics.status, 200, JSON.stringify(routeTargetAnalytics.data));
    assert.equal(
      Number(routeTargetAnalytics.data.data.rows.find((row) => row.route_key === 'database-library' && row.target_key === 'database-library')?.clicks ?? 0),
      priorPairClicks + 1,
    );

    const signup = async (name, email = `${randomUUID()}@example.test`, workspaceName = `${name} workspace`) => {
      const response = await api('/gotrue/signup', {
        method: 'POST',
        body: {
          email,
          password: 'a-valid-test-password-2026',
          data: { name, hambaft_onboarding: { version: 1, workspace_name: workspaceName } },
        },
      });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      assert.equal(typeof response.data.access_token, 'string');
      return response.data.access_token;
    };

    const firstWorkspaceName = 'First User workspace';
    const firstToken = await signup('First User', `${randomUUID()}@example.test`, firstWorkspaceName);
    const secondEmail = `${randomUUID()}@example.test`;
    const secondToken = await signup('Second User', secondEmail);
    const supportSearchMarker = randomUUID();
    const supportTicket = await api('/api/user/support/tickets', {
      method: 'POST',
      token: firstToken,
      body: { subject: `Unable to invite a teammate ${supportSearchMarker}`, category: 'bug', message: 'The invitation button returns an error.' },
    });
    assert.equal(supportTicket.status, 201, JSON.stringify(supportTicket.data));
    assert.equal(supportTicket.data.data.priority, undefined);
    const regularUserAdminRequest = await api('/api/admin/support/tickets', { token: firstToken });
    assert.equal(regularUserAdminRequest.status, 403);
    const supportQueue = await api('/api/admin/support/tickets', { token: 'admin-console-token' });
    assert.equal(supportQueue.status, 200, JSON.stringify(supportQueue.data));
    const supportTicketId = supportTicket.data.data.ticket_id;
    assert.equal(supportQueue.data.data.page, 1);
    assert.equal(supportQueue.data.data.page_size, 50);
    assert.equal(typeof supportQueue.data.data.total_count, 'number');
    assert.equal(typeof supportQueue.data.data.total_pages, 'number');
    const queuedSupportTicket = supportQueue.data.data.tickets.find((ticket) => ticket.ticket_id === supportTicketId);
    assert.ok(queuedSupportTicket, 'the current user ticket should be present in the admin queue');
    assert.equal(queuedSupportTicket.priority, 'normal');
    assert.equal(queuedSupportTicket.assigned_email, null);
    const searchedSupportQueue = await api(`/api/admin/support/tickets?q=${encodeURIComponent(supportSearchMarker)}`, { token: 'admin-console-token' });
    assert.equal(searchedSupportQueue.status, 200, JSON.stringify(searchedSupportQueue.data));
    assert.deepEqual(searchedSupportQueue.data.data.tickets.map((ticket) => ticket.ticket_id), [supportTicketId]);
    assert.equal(searchedSupportQueue.data.data.total_count, 1);
    const invalidSupportSearch = await api(`/api/admin/support/tickets?q=${'x'.repeat(121)}`, { token: 'admin-console-token' });
    assert.equal(invalidSupportSearch.status, 400);
    const invalidSupportPage = await api('/api/admin/support/tickets?page=0', { token: 'admin-console-token' });
    assert.equal(invalidSupportPage.status, 400);
    const supportPriority = await api(`/api/admin/support/tickets/${supportTicketId}/priority`, {
      method: 'PATCH', token: 'admin-console-token', body: { priority: 'urgent' },
    });
    assert.equal(supportPriority.status, 200, JSON.stringify(supportPriority.data));
    assert.equal(supportPriority.data.data.priority, 'urgent');
    const supportAssignment = await api(`/api/admin/support/tickets/${supportTicketId}/assign-to-me`, {
      method: 'POST', token: 'admin-console-token',
    });
    assert.equal(supportAssignment.status, 200, JSON.stringify(supportAssignment.data));
    assert.equal(supportAssignment.data.data.assigned_email, 'admin@example.test');
    const supportDetail = await api(`/api/admin/support/tickets/${supportTicketId}`, { token: 'admin-console-token' });
    assert.equal(supportDetail.status, 200, JSON.stringify(supportDetail.data));
    assert.deepEqual(supportDetail.data.data.updates.map((update) => update.update_type), ['priority', 'assignment']);
    assert.equal(supportDetail.data.data.updates[0].new_value, 'urgent');
    assert.equal(supportDetail.data.data.updates[1].new_value, 'admin@example.test');
    const supportUserDetail = await api(`/api/user/support/tickets/${supportTicketId}`, { token: firstToken });
    assert.equal(supportUserDetail.status, 200, JSON.stringify(supportUserDetail.data));
    assert.equal(supportUserDetail.data.data.assigned_email, undefined);
    assert.equal(supportUserDetail.data.data.updates, undefined);
    const firstInfo = await api('/api/user/workspace', { token: firstToken });
    const secondInfo = await api('/api/user/workspace', { token: secondToken });
    assert.equal(firstInfo.status, 200, JSON.stringify(firstInfo.data));
    assert.equal(secondInfo.status, 200, JSON.stringify(secondInfo.data));
    const firstWorkspace = firstInfo.data.data.visiting_workspace.workspace_id;
    const secondWorkspace = secondInfo.data.data.visiting_workspace.workspace_id;
    assert.notEqual(firstWorkspace, secondWorkspace);
    const registeredProfile = await api('/api/user/profile', { token: firstToken });
    assert.equal(registeredProfile.data.data.name, 'First User');
    assert.equal(registeredProfile.data.data.metadata.hambaft_onboarding.workspace_name, firstWorkspaceName);
    const workspaceRename = await api('/api/workspace', {
      method: 'PATCH', token: firstToken,
      body: { workspace_id: firstWorkspace, workspace_name: firstWorkspaceName },
    });
    assert.equal(workspaceRename.status, 200);
    const completedOnboarding = await api('/api/user/update', {
      method: 'POST', token: firstToken,
      body: { name: 'First User', metadata: { hambaft_onboarding: { version: 1, complete: true } } },
    });
    assert.equal(completedOnboarding.status, 200);
    const finalizedProfile = await api('/api/user/profile', { token: firstToken });
    assert.equal(finalizedProfile.data.data.metadata.hambaft_onboarding.complete, true);
    const finalizedWorkspace = await api('/api/user/workspace', { token: firstToken });
    assert.equal(finalizedWorkspace.data.data.visiting_workspace.workspace_name, firstWorkspaceName);

    const sharedWithMe = await api(`/api/sharing/workspace/${firstWorkspace}/view/${firstWorkspace}?depth=50`, { token: firstToken });
    assert.equal(sharedWithMe.status, 200, JSON.stringify(sharedWithMe.data));
    assert.deepEqual(sharedWithMe.data.data.children, []);
    const initialOutline = await api(`/api/workspace/${firstWorkspace}/view/${firstWorkspace}?depth=6`, { token: firstToken });
    assert.equal(initialOutline.status, 200, JSON.stringify(initialOutline.data));
    const initialSpace = initialOutline.data.data.children.find((view) => view.is_space);
    const initialPage = initialSpace?.children?.[0];
    assert.equal(initialPage?.layout, 0);
    assert.equal(initialPage?.name, 'اولین یادداشت من');

    const emptyComments = await api(`/api/workspace/${firstWorkspace}/document/${initialPage.view_id}/inline-comment`, { token: firstToken });
    assert.equal(emptyComments.status, 200, JSON.stringify(emptyComments.data));
    assert.deepEqual(emptyComments.data.data.comments, []);
    const emptyReactions = await api(`/api/workspace/${firstWorkspace}/document/${initialPage.view_id}/inline-comment/reaction`, { token: firstToken });
    assert.equal(emptyReactions.status, 200, JSON.stringify(emptyReactions.data));
    assert.deepEqual(emptyReactions.data.data.reactions, []);

    const initialPageView = await api(`/api/workspace/${firstWorkspace}/page-view/${initialPage.view_id}`, { token: firstToken });
    assert.equal(initialPageView.status, 200, JSON.stringify(initialPageView.data));
    const document = new Y.Doc({ guid: initialPage.view_id });
    try {
      Y.applyUpdate(document, Uint8Array.from(initialPageView.data.data.data.encoded_collab));
      const documentRoot = document.getMap('data').get('document');
      assert.ok(documentRoot instanceof Y.Map);
      const metadata = documentRoot.get('meta');
      assert.ok(metadata instanceof Y.Map);
      const textMap = metadata.get('text_map');
      assert.ok(textMap instanceof Y.Map);
      const paragraphText = [...textMap.values()].filter((value) => value instanceof Y.Text).at(-1);
      assert.ok(paragraphText instanceof Y.Text);
      paragraphText.insert(0, 'signup-created documents are writable');

      const update = CollabBatchSyncRequest.encode({
        items: [{ objectId: initialPage.view_id, collabType: 0, compression: 0, docState: Y.encodeStateAsUpdate(document) }],
        responseCompression: 0,
      }).finish();
      const savedPage = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: firstToken, raw: update,
      });
      assert.equal(savedPage.status, 200, `${JSON.stringify(savedPage.data)}\n${serverLog}`);
      assert.equal(CollabBatchSyncResponse.decode(savedPage.data).results[0].error, '');
    } finally {
      document.destroy();
    }

    const reloadedPage = await api(`/api/workspace/${firstWorkspace}/page-view/${initialPage.view_id}`, { token: firstToken });
    assert.equal(reloadedPage.status, 200, JSON.stringify(reloadedPage.data));
    const reloadedDocument = new Y.Doc({ guid: initialPage.view_id });
    try {
      Y.applyUpdate(reloadedDocument, Uint8Array.from(reloadedPage.data.data.data.encoded_collab));
      const reloadedRoot = reloadedDocument.getMap('data').get('document');
      const reloadedTextMap = reloadedRoot.get('meta').get('text_map');
      assert.ok([...reloadedTextMap.values()].some((value) => value instanceof Y.Text && value.toString() === 'signup-created documents are writable'));
    } finally {
      reloadedDocument.destroy();
    }

    const blobView = randomUUID();
    const uploadedContent = Buffer.from('Hambaft attachment test');
    const uploadedBlob = await api(`/api/file_storage/${firstWorkspace}/v1/blob/${blobView}`, {
      method: 'PUT', token: firstToken, raw: uploadedContent,
    });
    assert.equal(uploadedBlob.status, 200, JSON.stringify(uploadedBlob.data));
    const uploadedFileId = uploadedBlob.data.data.file_id;
    assert.equal(typeof uploadedFileId, 'string');
    const downloadedBlob = await api(`/api/file_storage/${firstWorkspace}/v1/blob/${blobView}/${uploadedFileId}`);
    assert.equal(downloadedBlob.status, 200);
    assert.deepEqual(downloadedBlob.data, uploadedContent);
    const rangedBlob = await fetch(`${baseUrl}/api/file_storage/${firstWorkspace}/v1/blob/${blobView}/${uploadedFileId}`, {
      headers: { range: 'bytes=0-6' },
    });
    assert.equal(rangedBlob.status, 206);
    assert.equal(rangedBlob.headers.get('content-range'), `bytes 0-6/${uploadedContent.length}`);
    assert.deepEqual(Buffer.from(await rangedBlob.arrayBuffer()), uploadedContent.subarray(0, 7));
    const blobMetadata = await api(`/api/file_storage/${firstWorkspace}/v1/metadata/${blobView}/${uploadedFileId}`, { token: firstToken });
    assert.equal(blobMetadata.status, 200);
    assert.equal(blobMetadata.data.data.file_size, uploadedContent.length);
    assert.equal(blobMetadata.data.data.file_type, 'application/octet-stream');
    const unauthorizedBlobWrite = await api(`/api/file_storage/${firstWorkspace}/v1/blob/${blobView}`, {
      method: 'PUT', token: secondToken, raw: Buffer.from('must not be stored'),
    });
    assert.equal(unauthorizedBlobWrite.status, 404);

    const uploadView = randomUUID();
    const uploadFileId = randomUUID();
    const firstPart = Buffer.from('multipart ');
    const secondPart = Buffer.from('attachment');
    const uploadSession = await api(`/api/file_storage/${firstWorkspace}/create_upload`, {
      method: 'POST', token: firstToken,
      body: { file_id: uploadFileId, parent_dir: uploadView, content_type: 'text/plain', file_size: firstPart.length + secondPart.length },
    });
    assert.equal(uploadSession.status, 200, JSON.stringify(uploadSession.data));
    const uploadId = uploadSession.data.data.upload_id;
    const partOne = await api(`/api/file_storage/${firstWorkspace}/upload_part/${uploadView}/${uploadFileId}/${uploadId}/1`, {
      method: 'PUT', token: firstToken, raw: firstPart,
    });
    const partTwo = await api(`/api/file_storage/${firstWorkspace}/upload_part/${uploadView}/${uploadFileId}/${uploadId}/2`, {
      method: 'PUT', token: firstToken, raw: secondPart,
    });
    assert.equal(partOne.status, 200);
    assert.equal(partTwo.status, 200);
    const uploadedParts = await api(`/api/file_storage/${firstWorkspace}/upload_parts/${uploadView}/${uploadFileId}/${uploadId}`, { token: firstToken });
    assert.equal(uploadedParts.data.data.parts.length, 2);
    const multipartCompleteBody = {
      file_id: uploadFileId, parent_dir: uploadView, upload_id: uploadId,
      parts: uploadedParts.data.data.parts,
    };
    const completedUpload = await api(`/api/file_storage/${firstWorkspace}/complete_upload`, {
      method: 'PUT', token: firstToken, body: multipartCompleteBody,
    });
    assert.equal(completedUpload.status, 200, JSON.stringify(completedUpload.data));
    const completedBlob = await api(`/api/file_storage/${firstWorkspace}/v1/blob/${uploadView}/${uploadFileId}`);
    assert.deepEqual(completedBlob.data, Buffer.concat([firstPart, secondPart]));
    const completedUploadRetry = await api(`/api/file_storage/${firstWorkspace}/complete_upload`, {
      method: 'PUT', token: firstToken, body: multipartCompleteBody,
    });
    assert.equal(completedUploadRetry.status, 200);
    const workspaceFileUsage = await api(`/api/file_storage/${firstWorkspace}/usage`, { token: firstToken });
    assert.equal(workspaceFileUsage.data.data.consumed_capacity, uploadedContent.length + firstPart.length + secondPart.length);
    const workspaceBlobs = await api(`/api/file_storage/${firstWorkspace}/blobs`, { token: firstToken });
    assert.equal(workspaceBlobs.data.data.length, 2);
    const removedBlob = await api(`/api/file_storage/${firstWorkspace}/v1/blob/${blobView}/${uploadedFileId}`, {
      method: 'DELETE', token: firstToken,
    });
    assert.equal(removedBlob.status, 200);
    const missingBlob = await api(`/api/file_storage/${firstWorkspace}/v1/blob/${blobView}/${uploadedFileId}`);
    assert.equal(missingBlob.status, 404);

    const members = await api(`/api/workspace/${firstWorkspace}/member`, { token: firstToken });
    assert.equal(members.status, 200, JSON.stringify(members.data));
    assert.equal(members.data.data.length, 1);
    assert.equal(members.data.data[0].role, 'Owner');
    assert.equal(members.data.data[0].uid, firstInfo.data.data.visiting_workspace.owner_uid);
    const forbiddenMembers = await api(`/api/workspace/${firstWorkspace}/member`, { token: secondToken });
    assert.equal(forbiddenMembers.status, 404);
    const addMember = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'PUT', token: firstToken, body: { email: secondEmail, role: 'Member' },
    });
    assert.equal(addMember.status, 200, JSON.stringify(addMember.data));
    const joinedMembers = await api(`/api/workspace/${firstWorkspace}/member`, { token: firstToken });
    assert.equal(joinedMembers.data.data.length, 2);
    assert.equal(joinedMembers.data.data.find((member) => member.email === secondEmail)?.role, 'Member');
    const unknownMember = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'PUT', token: firstToken, body: { email: `${randomUUID()}@example.test`, role: 'Member' },
    });
    assert.equal(unknownMember.status, 404);
    const invalidMemberRole = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'PUT', token: firstToken, body: { email: secondEmail, role: 'Owner' },
    });
    assert.equal(invalidMemberRole.status, 400);
    const memberSpaces = await api(`/api/workspace/${firstWorkspace}/spaces`, { token: secondToken });
    assert.equal(memberSpaces.status, 200, JSON.stringify(memberSpaces.data));
    assert.equal(memberSpaces.data.data.spaces.length, 1);
    const ownerCannotLeave = await api(`/api/workspace/${firstWorkspace}/leave`, { method: 'POST', token: firstToken });
    assert.equal(ownerCannotLeave.status, 409);
    const nonOwnerAdd = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'PUT', token: secondToken, body: { email: secondEmail, role: 'Guest' },
    });
    assert.equal(nonOwnerAdd.status, 403);
    const nonOwnerDelete = await api(`/api/workspace/${firstWorkspace}`, { method: 'DELETE', token: secondToken });
    assert.equal(nonOwnerDelete.status, 403);
    const leaveWorkspace = await api(`/api/workspace/${firstWorkspace}/leave`, { method: 'POST', token: secondToken });
    assert.equal(leaveWorkspace.status, 200, JSON.stringify(leaveWorkspace.data));
    const leftMemberList = await api(`/api/workspace/${firstWorkspace}/member`, { token: secondToken });
    assert.equal(leftMemberList.status, 404);
    const deleteOwnedWorkspace = await api(`/api/workspace/${secondWorkspace}`, { method: 'DELETE', token: secondToken });
    assert.equal(deleteOwnedWorkspace.status, 200, JSON.stringify(deleteOwnedWorkspace.data));

    const invitedEmail = `${randomUUID()}@example.test`;
    const sendInvite = await api(`/api/workspace/${firstWorkspace}/invite`, {
      method: 'POST', token: firstToken, body: [{ email: invitedEmail, role: 'Member' }],
    });
    assert.equal(sendInvite.status, 200, JSON.stringify(sendInvite.data));
    const firstInviteId = smtp.messages.at(-1)?.match(/invited_id(?:=3D|=)([0-9a-f-]{36})/)?.[1];
    assert.ok(firstInviteId, 'The invitation email must include a usable acceptance link.');
    assert.match(smtp.messages.at(-1), new RegExp(invitedEmail));
    const pendingMembers = await api(`/api/workspace/${firstWorkspace}/member?include_pending=true`, { token: firstToken });
    assert.equal(pendingMembers.data.data.some((member) => member.email === invitedEmail && member.is_pending_invitation), true);
    const revokePending = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'DELETE', token: firstToken, body: [invitedEmail],
    });
    assert.equal(revokePending.status, 200, JSON.stringify(revokePending.data));
    const revokedInvitation = await api(`/api/workspace/invite/${firstInviteId}`, { token: firstToken });
    assert.equal(revokedInvitation.status, 400);
    assert.equal(revokedInvitation.data.code, 1068);
    const resendInvite = await api(`/api/workspace/${firstWorkspace}/invite`, {
      method: 'POST', token: firstToken, body: [{ email: invitedEmail, role: 'Member' }],
    });
    assert.equal(resendInvite.status, 200, JSON.stringify(resendInvite.data));
    const inviteId = smtp.messages.at(-1)?.match(/invited_id(?:=3D|=)([0-9a-f-]{36})/)?.[1];
    assert.ok(inviteId);
    assert.notEqual(inviteId, firstInviteId);
    const wrongAccountInvitation = await api(`/api/workspace/invite/${inviteId}`, { token: firstToken });
    assert.equal(wrongAccountInvitation.status, 403);
    assert.equal(wrongAccountInvitation.data.code, 1041);
    const invitedToken = await signup('Invited User', invitedEmail);
    const invitation = await api(`/api/workspace/invite/${inviteId}`, { token: invitedToken });
    assert.equal(invitation.status, 200, JSON.stringify(invitation.data));
    assert.equal(invitation.data.data.status, 'Pending');
    assert.equal(invitation.data.data.workspace_id, firstWorkspace);
    const acceptedInvitation = await api(`/api/workspace/accept-invite/${inviteId}`, { method: 'POST', token: invitedToken });
    assert.equal(acceptedInvitation.status, 200, JSON.stringify(acceptedInvitation.data));
    const inviteeWorkspaces = await api('/api/workspace', { token: invitedToken });
    assert.equal(inviteeWorkspaces.data.data.some((item) => item.workspace_id === firstWorkspace), true);
    const acceptedInvitationDetails = await api(`/api/workspace/invite/${inviteId}`, { token: invitedToken });
    assert.equal(acceptedInvitationDetails.data.data.status, 'Accepted');
    const repeatAcceptance = await api(`/api/workspace/accept-invite/${inviteId}`, { method: 'POST', token: invitedToken });
    assert.equal(repeatAcceptance.status, 200);
    const removeAcceptedMember = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'DELETE', token: firstToken, body: [invitedEmail],
    });
    assert.equal(removeAcceptedMember.status, 200, JSON.stringify(removeAcceptedMember.data));
    const reusedAcceptedInvitation = await api(`/api/workspace/accept-invite/${inviteId}`, { method: 'POST', token: invitedToken });
    assert.equal(reusedAcceptedInvitation.status, 409);
    assert.equal(reusedAcceptedInvitation.data.code, 1068);
    const rejoinMember = await api(`/api/workspace/${firstWorkspace}/member`, {
      method: 'PUT', token: firstToken, body: { email: invitedEmail, role: 'Member' },
    });
    assert.equal(rejoinMember.status, 200, JSON.stringify(rejoinMember.data));

    const publicDatabaseId = randomUUID();
    const privateDatabaseId = randomUUID();
    const publicRowId = randomUUID();
    const secondaryRowId = randomUUID();
    const privateRowId = randomUUID();
    const publicContainerId = randomUUID();
    const publicGridId = randomUUID();
    const publicFormId = randomUUID();
    const privateContainerId = randomUUID();
    const privateGridId = randomUUID();
    const seedPool = new Pool({ connectionString: databaseUrl });
    try {
      const ownerId = firstInfo.data.data.user_profile.uuid;
      const seedPage = (viewId, parentViewId, layout, name, databaseId, isContainer, isPrivate, position) =>
        seedPool.query(
          `INSERT INTO hambaft_core.pages
             (view_id, workspace_id, parent_view_id, layout, name, extra, is_private, position, created_by, last_edited_by)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $9)`,
          [viewId, firstWorkspace, parentViewId, layout, name,
            JSON.stringify({ database_id: databaseId, is_database_container: isContainer, embedded: false }),
            isPrivate, position, ownerId]
        );
      await seedPage(publicContainerId, firstWorkspace, 0, 'Public database', publicDatabaseId, true, false, -200);
      await seedPage(publicGridId, publicContainerId, 1, 'Grid', publicDatabaseId, false, false, -100);
      await seedPage(publicFormId, publicContainerId, 9, 'Form', publicDatabaseId, false, false, -90);
      await seedPage(privateContainerId, firstWorkspace, 0, 'Private database', privateDatabaseId, true, true, -50);
      await seedPage(privateGridId, privateContainerId, 1, 'Private grid', privateDatabaseId, false, true, -25);
    } finally {
      await seedPool.end();
    }
    const databasePageOne = await api(`/api/workspace/${firstWorkspace}/database?offset=0&limit=1`, { token: firstToken });
    assert.equal(databasePageOne.status, 200, JSON.stringify(databasePageOne.data));
    assert.equal(databasePageOne.data.data.databases.length, 1);
    assert.equal(databasePageOne.data.data.databases[0].database_id, publicDatabaseId);
    assert.deepEqual(databasePageOne.data.data.databases[0].views.map((view) => view.is_container), [true, false, false]);
    assert.equal(databasePageOne.data.data.databases[0].views.some((view) => view.layout === 9), true);
    assert.equal(databasePageOne.data.data.has_more, true);
    const databasePageTwo = await api(`/api/workspace/${firstWorkspace}/database?offset=1&limit=1`, { token: firstToken });
    assert.equal(databasePageTwo.status, 200, JSON.stringify(databasePageTwo.data));
    assert.equal(databasePageTwo.data.data.databases[0].database_id, privateDatabaseId);
    assert.equal(databasePageTwo.data.data.has_more, false);
    const memberDatabaseCatalog = await api(`/api/workspace/${firstWorkspace}/database?offset=0&limit=200`, { token: invitedToken });
    assert.equal(memberDatabaseCatalog.status, 200, JSON.stringify(memberDatabaseCatalog.data));
    assert.deepEqual(memberDatabaseCatalog.data.data.databases.map((database) => database.database_id), [publicDatabaseId]);
    assert.equal(memberDatabaseCatalog.data.data.has_more, false);
    const invalidDatabasePageSize = await api(`/api/workspace/${firstWorkspace}/database?offset=0&limit=201`, { token: firstToken });
    assert.equal(invalidDatabasePageSize.status, 400);
    const unauthenticatedDatabaseCatalog = await api(`/api/workspace/${firstWorkspace}/database?offset=0&limit=1`);
    assert.equal(unauthenticatedDatabaseCatalog.status, 401);

    const databaseDocument = new Y.Doc({ guid: publicDatabaseId });
    try {
      const database = new Y.Map();
      database.set('id', publicDatabaseId);
      const titleField = new Y.Map();
      titleField.set('id', 'title-field');
      titleField.set('name', 'Title');
      titleField.set('ty', 0);
      titleField.set('is_primary', true);
      database.set('fields', new Y.Map([['title-field', titleField]]));
      const databaseView = new Y.Map();
      const rowOrders = new Y.Array();
      rowOrders.push([{ id: publicRowId, height: 60 }]);
      databaseView.set('row_orders', rowOrders);
      databaseView.set('is_inline', true);
      const secondaryView = new Y.Map();
      const secondaryOrders = new Y.Array();
      secondaryOrders.push([{ id: secondaryRowId, height: 60 }]);
      secondaryView.set('row_orders', secondaryOrders);
      secondaryView.set('is_inline', false);
      database.set('views', new Y.Map([[publicFormId, databaseView], [publicGridId, secondaryView]]));
      databaseDocument.getMap('data').set('database', database);
      const databaseUpdate = Y.encodeStateAsUpdate(databaseDocument);
      const batchRequest = CollabBatchSyncRequest.encode({
        items: [{ objectId: publicDatabaseId, collabType: 1, compression: 0, docState: databaseUpdate }],
        responseCompression: 0,
      }).finish();
      const savedDatabase = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: firstToken, raw: batchRequest,
      });
      assert.equal(savedDatabase.status, 200);
      const batchResponse = CollabBatchSyncResponse.decode(savedDatabase.data);
      assert.equal(batchResponse.results[0].error, '');
      assert.ok(batchResponse.results[0].messageId);

      const rowDocument = new Y.Doc({ guid: publicRowId });
      const row = new Y.Map();
      const cells = new Y.Map();
      cells.set('title-field', new Y.Map([['data', 'Shared roadmap']]));
      row.set('id', publicRowId);
      row.set('database_id', publicDatabaseId);
      row.set('cells', cells);
      rowDocument.getMap('data').set('data', row);
      rowDocument.getMap('data').set('meta', new Y.Map([[uuidv5('is_document_empty', publicRowId), false]]));
      const rowBatch = CollabBatchSyncRequest.encode({
        items: [{ objectId: publicRowId, collabType: 4, compression: 0, docState: Y.encodeStateAsUpdate(rowDocument) }],
        responseCompression: 0,
      }).finish();
      const savedRow = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: firstToken, raw: rowBatch,
      });
      assert.equal(savedRow.status, 200);
      const rowBatchResponse = CollabBatchSyncResponse.decode(savedRow.data);
      assert.equal(rowBatchResponse.results[0].error, '');

      const secondaryRowDocument = new Y.Doc({ guid: secondaryRowId });
      const secondaryRow = new Y.Map();
      secondaryRow.set('id', secondaryRowId);
      secondaryRow.set('database_id', publicDatabaseId);
      secondaryRow.set('cells', new Y.Map([['title-field', new Y.Map([['data', 'Secondary view row']])]]));
      secondaryRowDocument.getMap('data').set('data', secondaryRow);
      const secondaryRowBatch = CollabBatchSyncRequest.encode({
        items: [{ objectId: secondaryRowId, collabType: 4, compression: 0, docState: Y.encodeStateAsUpdate(secondaryRowDocument) }],
        responseCompression: 0,
      }).finish();
      const savedSecondaryRow = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: firstToken, raw: secondaryRowBatch,
      });
      assert.equal(savedSecondaryRow.status, 200, JSON.stringify(savedSecondaryRow.data));
      assert.equal(CollabBatchSyncResponse.decode(savedSecondaryRow.data).results[0].error, '');
      secondaryRowDocument.destroy();

      const listedRows = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row`, { token: invitedToken });
      assert.equal(listedRows.status, 200, JSON.stringify(listedRows.data));
      assert.deepEqual(listedRows.data.data, [{ id: publicRowId }]);
      const listedFields = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, { token: invitedToken });
      assert.equal(listedFields.status, 200, JSON.stringify(listedFields.data));
      assert.deepEqual(listedFields.data.data, [
        { id: 'title-field', name: 'Title', field_type: 'RichText', type_option: {}, is_primary: true },
      ]);
      const rowDetails = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${publicRowId}`,
        { token: invitedToken }
      );
      assert.equal(rowDetails.status, 200, JSON.stringify(rowDetails.data));
      assert.deepEqual(rowDetails.data.data, [{
        id: publicRowId,
        cells: { 'title-field': { data: 'Shared roadmap' } },
        has_doc: true,
        doc: null,
      }]);
      const invalidRowDetailId = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=invalid`,
        { token: invitedToken }
      );
      assert.equal(invalidRowDetailId.status, 400);
      const rowDocumentId = uuidv5('document_id', publicRowId);
      const initialRowDocument = await api(
        `/api/workspace/v1/${firstWorkspace}/collab/${rowDocumentId}?collab_type=0`,
        { token: firstToken }
      );
      assert.equal(initialRowDocument.status, 200, JSON.stringify(initialRowDocument.data));
      const rowPageDocument = new Y.Doc({ guid: rowDocumentId });
      Y.applyUpdate(rowPageDocument, Uint8Array.from(initialRowDocument.data.data.doc_state));
      const rowDocumentStateVector = Y.encodeStateVector(rowPageDocument);
      const pageRoot = rowPageDocument.getMap('data').get('document');
      const blocks = pageRoot.get('blocks');
      const metadata = pageRoot.get('meta');
      const pageBlock = blocks.get(pageRoot.get('page_id'));
      const children = metadata.get('children_map').get(pageBlock.get('children'));
      const paragraph = blocks.get(children.get(0));
      metadata.get('text_map').get(paragraph.get('external_id')).insert(0, 'Row document body');
      const rowDocumentSync = CollabBatchSyncRequest.encode({
        items: [{ objectId: rowDocumentId, collabType: 0, compression: 0,
          sv: rowDocumentStateVector, docState: Y.encodeStateAsUpdate(rowPageDocument, rowDocumentStateVector) }],
        responseCompression: 0,
      }).finish();
      const savedRowDocument = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: firstToken, raw: rowDocumentSync,
      });
      assert.equal(savedRowDocument.status, 200);
      assert.equal(CollabBatchSyncResponse.decode(savedRowDocument.data).results[0].error, '');
      const rowDocumentExists = await api(
        `/api/workspace/${firstWorkspace}/collab/${publicRowId}/row-document-collab-exists`,
        { token: invitedToken }
      );
      assert.deepEqual(rowDocumentExists.data.data, { exists: true });
      const rowDetailsWithDocument = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${publicRowId}&with_doc=true`,
        { token: invitedToken }
      );
      assert.equal(rowDetailsWithDocument.status, 200, JSON.stringify(rowDetailsWithDocument.data));
      assert.equal(rowDetailsWithDocument.data.data[0].doc, 'Row document body', JSON.stringify(rowDetailsWithDocument.data));
      const readRowDocument = await api(
        `/api/workspace/v1/${firstWorkspace}/collab/${rowDocumentId}?collab_type=0`,
        { token: invitedToken }
      );
      assert.equal(readRowDocument.status, 200, JSON.stringify(readRowDocument.data));
      const readRow = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicRowId}?collab_type=4`, { token: invitedToken });
      assert.equal(readRow.status, 200, JSON.stringify(readRow.data));
      const persistedRow = new Y.Doc({ guid: publicRowId });
      try {
        Y.applyUpdate(persistedRow, Uint8Array.from(readRow.data.data.doc_state));
        assert.equal(persistedRow.getMap('data').get('data').get('database_id'), publicDatabaseId);
      } finally {
        persistedRow.destroy();
        rowPageDocument.destroy();
        rowDocument.destroy();
      }

      const readDatabase = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicDatabaseId}?collab_type=1`, { token: invitedToken });
      assert.equal(readDatabase.status, 200, JSON.stringify(readDatabase.data));
      const restoreState = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/restore-state`, { token: invitedToken });
      assert.equal(restoreState.status, 200, JSON.stringify(restoreState.data));
      assert.deepEqual(restoreState.data.data, {
        database_restore_id: null,
        version: readDatabase.data.data.collab_version,
      });
      const persistedDatabase = new Y.Doc({ guid: publicDatabaseId });
      try {
        Y.applyUpdate(persistedDatabase, Uint8Array.from(readDatabase.data.data.doc_state));
        assert.equal(persistedDatabase.getMap('data').get('database').get('id'), publicDatabaseId);
      } finally {
        persistedDatabase.destroy();
      }

      const createdRowId = randomUUID();
      const defaultRowCommand = {
        schema_version: 'v1',
        request_id: randomUUID(),
        row_id: createdRowId,
        database_restore_id: '00000000-0000-0000-0000-000000000000',
        source_view_id: publicFormId,
        cells: { 'title-field': { data: 'Created atomically' } },
        height: 48,
        visibility: true,
        presentation: { icon_url: null, cover: null },
        position: { kind: 'before', row_id: publicRowId },
      };
      const createDefaultRowPath = `/api/workspace/${firstWorkspace}/v2/database/${publicDatabaseId}/row/default`;
      const concurrentCreates = await Promise.all([
        api(createDefaultRowPath, { method: 'POST', token: firstToken, body: defaultRowCommand }),
        api(createDefaultRowPath, { method: 'POST', token: firstToken, body: defaultRowCommand }),
      ]);
      assert.deepEqual(concurrentCreates.map((result) => result.status), [200, 200]);
      const createdReceipts = concurrentCreates.map((result) => result.data.data);
      assert.deepEqual(createdReceipts.map((receipt) => receipt.outcome).sort(), ['already_applied', 'applied']);
      const createdReceipt = createdReceipts.find((receipt) => receipt.outcome === 'applied');
      assert.equal(createdReceipt.request_id, defaultRowCommand.request_id);
      assert.equal(createdReceipt.result.row_id, createdRowId);
      assert.equal(createdReceipt.result.database_id, publicDatabaseId);
      assert.equal(createdReceipt.result.database_restore_id, defaultRowCommand.database_restore_id);
      assert.equal(createdReceipt.result.database_version, readDatabase.data.data.collab_version);
      assert.ok(createdReceipt.result.update_batch_id);
      assert.ok(createdReceipt.result.database_update_v1);
      assert.ok(createdReceipt.activation.row_encoded_collab_v1);

      const appliedDatabase = new Y.Doc({ guid: publicDatabaseId });
      try {
        Y.applyUpdate(appliedDatabase, Uint8Array.from(readDatabase.data.data.doc_state));
        Y.applyUpdate(appliedDatabase, Buffer.from(createdReceipt.result.database_update_v1, 'base64'));
        const savedOrder = appliedDatabase.getMap('data').get('database').get('views').get(publicFormId).get('row_orders').toArray();
        assert.deepEqual(savedOrder.map((row) => row.id), [createdRowId, publicRowId]);
      } finally {
        appliedDatabase.destroy();
      }
      const createdRowDetail = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${createdRowId}`,
        { token: invitedToken }
      );
      assert.equal(createdRowDetail.status, 200, JSON.stringify(createdRowDetail.data));
      assert.deepEqual(createdRowDetail.data.data[0].cells, { 'title-field': { data: 'Created atomically' } });
      const replayedDefaultRow = await api(createDefaultRowPath, { method: 'POST', token: firstToken, body: defaultRowCommand });
      assert.equal(replayedDefaultRow.status, 200);
      assert.equal(replayedDefaultRow.data.data.outcome, 'already_applied');
      const conflictingDefaultRow = await api(createDefaultRowPath, {
        method: 'POST', token: firstToken, body: { ...defaultRowCommand, cells: { 'title-field': { data: 'Changed retry' } } },
      });
      assert.equal(conflictingDefaultRow.status, 409);
      const privateDefaultRow = await api(`/api/workspace/${firstWorkspace}/v2/database/${privateDatabaseId}/row/default`, {
        method: 'POST', token: invitedToken, body: { ...defaultRowCommand, request_id: randomUUID(), row_id: randomUUID() },
      });
      assert.equal(privateDefaultRow.status, 404);
      const lockedRowCommand = { ...defaultRowCommand, request_id: randomUUID(), row_id: randomUUID() };
      const lockViewPool = new Pool({ connectionString: databaseUrl });
      try {
        await lockViewPool.query(
          'UPDATE hambaft_core.pages SET is_locked = true WHERE workspace_id = $1 AND view_id = $2',
          [firstWorkspace, publicFormId]
        );
        const lockedDefaultRow = await api(createDefaultRowPath, { method: 'POST', token: firstToken, body: lockedRowCommand });
        assert.equal(lockedDefaultRow.status, 423);
        assert.equal(lockedDefaultRow.data.code, 'PAGE_LOCKED');
      } finally {
        await lockViewPool.query(
          'UPDATE hambaft_core.pages SET is_locked = false WHERE workspace_id = $1 AND view_id = $2',
          [firstWorkspace, publicFormId]
        );
        await lockViewPool.end();
      }

      const binaryRequest = CollabDocStateParams.encode({
        objectId: publicDatabaseId, collabType: 1, compression: 0,
      }).finish();
      const binaryRead = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicDatabaseId}/full-sync`, {
        method: 'POST', token: invitedToken, raw: binaryRequest,
      });
      assert.equal(binaryRead.status, 200, `${JSON.stringify(binaryRead.data)}\n${serverLog}`);
      const returnedDatabase = new Y.Doc({ guid: publicDatabaseId });
      try {
        Y.applyUpdate(returnedDatabase, binaryRead.data);
        assert.equal(returnedDatabase.getMap('data').get('database').get('id'), publicDatabaseId);
      } finally {
        returnedDatabase.destroy();
      }

      const privateDatabaseRead = await api(`/api/workspace/v1/${firstWorkspace}/collab/${privateDatabaseId}?collab_type=1`, { token: invitedToken });
      assert.equal(privateDatabaseRead.status, 404);
      const privateRows = await api(`/api/workspace/${firstWorkspace}/database/${privateDatabaseId}/row`, { token: invitedToken });
      assert.equal(privateRows.status, 404);
      const privateFields = await api(`/api/workspace/${firstWorkspace}/database/${privateDatabaseId}/fields`, { token: invitedToken });
      assert.equal(privateFields.status, 404);
      const privateRestoreState = await api(`/api/workspace/${firstWorkspace}/database/${privateDatabaseId}/restore-state`, { token: invitedToken });
      assert.equal(privateRestoreState.status, 404);
      const privateDatabase = new Y.Map();
      const privateView = new Y.Map();
      const privateRowOrders = new Y.Array();
      privateRowOrders.push([{ id: privateRowId, height: 60 }]);
      privateView.set('row_orders', privateRowOrders);
      privateDatabase.set('id', privateDatabaseId);
      privateDatabase.set('views', new Y.Map([[privateGridId, privateView]]));
      const privateDatabaseDocument = new Y.Doc({ guid: privateDatabaseId });
      privateDatabaseDocument.getMap('data').set('database', privateDatabase);
      const privateDatabaseBatch = CollabBatchSyncRequest.encode({
        items: [{ objectId: privateDatabaseId, collabType: 1, compression: 0, docState: Y.encodeStateAsUpdate(privateDatabaseDocument) }],
        responseCompression: 0,
      }).finish();
      try {
        const savedPrivateDatabase = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
          method: 'POST', token: firstToken, raw: privateDatabaseBatch,
        });
        assert.equal(CollabBatchSyncResponse.decode(savedPrivateDatabase.data).results[0].error, '');
      } finally {
        privateDatabaseDocument.destroy();
      }
      const privateRowRead = await api(`/api/workspace/v1/${firstWorkspace}/collab/${privateRowId}?collab_type=4`, { token: invitedToken });
      assert.equal(privateRowRead.status, 404);
    } finally {
      databaseDocument.destroy();
    }

    const mentionable = await api(`/api/workspace/${firstWorkspace}/mentionable-person`, { token: firstToken });
    assert.equal(mentionable.status, 200, JSON.stringify(mentionable.data));
    assert.equal(mentionable.data.data.persons[0].person_id, firstInfo.data.data.user_profile.uuid);
    const workspaceProfile = await api(`/api/workspace/${firstWorkspace}/workspace-profile`, { token: firstToken });
    assert.equal(workspaceProfile.status, 200, JSON.stringify(workspaceProfile.data));
    const updateProfile = await api(`/api/workspace/${firstWorkspace}/update-member-profile`, {
      method: 'PUT', token: firstToken,
      body: { name: 'Updated Workspace Profile', avatar_url: 'https://example.test/avatar.png', description: 'Profile details' },
    });
    assert.equal(updateProfile.status, 200, JSON.stringify(updateProfile.data));
    const updatedProfile = await api(`/api/workspace/${firstWorkspace}/workspace-profile`, { token: firstToken });
    assert.equal(updatedProfile.data.data.name, 'Updated Workspace Profile');
    assert.equal(updatedProfile.data.data.avatar_url, 'https://example.test/avatar.png');
    assert.equal(updatedProfile.data.data.description, 'Profile details');
    const clearProfileFields = await api(`/api/workspace/${firstWorkspace}/update-member-profile`, {
      method: 'PUT', token: firstToken, body: { name: 'Updated Workspace Profile' },
    });
    assert.equal(clearProfileFields.status, 200, JSON.stringify(clearProfileFields.data));
    const clearedProfile = await api(`/api/workspace/${firstWorkspace}/workspace-profile`, { token: firstToken });
    assert.equal(clearedProfile.data.data.avatar_url, null);
    assert.equal(clearedProfile.data.data.description, null);

    const root = await api(`/api/workspace/${firstWorkspace}/view/${firstWorkspace}?depth=2`, { token: firstToken });
    assert.equal(root.status, 200, JSON.stringify(root.data));
    let nestedParent = root.data.data.children[0].view_id;
    let deepestPageId;
    for (let depth = 0; depth < 12; depth += 1) {
      const nested = await api(`/api/workspace/${firstWorkspace}/page-view`, {
        method: 'POST', token: firstToken,
        body: { parent_view_id: nestedParent, layout: 0, name: `Depth ${depth}` },
      });
      assert.equal(nested.status, 200, JSON.stringify(nested.data));
      deepestPageId = nested.data.data.view_id;
      nestedParent = deepestPageId;
    }
    const deepRoot = await api(`/api/workspace/${firstWorkspace}/view/${firstWorkspace}?depth=50`, { token: firstToken });
    assert.equal(deepRoot.status, 200, JSON.stringify(deepRoot.data));
    const findView = (views, viewId) => views.some((view) => view.view_id === viewId || findView(view.children ?? [], viewId));
    assert.equal(findView(deepRoot.data.data.children, deepestPageId), true);
    const command = {
      schema_version: 'v1',
      request_id: randomUUID(),
      view_id: randomUUID(),
      parent_view_id: root.data.data.children[0].view_id,
      name: 'سند آزمایشی',
      position: { kind: 'end' },
      is_favorite: true,
    };
    const createPath = `/api/workspace/${firstWorkspace}/v2/page-view/document/default`;
    const created = await api(createPath, { method: 'POST', token: firstToken, body: command });
    assert.equal(created.status, 200, JSON.stringify(created.data));
    assert.equal(created.data.data.outcome, 'applied');
    const replay = await api(createPath, { method: 'POST', token: firstToken, body: command });
    assert.equal(replay.status, 200, JSON.stringify(replay.data));
    assert.equal(replay.data.data.outcome, 'already_applied');
    const conflictingReplay = await api(createPath, {
      method: 'POST', token: firstToken, body: { ...command, name: 'درخواست متفاوت' },
    });
    assert.equal(conflictingReplay.status, 409);

    const page = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}`, { token: firstToken });
    assert.equal(page.status, 200, JSON.stringify(page.data));
    assert.equal(page.data.data.view.is_favorite, true);
    const unpinPage = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}/favorite`, {
      method: 'POST', token: firstToken, body: { is_favorite: true, is_pinned: false },
    });
    assert.equal(unpinPage.status, 200, JSON.stringify(unpinPage.data));
    const unpinnedPage = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}`, { token: firstToken });
    assert.equal(unpinnedPage.data.data.view.is_pinned, false);
    const favorites = await api(`/api/workspace/${firstWorkspace}/favorite`, { token: firstToken });
    assert.equal(favorites.status, 200, JSON.stringify(favorites.data));
    assert.ok(favorites.data.data.views.some((view) => view.view_id === command.view_id));
    const addRecent = await api(`/api/workspace/${firstWorkspace}/add-recent-pages`, {
      method: 'POST', token: firstToken, body: { recent_view_ids: [command.view_id] },
    });
    assert.equal(addRecent.status, 200, JSON.stringify(addRecent.data));
    const recent = await api(`/api/workspace/${firstWorkspace}/recent`, { token: firstToken });
    assert.equal(recent.status, 200, JSON.stringify(recent.data));
    assert.ok(recent.data.data.views.some((view) => view.view_id === command.view_id));
    const forbiddenRecent = await api(`/api/workspace/${firstWorkspace}/recent`, { token: secondToken });
    assert.equal(forbiddenRecent.status, 404);
    const movePage = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}/move`, {
      method: 'POST', token: firstToken,
      body: { new_parent_view_id: firstWorkspace, prev_view_id: null },
    });
    assert.equal(movePage.status, 200, JSON.stringify(movePage.data));
    const movedPage = await api(`/api/workspace/${firstWorkspace}/view/${command.view_id}`, { token: firstToken });
    assert.equal(movedPage.data.data.parent_view_id, firstWorkspace);
    const trashPage = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}/move-to-trash`, {
      method: 'POST', token: firstToken,
    });
    assert.equal(trashPage.status, 200, JSON.stringify(trashPage.data));
    const trashedView = await api(`/api/workspace/${firstWorkspace}/view/${command.view_id}`, { token: firstToken });
    assert.equal(trashedView.status, 404);
    const trash = await api(`/api/workspace/${firstWorkspace}/trash`, { token: firstToken });
    assert.ok(trash.data.data.views.some((view) => view.view_id === command.view_id));
    const restorePage = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}/restore-from-trash`, {
      method: 'POST', token: firstToken,
    });
    assert.equal(restorePage.status, 200, JSON.stringify(restorePage.data));
    const restoredView = await api(`/api/workspace/${firstWorkspace}/view/${command.view_id}`, { token: firstToken });
    assert.equal(restoredView.status, 200, JSON.stringify(restoredView.data));
    const trashForPurge = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}/move-to-trash`, {
      method: 'POST', token: firstToken,
    });
    assert.equal(trashForPurge.status, 200, JSON.stringify(trashForPurge.data));
    const permanentDelete = await api(`/api/workspace/${firstWorkspace}/trash/${command.view_id}`, {
      method: 'DELETE', token: firstToken,
    });
    assert.equal(permanentDelete.status, 200, JSON.stringify(permanentDelete.data));
    const recreatedAfterPurge = await api(createPath, { method: 'POST', token: firstToken, body: command });
    assert.equal(recreatedAfterPurge.status, 200, JSON.stringify(recreatedAfterPurge.data));
    assert.equal(recreatedAfterPurge.data.data.outcome, 'applied');
    const recreatedPage = await api(`/api/workspace/${firstWorkspace}/page-view/${command.view_id}`, { token: firstToken });
    assert.equal(recreatedPage.status, 200, JSON.stringify(recreatedPage.data));
    const collabPath = `/api/workspace/v1/${firstWorkspace}/collab/${command.view_id}?collab_type=0`;
    const collab = await api(collabPath, { token: firstToken });
    assert.equal(collab.status, 200, JSON.stringify(collab.data));

    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(collab.data.data.doc_state));
    const before = Y.encodeStateVector(doc);
    doc.getText('acceptance').insert(0, 'saved update');
    const update = Y.encodeStateAsUpdate(doc, before);
    const proto = protobuf.loadSync(new URL('./collab-sync.proto', import.meta.url).pathname).resolveAll();
    const RequestType = proto.lookupType('collab.CollabBatchSyncRequest');
    const ResponseType = proto.lookupType('collab.CollabBatchSyncResponse');
    const encoded = RequestType.encode({ items: [{ objectId: command.view_id, collabType: 0, compression: 0, sv: before, docState: update }] }).finish();
    const batch = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
      method: 'POST', token: firstToken, raw: Buffer.from(encoded),
    });
    assert.equal(batch.status, 200);
    const result = ResponseType.decode(batch.data).results[0];
    assert.equal(result.error, '');
    assert.ok(result.messageId);

    const refreshed = await api(collabPath, { token: firstToken });
    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, new Uint8Array(refreshed.data.data.doc_state));
    assert.equal(reopened.getText('acceptance').toString(), 'saved update');

    const socketUrl = `${baseUrl.replace('http:', 'ws:')}/ws/v2/${firstWorkspace}/?clientId=17&deviceId=${randomUUID()}&token=${encodeURIComponent(firstToken)}`;
    const firstSocket = new WebSocket(socketUrl);
    const secondSocket = new WebSocket(`${baseUrl.replace('http:', 'ws:')}/ws/v2/${firstWorkspace}/?clientId=18&deviceId=${randomUUID()}&token=${encodeURIComponent(firstToken)}`);
    const opened = (socket) => new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    try {
      await Promise.all([opened(firstSocket), opened(secondSocket)]);
      const requestSync = (socket) => {
        const syncRequest = RealtimeMessage.encode({
          collabMessage: {
            objectId: command.view_id,
            collabType: 0,
            syncRequest: { stateVector: Y.encodeStateVector(reopened), version: '1', lastMessageId: { timestamp: 0, counter: 0 } },
          },
        }).finish();
        const response = waitForProtocolMessage(socket, (message) => Boolean(message.syncRequest));
        socket.send(syncRequest);
        return response;
      };
      const [firstManifest, secondManifest] = await Promise.all([requestSync(firstSocket), requestSync(secondSocket)]);
      assert.equal(firstManifest.syncRequest.version, '1');
      assert.equal(secondManifest.syncRequest.version, '1');

      const peer = new Y.Doc();
      Y.applyUpdate(peer, new Uint8Array(refreshed.data.data.doc_state));
      const beforeRealtime = Y.encodeStateVector(peer);
      peer.getText('realtime').insert(0, 'two sessions');
      const realtimeUpdate = Y.encodeStateAsUpdate(peer, beforeRealtime);
      const secondUpdate = waitForProtocolMessage(secondSocket, (message) => Boolean(message.update));
      firstSocket.send(RealtimeMessage.encode({
        collabMessage: {
          objectId: command.view_id,
          collabType: 0,
          update: { flags: 0, payload: realtimeUpdate, beforeStateVector: beforeRealtime, version: '1' },
        },
      }).finish());
      const broadcast = await secondUpdate;
      const secondDocument = new Y.Doc();
      Y.applyUpdate(secondDocument, new Uint8Array(refreshed.data.data.doc_state));
      Y.applyUpdate(secondDocument, broadcast.update.payload);
      assert.equal(secondDocument.getText('realtime').toString(), 'two sessions');
      const realtimePersisted = await api(collabPath, { token: firstToken });
      const persistedRealtimeDoc = new Y.Doc();
      Y.applyUpdate(persistedRealtimeDoc, new Uint8Array(realtimePersisted.data.data.doc_state));
      assert.equal(persistedRealtimeDoc.getText('realtime').toString(), 'two sessions');
      peer.destroy();
      secondDocument.destroy();
      persistedRealtimeDoc.destroy();
    } finally {
      firstSocket.close();
      secondSocket.close();
    }

    const databaseSyncState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicDatabaseId}?collab_type=1`, { token: firstToken });
    assert.equal(databaseSyncState.status, 200);
    const databasePeer = new Y.Doc({ guid: publicDatabaseId });
    Y.applyUpdate(databasePeer, Uint8Array.from(databaseSyncState.data.data.doc_state));
    const databaseSocketUrl = `${baseUrl.replace('http:', 'ws:')}/ws/v2/${firstWorkspace}/?clientId=20&deviceId=${randomUUID()}&token=${encodeURIComponent(firstToken)}`;
    const databaseFirstSocket = new WebSocket(databaseSocketUrl);
    const databaseSecondSocket = new WebSocket(`${baseUrl.replace('http:', 'ws:')}/ws/v2/${firstWorkspace}/?clientId=21&deviceId=${randomUUID()}&token=${encodeURIComponent(firstToken)}`);
    const openDatabaseSocket = (socket) => new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    try {
      await Promise.all([openDatabaseSocket(databaseFirstSocket), openDatabaseSocket(databaseSecondSocket)]);
      const requestDatabaseSync = (socket) => {
        const syncRequest = RealtimeMessage.encode({
          collabMessage: {
            objectId: publicDatabaseId,
            collabType: 1,
            syncRequest: { stateVector: Y.encodeStateVector(databasePeer), version: '1', lastMessageId: { timestamp: 0, counter: 0 } },
          },
        }).finish();
        const response = waitForProtocolMessage(socket, (message) => message.collabType === 1 && Boolean(message.syncRequest));
        socket.send(syncRequest);
        return response;
      };
      await Promise.all([requestDatabaseSync(databaseFirstSocket), requestDatabaseSync(databaseSecondSocket)])
        .catch((error) => { throw new Error(`${error.message}\n${serverLog}`); });
      const beforeDatabaseRealtime = Y.encodeStateVector(databasePeer);
      databasePeer.getMap('data').get('database').set('name', 'Shared database');
      const databaseUpdate = Y.encodeStateAsUpdate(databasePeer, beforeDatabaseRealtime);
      const databaseBroadcast = waitForProtocolMessage(databaseSecondSocket, (message) => message.collabType === 1 && Boolean(message.update));
      databaseFirstSocket.send(RealtimeMessage.encode({
        collabMessage: {
          objectId: publicDatabaseId,
          collabType: 1,
          update: { flags: 0, payload: databaseUpdate, beforeStateVector: beforeDatabaseRealtime, version: '1' },
        },
      }).finish());
      const deliveredDatabaseUpdate = await databaseBroadcast;
      Y.applyUpdate(databasePeer, deliveredDatabaseUpdate.update.payload);
      const persistedDatabaseState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicDatabaseId}?collab_type=1`, { token: firstToken });
      const persistedDatabaseDoc = new Y.Doc({ guid: publicDatabaseId });
      try {
        Y.applyUpdate(persistedDatabaseDoc, Uint8Array.from(persistedDatabaseState.data.data.doc_state));
        assert.equal(persistedDatabaseDoc.getMap('data').get('database').get('name'), 'Shared database');
      } finally {
        persistedDatabaseDoc.destroy();
      }

      const rowSyncState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicRowId}?collab_type=4`, { token: firstToken });
      const rowPeer = new Y.Doc({ guid: publicRowId });
      Y.applyUpdate(rowPeer, Uint8Array.from(rowSyncState.data.data.doc_state));
      const rowBroadcastProbe = new Y.Doc({ guid: publicRowId });
      Y.applyUpdate(rowBroadcastProbe, Uint8Array.from(rowSyncState.data.data.doc_state));
      const requestRowSync = (socket) => {
        const syncRequest = RealtimeMessage.encode({
          collabMessage: {
            objectId: publicRowId,
            collabType: 4,
            syncRequest: { stateVector: Y.encodeStateVector(rowPeer), version: '1', lastMessageId: { timestamp: 0, counter: 0 } },
          },
        }).finish();
        const response = waitForProtocolMessage(socket, (message) => message.collabType === 4 && Boolean(message.syncRequest));
        socket.send(syncRequest);
        return response;
      };
      await Promise.all([requestRowSync(databaseFirstSocket), requestRowSync(databaseSecondSocket)]);
      const beforeRowRealtime = Y.encodeStateVector(rowPeer);
      rowPeer.getMap('data').get('data').set('shared_value', 'row update');
      const rowUpdate = Y.encodeStateAsUpdate(rowPeer, beforeRowRealtime);
      const rowBroadcast = waitForProtocolMessage(
        databaseSecondSocket,
        (message) => {
          if (message.objectId !== publicRowId || message.collabType !== 4 || !message.update) return false;
          try {
            Y.applyUpdate(rowBroadcastProbe, Uint8Array.from(message.update.payload));
            return rowBroadcastProbe.getMap('data').get('data').get('shared_value') === 'row update';
          } catch {
            return false;
          }
        }
      );
      databaseFirstSocket.send(RealtimeMessage.encode({
        collabMessage: {
          objectId: publicRowId,
          collabType: 4,
          update: { flags: 0, payload: rowUpdate, beforeStateVector: beforeRowRealtime, version: '1' },
        },
      }).finish());
      const deliveredRowUpdate = await rowBroadcast;
      const persistedRowState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicRowId}?collab_type=4`, { token: invitedToken });
      const persistedRowDoc = new Y.Doc({ guid: publicRowId });
      try {
        Y.applyUpdate(persistedRowDoc, Uint8Array.from(persistedRowState.data.data.doc_state));
        assert.equal(persistedRowDoc.getMap('data').get('data').get('shared_value'), 'row update');
        Y.applyUpdate(persistedRowDoc, deliveredRowUpdate.update.payload);
        assert.equal(persistedRowDoc.getMap('data').get('data').get('shared_value'), 'row update');
      } finally {
        persistedRowDoc.destroy();
        rowBroadcastProbe.destroy();
        rowPeer.destroy();
      }

      const rowDocumentId = uuidv5('document_id', publicRowId);
      const rowDocumentSyncState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${rowDocumentId}?collab_type=0`, { token: firstToken });
      assert.equal(rowDocumentSyncState.status, 200, JSON.stringify(rowDocumentSyncState.data));
      const rowDocumentPeer = new Y.Doc({ guid: rowDocumentId });
      Y.applyUpdate(rowDocumentPeer, Uint8Array.from(rowDocumentSyncState.data.data.doc_state));
      const requestRowDocumentSync = (socket) => {
        const syncRequest = RealtimeMessage.encode({
          collabMessage: {
            objectId: rowDocumentId,
            collabType: 0,
            syncRequest: { stateVector: Y.encodeStateVector(rowDocumentPeer), version: '1', lastMessageId: { timestamp: 0, counter: 0 } },
          },
        }).finish();
        const response = waitForProtocolMessage(socket, (message) => message.collabType === 0 && Boolean(message.syncRequest));
        socket.send(syncRequest);
        return response;
      };
      try {
        await Promise.all([requestRowDocumentSync(databaseFirstSocket), requestRowDocumentSync(databaseSecondSocket)]);
        const beforeRowDocumentRealtime = Y.encodeStateVector(rowDocumentPeer);
        const pageRoot = rowDocumentPeer.getMap('data').get('document');
        const blocks = pageRoot.get('blocks');
        const metadata = pageRoot.get('meta');
        const pageBlock = blocks.get(pageRoot.get('page_id'));
        const children = metadata.get('children_map').get(pageBlock.get('children'));
        const paragraph = blocks.get(children.get(0));
        const paragraphText = metadata.get('text_map').get(paragraph.get('external_id'));
        paragraphText.insert(paragraphText.length, ' realtime');
        const rowDocumentUpdate = Y.encodeStateAsUpdate(rowDocumentPeer, beforeRowDocumentRealtime);
        const rowDocumentBroadcast = waitForProtocolMessage(
          databaseSecondSocket,
          (message) => message.collabType === 0 && message.objectId === rowDocumentId && Boolean(message.update)
        );
        databaseFirstSocket.send(RealtimeMessage.encode({
          collabMessage: {
            objectId: rowDocumentId,
            collabType: 0,
            update: { flags: 0, payload: rowDocumentUpdate, beforeStateVector: beforeRowDocumentRealtime, version: '1' },
          },
        }).finish());
        const deliveredRowDocumentUpdate = await rowDocumentBroadcast;
        const persistedRowDocument = await api(`/api/workspace/v1/${firstWorkspace}/collab/${rowDocumentId}?collab_type=0`, { token: invitedToken });
        const persistedRowDocumentDoc = new Y.Doc({ guid: rowDocumentId });
        try {
          Y.applyUpdate(persistedRowDocumentDoc, Uint8Array.from(persistedRowDocument.data.data.doc_state));
          Y.applyUpdate(persistedRowDocumentDoc, deliveredRowDocumentUpdate.update.payload);
          const persistedPageRoot = persistedRowDocumentDoc.getMap('data').get('document');
          const persistedBlocks = persistedPageRoot.get('blocks');
          const persistedMetadata = persistedPageRoot.get('meta');
          const persistedPageBlock = persistedBlocks.get(persistedPageRoot.get('page_id'));
          const persistedChildren = persistedMetadata.get('children_map').get(persistedPageBlock.get('children'));
          const persistedParagraph = persistedBlocks.get(persistedChildren.get(0));
          const persistedText = persistedMetadata.get('text_map').get(persistedParagraph.get('external_id'));
          assert.equal(persistedText.toString(), 'Row document body realtime');
          const rowDetailsAfterRealtime = await api(
            `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${publicRowId}&with_doc=true`,
            { token: invitedToken }
          );
          assert.equal(rowDetailsAfterRealtime.data.data[0].has_doc, true);
          assert.equal(rowDetailsAfterRealtime.data.data[0].doc, 'Row document body realtime');
        } finally {
          persistedRowDocumentDoc.destroy();
        }
      } finally {
        rowDocumentPeer.destroy();
      }
    } finally {
      databaseFirstSocket.close();
      databaseSecondSocket.close();
      databasePeer.destroy();
    }

    const currentDatabaseState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicDatabaseId}?collab_type=1`, { token: firstToken });
    const currentRowState = await api(`/api/workspace/v1/${firstWorkspace}/collab/${publicRowId}?collab_type=4`, { token: firstToken });
    assert.equal(currentDatabaseState.status, 200, JSON.stringify(currentDatabaseState.data));
    assert.equal(currentRowState.status, 200, JSON.stringify(currentRowState.data));
    const editableDatabaseState = new Y.Doc({ guid: publicDatabaseId });
    const editableRowState = new Y.Doc({ guid: publicRowId });
    try {
      Y.applyUpdate(editableDatabaseState, Uint8Array.from(currentDatabaseState.data.data.doc_state));
      const editableField = editableDatabaseState.getMap('data').get('database').get('fields').get('title-field');
      const databaseStateVector = Y.encodeStateVector(editableDatabaseState);
      editableField.set('name', 'Headline');
      const databaseMutation = CollabBatchSyncRequest.encode({
        items: [{ objectId: publicDatabaseId, collabType: 1, compression: 0,
          sv: databaseStateVector, docState: Y.encodeStateAsUpdate(editableDatabaseState, databaseStateVector) }],
        responseCompression: 0,
      }).finish();
      const savedFieldMutation = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: invitedToken, raw: databaseMutation,
      });
      assert.equal(savedFieldMutation.status, 200);
      assert.equal(CollabBatchSyncResponse.decode(savedFieldMutation.data).results[0].error, '');
      const updatedFields = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, { token: firstToken });
      assert.equal(updatedFields.data.data[0].name, 'Headline');

      Y.applyUpdate(editableRowState, Uint8Array.from(currentRowState.data.data.doc_state));
      const editableCell = editableRowState.getMap('data').get('data').get('cells').get('title-field');
      const rowStateVector = Y.encodeStateVector(editableRowState);
      editableCell.set('data', 'Updated by a workspace member');
      const rowMutation = CollabBatchSyncRequest.encode({
        items: [{ objectId: publicRowId, collabType: 4, compression: 0,
          sv: rowStateVector, docState: Y.encodeStateAsUpdate(editableRowState, rowStateVector) }],
        responseCompression: 0,
      }).finish();
      const savedRowMutation = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
        method: 'POST', token: invitedToken, raw: rowMutation,
      });
      assert.equal(savedRowMutation.status, 200);
      assert.equal(CollabBatchSyncResponse.decode(savedRowMutation.data).results[0].error, '');
      const updatedRowDetails = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${publicRowId}`,
        { token: firstToken }
      );
      assert.equal(updatedRowDetails.data.data[0].cells['title-field'].data, 'Updated by a workspace member');

      const createField = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, {
        method: 'POST', token: invitedToken,
        body: { name: 'Priority', field_type: 0, type_option_data: {} },
      });
      assert.equal(createField.status, 200, JSON.stringify(createField.data));
      assert.match(createField.data.data, /^[0-9a-f-]{36}$/i);
      const createdFieldId = createField.data.data;
      const fieldsAfterCreate = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, { token: firstToken });
      assert.ok(fieldsAfterCreate.data.data.some((field) => field.id === createdFieldId && field.name === 'Priority'));

      const legacyRowPath = `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row`;
      const createLegacyRow = await api(legacyRowPath, {
        method: 'POST', token: invitedToken,
        body: { cells: { Headline: 'Created through the row API', [createdFieldId]: 'P1' }, document: '' },
      });
      assert.equal(createLegacyRow.status, 200, JSON.stringify(createLegacyRow.data));
      const createdLegacyRowId = createLegacyRow.data.data;
      const legacyRowDetail = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${createdLegacyRowId}`,
        { token: firstToken }
      );
      assert.deepEqual(legacyRowDetail.data.data[0].cells, {
        'title-field': { data: 'Created through the row API' },
        [createdFieldId]: { data: 'P1' },
      });

      const upsertPayload = { pre_hash: 'hambaft-legacy-upsert-1', cells: { Headline: 'Before update' }, document: null };
      const firstUpsert = await api(legacyRowPath, { method: 'PUT', token: invitedToken, body: upsertPayload });
      assert.equal(firstUpsert.status, 200, JSON.stringify(firstUpsert.data));
      const secondUpsert = await api(legacyRowPath, {
        method: 'PUT', token: invitedToken,
        body: { ...upsertPayload, cells: { Headline: 'After update' } },
      });
      assert.equal(secondUpsert.status, 200, JSON.stringify(secondUpsert.data));
      assert.equal(secondUpsert.data.data, firstUpsert.data.data);
      const upsertedRowDetail = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${firstUpsert.data.data}`,
        { token: firstToken }
      );
      assert.equal(upsertedRowDetail.data.data[0].cells['title-field'].data, 'After update');

      const updatedRows = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/updated?after=2000-01-01T00%3A00%3A00.000Z`,
        { token: invitedToken }
      );
      assert.equal(updatedRows.status, 200, JSON.stringify(updatedRows.data));
      assert.ok(updatedRows.data.data.some((row) => row.row_id === createdLegacyRowId));
      assert.ok(updatedRows.data.data.some((row) => row.row_id === firstUpsert.data.data));
      assert.equal(updatedRows.data.data.some((row) => row.row_id === secondaryRowId), false);
      assert.ok(updatedRows.data.data.every((row) => typeof row.updated_at === 'string'));
      const invalidUpdatedRows = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/updated?after=not-a-date`,
        { token: invitedToken }
      );
      assert.equal(invalidUpdatedRows.status, 400);
      const missingTimezoneUpdatedRows = await api(
        `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/updated?after=2000-01-01T00%3A00%3A00`,
        { token: invitedToken }
      );
      assert.equal(missingTimezoneUpdatedRows.status, 400);

      const unsupportedLegacyDocument = await api(legacyRowPath, {
        method: 'POST', token: invitedToken,
        body: { cells: {}, document: 'This document must not be silently discarded.' },
      });
      assert.equal(unsupportedLegacyDocument.status, 501);
      assert.equal(unsupportedLegacyDocument.data.code, 'ROW_DOCUMENTS_NOT_IMPLEMENTED');

      const deletedRowDocumentId = uuidv5('document_id', publicRowId);
      const deleteDatabaseResponse = await api(
        `/api/workspace/v1/${firstWorkspace}/collab/${publicDatabaseId}?collab_type=1`,
        { token: invitedToken }
      );
      assert.equal(deleteDatabaseResponse.status, 200, JSON.stringify(deleteDatabaseResponse.data));
      const deleteDatabaseDoc = new Y.Doc({ guid: publicDatabaseId });
      try {
        Y.applyUpdate(deleteDatabaseDoc, Uint8Array.from(deleteDatabaseResponse.data.data.doc_state));
        const databaseRoot = deleteDatabaseDoc.getMap('data').get('database');
        const databaseFields = databaseRoot.get('fields');
        const databaseViews = databaseRoot.get('views');
        const beforeFieldDelete = Y.encodeStateVector(deleteDatabaseDoc);
        databaseFields.delete(createdFieldId);
        for (const view of databaseViews.values()) {
          const fieldOrders = view.get('field_orders');
          if (fieldOrders instanceof Y.Array) {
            for (let index = fieldOrders.length - 1; index >= 0; index -= 1) {
              if (fieldOrders.get(index)?.id === createdFieldId) fieldOrders.delete(index, 1);
            }
          }
          const fieldSettings = view.get('field_settings');
          if (fieldSettings instanceof Y.Map) fieldSettings.delete(createdFieldId);
        }
        const fieldDeleteBatch = CollabBatchSyncRequest.encode({
          items: [{ objectId: publicDatabaseId, collabType: 1, compression: 0,
            sv: beforeFieldDelete, docState: Y.encodeStateAsUpdate(deleteDatabaseDoc, beforeFieldDelete) }],
          responseCompression: 0,
        }).finish();
        const savedFieldDelete = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
          method: 'POST', token: invitedToken, raw: fieldDeleteBatch,
        });
        assert.equal(savedFieldDelete.status, 200, JSON.stringify(savedFieldDelete.data));
        assert.equal(CollabBatchSyncResponse.decode(savedFieldDelete.data).results[0].error, '');
        const fieldsAfterDelete = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, { token: firstToken });
        assert.equal(fieldsAfterDelete.status, 200);
        assert.equal(fieldsAfterDelete.data.data.some((field) => field.id === createdFieldId), false);

        const beforeRowDelete = Y.encodeStateVector(deleteDatabaseDoc);
        for (const view of databaseViews.values()) {
          const rowOrders = view.get('row_orders');
          if (!(rowOrders instanceof Y.Array)) continue;
          for (let index = rowOrders.length - 1; index >= 0; index -= 1) {
            if (rowOrders.get(index)?.id === publicRowId) rowOrders.delete(index, 1);
          }
        }
        const rowDeleteBatch = CollabBatchSyncRequest.encode({
          items: [{ objectId: publicDatabaseId, collabType: 1, compression: 0,
            sv: beforeRowDelete, docState: Y.encodeStateAsUpdate(deleteDatabaseDoc, beforeRowDelete) }],
          responseCompression: 0,
        }).finish();
        const savedRowDelete = await api(`/api/workspace/v1/${firstWorkspace}/collab/full-sync/batch`, {
          method: 'POST', token: invitedToken, raw: rowDeleteBatch,
        });
        assert.equal(savedRowDelete.status, 200, JSON.stringify(savedRowDelete.data));
        assert.equal(CollabBatchSyncResponse.decode(savedRowDelete.data).results[0].error, '');
        const rowsAfterDelete = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row`, { token: firstToken });
        assert.equal(rowsAfterDelete.status, 200);
        assert.equal(rowsAfterDelete.data.data.some((row) => row.id === publicRowId), false);
        assert.equal(rowsAfterDelete.data.data.some((row) => row.id === createdLegacyRowId), true);
        assert.equal(rowsAfterDelete.data.data.some((row) => row.id === firstUpsert.data.data), true);
        const deletedRowDetail = await api(
          `/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/row/detail?ids=${publicRowId}&with_doc=true`,
          { token: invitedToken }
        );
        assert.deepEqual(deletedRowDetail.data.data, []);
        const deletedRowDocument = await api(
          `/api/workspace/v1/${firstWorkspace}/collab/${deletedRowDocumentId}?collab_type=0`,
          { token: invitedToken }
        );
        assert.equal(deletedRowDocument.status, 404);
      } finally {
        deleteDatabaseDoc.destroy();
      }

      const makeInviteeGuest = await api(`/api/workspace/${firstWorkspace}/member`, {
        method: 'PUT', token: firstToken, body: { email: invitedEmail, role: 'Guest' },
      });
      assert.equal(makeInviteeGuest.status, 200);
      const guestFieldMutation = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, {
        method: 'POST', token: invitedToken, body: { name: 'Guest field', field_type: 0 },
      });
      assert.equal(guestFieldMutation.status, 403);
      const guestRowMutation = await api(legacyRowPath, {
        method: 'POST', token: invitedToken, body: { cells: { Headline: 'Guest write' } },
      });
      assert.equal(guestRowMutation.status, 403);
      const restoreInviteeMember = await api(`/api/workspace/${firstWorkspace}/member`, {
        method: 'PUT', token: firstToken, body: { email: invitedEmail, role: 'Member' },
      });
      assert.equal(restoreInviteeMember.status, 200);

      const lockDatabaseViewsPool = new Pool({ connectionString: databaseUrl });
      try {
        await lockDatabaseViewsPool.query(
          `UPDATE hambaft_core.pages SET is_locked = true
            WHERE workspace_id = $1 AND extra->>'database_id' = $2
              AND extra->>'is_database_container' IS DISTINCT FROM 'true'`,
          [firstWorkspace, publicDatabaseId]
        );
        const lockedFieldMutation = await api(`/api/workspace/${firstWorkspace}/database/${publicDatabaseId}/fields`, {
          method: 'POST', token: invitedToken, body: { name: 'Locked field', field_type: 0 },
        });
        assert.equal(lockedFieldMutation.status, 423);
        const lockedRowMutation = await api(legacyRowPath, {
          method: 'POST', token: invitedToken, body: { cells: { Headline: 'Locked write' } },
        });
        assert.equal(lockedRowMutation.status, 423);
      } finally {
        await lockDatabaseViewsPool.query(
          `UPDATE hambaft_core.pages SET is_locked = false
            WHERE workspace_id = $1 AND extra->>'database_id' = $2
              AND extra->>'is_database_container' IS DISTINCT FROM 'true'`,
          [firstWorkspace, publicDatabaseId]
        );
        await lockDatabaseViewsPool.end();
      }
    } finally {
      editableDatabaseState.destroy();
      editableRowState.destroy();
    }

    const crossAccountRead = await api(collabPath, { token: secondToken });
    assert.equal(crossAccountRead.status, 404);
    const forbiddenSocket = new WebSocket(`${baseUrl.replace('http:', 'ws:')}/ws/v2/${firstWorkspace}/?clientId=19&deviceId=${randomUUID()}&token=${encodeURIComponent(secondToken)}`);
    const forbiddenSocketStatus = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        forbiddenSocket.terminate();
        reject(new Error('Timed out waiting for cross-account WebSocket rejection'));
      }, 5_000);
      forbiddenSocket.once('unexpected-response', (_request, response) => {
        clearTimeout(timer);
        response.resume();
        resolve(response.statusCode);
      });
      forbiddenSocket.once('open', () => {
        clearTimeout(timer);
        forbiddenSocket.close();
        reject(new Error('Cross-account WebSocket unexpectedly opened'));
      });
      forbiddenSocket.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal(forbiddenSocketStatus, 404);

    const simplePermission = (visibility) => ({
      visibility,
      owner_access_level: 50,
      member_default_access_level: 30,
      everyone_else_access_level: null,
      invite_policy: 'owners_only',
      sidebar_edit_policy: 'owners_only',
      invite_link_enabled: false,
      security: { disable_guests: false, disable_public_links: false, disable_export: false },
    });
    const unsupportedCustomSpace = await api(`/api/workspace/${firstWorkspace}/spaces`, {
      method: 'POST', token: firstToken,
      body: { name: 'Custom ACL space', permission: { visibility: 'custom' } },
    });
    assert.equal(unsupportedCustomSpace.status, 501);
    assert.equal(unsupportedCustomSpace.data.code, 'SPACE_PERMISSION_UNSUPPORTED');

    const privateSpaceId = randomUUID();
    const createPrivateSpace = await api(`/api/workspace/${firstWorkspace}/spaces`, {
      method: 'POST', token: firstToken,
      body: { view_id: privateSpaceId, name: 'Private projects', permission: simplePermission('private') },
    });
    assert.equal(createPrivateSpace.status, 200, JSON.stringify(createPrivateSpace.data));
    assert.equal(createPrivateSpace.data.data.view_id, privateSpaceId);
    const spaceRoster = await api(`/api/workspace/${firstWorkspace}/spaces`, { token: firstToken });
    const listedPrivateSpace = spaceRoster.data.data.spaces.find((space) => space.space_id === privateSpaceId);
    assert.equal(listedPrivateSpace.permission.visibility, 'private');
    const renameAndOpenSpace = await api(`/api/workspace/${firstWorkspace}/space/${privateSpaceId}`, {
      method: 'PATCH', token: firstToken,
      body: { name: 'Shared projects', permission: simplePermission('public') },
    });
    assert.equal(renameAndOpenSpace.status, 200, JSON.stringify(renameAndOpenSpace.data));
    const publicSpaceView = await api(`/api/workspace/${firstWorkspace}/view/${privateSpaceId}?depth=2`, { token: firstToken });
    assert.equal(publicSpaceView.status, 200, JSON.stringify(publicSpaceView.data));
    assert.equal(publicSpaceView.data.data.name, 'Shared projects');
    assert.equal(publicSpaceView.data.data.is_private, false);

    const atomicSpaceId = randomUUID();
    const atomicSpacePageId = randomUUID();
    const atomicSpaceBody = {
      view_id: atomicSpaceId,
      name: 'Documents space',
      space_permission: 1,
      initial_page: { view_id: atomicSpacePageId, layout: 0, name: 'Welcome' },
    };
    const atomicSpace = await api(`/api/workspace/${firstWorkspace}/v2/space`, {
      method: 'POST', token: firstToken, body: atomicSpaceBody,
    });
    assert.equal(atomicSpace.status, 200, JSON.stringify(atomicSpace.data));
    assert.equal(atomicSpace.data.data.space.view_id, atomicSpaceId);
    assert.equal(atomicSpace.data.data.page.view_id, atomicSpacePageId);
    const retryAtomicSpace = await api(`/api/workspace/${firstWorkspace}/v2/space`, {
      method: 'POST', token: firstToken, body: atomicSpaceBody,
    });
    assert.equal(retryAtomicSpace.status, 200, JSON.stringify(retryAtomicSpace.data));
    const initialDocument = await api(`/api/workspace/v1/${firstWorkspace}/collab/${atomicSpacePageId}?collab_type=0`, { token: firstToken });
    assert.equal(initialDocument.status, 200, JSON.stringify(initialDocument.data));

    const databaseCreationCommand = {
      schema_version: 'v1',
      request_id: randomUUID(),
      parent_view_id: firstWorkspace,
      container_id: randomUUID(),
      name: 'جدول آزمایشی',
      position: { kind: 'end' },
      is_favorite: true,
      database: {
        database_id: randomUUID(),
        view_id: randomUUID(),
        name: 'Grid',
        layout: 0,
        embedded: false,
        responses_view_id: null,
        initial_row_ids: [randomUUID(), randomUUID(), randomUUID()],
        timezone_id: null,
      },
    };
    const databaseCreationPath = `/api/workspace/${firstWorkspace}/v2/page-view/database/default`;
    const concurrentDatabaseCreates = await Promise.all([
      api(databaseCreationPath, { method: 'POST', token: firstToken, body: databaseCreationCommand }),
      api(databaseCreationPath, { method: 'POST', token: firstToken, body: databaseCreationCommand }),
    ]);
    assert.deepEqual(concurrentDatabaseCreates.map((result) => result.status), [200, 200]);
    const databaseReceipts = concurrentDatabaseCreates.map((result) => result.data.data);
    assert.deepEqual(databaseReceipts.map((receipt) => receipt.outcome).sort(), ['already_applied', 'applied']);
    const databaseReceipt = databaseReceipts.find((receipt) => receipt.outcome === 'applied');
    assert.deepEqual(databaseReceipt.result, {
      view_id: databaseCreationCommand.container_id,
      database_id: databaseCreationCommand.database.database_id,
    });
    const createdDatabasePage = await api(`/api/workspace/${firstWorkspace}/view/${databaseCreationCommand.container_id}?depth=1`, { token: firstToken });
    assert.equal(createdDatabasePage.status, 200, JSON.stringify(createdDatabasePage.data));
    assert.equal(createdDatabasePage.data.data.extra.is_database_container, true);
    assert.equal(createdDatabasePage.data.data.children[0].view_id, databaseCreationCommand.database.view_id);
    assert.equal(createdDatabasePage.data.data.children[0].layout, 1);
    assert.equal(createdDatabasePage.data.data.is_favorite, true);
    const createdDatabaseRows = await api(
      `/api/workspace/${firstWorkspace}/database/${databaseCreationCommand.database.database_id}/row`, { token: firstToken }
    );
    assert.deepEqual(createdDatabaseRows.data.data.map((row) => row.id), databaseCreationCommand.database.initial_row_ids);
    const createdDatabaseFields = await api(
      `/api/workspace/${firstWorkspace}/database/${databaseCreationCommand.database.database_id}/fields`, { token: firstToken }
    );
    assert.equal(createdDatabaseFields.status, 200, JSON.stringify(createdDatabaseFields.data));
    assert.deepEqual(createdDatabaseFields.data.data.map((field) => field.name), ['Name', 'Type', 'Done']);
    assert.equal(createdDatabaseFields.data.data.filter((field) => field.is_primary).length, 1);
    const createdInitialRow = await api(
      `/api/workspace/v1/${firstWorkspace}/collab/${databaseCreationCommand.database.initial_row_ids[0]}?collab_type=4`, { token: invitedToken }
    );
    assert.equal(createdInitialRow.status, 200, JSON.stringify(createdInitialRow.data));
    const initialRowDoc = new Y.Doc({ guid: databaseCreationCommand.database.initial_row_ids[0] });
    try {
      Y.applyUpdate(initialRowDoc, Uint8Array.from(createdInitialRow.data.data.doc_state));
      assert.equal(initialRowDoc.getMap('data').get('data').get('database_id'), databaseCreationCommand.database.database_id);
    } finally {
      initialRowDoc.destroy();
    }
    const createdDatabaseCollab = await api(
      `/api/workspace/v1/${firstWorkspace}/collab/${databaseCreationCommand.database.database_id}?collab_type=1`, { token: invitedToken }
    );
    assert.equal(createdDatabaseCollab.status, 200, JSON.stringify(createdDatabaseCollab.data));
    const createdDatabaseDoc = new Y.Doc({ guid: databaseCreationCommand.database.database_id });
    try {
      Y.applyUpdate(createdDatabaseDoc, Uint8Array.from(createdDatabaseCollab.data.data.doc_state));
      assert.equal(createdDatabaseDoc.getMap('data').get('database').get('id'), databaseCreationCommand.database.database_id);
    } finally {
      createdDatabaseDoc.destroy();
    }
    const replayedDatabase = await api(databaseCreationPath, {
      method: 'POST', token: firstToken, body: databaseCreationCommand,
    });
    assert.equal(replayedDatabase.data.data.outcome, 'already_applied');
    const conflictingDatabase = await api(databaseCreationPath, {
      method: 'POST', token: firstToken,
      body: { ...databaseCreationCommand, name: 'درخواست متفاوت' },
    });
    assert.equal(conflictingDatabase.status, 409);
    const privateParentCreate = await api(databaseCreationPath, {
      method: 'POST', token: invitedToken,
      body: { ...databaseCreationCommand, request_id: randomUUID(), container_id: randomUUID(), parent_view_id: privateGridId,
        database: { ...databaseCreationCommand.database, database_id: randomUUID(), view_id: randomUUID(), initial_row_ids: [randomUUID(), randomUUID(), randomUUID()] } },
    });
    assert.equal(privateParentCreate.status, 404);
    const formDatabaseCommand = {
      ...databaseCreationCommand,
      request_id: randomUUID(),
      container_id: randomUUID(),
      database: {
        ...databaseCreationCommand.database,
        database_id: randomUUID(),
        view_id: randomUUID(),
        name: 'Form',
        layout: 7,
        responses_view_id: randomUUID(),
        initial_row_ids: [],
      },
    };
    const formDatabase = await api(databaseCreationPath, {
      method: 'POST', token: firstToken, body: formDatabaseCommand,
    });
    assert.equal(formDatabase.status, 200, JSON.stringify(formDatabase.data));
    const formPage = await api(`/api/workspace/${firstWorkspace}/view/${formDatabaseCommand.container_id}?depth=1`, { token: firstToken });
    assert.equal(formPage.status, 200, JSON.stringify(formPage.data));
    assert.deepEqual(formPage.data.data.children.map((child) => child.view_id).sort(),
      [formDatabaseCommand.database.view_id, formDatabaseCommand.database.responses_view_id].sort());
    assert.equal(formPage.data.data.children.find((child) => child.view_id === formDatabaseCommand.database.view_id).layout, 9);
    assert.equal(formPage.data.data.children.find((child) => child.view_id === formDatabaseCommand.database.responses_view_id).layout, 1);
    const formCollab = await api(
      `/api/workspace/v1/${firstWorkspace}/collab/${formDatabaseCommand.database.database_id}?collab_type=1`, { token: firstToken }
    );
    const formDoc = new Y.Doc({ guid: formDatabaseCommand.database.database_id });
    try {
      Y.applyUpdate(formDoc, Uint8Array.from(formCollab.data.data.doc_state));
      const formViews = formDoc.getMap('data').get('database').get('views');
      assert.equal(Number(formViews.get(formDatabaseCommand.database.view_id).get('layout')), 7);
      assert.equal(Number(formViews.get(formDatabaseCommand.database.responses_view_id).get('layout')), 0);
    } finally { formDoc.destroy(); }

    const boardDatabaseCommand = {
      ...databaseCreationCommand,
      request_id: randomUUID(),
      container_id: randomUUID(),
      database: {
        ...databaseCreationCommand.database,
        database_id: randomUUID(),
        view_id: randomUUID(),
        name: 'Board',
        layout: 1,
        initial_row_ids: [randomUUID(), randomUUID(), randomUUID()],
      },
    };
    const boardDatabase = await api(databaseCreationPath, {
      method: 'POST', token: firstToken, body: boardDatabaseCommand,
    });
    assert.equal(boardDatabase.status, 200, JSON.stringify(boardDatabase.data));
    const boardPage = await api(`/api/workspace/${firstWorkspace}/view/${boardDatabaseCommand.container_id}?depth=1`, { token: firstToken });
    assert.equal(boardPage.status, 200, JSON.stringify(boardPage.data));
    assert.equal(boardPage.data.data.children[0].layout, 2);
    const boardFields = await api(
      `/api/workspace/${firstWorkspace}/database/${boardDatabaseCommand.database.database_id}/fields`, { token: firstToken }
    );
    assert.equal(boardFields.status, 200, JSON.stringify(boardFields.data));
    const boardCollab = await api(
      `/api/workspace/v1/${firstWorkspace}/collab/${boardDatabaseCommand.database.database_id}?collab_type=1`, { token: firstToken }
    );
    const boardDoc = new Y.Doc({ guid: boardDatabaseCommand.database.database_id });
    try {
      Y.applyUpdate(boardDoc, Uint8Array.from(boardCollab.data.data.doc_state));
      const boardView = boardDoc.getMap('data').get('database').get('views').get(boardDatabaseCommand.database.view_id);
      const group = boardView.get('groups').get(0);
      assert.equal(Number(boardView.get('layout')), 1);
      assert.ok(boardDoc.getMap('data').get('database').get('fields').has(group.get('field_id')));
      assert.ok(group.get('groups').get(0).length > 0);
    } finally { boardDoc.destroy(); }

    const databaseViewCreationPath = `/api/workspace/${firstWorkspace}/v2/page-view/database-view/default`;
    const calendarViewCommand = {
      schema_version: 'v1',
      request_id: randomUUID(),
      database_restore_id: '00000000-0000-0000-0000-000000000000',
      view: {
        database_id: databaseCreationCommand.database.database_id,
        view_id: randomUUID(),
        parent_view_id: databaseCreationCommand.container_id,
        source_view_id: databaseCreationCommand.database.view_id,
        name: 'نمای تقویمی',
        layout: 2,
        embedded: false,
        responses_view_id: null,
        timezone_id: 'Asia/Tehran',
      },
      position: { kind: 'end' },
      icon: null,
      extra: null,
    };
    const concurrentDatabaseViewCreates = await Promise.all([
      api(databaseViewCreationPath, { method: 'POST', token: firstToken, body: calendarViewCommand }),
      api(databaseViewCreationPath, { method: 'POST', token: firstToken, body: calendarViewCommand }),
    ]);
    assert.deepEqual(concurrentDatabaseViewCreates.map((result) => result.status), [200, 200],
      `${JSON.stringify(concurrentDatabaseViewCreates.map((result) => result.data))}\n${serverLog}`);
    assert.deepEqual(concurrentDatabaseViewCreates.map((result) => result.data.data.outcome).sort(), ['already_applied', 'applied']);
    const calendarFolder = await api(`/api/workspace/${firstWorkspace}/view/${calendarViewCommand.view.view_id}?depth=0`, { token: firstToken });
    assert.equal(calendarFolder.status, 200, JSON.stringify(calendarFolder.data));
    assert.equal(calendarFolder.data.data.parent_view_id, databaseCreationCommand.container_id);
    assert.equal(calendarFolder.data.data.layout, 3);
    const calendarCollab = await api(
      `/api/workspace/v1/${firstWorkspace}/collab/${databaseCreationCommand.database.database_id}?collab_type=1`, { token: firstToken }
    );
    const calendarDoc = new Y.Doc({ guid: databaseCreationCommand.database.database_id });
    try {
      Y.applyUpdate(calendarDoc, Uint8Array.from(calendarCollab.data.data.doc_state));
      const database = calendarDoc.getMap('data').get('database');
      const calendarView = database.get('views').get(calendarViewCommand.view.view_id);
      const calendarDateFieldId = calendarView.get('layout_settings').get('2').get('field_id');
      const calendarDateField = database.get('fields').get(calendarDateFieldId);
      assert.equal(Number(calendarView.get('layout')), 2);
      assert.equal(calendarDateField.get('type_option').get('2').get('timezone_id'), 'Asia/Tehran');
      assert.deepEqual(calendarView.get('row_orders').toArray().map((row) => row.id),
        databaseCreationCommand.database.initial_row_ids);
    } finally { calendarDoc.destroy(); }

    const responsesViewId = randomUUID();
    const formViewCommand = {
      ...calendarViewCommand,
      request_id: randomUUID(),
      view: {
        ...calendarViewCommand.view,
        view_id: randomUUID(),
        name: 'نمای فرم',
        layout: 7,
        responses_view_id: responsesViewId,
        timezone_id: null,
      },
    };
    const createdFormView = await api(databaseViewCreationPath, { method: 'POST', token: firstToken, body: formViewCommand });
    assert.equal(createdFormView.status, 200, JSON.stringify(createdFormView.data));
    assert.deepEqual(createdFormView.data.data.result.view_ids, [formViewCommand.view.view_id, responsesViewId]);
    const responsesFolder = await api(`/api/workspace/${firstWorkspace}/view/${responsesViewId}?depth=0`, { token: firstToken });
    assert.equal(responsesFolder.status, 200, JSON.stringify(responsesFolder.data));
    assert.equal(responsesFolder.data.data.parent_view_id, databaseCreationCommand.container_id);
    assert.equal(responsesFolder.data.data.layout, 1);

    const inaccessibleDatabaseView = await api(databaseViewCreationPath, {
      method: 'POST', token: invitedToken, acceptLanguage: 'fa-IR',
      body: { ...calendarViewCommand, request_id: randomUUID(), view: { ...calendarViewCommand.view,
        database_id: privateDatabaseId, view_id: randomUUID(), parent_view_id: firstWorkspace,
        source_view_id: privateGridId } },
    });
    assert.equal(inaccessibleDatabaseView.status, 404);
    assert.match(inaccessibleDatabaseView.data.message, /نمای منبع پایگاه داده/);

    const unsupportedDatabaseLayout = await api(databaseCreationPath, {
      method: 'POST', token: firstToken,
      body: { ...databaseCreationCommand, request_id: randomUUID(), container_id: randomUUID(),
        database: { ...databaseCreationCommand.database, database_id: randomUUID(), view_id: randomUUID(), layout: 9 } },
    });
    assert.equal(unsupportedDatabaseLayout.status, 501);
    const lockDatabaseParent = new Pool({ connectionString: databaseUrl });
    try {
      await lockDatabaseParent.query(
        'UPDATE hambaft_core.pages SET is_locked = true WHERE workspace_id = $1 AND view_id = $2',
        [firstWorkspace, databaseCreationCommand.container_id]
      );
      const lockedDatabaseParent = await api(databaseCreationPath, {
        method: 'POST', token: firstToken,
        body: { ...databaseCreationCommand, request_id: randomUUID(), parent_view_id: databaseCreationCommand.container_id,
          container_id: randomUUID(), database: { ...databaseCreationCommand.database, database_id: randomUUID(), view_id: randomUUID(),
            embedded: true, initial_row_ids: [randomUUID(), randomUUID(), randomUUID()] } },
      });
      assert.equal(lockedDatabaseParent.status, 423);
      assert.equal(lockedDatabaseParent.data.code, 'PAGE_LOCKED');
      const lockedDatabaseViewParent = await api(databaseViewCreationPath, {
        method: 'POST', token: firstToken,
        body: { ...calendarViewCommand, request_id: randomUUID(), view: { ...calendarViewCommand.view,
          view_id: randomUUID(), parent_view_id: databaseCreationCommand.container_id } },
      });
      assert.equal(lockedDatabaseViewParent.status, 423);
      assert.equal(lockedDatabaseViewParent.data.code, 'PAGE_LOCKED');
    } finally {
      await lockDatabaseParent.query(
        'UPDATE hambaft_core.pages SET is_locked = false WHERE workspace_id = $1 AND view_id = $2',
        [firstWorkspace, databaseCreationCommand.container_id]
      );
      await lockDatabaseParent.end();
    }

    doc.destroy();
    reopened.destroy();
  } finally {
    if (backend.exitCode === null) {
      const exited = once(backend, 'exit').catch(() => undefined);
      backend.kill('SIGTERM');
      await exited;
    }
    await new Promise((resolve) => smtp.server.close(resolve));
    await new Promise((resolve) => consoleGotrue.server.close(resolve));
  }
});
