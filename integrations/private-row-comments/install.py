#!/usr/bin/env python3
"""Stage the private row comment module in a separate pinned AppFlowy-Cloud checkout.
No build, migration execution, network access, commits or pushes are performed.
"""
from pathlib import Path
import subprocess
import sys

if len(sys.argv) != 2:
    raise SystemExit("usage: python3 install.py /path/to/AppFlowy-Cloud")
source = Path(__file__).resolve().parent
target = Path(sys.argv[1]).resolve()
sha = subprocess.check_output(["git", "-C", str(target), "rev-parse", "HEAD"], text=True).strip()
if not sha.startswith("592f644"):
    raise SystemExit(f"Unsupported Cloud HEAD {sha}; review and port the module first.")
files = {
    target / "src/api/private_row_comments.rs": (source / "private_row_comments.rs").read_text(),
    target / "migrations/20261127090000_private_row_comments.sql": (source / "20261127090000_private_row_comments.sql").read_text(),
}
mod = target / "src/api/mod.rs"
workspace = target / "src/api/workspace.rs"
mod_text = mod.read_text()
workspace_text = workspace.read_text()
anchor = '  web::scope("/api/workspace")'
registration = anchor + '\n    .configure(crate::api::private_row_comments::configure)'
if "pub mod private_row_comments;" not in mod_text:
    files[mod] = mod_text.rstrip() + "\npub mod private_row_comments;\n"
if registration not in workspace_text:
    if workspace_text.count(anchor) != 1:
        raise SystemExit("Could not locate workspace scope safely.")
    files[workspace] = workspace_text.replace(anchor, registration, 1)
for path, content in files.items():
    if path not in (mod, workspace) and path.exists() and path.read_text() != content:
        raise SystemExit(f"Refusing to overwrite {path}")
# Guard against changing already modified upstream files.
dirty = subprocess.check_output(["git", "-C", str(target), "status", "--porcelain", "--",
    "src/api/mod.rs", "src/api/workspace.rs"], text=True).strip()
if dirty:
    for path in (mod, workspace):
        if path in files:
            raise SystemExit("Cloud registration files have local changes; integrate manually.")
for path, content in files.items():
    path.write_text(content)
print("Module staged in Cloud working tree. Review git diff and apply the normal Cloud migration/deployment procedure.")
