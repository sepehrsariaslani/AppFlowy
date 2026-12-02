#!/usr/bin/env python3
"""Point the self-hosted AppFlowy plugins at one AppFlowy server.

    python3 scripts/set-server-url.py https://appflowy.example.com

Accepts the server's origin or its MCP URL (`<origin>/mcp`, shown in AppFlowy under
Settings -> MCP). It writes that MCP URL into the self-hosted plugins only:

- codex/appflowy-self-hosted/.mcp.json: Codex has no install-time prompt, so the URL is part of
  the plugin;
- claude/appflowy-self-hosted/.claude-plugin/plugin.json: the default of the `server_url` setting
  Claude Code asks for at install (users can still change it).

The AppFlowy Cloud plugins (claude/appflowy, codex/appflowy) keep AppFlowy Cloud's URL, which
scripts/check.py enforces. Commit the result to your own copy of this repository and install the
self-hosted plugins from it.
"""
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from check import LOCAL_HOSTS, is_cloud_url, normalized_url  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CODEX_MCP = ROOT / 'codex/appflowy-self-hosted/.mcp.json'
CODEX_SERVER = 'appflowy-self-hosted'
CLAUDE_MANIFEST = ROOT / 'claude/appflowy-self-hosted/.claude-plugin/plugin.json'


def mcp_url(raw):
    """`<origin>/mcp` from an origin or MCP URL, with a lowercase host and no default port; an
    error for anything else, AppFlowy Cloud's URL included however it is spelled."""
    value = raw.strip().rstrip('/')
    if value.endswith('/mcp'):
        value = value[:-len('/mcp')]
    parts = urlsplit(value)
    local = parts.hostname in LOCAL_HOSTS
    if parts.scheme not in ('https', 'http') or (parts.scheme == 'http' and not local):
        raise ValueError('use an https:// URL (http:// only for localhost)')
    if not parts.hostname or parts.username or parts.password:
        raise ValueError('use a URL with a host and no credentials')
    try:
        parts.port
    except ValueError:
        raise ValueError('use a URL with a valid port') from None
    if parts.path not in ('', '/') or parts.query or parts.fragment:
        raise ValueError('use the server origin, optionally followed by /mcp')
    url = normalized_url(f'{parts.scheme}://{parts.netloc}/mcp')
    if is_cloud_url(url):
        raise ValueError('that is AppFlowy Cloud; install the appflowy plugin instead')
    return url


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2) + '\n')


def main(argv):
    if len(argv) != 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    try:
        url = mcp_url(argv[1])
    except ValueError as error:
        print(f'set-server-url: {error}', file=sys.stderr)
        return 2
    codex = json.loads(CODEX_MCP.read_text())
    codex['mcpServers'][CODEX_SERVER]['url'] = url
    write_json(CODEX_MCP, codex)
    claude = json.loads(CLAUDE_MANIFEST.read_text())
    claude['userConfig']['server_url']['default'] = url
    write_json(CLAUDE_MANIFEST, claude)
    print(f'Self-hosted AppFlowy MCP URL set to {url}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
