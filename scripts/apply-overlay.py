#!/usr/bin/env python3
"""Install the versioned overlay into an existing Mermaid checkout without clobbering files."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

from mermaid_source import verify_mermaid_checkout


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", required=True, type=Path)
    parser.add_argument("--bootstrap", action="store_true", help="Run the pinned Conductor bootstrap after copying.")
    args = parser.parse_args()
    source = Path(__file__).resolve().parents[1]
    target = args.target.resolve()
    package_path = target / "packages/mermaid/package.json"
    if not package_path.is_file() or json.loads(package_path.read_text()).get("name") != "mermaid":
        raise ValueError("Target is not a Mermaid monorepo checkout.")
    source_issues = verify_mermaid_checkout(target)
    if source_issues:
        print(json.dumps({"status": "blocked", "reason": "Pinned Mermaid source preflight failed; no overlay files written.",
                          "diagnostics": source_issues}, indent=2))
        return 2
    manifest = json.loads((source / "files-manifest.json").read_text())
    ignore = target / ".gitignore"
    if ignore.is_symlink():
        raise ValueError("Refusing to modify a linked .gitignore.")
    files: list[tuple[Path, Path, str]] = []
    conflicts: list[str] = []
    for entry in manifest["files"]:
        relative = entry["path"]
        # Install the regression tests consumed by production task receipts.
        # Do not replace Mermaid's own CI or import overlay-only maintenance
        # tests, which require the standalone overlay Git repository.
        if relative in ('tests/test_ci_workflow.py', 'tests/test_manifest_overlay.py',
                        'tests/test_install_scope.py', 'tests/test_package_deliverable.py'):
            continue
        if not relative.startswith(("conductor/", "scripts/", "skills/", "tests/", "licenses/")):
            continue
        src = source / relative
        dst = target / relative
        if src.is_symlink() or not src.is_file() or digest(src) != entry["sha256"]:
            raise ValueError(f"Overlay integrity check failed: {relative}")
        if not dst.resolve().is_relative_to(target):
            raise ValueError(f"Destination escapes target: {relative}")
        parent = dst.parent
        while parent != target:
            if parent.is_symlink():
                raise ValueError(f"Symlink destination ancestor: {relative}")
            parent = parent.parent
        if dst.exists() and (not dst.is_file() or digest(dst) != entry["sha256"]):
            conflicts.append(relative)
        files.append((src, dst, relative))
    if conflicts:
        print(json.dumps({"status": "blocked", "reason": "Existing files differ; preserve and reconcile these before installation.", "files": conflicts}, indent=2))
        return 2
    copied: list[str] = []
    for src, dst, relative in files:
        if not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            copied.append(relative)
    current = ignore.read_text() if ignore.exists() else ""
    marker = "# Mermaid Conductor harness artifacts"
    if marker not in current:
        block = f"\n{marker}\n.conductor-lock/\nconductor/.runtime/\nskills/mermaid-diagram-synthesizer/node_modules/\nskills/mermaid-diagram-synthesizer/coverage/\n"
        ignore.write_text(current.rstrip() + "\n" + block)
    if args.bootstrap:
        subprocess.run(["bash", str(target / "scripts/bootstrap-conductor.sh"), "--root", str(target)], cwd=target, check=True)
    print(json.dumps({"status": "installed", "target": str(target), "copied": copied, "identical_existing": len(files) - len(copied)}, indent=2))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(json.dumps({"status": "blocked", "error": str(error)}), file=sys.stderr)
        sys.exit(2)
