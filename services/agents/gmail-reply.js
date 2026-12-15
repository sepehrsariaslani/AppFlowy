import { Problem } from './security.js';

// Gmail requires the thread ID and RFC reply headers to attach a sent message
// to the original conversation. Never copy arbitrary provider headers.
export function makeGmailReply(original, to, body) {
  if (typeof to !== 'string' || to.length > 254 || !/^[^\s@<>(),;:\x00-\x1f\x7f]+@[^\s@<>(),;:\x00-\x1f\x7f]+$/.test(to) ||
      typeof body !== 'string' || body.length > 20000 || !/^[a-zA-Z0-9_-]+$/.test(original?.threadId ?? '')) {
    throw new Problem(400, 'invalid_arguments');
  }
  const headers = original?.payload?.headers;
  if (!Array.isArray(headers)) throw new Problem(502, 'integration_failed');
  const header = name => headers.find(h => typeof h?.name === 'string' && h.name.toLowerCase() === name)?.value;
  const messageId = header('message-id');
  const idPattern = /^<[^\s<>\x00-\x1f\x7f]+>$/;
  if (typeof messageId !== 'string' || messageId.length > 998 || !idPattern.test(messageId)) throw new Problem(502, 'integration_failed');
  const subject = header('subject') ?? '';
  if (typeof subject !== 'string' || subject.length > 500 || /[\r\n\x00-\x1f\x7f]/.test(subject)) throw new Problem(502, 'integration_failed');
  const oldReferences = header('references') ?? '';
  if (typeof oldReferences !== 'string' || oldReferences.length > 4000 || /[\r\n\x00-\x1f\x7f]/.test(oldReferences)) throw new Problem(502, 'integration_failed');
  const references = oldReferences.trim() ? oldReferences.trim().split(/ +/) : [];
  if (references.some(id => !idPattern.test(id))) throw new Problem(502, 'integration_failed');
  if (!references.includes(messageId)) references.push(messageId);
  const replySubject = /^re\s*:/i.test(subject) ? subject : 'Re: ' + subject;
  // Encoded words are bounded and split at character boundaries.
  const chunks = []; let chunk = '';
  for (const char of replySubject) {
    if (Buffer.byteLength(chunk + char) > 30) { chunks.push(chunk); chunk = ''; }
    chunk += char;
  }
  if (chunk) chunks.push(chunk);
  const encodedSubject = chunks.map(c => '=?UTF-8?B?' + Buffer.from(c).toString('base64') + '?=').join('\r\n ');
  const raw = [
    'To: ' + to, 'Subject: ' + encodedSubject, 'In-Reply-To: ' + messageId,
    'References: ' + references.join('\r\n '), 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(body, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '',
  ].join('\r\n');
  return { threadId: original.threadId, raw: Buffer.from(raw).toString('base64url') };
}
