import { Problem, requireId, textValue } from './security.js';

export async function listButtonSlackChannels(input, principal, { oauth, fetchImpl = fetch }) {
  const { provider, token } = await oauth.credentials(principal, requireId(input.connection_id));
  if (provider !== 'slack') throw new Problem(403, 'tool_denied');
  const channels = [];
  let cursor = '';
  for (let page = 0; page < 5; page++) {
    const url = new URL('https://slack.com/api/conversations.list');
    url.search = new URLSearchParams({ types: 'public_channel,private_channel', exclude_archived: 'true', limit: '200',
      ...(cursor ? { cursor } : {}) }).toString();
    const response = await fetchImpl(url.href, { redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + token } });
    if (!response.ok) throw new Problem(502, 'slack_failed');
    const result = await response.json();
    if (!result.ok || !Array.isArray(result.channels)) throw new Problem(502, 'slack_failed');
    for (const channel of result.channels) {
      if (channel.is_member && /^[CG][A-Z0-9]{7,31}$/.test(channel.id) && typeof channel.name === 'string')
        channels.push({ id: channel.id, label: channel.name.slice(0, 160) });
    }
    cursor = result.response_metadata?.next_cursor || '';
    if (!cursor) break;
  }
  return { channels, truncated: Boolean(cursor) };
}

/** The connection is owned by the current Hambaft user and workspace. */
export async function sendButtonSlack(input, principal, { oauth, fetchImpl = fetch }) {
  const connection = requireId(input.connection_id);
  const channel = input.channel;
  const message = textValue(input.message, 4000);
  if (typeof channel !== 'string' || !/^[CGD][A-Z0-9]{7,31}$/.test(channel) || !message)
    throw new Problem(400, 'invalid_arguments');
  const { provider, token } = await oauth.credentials(principal, connection);
  if (provider !== 'slack') throw new Problem(403, 'tool_denied');
  try {
    const response = await fetchImpl('https://slack.com/api/chat.postMessage', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ channel, text: message, unfurl_links: false, unfurl_media: false }),
    });
    if (response.status >= 500) throw new Problem(409, 'action_uncertain');
    if (!response.ok) throw new Problem(502, 'slack_failed');
    const result = await response.json();
    if (!result.ok) throw new Problem(502, 'slack_failed');
    return { ok: true };
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(409, 'action_uncertain');
  }
}
