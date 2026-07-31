#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(git -C "$script_dir" rev-parse --show-toplevel)"
goal_file="$script_dir/GOAL.md"
required_branch="research/chunk-throughput"

if [[ ! -d /Applications/ZCode.app ]]; then
  printf 'ZCode Desktop is not installed at /Applications/ZCode.app.\n' >&2
  exit 1
fi

if ! command -v pbcopy >/dev/null 2>&1; then
  printf 'pbcopy is required to prepare the ZCode Desktop goal.\n' >&2
  exit 1
fi

current_branch="$(git -C "$repo_root" branch --show-current)"
if [[ "$current_branch" != "$required_branch" ]]; then
  printf 'Expected branch %s, found %s. Refusing to start.\n' \
    "$required_branch" "${current_branch:-detached HEAD}" >&2
  exit 1
fi

for protected_path in research/chunk-throughput/harness js test; do
  if ! git -C "$repo_root" diff --quiet -- "$protected_path" ||
    ! git -C "$repo_root" diff --cached --quiet -- "$protected_path" ||
    [[ -n "$(git -C "$repo_root" ls-files --others --exclude-standard -- "$protected_path")" ]]; then
    printf 'Protected path has uncommitted changes: %s\n' "$protected_path" >&2
    exit 1
  fi
done

{
  printf '/goal '
  command cat "$goal_file"
} | pbcopy

cd "$repo_root"
open -a ZCode "$repo_root"

printf '%s\n' \
  'ZCode Desktop is open on the Candy World project.' \
  'The exact /goal command is on the clipboard.' \
  'Verify branch research/chunk-throughput, model GLM-5.2, and mode Edit automatically.' \
  'Paste into the composer, inspect it, then press Send yourself to begin.' \
  'No loop was started by this script.'
