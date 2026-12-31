#!/usr/bin/env bash
set -euo pipefail

readonly conductor_url='https://github.com/gemini-cli-extensions/conductor.git'
readonly conductor_revision='6e8f9a860bcdd6a2c423473c12e745200688c633'
root="$(pwd)"
register_gemini=false
while (($#)); do
  case "$1" in
    --root) root="${2:?--root requires a directory}"; shift 2 ;;
    --register-gemini) register_gemini=true; shift ;;
    --help) printf '%s\n' 'Usage: bash scripts/bootstrap-conductor.sh [--root MERMAID_ROOT] [--register-gemini]'; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
  esac
done
command -v git >/dev/null
command -v python3 >/dev/null
cd -- "$root"
root="$(pwd -P)"
test -f package.json && test -d packages/mermaid/src/diagram-api || {
  printf '%s\n' 'Run this script in a Mermaid monorepo checkout, or pass --root.' >&2
  exit 2
}
# Fail before creating *any* directory or index entry when the target merely
# resembles Mermaid. Never initialise Git inside a supplied directory.
python3 "$root/scripts/mermaid_source.py" --root "$root" || {
  printf '%s\n' 'Pinned Mermaid source preflight failed; no Conductor submodule installed.' >&2
  exit 2
}
python3 - "$root" <<'PY'
from pathlib import Path
import sys
root = Path(sys.argv[1]).resolve()
for relative in ('.agents/plugins', '.agents/conductor-gemini-bridge', '.gemini/extensions', 'conductor/tracks/archive', 'conductor/code_styleguides', 'skills/mermaid-diagram-synthesizer/scripts'):
    if not (root / relative).resolve().is_relative_to(root):
        raise SystemExit(f'Preserving a path that resolves outside the repository: {relative}')
PY
mkdir -p .agents/plugins .gemini/extensions conductor/tracks/archive conductor/code_styleguides skills/mermaid-diagram-synthesizer/scripts
readonly submodule_path='.agents/plugins/conductor'
[[ ! -L "$submodule_path" ]] || { printf '%s\n' 'Conductor must be a real submodule worktree, not a symbolic link.' >&2; exit 2; }
submodule_name="$(python3 - <<'PY'
import pathlib
import subprocess

if pathlib.Path('.gitmodules').is_file():
    result = subprocess.run(['git', 'config', '-f', '.gitmodules', '--get-regexp', r'^submodule\..*\.path$'], text=True, capture_output=True)
    if result.returncode not in (0, 1):
        raise SystemExit(result.stderr)
    names = []
    for line in result.stdout.splitlines():
        key, value = line.split(None, 1)
        if value == '.agents/plugins/conductor':
            names.append(key.removeprefix('submodule.').removesuffix('.path'))
    if len(names) > 1:
        raise SystemExit('More than one .gitmodules entry points at the Conductor directory.')
    if names:
        print(names[0])
PY
)"
if [[ -z "$submodule_name" ]]; then
  if [[ -e "$submodule_path" || -L "$submodule_path" ]]; then
    printf '%s\n' 'Conductor path exists without a matching submodule entry; preserve it and resolve the conflict.' >&2
    exit 2
  fi
  git submodule add --force --name conductor -- "$conductor_url" "$submodule_path"
else
  existing_url="$(git config -f .gitmodules --get "submodule.${submodule_name}.url")"
  [[ "$existing_url" = "$conductor_url" ]] || {
    printf '%s\n' 'The registered Conductor submodule has a different URL; no files changed.' >&2
    exit 2
  }
  git submodule update --init -- "$submodule_path"
fi
[[ "$(git -C "$submodule_path" config --local --get remote.origin.url)" = "$conductor_url" ]] || {
  printf '%s\n' 'The Conductor checkout origin differs from the pinned repository URL.' >&2
  exit 2
}
[[ -z "$(git -C "$submodule_path" status --porcelain)" ]] || {
  printf '%s\n' 'The Conductor submodule contains local changes; preserve them before changing its revision.' >&2
  exit 2
}
if ! git -C "$submodule_path" cat-file -e "${conductor_revision}^{commit}" 2>/dev/null; then
  git -C "$submodule_path" fetch --depth 1 origin "$conductor_revision"
fi
if [[ "$(git -C "$submodule_path" rev-parse HEAD)" != "$conductor_revision" ]]; then
  git -C "$submodule_path" checkout --detach "$conductor_revision"
fi
git add -- .gitmodules
git add --force -- "$submodule_path"
python3 "$root/scripts/build-gemini-bridge.py" --root "$root"
# The final installed-doctor gate is mandatory even for the standalone bootstrap.
# Do not link a global Gemini extension or report success on a partial checkout.
python3 "$root/scripts/conductor-doctor.py" --root "$root" --mode installed || {
  printf '%s\n' 'Conductor installed-doctor rejected the checkout; inspect the diagnostics before proceeding.' >&2
  exit 2
}
if "$register_gemini"; then
  command -v gemini >/dev/null || { printf '%s\n' 'Gemini CLI is not installed; bridge files are ready for later registration.' >&2; exit 2; }
  gemini extensions link "$root/.agents/conductor-gemini-bridge"
fi
printf '%s\n' "Conductor submodule pinned to $conductor_revision."
printf '%s\n' 'Context pointers and the project-local Gemini compatibility bridge are ready.'
printf '%s\n' 'The symlink does not register an extension globally. Use --register-gemini when Gemini CLI is installed.'
printf '%s\n' 'Install the verification toolchain with: npm ci --prefix skills/mermaid-diagram-synthesizer --ignore-scripts'
