#!/usr/bin/env python3
"""Check the repository before a commit or a directory submission.

        python3 scripts/check.py

It checks the four plugins and both marketplaces:

- every manifest parses, and every file a manifest or marketplace names exists;
- the four plugins carry the same skill, the same version and the repository's LICENSE;
- the AppFlowy Cloud plugins (claude/appflowy, codex/appflowy) point at AppFlowy Cloud's fixed
    https MCP URL, and the self-hosted ones (the Codex URL and any default of the Claude
    `server_url` setting) do not, however the URL is written (host case, :443, a trailing slash);
- codex/appflowy's server declares OAuth with a CIMD client for OpenAI's portal;
- the Claude plugins have a README of at least 40 words outside code blocks and no top-level bin/;
- the Codex plugins stay within OpenAI's directory limits, and codex/appflowy carries exactly five
    positive and three negative review cases whose tools_triggered are all in catalog/tools.json;
- catalog/tools.json is a whole export of AppFlowy's MCP tool catalog (its tools_integrity
    digest, tool_count and version match its tools), every tool that writes requires
    `confirm: true`, and the write-scope exceptions in scripts/annotation-table.py are destructive
    tools in it;
- SUBMISSION.md's annotation table lists exactly the catalog's tools, each once, with the
    catalog's title and hints and the scope the server requires, and is what
    scripts/annotation-table.py prints; its tool counts and catalog version match the catalog;
- when Claude Code is installed, `claude plugin validate --strict` passes on both Claude plugins
    and the marketplace, and `--profile directory` passes on claude/appflowy.
"""
import hashlib
import importlib.util
import json
import re
import shutil
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]

CLOUD_MCP_URL = 'https://beta.appflowy.cloud/mcp'
DEFAULT_PORTS = {'https': 443, 'http': 80}
LOCAL_HOSTS = ('localhost', '127.0.0.1', '::1')
# What OpenAI's portal reads from codex/appflowy/.mcp.json: OAuth, preferring a Client ID Metadata
# Document client (https://developers.openai.com/plugins/build/plugins#configure-mcp-authentication).
# A cimd client object carries no clientId or credentials.
OPENAI_CLOUD_AUTH = {'type': 'oauth', 'client': {'mode': 'cimd'}}
CLAUDE_CLOUD = 'claude/appflowy'
CLAUDE_SELF_HOSTED = 'claude/appflowy-self-hosted'
CODEX_CLOUD = 'codex/appflowy'
CODEX_SELF_HOSTED = 'codex/appflowy-self-hosted'
PLUGINS = (CLAUDE_CLOUD, CLAUDE_SELF_HOSTED, CODEX_CLOUD, CODEX_SELF_HOSTED)
CLAUDE_MARKETPLACE = '.claude-plugin/marketplace.json'
CODEX_MARKETPLACE = '.agents/plugins/marketplace.json'
MARKETPLACES = {
    CLAUDE_MARKETPLACE: {'appflowy': CLAUDE_CLOUD, 'appflowy-self-hosted': CLAUDE_SELF_HOSTED},
    CODEX_MARKETPLACE: {'appflowy': CODEX_CLOUD, 'appflowy-self-hosted': CODEX_SELF_HOSTED},
}

# AppFlowy's MCP tool catalog (tools/list plus tools_integrity), exported from AppFlowy-Cloud;
# README's "Working on the plugins" says how. Review cases may name only its tools.
CATALOG = 'catalog/tools.json'
SUBMISSION = 'SUBMISSION.md'
SCOPES = ('read', 'write', 'admin')


def load_script(name):
    """scripts/<name>.py as a module (its file name need not be a Python identifier)."""
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'),
                                                  ROOT / 'scripts' / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ANNOTATION_TABLE = load_script('annotation-table')

# OpenAI's final directory submission limits
# (https://developers.openai.com/plugins/deploy/submission-errors#final-directory-submission).
OPENAI_CATEGORIES = {
    'Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics',
    'Communication', 'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel',
    'Entertainment', 'Other',
}
OPENAI_URL_FIELDS = ('websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL')
OPENAI_FORBIDDEN_KEYS = {'test_credentials', 'reviewer_instructions', 'clientSecret'}
SYSTEM_FILES = {'.DS_Store', 'Thumbs.db', 'desktop.ini', '__MACOSX'}


def load(relative):
    return json.loads((ROOT / relative).read_text())


def normalized_url(url):
    """`url` with a lowercase scheme and host, no default port (:443 for https, :80 for http) and
    no trailing slash, so two spellings of one endpoint compare equal. A URL whose port does not
    parse comes back unchanged."""
    parts = urlsplit(url.strip())
    try:
        port = parts.port
    except ValueError:
        return url
    host = parts.hostname or ''
    if ':' in host:
        host = f'[{host}]'
    if port is not None and port != DEFAULT_PORTS.get(parts.scheme):
        host = f'{host}:{port}'
    userinfo, at, _ = parts.netloc.rpartition('@')
    return urlunsplit((parts.scheme, f'{userinfo}{at}{host}', parts.path.rstrip('/'), parts.query,
                       parts.fragment))


def is_cloud_url(url):
    return normalized_url(url) == normalized_url(CLOUD_MCP_URL)


def manifest_path(plugin):
    """The plugin.json of a plugin folder, relative to the repository."""
    kind = '.claude-plugin' if plugin.startswith('claude/') else '.codex-plugin'
    return f'{plugin}/{kind}/plugin.json'


def tree(directory):
    """Relative path -> bytes of every file under `directory`."""
    return {path.relative_to(directory).as_posix(): path.read_bytes()
            for path in sorted(directory.rglob('*')) if path.is_file()}


def servers(plugin):
    return load(f'{plugin}/.mcp.json')['mcpServers']


def words_outside_code(markdown):
    return len(re.sub(r'```.*?```', ' ', markdown, flags=re.S).split())


def keys(value):
    """Every object key anywhere in a JSON value."""
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from keys(item)


def image_sizes(path):
    """The (width, height) pairs a reader may take for a PNG or SVG icon: an SVG's viewBox and
    its width/height attributes each count. Raises ValueError when there is none."""
    if path.suffix == '.png':
        head = path.read_bytes()[:24]
        if head[:8] != b'\x89PNG\r\n\x1a\n' or head[12:16] != b'IHDR':
            raise ValueError('not a PNG file')
        return [struct.unpack('>II', head[16:24])]
    if path.suffix == '.svg':
        svg = ET.parse(path).getroot()
        sizes = []
        if svg.get('viewBox'):
            box = [float(part) for part in svg.get('viewBox').replace(',', ' ').split()]
            sizes.append((box[2], box[3]))
        if svg.get('width') or svg.get('height'):
            sizes.append((float(svg.get('width')), float(svg.get('height'))))
        if not sizes:
            raise ValueError('SVG has no viewBox and no width/height')
        return sizes
    raise ValueError(f'unsupported icon type {path.suffix}')


def check_layout(problems):
    skill = tree(ROOT / CLAUDE_CLOUD / 'skills')
    if not skill:
        problems.append(f'{CLAUDE_CLOUD}/skills is empty')
    license_text = (ROOT / 'LICENSE').read_bytes()
    versions = {}
    for plugin in PLUGINS:
        folder = ROOT / plugin
        if tree(folder / 'skills') != skill:
            problems.append(f'{plugin}/skills differs from {CLAUDE_CLOUD}/skills; keep one skill')
        if not (folder / 'LICENSE').is_file() or (folder / 'LICENSE').read_bytes() != license_text:
            problems.append(f'{plugin}/LICENSE is missing or differs from the repository LICENSE')
        for path in folder.rglob('*'):
            if path.name in SYSTEM_FILES or path.is_symlink():
                problems.append(f'{path.relative_to(ROOT)}: remove it (system file or symlink)')
        versions[plugin] = load(manifest_path(plugin)).get('version')
    if len(set(versions.values())) != 1:
        problems.append(f'plugin versions differ; release them together: {versions}')


def check_marketplaces(problems):
    for marketplace, expected in MARKETPLACES.items():
        entries = load(marketplace)['plugins']
        listed = {entry['name']: entry for entry in entries}
        if set(listed) != set(expected) or len(entries) != len(expected):
            problems.append(f'{marketplace} lists {sorted(listed)}, expected {sorted(expected)}')
        for name, plugin in expected.items():
            entry = listed.get(name)
            if entry is None:
                continue
            source = entry['source']
            source = source if isinstance(source, str) else source['path']
            if (ROOT / source).resolve() != (ROOT / plugin).resolve():
                problems.append(f'{marketplace}: {name} points at {source}, not ./{plugin}')
            if load(manifest_path(plugin))['name'] != name:
                problems.append(f'{manifest_path(plugin)}: name is not {name}')


def check_claude(problems):
    for plugin in (CLAUDE_CLOUD, CLAUDE_SELF_HOSTED):
        folder = ROOT / plugin
        manifest = load(f'{plugin}/.claude-plugin/plugin.json')
        if (folder / 'bin').exists():
            problems.append(f'{plugin}/bin: claude.ai and Cowork refuse a top-level bin/')
        readme = folder / 'README.md'
        if not readme.is_file() or words_outside_code(readme.read_text()) < 40:
            problems.append(f'{plugin}/README.md needs at least 40 words outside code blocks')
        icon = manifest.get('icon')
        if not icon or not (folder / icon).is_file():
            problems.append(f'{plugin}: icon {icon} is missing')
        for field in ('homepage', 'documentationUrl', 'supportUrl', 'privacyPolicyUrl',
                      'termsOfServiceUrl'):
            if urlsplit(manifest.get(field, '')).scheme != 'https':
                problems.append(f'{plugin}: {field} must be an https URL')
        for field in ('displayName', 'description', 'license', 'author'):
            if not manifest.get(field):
                problems.append(f'{plugin}: set {field}')

    cloud = load(f'{CLAUDE_CLOUD}/.claude-plugin/plugin.json')
    if 'userConfig' in cloud:
        problems.append(f'{CLAUDE_CLOUD} must not ask for settings; its MCP URL is fixed')
    check_cloud_url(problems, CLAUDE_CLOUD)

    self_hosted = load(f'{CLAUDE_SELF_HOSTED}/.claude-plugin/plugin.json')
    server_url = self_hosted.get('userConfig', {}).get('server_url')
    if server_url is None:
        problems.append(f'{CLAUDE_SELF_HOSTED} must ask for server_url')
    elif 'default' in server_url:
        # set-server-url.py writes the customer's MCP URL here.
        check_self_hosted_url(problems, f'{CLAUDE_SELF_HOSTED}: server_url default',
                              server_url['default'])
    urls = [server.get('url') for server in servers(CLAUDE_SELF_HOSTED).values()]
    if urls != ['${user_config.server_url}']:
        problems.append(f'{CLAUDE_SELF_HOSTED}/.mcp.json must use ${{user_config.server_url}}, '
                        f'not {urls}')


def check_cloud_url(problems, plugin):
    urls = [server.get('url') for server in servers(plugin).values()]
    if urls != [CLOUD_MCP_URL]:
        problems.append(f'{plugin}/.mcp.json must have one server at {CLOUD_MCP_URL}, not {urls}')


def check_self_hosted_url(problems, where, url):
    """A self-hosted MCP URL: `https://<host>/mcp` (http only for localhost), and not AppFlowy
    Cloud's however it is spelled. Returns whether it passed."""
    if not isinstance(url, str):
        problems.append(f'{where}: the URL must be a string, not {url!r}')
        return False
    parts = urlsplit(url)
    if is_cloud_url(url):
        problems.append(f'{where}: {url} is AppFlowy Cloud\'s; use the appflowy plugin')
        return False
    if not url.endswith('/mcp') or (parts.scheme != 'https' and parts.hostname not in LOCAL_HOSTS):
        problems.append(f'{where}: url {url} must be https://<host>/mcp')
        return False
    return True


def check_openai_auth(problems):
    for name, server in servers(CODEX_CLOUD).items():
        auth = server.get('extensions', {}).get('com.openai', {}).get('auth')
        if auth != OPENAI_CLOUD_AUTH:
            problems.append(f'{CODEX_CLOUD}/.mcp.json: {name} must set extensions.com.openai.auth '
                            f'to {json.dumps(OPENAI_CLOUD_AUTH)}, not {json.dumps(auth)}')


def check_codex(problems):
    for plugin in (CODEX_CLOUD, CODEX_SELF_HOSTED):
        folder = ROOT / plugin
        manifest = load(f'{plugin}/.codex-plugin/plugin.json')
        interface = manifest['interface']
        for relative in (manifest['skills'], manifest['mcpServers'], interface['logo'],
                         interface['composerIcon']):
            if not (folder / relative).exists():
                problems.append(f'{plugin}: plugin.json references missing {relative}')
        for field in ('logo', 'composerIcon'):
            path = folder / interface[field]
            try:
                sizes = image_sizes(path)
            except (OSError, ValueError, ET.ParseError, TypeError) as error:
                problems.append(f'{plugin}: {field} {interface[field]}: {error}')
                continue
            for width, height in sizes:
                if width != height or width < 48:
                    problems.append(f'{plugin}: {field} must be square and at least 48x48, '
                                    f'not {width:g}x{height:g}')
        for field, limit in (('displayName', 30), ('shortDescription', 30),
                             ('longDescription', 4000), ('developerName', 80)):
            value = interface.get(field, '')
            if not value.strip() or len(value) > limit or (limit <= 80 and '\n' in value):
                problems.append(f'{plugin}: {field} must be 1-{limit} characters ({len(value)})')
        if interface.get('category') not in OPENAI_CATEGORIES:
            problems.append(f'{plugin}: category {interface.get("category")!r} is not OpenAI\'s')
        capabilities = interface.get('capabilities', [])
        if len(capabilities) > 20 or any(not c.strip() or len(c) > 120 for c in capabilities):
            problems.append(f'{plugin}: capabilities: at most 20, each 1-120 characters')
        prompts = interface.get('defaultPrompt', [])
        prompts = [prompts] if isinstance(prompts, str) else prompts
        if len(prompts) > 3 or len({' '.join(p.split()).lower() for p in prompts}) != len(prompts):
            problems.append(f'{plugin}: defaultPrompt: at most 3 unique prompts')
        for prompt in prompts:
            if not prompt.strip() or len(prompt) > 128 or '@' in prompt or '\n' in prompt:
                problems.append(f'{plugin}: defaultPrompt {prompt!r}: one line, 1-128 characters, '
                                f'no @mentions')
        for field in OPENAI_URL_FIELDS:
            if urlsplit(interface.get(field, '')).scheme != 'https':
                problems.append(f'{plugin}: {field} must be an https URL')
        if interface.get('screenshots'):
            problems.append(f'{plugin}: screenshots are allowed only for MCP servers with UI')
        forbidden = OPENAI_FORBIDDEN_KEYS.intersection(keys(manifest)).union(
            OPENAI_FORBIDDEN_KEYS.intersection(keys(load(f'{plugin}/.mcp.json'))))
        if forbidden:
            problems.append(f'{plugin}: OpenAI rejects {sorted(forbidden)} in a package')
        for excluded in ('hooks', '.app.json', 'apps'):
            if (folder / excluded).exists():
                problems.append(f'{plugin}/{excluded}: the plugin directory rejects it')

    check_cloud_url(problems, CODEX_CLOUD)
    check_openai_auth(problems)
    check_review(problems, load(f'{CODEX_CLOUD}/.codex-plugin/plugin.json'))

    self_hosted = list(servers(CODEX_SELF_HOSTED).items())
    if len(self_hosted) != 1 or self_hosted[0][0] == 'appflowy':
        problems.append(f'{CODEX_SELF_HOSTED}/.mcp.json must have one server, not named appflowy '
                        f'(Codex would merge it with the Cloud plugin\'s)')
    for name, server in self_hosted:
        url = server.get('url', '')
        if (check_self_hosted_url(problems, CODEX_SELF_HOSTED, url)
                and urlsplit(url).hostname == 'appflowy.example.com'):
            print(f'note: {CODEX_SELF_HOSTED} points at the placeholder URL; '
                  'run scripts/set-server-url.py <your AppFlowy URL> in your own copy')


def check_review(problems, manifest):
    known = {tool['name'] for tool in load(CATALOG)['tools']}
    openai = manifest.get('extensions', {}).get('com.openai', {})
    cases = openai.get('review', {}).get('test_cases', {})
    positive, negative = cases.get('positive', []), cases.get('negative', [])
    if len(positive) != 5 or len(negative) != 3:
        problems.append(f'{CODEX_CLOUD}: review needs exactly 5 positive and 3 negative cases, '
                        f'not {len(positive)} and {len(negative)}')
    for kind, required, items in (
        ('positive', ('description', 'prompt', 'tools_triggered', 'expected_behavior'), positive),
        ('negative', ('description', 'prompt'), negative)):
        for index, case in enumerate(items, 1):
            for field in required:
                if not isinstance(case.get(field), str) or not case[field].strip():
                    problems.append(f'{CODEX_CLOUD}: {kind} case {index} needs a text {field}')
            tools = case.get('tools_triggered')
            if isinstance(tools, str):
                unknown = {name.strip() for name in tools.split(',')} - known
                if unknown:
                    problems.append(f'{CODEX_CLOUD}: {kind} case {index} names tools that are not '
                                    f'in {CATALOG}: {sorted(unknown)}')
    if not openai.get('publication', {}).get('release_notes', '').strip():
        problems.append(f'{CODEX_CLOUD}: set extensions.com.openai.publication.release_notes')


def tools_digest(tools):
    """tools_integrity's digest, as compute_tools_digest() in AppFlowy-Cloud's
    tool_definitions.rs makes it: SHA-256 over each tool's JSON with sorted keys and no spaces,
    one per line."""
    digest = hashlib.sha256()
    for tool in tools:
        digest.update(json.dumps(tool, sort_keys=True, separators=(',', ':'),
                                 ensure_ascii=False).encode() + b'\n')
    return digest.hexdigest()


def check_catalog(problems):
    catalog = load(CATALOG)
    tools, integrity = catalog['tools'], catalog['tools_integrity']
    names = [tool['name'] for tool in tools]
    repeated = sorted({name for name in names if names.count(name) > 1})
    if repeated:
        problems.append(f'{CATALOG}: tools listed more than once: {repeated}')
    if (integrity.get('algorithm') != 'sha-256' or integrity.get('digest') != tools_digest(tools)
            or integrity.get('tool_count') != len(tools)
            or not str(integrity.get('version', '')).strip()):
        problems.append(f'{CATALOG}: tools_integrity (sha-256 digest, tool_count, version) does '
                        f'not match its tools; export the catalog again instead of editing it '
                        f'(README, Working on the plugins)')
    by_name = {tool['name']: tool for tool in tools}
    for tool in tools:
        required = tool['inputSchema'].get('required', [])
        if not tool.get('annotations', {}).get('readOnlyHint') and 'confirm' not in required:
            problems.append(f'{CATALOG}: {tool["name"]} writes without requiring confirm, which '
                            f'SUBMISSION.md and the skill promise')
    for name in sorted(ANNOTATION_TABLE.DESTRUCTIVE_WRITE_SCOPE_TOOLS):
        hints = by_name.get(name, {}).get('annotations', {})
        if hints.get('readOnlyHint') is not False or hints.get('destructiveHint') is not True:
            problems.append(f'scripts/annotation-table.py: DESTRUCTIVE_WRITE_SCOPE_TOOLS names '
                            f'{name}, which is not a destructive write in {CATALOG}; match '
                            f'auth.rs again')


def table_cells(line):
    return [cell.strip() for cell in line.strip().removeprefix('|').removesuffix('|').split('|')]


def check_submission(problems):
    catalog = load(CATALOG)
    try:
        expected = ANNOTATION_TABLE.rows(catalog)
    except ValueError as error:
        problems.append(str(error))
        return
    text = (ROOT / SUBMISSION).read_text()
    lines = text.split('\n')
    try:
        start, end = ANNOTATION_TABLE.table_span(lines)
    except ValueError as error:
        problems.append(str(error))
        return
    table = lines[start:end]
    columns = ('title', *ANNOTATION_TABLE.HINTS, 'scope')
    found = {}
    for line in table[2:]:
        cells = table_cells(line)
        name = cells[0].strip('`')
        if len(cells) != len(columns) + 2:
            problems.append(f'{SUBMISSION}: annotation row {name} has {len(cells)} cells, not '
                            f'{len(columns) + 2}')
        elif name in found:
            problems.append(f'{SUBMISSION}: annotation table lists {name} twice')
        else:
            found[name] = dict(zip(columns, cells[1:]))
    tools = {tool['name']: tool for tool in catalog['tools']}
    drift = [f'{SUBMISSION}: annotation table lacks {name}, which {CATALOG} lists'
             for name in sorted(tools.keys() - found.keys())]
    drift += [f'{SUBMISSION}: annotation table lists {name}, which {CATALOG} does not'
              for name in sorted(found.keys() - tools.keys())]
    for name in sorted(tools.keys() & found.keys()):
        hints = tools[name]['annotations']
        actual = {'title': hints['title'], 'scope': ANNOTATION_TABLE.scope(tools[name]),
                  **{hint: json.dumps(hints[hint]) for hint in ANNOTATION_TABLE.HINTS}}
        drift += [f'{SUBMISSION}: {name} {column} is {found[name][column]!r} in the annotation '
                  f'table, {actual[column]!r} in {CATALOG}'
                  for column in columns if found[name][column] != actual[column]]
    if drift:
        problems += drift + [f'{SUBMISSION}: run python3 scripts/annotation-table.py --write']
    elif table != expected:
        problems.append(f'{SUBMISSION}: the annotation table differs from what '
                        f'scripts/annotation-table.py prints (header, order or a justification); '
                        f'change JUSTIFICATIONS there and run it with --write')

    scopes = [ANNOTATION_TABLE.scope(tool) for tool in catalog['tools']]
    read, write, admin = (scopes.count(scope) for scope in SCOPES)
    changing = write + admin
    for phrase in (f'Synced from the server: {len(scopes)} tools',
                   f'{read} tools only read; {changing} change content. Each of those {changing}',
                   f'(`write` for {write}, `admin` for {admin})',
                   f'(catalog version {catalog["tools_integrity"]["version"]})'):
        if phrase not in ' '.join(text.split()):
            problems.append(f'{SUBMISSION}: say "{phrase}" to match {CATALOG}')


def run_claude_validator(problems):
    if not shutil.which('claude'):
        print('note: Claude Code is not installed; skipped claude plugin validate')
        return
    runs = [['--strict', CLAUDE_CLOUD], ['--strict', CLAUDE_SELF_HOSTED], ['--strict', '.'],
            ['--strict', '--profile', 'directory', CLAUDE_CLOUD]]
    for arguments in runs:
        command = ['claude', 'plugin', 'validate', *arguments]
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        if result.returncode != 0:
            problems.append(f'{" ".join(command)}:\n{result.stdout}{result.stderr}')


def check():
    problems = []
    manifests = [CLAUDE_MARKETPLACE, CODEX_MARKETPLACE, CATALOG]
    for plugin in PLUGINS:
        manifests += [manifest_path(plugin), f'{plugin}/.mcp.json']
    for path in manifests:
        try:
            load(path)
        except (OSError, json.JSONDecodeError) as error:
            problems.append(f'{path}: {error}')
    if problems:
        return problems
    for step in (check_layout, check_marketplaces, check_claude, check_codex, check_catalog,
                 check_submission):
        try:
            step(problems)
        except (KeyError, TypeError, AttributeError) as error:
            problems.append(f'{step.__name__}: malformed manifest or catalog ({error!r})')
    run_claude_validator(problems)
    return problems


if __name__ == '__main__':
    found = check()
    for problem in found:
        print(problem, file=sys.stderr)
    print('ok' if not found else f'{len(found)} problem(s)')
    sys.exit(1 if found else 0)
