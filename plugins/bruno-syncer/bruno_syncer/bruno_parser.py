"""
Reads and parses Bruno .bru files from a collection directory.
Bruno's .bru format is a custom text format (not JSON/YAML).
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any


# ──────────────────────────────────────────────
#  Low-level .bru text parser / serializer
# ──────────────────────────────────────────────

def parse_bru(content: str) -> dict[str, Any]:
    """
    Parse a .bru file's text content into a structured dict.

    Sections we handle:
        meta { }
        get / post / put / patch / delete / options / head { url }
        headers { }
        body:json { }
        body:form-urlencoded { }
        body:multipart-form { }
        params:query { }
        params:path { }
        auth:bearer { }
        auth:basic { }
        vars:pre-request { }
        vars:post-response { }
        script:pre-request { }
        script:post-response { }
        assert { }
        docs { }
    """
    result: dict[str, Any] = {}
    lines = content.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # Section opener: "sectionName {" or "sectionName:sub {"
        m = re.match(r'^([\w:]+)\s*\{$', stripped)
        if m:
            section = m.group(1)
            i += 1
            block_lines = []
            depth = 1
            while i < len(lines) and depth > 0:
                l = lines[i]
                if l.strip().endswith("{"):
                    depth += 1
                if l.strip() == "}":
                    depth -= 1
                    if depth == 0:
                        i += 1
                        break
                block_lines.append(l)
                i += 1
            result[section] = _parse_section(section, "\n".join(block_lines))
        else:
            i += 1
    return result


def _parse_section(section: str, content: str) -> Any:
    """Parse the inner content of a section block."""
    if section in ("body:json",):
        return content.strip()
    if section in ("docs", "script:pre-request", "script:post-response"):
        return content
    # For all other sections: key: value pairs or ~key: value (disabled)
    entries = []
    for line in content.splitlines():
        s = line.strip()
        if not s:
            continue
        # disabled line starts with ~
        disabled = s.startswith("~")
        if disabled:
            s = s[1:].strip()
        # key: value
        if ": " in s:
            k, _, v = s.partition(": ")
            entries.append({"key": k.strip(), "value": v.strip(), "disabled": disabled})
        elif s.endswith(":"):
            entries.append({"key": s[:-1].strip(), "value": "", "disabled": disabled})
        else:
            entries.append({"key": s, "value": "", "disabled": disabled})
    return entries


def serialize_bru(data: dict[str, Any]) -> str:
    """Serialize a parsed .bru dict back to .bru text."""
    lines = []
    # Ordered sections to keep file readable
    ordered = [
        "meta",
        "get", "post", "put", "patch", "delete", "options", "head",
        "params:query", "params:path",
        "headers",
        "auth:bearer", "auth:basic",
        "body", "body:json", "body:form-urlencoded", "body:multipart-form",
        "vars:pre-request", "vars:post-response",
        "script:pre-request", "script:post-response",
        "assert",
        "docs",
    ]
    keys_done = set()

    def write_section(key, value):
        lines.append(f"{key} {{")
        if isinstance(value, str):
            if value:
                # Indent each line of multi-line strings (e.g. body:json)
                for ln in value.splitlines():
                    lines.append(f"  {ln}" if ln.strip() else "")
        elif isinstance(value, list):
            for entry in value:
                prefix = "~" if entry.get("disabled") else ""
                k = entry.get("key", "")
                v = entry.get("value", "")
                if v:
                    lines.append(f"  {prefix}{k}: {v}")
                else:
                    lines.append(f"  {prefix}{k}:")
        lines.append("}")
        lines.append("")

    for section in ordered:
        if section in data:
            write_section(section, data[section])
            keys_done.add(section)

    # Write any remaining sections not in ordered list
    for section, value in data.items():
        if section not in keys_done:
            write_section(section, value)

    return "\n".join(lines)


# ──────────────────────────────────────────────
#  Collection loader
# ──────────────────────────────────────────────

def load_collection(collection_dir: str) -> dict[str, dict]:
    """
    Recursively load all .bru files from a collection directory.

    Returns:
        {relative_path_str: parsed_bru_dict}
    """
    root = Path(collection_dir)
    result = {}
    for bru_file in sorted(root.rglob("*.bru")):
        rel = bru_file.relative_to(root)
        try:
            content = bru_file.read_text(encoding="utf-8")
            result[str(rel)] = parse_bru(content)
        except Exception as exc:
            print(f"  [WARN] Could not parse {bru_file}: {exc}")
    return result


def get_request_key(bru_data: dict) -> tuple[str, str] | None:
    """
    Extract (METHOD, url) from a parsed .bru dict.
    Returns None if the file doesn't look like a request.
    """
    for method in ("get", "post", "put", "patch", "delete", "options", "head"):
        if method in bru_data:
            entries = bru_data[method]
            if isinstance(entries, list):
                for e in entries:
                    if e.get("key") == "url":
                        return (method.upper(), e["value"])
            break
    return None
