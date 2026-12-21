#!/usr/bin/env bash
set -euo pipefail

# Prepare the published web baseline plus reviewed performance changes.
# This creates a source snapshot only. It never switches branches or deploys.
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
output=$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).resolve())' "${1:?Provide a new output directory}")
case "$output/" in
  "$repo/"*) echo "Output must be outside the repository" >&2; exit 1 ;;
esac
[ ! -e "$output" ] || { echo "Output already exists" >&2; exit 1; }
mkdir "$output"
mkdir "$output/source"
source_dir="$output/source"

git -C "$repo" archive fefd8ab690810697b17b8f148ad1be30ae4e346f apps/web | tar -xf - -C "$source_dir"

apply_change() {
  local commit=$1
  shift
  git -C "$repo" show --format= --binary "$commit" -- "$@" |
    (cd "$source_dir" && git apply)
}

apply_change 188cbadfe5451e2f6b70133d4934c47c2dbb0b6d apps/web/src/application/database-yjs/sort.ts
apply_change f1cb1c841a2148ec62f1fcba8704b0f2f537bf17 apps/web/index.html
apply_change 1005a7384a757dda85ecfdeb748152a120f8915d apps/web/src/components/app/AppRouter.tsx
apply_change 11c22065f1ebad1a9ef65aa160882e470703d865 apps/web/src/application/services/js-services/cache/index.ts
apply_change 2a85050ff81e096e51d06a710fa2bec6610d5f99 \
  apps/web/src/components/app/agents/AgentStudio.tsx apps/web/src/components/app/agents/utils/run-events.ts
apply_change 2f03136f1731cf1e3b0efe231b912efa35af4f58 \
  apps/web/docker/nginx.conf apps/web/vite.low-memory-minify.ts apps/web/vite.precompress-assets.ts
apply_change 421d50ea8b5964fb77dd925e30ee2233b4fde6c2 apps/web/src/components/app/agents/AgentStudio.tsx
apply_change 2a7b8139e7843534e57b54ed394629df4962868d \
  apps/web/src/application/database-yjs/selector.ts apps/web/src/application/database-yjs/sort.ts

# Use committed build tooling from this checkout for the reviewed snapshot.
tools_revision=$(git -C "$repo" rev-parse HEAD)
for tool in apps/web/vite.optimized-imports.ts apps/web/scripts/build-web.mjs \
  apps/web/scripts/build-command.mjs apps/web/scripts/build-dependencies.mjs; do
  mkdir -p "$source_dir/$(dirname "$tool")"
  git -C "$repo" show "$tools_revision:$tool" > "$source_dir/$tool"
done

python3 - "$source_dir/apps/web/vite.config.ts" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
source = path.read_text()
anchor = "import compatibilityPolicy from './src/application/compatibility/web-server-compatibility.json';"
assert source.count(anchor) == 1
source = source.replace(anchor, anchor + "\nimport { lowMemoryMinification } from './vite.low-memory-minify';\nimport { optimizedVendorImports } from './vite.optimized-imports';\nimport { precompressAssets } from './vite.precompress-assets';")
anchor = "    plugins: [\n      viteStaticCopy("
assert source.count(anchor) == 1
source = source.replace(anchor, "    plugins: [\n      isProd ? optimizedVendorImports(__dirname) : undefined,\n      lowMemoryBuild ? lowMemoryMinification() : undefined,\n      isProd ? precompressAssets() : undefined,\n      viteStaticCopy(")
path.write_text(source)

package = path.with_name('package.json')
source = package.read_text()
anchor = '&& vite build"'
assert source.count(anchor) == 1
package.write_text(source.replace(anchor, '&& APPFLOWY_BUILD_ENGINE=rollup node scripts/build-web.mjs"'))
PY

echo "Prepared $source_dir with build tools from $tools_revision"
