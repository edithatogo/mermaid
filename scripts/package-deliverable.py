#!/usr/bin/env python3
"""Create a checked file manifest and a complete, path-delimited Markdown source book."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re


FOUNDATION = [
    "conductor/index.md", "conductor/product.md", "conductor/requirements.md",
    "conductor/design.md", "conductor/product-guidelines.md", "conductor/tech-stack.md",
    "conductor/workflow.md", "conductor/code_styleguides/chevrotain-parser.md",
    "conductor/code_styleguides/db-state-isolation.md",
    "conductor/code_styleguides/d3-rough-renderer.md", "conductor/tracks.md",
]
TRACKS = [
    "track_01_context_engine_ast", "track_02_formal_grammar_harness",
    "track_03_geometry_visual_quality", "track_04_autonomous_mermaid_skill",
]
SCRIPT_NAMES = [
    "extract-ast-contracts.ts", "route-exemplar.ts", "lint-diagram-ast.ts",
    "verify-grammar.ts", "fuzz-grammar.ts", "verify-db-isolation.ts",
    "verify-svg-geometry.ts", "verify-quality-matrix.ts", "orchestrate-diagram.ts",
]


def source_files(root: Path) -> list[Path]:
    excluded_parts = {".git", "node_modules", "__pycache__", "coverage", "test-results", ".conductor-lock", ".runtime", ".vite"}
    return sorted(p for p in root.rglob("*") if p.is_file() and not any(part in excluded_parts for part in p.relative_to(root).parts)
                  and p.name != "files-manifest.json" and p.suffix not in {".pyc", ".bundle"})


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--markdown", type=Path)
    args = parser.parse_args()
    root = args.source.resolve()
    files = source_files(root)
    for file in files:
        if file.is_symlink():
            raise ValueError(f"Unexpected source symlink: {file}")
    # The canonical installer manifest is owned by manifest-overlay.py. Never
    # silently rewrite it while exporting a source book: that could change its
    # ordering or erase evidence of a stale file, and contradict the tested ZIP.
    live = {str(p.relative_to(root)): {"bytes": p.stat().st_size,
             "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in files}
    manifest_file = root / "files-manifest.json"
    if manifest_file.is_symlink() or not manifest_file.is_file():
        raise ValueError("stale/missing canonical source manifest; run scripts/manifest-overlay.py --write")
    try:
        manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        records = manifest["files"]
        prior = {row["path"]: {"bytes": row["bytes"], "sha256": row["sha256"]}
                 for row in records}
    except (ValueError, KeyError, TypeError) as error:
        raise ValueError("stale/invalid canonical source manifest") from error
    if manifest.get("schemaVersion") != 1 or len(prior) != len(records) or prior != live:
        raise ValueError("stale source manifest; run scripts/manifest-overlay.py --write")
    if args.markdown:
        destination = args.markdown.resolve()
        if destination.is_relative_to(root):
            raise ValueError("Place the source book outside the source tree to prevent recursive inclusion.")
        order = ["scripts/bootstrap-conductor.sh", *FOUNDATION]
        order += [f"conductor/tracks/{track}/{name}" for track in TRACKS for name in ["index.md", "spec.md", "plan.md", "metadata.json"]]
        order += ["skills/mermaid-diagram-synthesizer/SKILL.md"]
        order += [f"skills/mermaid-diagram-synthesizer/scripts/{name}" for name in SCRIPT_NAMES]
        remainder = sorted({str(p.relative_to(root)) for p in files} - set(order))
        order += remainder + ["files-manifest.json"]
        languages = {".sh": "bash", ".py": "python", ".ts": "typescript", ".mjs": "javascript", ".json": "json", ".yaml": "yaml", ".md": "markdown"}
        sections: list[str] = []
        for relative in order:
            path = root / relative
            content = path.read_text(encoding="utf-8")
            fence = "`" * max(3, 1 + max((len(match.group(0)) for match in re.finditer(r"`+", content)), default=0))
            sections.append(f"# {relative}\n\n{fence}{languages.get(path.suffix, 'text')}\n{content}{'' if content.endswith(chr(10)) else chr(10)}{fence}\n")
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text("\n".join(sections), encoding="utf-8")
        print(json.dumps({"manifest_files": len(files), "source_book_files": len(order), "markdown_bytes": destination.stat().st_size}))
    else:
        print(json.dumps({"manifest_files": len(files)}))


if __name__ == "__main__":
    main()
