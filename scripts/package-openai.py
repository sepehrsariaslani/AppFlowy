#!/usr/bin/env python3
"""Build the ZIP of codex/appflowy that OpenAI's plugin portal takes.

    python3 scripts/package-openai.py

Runs scripts/check.py first and stops if it finds a problem. The ZIP holds the plugin folder's
files at its root (one plugin root, as the portal requires), in a fixed order with fixed
timestamps, so the same commit always gives the same file: dist/appflowy-openai-<version>.zip.
"""
import json
import sys
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
import check  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / 'codex/appflowy'
DIST = ROOT / 'dist'
EPOCH = (1980, 1, 1, 0, 0, 0)


def main():
    problems = check.check()
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        print(f'{len(problems)} problem(s); fix them before packaging', file=sys.stderr)
        return 1
    version = json.loads((PLUGIN / '.codex-plugin/plugin.json').read_text())['version']
    DIST.mkdir(exist_ok=True)
    target = DIST / f'appflowy-openai-{version}.zip'
    files = sorted(path for path in PLUGIN.rglob('*') if path.is_file())
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            entry = zipfile.ZipInfo(path.relative_to(PLUGIN).as_posix(), EPOCH)
            entry.external_attr = 0o644 << 16
            entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, path.read_bytes())
    print(f'{target.relative_to(ROOT)}: {len(files)} files')
    return 0


if __name__ == '__main__':
    sys.exit(main())
