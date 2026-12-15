"""Preserve MCP r10 consent fixes in the frozen, unminified agent release."""

import argparse
import json
import re
import shutil
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    source, target = args.source.resolve(), args.target.resolve()
    if not source.is_dir() or target.exists() or source == target or source in target.parents:
        parser.error("Use an existing source and a new target outside it")

    files = {
        path.relative_to(source): path.read_text()
        for path in source.rglob("*")
        if path.is_file() and path.suffix in (".js", ".html", ".css")
    }

    def seed(prefix):
        matches = [path for path in files if path.name.startswith(prefix) and path.suffix == ".js"]
        if len(matches) != 1:
            raise ValueError(f"Expected one {prefix} asset, found {len(matches)}")
        return matches[0]

    def replace_once(path, old, new):
        if files[path].count(old) != 1:
            raise ValueError(f"Unexpected contents of {path}")
        files[path] = files[path].replace(old, new)

    page = seed("McpAuthorizePage-")
    identity = seed("McpClientIdentity-")
    replace_once(
        page,
        """const reload = reactExports.useCallback(() => {
    setFailure(null);
    clearTransientCancelFailure();
    setLoadAttempt((attempt) => attempt + 1);""",
        """const reload = reactExports.useCallback(() => {
    setFailure(null);
    clearTransientCancelFailure();
    setStatusAttempt((attempt) => attempt + 1);
    setLoadAttempt((attempt) => attempt + 1);""",
    )
    replace_once(
        page,
        """return errorView(failure.reason, failure.dismissible ? consent.dismissFailure : void 0, {
      offerCancel: !failure.fromDeny
    });""",
        """return errorView(failure.reason, failure.reason === "invalid_session" ? consent.reload : failure.dismissible ? consent.dismissFailure : void 0, {
      offerCancel: !failure.fromDeny
    });""",
    )
    replace_once(
        identity,
        "invalid_session: { message: true, retryable: false, fatal: false, cancellable: true, account: true }",
        "invalid_session: { message: true, retryable: true, fatal: false, cancellable: true, account: true }",
    )

    seeds = {page, identity}
    translations = Path(__file__).resolve().parents[1] / "src/@types/translations"
    expected = {
        "en": "Hambaft couldn't verify your session for AI apps. Sign in again to continue.",
        "fa": "هم‌بافت نتوانست جلسه شما را برای برنامه های هوش مصنوعی تأیید کند. برای ادامه دوباره وارد سیستم شوید.",
    }
    pattern = re.compile(r"[A-Za-z0-9_.-]+\.js")
    for lang in ("en", "fa"):
        matches = [
            path for path in files
            if path.name.startswith(lang + "-") and path.suffix == ".js"
            and '"invalid_session":' in files[path]
        ]
        if len(matches) != 1:
            raise ValueError(f"Expected one {lang} translation asset")
        path = matches[0]
        match = re.search(r'("invalid_session":)("(?:\\.|[^"\\])*")', files[path])
        if not match or json.loads(match.group(2)) != expected[lang]:
            raise ValueError(f"Unexpected {lang} session translation")
        current = json.loads((translations / (lang + ".json")).read_text())
        replacement = current["mcp"]["consent"]["errors"]["invalid_session"]
        if replacement == expected[lang]:
            raise ValueError(f"Missing updated {lang} translation")
        files[path] = (
            files[path][:match.start(2)] + json.dumps(replacement, ensure_ascii=False)
            + files[path][match.end(2):]
        )
        seeds.add(path)

    by_name = {path.name: path for path in files if path.suffix == ".js"}
    if len(by_name) != sum(path.suffix == ".js" for path in files):
        raise ValueError("JavaScript filenames must be unique")
    reverse = {}
    for path, content in files.items():
        for name in set(pattern.findall(content)):
            if name in by_name:
                reverse.setdefault(by_name[name], set()).add(path)

    changed, queue = set(seeds), list(seeds)
    while queue:
        for parent in reverse.get(queue.pop(), ()):
            if parent not in changed:
                changed.add(parent)
                queue.append(parent)
    renames = {
        path.name: path.stem + "-agents-mcp-r10.js"
        for path in changed if path.suffix == ".js"
    }
    shutil.copytree(source, target)
    for path in changed:
        destination = target / (path.with_name(renames[path.name]) if path.suffix == ".js" else path)
        if path.suffix == ".js" and destination.exists():
            raise ValueError(f"Asset already exists: {destination}")
        destination.write_text(pattern.sub(lambda match: renames.get(match.group(), match.group()), files[path]))
    print("Prepared release with", len(renames), "updated JavaScript URLs.")


if __name__ == "__main__":
    main()
