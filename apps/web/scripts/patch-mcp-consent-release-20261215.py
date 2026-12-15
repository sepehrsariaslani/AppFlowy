"""Create the MCP consent retry release from the verified scopes build."""

from pathlib import Path
import argparse, json, re, shutil

# One-time incremental recovery for the 2026-12-15 MCP consent release.
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path, help='Original successful web release')
parser.add_argument('target', type=Path, help='New, nonexistent release directory')
args = parser.parse_args()
source, target = args.source.resolve(), args.target.resolve()
assert source.is_dir() and source != target

assert not target.exists(), 'release directory already exists'
files = {p.relative_to(source): p.read_text() for p in source.rglob('*') if p.is_file() and p.suffix in ('.js', '.html', '.css')}
seeds = {p.name: p for p in files if p.name in {
    'McpAuthorizePage-CRVvDAyh.js', 'McpClientIdentity-iH5qbb4t.js',
    'en-Bmsz7OHW.js', 'fa-DofcISPE.js'}}
assert len(seeds) == 4
def replace_once(text, old, new):
    assert text.count(old) == 1, (old[:100], text.count(old))
    return text.replace(old, new)
page = seeds['McpAuthorizePage-CRVvDAyh.js']
files[page] = replace_once(files[page],
    'failure.dismissible?consent.dismissFailure:void 0',
    'failure.reason==="invalid_session"?consent.reload:failure.dismissible?consent.dismissFailure:void 0')
files[page] = replace_once(files[page],
    'clearTransientCancelFailure();setLoadAttempt(attempt=>attempt+1)',
    'clearTransientCancelFailure();setStatusAttempt(attempt=>attempt+1);setLoadAttempt(attempt=>attempt+1)')
identity = seeds['McpClientIdentity-iH5qbb4t.js']
files[identity] = replace_once(files[identity],
    'invalid_session:{message:true,retryable:false,fatal:false,cancellable:true,account:true}',
    'invalid_session:{message:true,retryable:true,fatal:false,cancellable:true,account:true}')
for name, old, new in [
    ('en-Bmsz7OHW.js', "Hambaft couldn't verify your session for AI apps. Sign in again to continue.",
     "Hambaft couldn't verify your session for AI apps. Try again, or use another account to sign in."),
    ('fa-DofcISPE.js', 'هم‌بافت نتوانست جلسه شما را برای برنامه های هوش مصنوعی تأیید کند. برای ادامه دوباره وارد سیستم شوید.',
     'هم‌بافت نتوانست نشست شما را برای برنامه‌های هوش مصنوعی تأیید کند. دوباره امتحان کنید یا با حساب دیگری وارد شوید.')
]:
    p = seeds[name]
    files[p] = replace_once(files[p], '"invalid_session":' + json.dumps(old, ensure_ascii=False),
                           '"invalid_session":' + json.dumps(new, ensure_ascii=False))
by_filename = {p.name: p for p in files if p.suffix == '.js'}
assert len(by_filename) == sum(p.suffix == '.js' for p in files)
reverse = {}
for p, content in files.items():
    for ref in set(re.findall(r'[A-Za-z0-9_.-]+\.js', content)):
        if ref in by_filename:
            reverse.setdefault(by_filename[ref], set()).add(p)
changed = set(seeds.values())
queue = list(changed)
while queue:
    for parent in reverse.get(queue.pop(), ()):
        if parent not in changed:
            changed.add(parent)
            queue.append(parent)
renames = {p.name: p.stem + '-mcp-r10.js' for p in changed if p.suffix == '.js'}
assert len(renames) == sum(p.suffix == '.js' for p in changed)
pattern = re.compile(r'[A-Za-z0-9_.-]+\.js')
shutil.copytree(source, target)
for p in changed:
    content = pattern.sub(lambda m: renames.get(m.group(), m.group()), files[p])
    dest = target / (p.with_name(renames[p.name]) if p.suffix == '.js' else p)
    assert p.suffix != '.js' or not dest.exists()
    dest.write_text(content)
print('Incremental release created with', len(renames), 'new JavaScript URLs')
