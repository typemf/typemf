#!/usr/bin/env bash
# Checks that the Ecore metamodel code in packages/core/src/metamodel is current: generates it from
# Ecore.ecore with the config of run-generator.sh into a temporary folder, formats it the same way,
# and compares. Files only in the repository are the hand-written ones and are ignored. Writes
# nothing into the checkout except the generator's dist/. Exit 0: current; exit 1: lists the
# missing and differing files.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
metamodel="$root/packages/core/src/metamodel"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Build the generator and the packages it depends on.
pnpm --dir "$root" exec turbo run build --filter=@typemf/generator --output-logs=errors-only

# The config of run-generator.sh, writing into the temporary folder instead.
node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const [configPath, outputDir, target] = process.argv.slice(1);
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  config.ecoreFile = path.resolve(path.dirname(configPath), config.ecoreFile);
  config.outputDir = outputDir;
  fs.writeFileSync(target, JSON.stringify(config, null, 2));
' "$here/typemf-ecore-generator.typemf-generator.json" "$tmp/out" "$tmp/check.typemf-generator.json"

node "$root/packages/generator/dist/cli.js" "$tmp/check.typemf-generator.json" >/dev/null
# The files lie outside the checkout: Prettier settings that depend on a file's location (an
# overrides glob in .prettierrc.json, an .editorconfig) would not apply here, only in run-generator.sh.
pnpm --dir "$root" exec prettier --config "$root/.prettierrc.json" --write "$tmp/out" --log-level warn

stale=0
count=0
while IFS= read -r file; do
  count=$((count + 1))
  rel="${file#"$tmp/out/"}"
  if [ ! -f "$metamodel/$rel" ]; then
    echo "missing in repository: packages/core/src/metamodel/$rel"
    stale=1
  elif ! cmp -s "$metamodel/$rel" "$file"; then
    echo "differs: packages/core/src/metamodel/$rel"
    diff -u --label "committed/$rel" --label "generated/$rel" "$metamodel/$rel" "$file" | head -40 | sed 's/^/    /' || true
    stale=1
  fi
done < <(find "$tmp/out" -type f | LC_ALL=C sort)

if [ "$count" -eq 0 ]; then
  echo "The generator wrote no files." >&2
  exit 1
fi
if [ "$stale" -ne 0 ]; then
  echo
  echo "The committed metamodel does not match Ecore.ecore and the generator templates."
  echo "After a change to either, run ecore-workspace/run-generator.sh and commit the result."
  echo "If Ecore.ecore changed unexpectedly, compare it with its history before regenerating."
  exit 1
fi
echo "metamodel current ($count generated files compared)"
