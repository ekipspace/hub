"""
Writes Bruno .bru files to the collection directory.
"""
from __future__ import annotations

import json
from pathlib import Path

from .bruno_parser import serialize_bru


def ensure_collection_structure(collection_dir: str, name: str = "Bruno Collection", base_url: str = "") -> None:
    """
    Ensure bruno.json exists at the root of the collection.
    Bruno requires this file to recognise the folder as a collection.
    """
    root = Path(collection_dir)
    root.mkdir(parents=True, exist_ok=True)
    bruno_json = root / "bruno.json"
    if not bruno_json.exists():
        bruno_json.write_text(
            json.dumps({"version": "1", "name": name, "type": "collection"}, indent=2),
            encoding="utf-8",
        )

    # Write environments/local.bru with baseUrl if it doesn't exist yet
    env_dir = root / "environments"
    env_dir.mkdir(exist_ok=True)
    env_file = env_dir / "local.bru"
    if not env_file.exists() and base_url:
        env_file.write_text(
            f"vars {{\n  baseUrl: {base_url}\n}}\n",
            encoding="utf-8",
        )


def ensure_folder(collection_dir: str, folder_name: str) -> None:
    """
    Ensure a sub-folder exists and has a folder.bru metadata file.
    Bruno needs folder.bru to list a folder in the sidebar.
    """
    folder = Path(collection_dir) / folder_name
    folder.mkdir(parents=True, exist_ok=True)
    folder_bru = folder / "folder.bru"
    if not folder_bru.exists():
        folder_bru.write_text(
            f"meta {{\n  name: {folder_name}\n}}\n",
            encoding="utf-8",
        )


def write_bru(collection_dir: str, rel_path: str, bru_data: dict, dry_run: bool = False) -> Path:
    """Write a .bru file. Creates parent directories if necessary."""
    target = Path(collection_dir) / rel_path
    content = serialize_bru(bru_data)
    if dry_run:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return target
