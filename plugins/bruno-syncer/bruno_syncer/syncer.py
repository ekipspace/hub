"""
Diff + sync logic:
  - Match Swagger endpoints → Bruno requests
  - Add completely new endpoints
  - Merge new body / query / path fields into existing requests (non-destructively)
"""
from __future__ import annotations

import json
import re
from typing import Any

from .bruno_parser import get_request_key


# ─────────────────────────────────────────────────────────────
#  Normalization helpers
# ─────────────────────────────────────────────────────────────

def _normalize_url(url: str) -> str:
    """Strip base URL and {{baseUrl}}-style prefixes, collapse slashes, lower-case,
    and normalize :param / {param} path params so all forms compare equal."""
    url = re.sub(r"https?://[^/]+", "", url).strip()
    url = re.sub(r"^\{\{[^}]+\}\}", "", url)          # leading {{baseUrl}} / {{base_url}} vb.
    url = re.sub(r"/+", "/", url)
    url = re.sub(r":(\w+)", r"{\1}", url)              # :id -> {id}
    url = re.sub(r"\{+(\w+)\}+", r"{\1}", url)         # {{id}} -> {id}
    return url.lower().rstrip("/")


def _path_to_bru_url(base_url: str, path: str) -> str:
    """Convert a Swagger path to a Bruno URL using {{baseUrl}} and :param style."""
    # Replace {param} → :param  (Bruno colon-style path params)
    path = re.sub(r"\{(\w+)\}", r":\1", path)
    return "{{baseUrl}}" + path


def _swagger_path_normalized(path: str) -> str:
    # Treat {id} and {{id}} the same for matching
    return re.sub(r"\{+(\w+)\}+", r"{\1}", path).lower().rstrip("/")


# ─────────────────────────────────────────────────────────────
#  Build a lookup from existing Bruno collection
# ─────────────────────────────────────────────────────────────

def build_collection_index(collection: dict[str, dict]) -> dict[tuple[str, str], str]:
    """
    Returns {(METHOD, normalized_path): rel_file_path}
    so we can look up whether a Swagger endpoint already has a Bruno file.
    """
    index = {}
    for rel_path, bru_data in collection.items():
        key = get_request_key(bru_data)
        if key:
            method, url = key
            norm = _normalize_url(url)
            index[(method, norm)] = rel_path
    return index


# ─────────────────────────────────────────────────────────────
#  Body fields helpers
# ─────────────────────────────────────────────────────────────

def _get_existing_json_body(bru_data: dict) -> dict:
    """Parse the JSON body from a .bru file, return {} on failure."""
    raw = bru_data.get("body:json", "")
    if not raw:
        return {}
    raw = raw.strip()
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except Exception:
        return {}


def _build_example_value(field_info: dict) -> Any:
    if field_info.get("example") is not None:
        return field_info["example"]
    t = field_info.get("type", "string")
    if t == "integer" or t == "number":
        return 0
    if t == "boolean":
        return False
    if t == "array":
        return []
    if t == "object":
        return {}
    return ""


def _merge_body_fields(existing_body: dict, new_fields: dict[str, Any]) -> tuple[dict, list[str]]:
    """
    Merge new_fields into existing_body dict without overwriting existing keys.
    Returns (merged_body, list_of_added_field_names).
    """
    added = []
    merged = dict(existing_body)
    for field, info in new_fields.items():
        if field not in merged:
            merged[field] = _build_example_value(info)
            added.append(field)
    return merged, added


def _get_existing_query_param_names(bru_data: dict) -> set[str]:
    entries = bru_data.get("params:query", [])
    return {e["key"] for e in entries if isinstance(e, dict) and e.get("key")}


def _get_existing_path_param_names(bru_data: dict) -> set[str]:
    entries = bru_data.get("params:path", [])
    return {e["key"] for e in entries if isinstance(e, dict) and e.get("key")}


# ─────────────────────────────────────────────────────────────
#  Slug / filename helpers
# ─────────────────────────────────────────────────────────────

_TR_LOWER = str.maketrans("ÇĞİÖŞÜ", "çgiöşü")

def _slugify(text: str) -> str:
    # Türkçe büyükleri küçült, sonra unicode'suz ASCII benzerine çevir
    text = text.translate(_TR_LOWER).lower()
    text = text.replace("ı", "i").replace("ç", "c").replace("ğ", "g").replace("ö", "o").replace("ş", "s").replace("ü", "u")
    text = re.sub(r"[^\w\s-]", "", text).strip()
    text = re.sub(r"[\s_]+", "-", text)
    return text


def _endpoint_filename(endpoint: dict) -> str:
    """Derive a .bru filename for a new endpoint.

    Preference order:
    1. operationId (en okunur): "getUserOrders" -> get-user-orders.bru
    2. summary'den türetilmiş isim
    3. method + path'in son anlamlı segmentleri:
       POST /api/v1/applicationRelease/admin/fixPublishSync
         -> post-fixpublishsync.bru (öndeki jenerik segmentler atılır)
    """
    op_id = endpoint.get("operation_id", "")
    if op_id:
        return _slugify(op_id) + ".bru"

    method = endpoint["method"].lower()

    # summary'den dosya adı: yalnızca ilk cümle, en fazla ~48 karakter.
    # (summary bazen tam açıklama paragrafı olur — dosya adına sığmaz)
    summary = (endpoint.get("summary") or "").strip()
    if summary:
        first_sentence = re.split(r"[.\n!?]", summary)[0].strip()
        slug = _slugify(first_sentence)[:48].strip("-")
        # slug çok kısaldıysa (anlamsızsa) path'e düş
        if len(slug) >= 12:
            return f"{method}-{slug}.bru"

    # Path'ten: jenerik önek segmentlerini (api, v1, v2, admin, api/v1...) at,
    # son 2-3 anlamlı segmenti kullan
    segments = [s for s in endpoint["path"].split("/") if s]
    GENERIC = {"api", "v1", "v2", "v3", "v4", "admin", "public", "private", "internal", "rest"}
    while segments and segments[0].lower() in GENERIC:
        segments.pop(0)
    # path parametre segmentlerini komşusuyla anlamlı hale getir: users/{id} -> users-by-id benzeri
    cleaned = []
    for s in segments:
        s = re.sub(r"[{}]", "", s)
        if s.startswith(":"):
            s = s[1:]
        if cleaned and (s.lower() in ("id", "uid", "code") or s.endswith("Id")):
            # parametre segmenti -> önceki segmentin sıfatı yap: orders/{orderId} -> orders-order-id
            cleaned[-1] = cleaned[-1] + "-" + s
        else:
            cleaned.append(s)
    segments = cleaned[-2:]
    # en anlamlı son segmenti (genelde aksiyon) al; 1 segment de yetebilir
    path_slug = _slugify("-".join(segments)) if segments else "root"
    path_slug = path_slug[:60].strip("-")
    return f"{method}-{path_slug}.bru"


def _tag_folder(endpoint: dict) -> str:
    tags = endpoint.get("tags", ["default"])
    return _slugify(tags[0]) if tags else "default"


# ─────────────────────────────────────────────────────────────
#  meta.name sanitizasyonu (eski bug'lı dosyaları onarma)
# ─────────────────────────────────────────────────────────────

def _sanitize_meta_name(name: str, fallback: str) -> str:
    """meta.name tek satır ve makul uzunlukta olmalı (Bruno .bru formatı gereği).
    Eski bug: summary'nin tamamı (paragraf, çok satır) name'e yazılıyordu."""
    if not name or not name.strip():
        return fallback
    # çok satırlıysa ya da çok uzunsa ilk satır/cümle + kırpma
    one_line = " ".join(name.split())          # tüm newline'ları düzleştir
    if "\n" in name or len(one_line) > 80:
        first_sentence = re.split(r"[.!?:]", one_line)[0].strip()
        # markdown işaretlerini temizle: **bold**, `code`, # başlık
        first_sentence = re.sub(r"[*_`#]+", "", first_sentence).strip()
        candidate = first_sentence if len(first_sentence) >= 8 else one_line[:60].strip()
        candidate = candidate.rstrip(":*").strip()
        if not candidate:
            return fallback
        return candidate[:80]
    return name


def _suggest_name(endpoint: dict) -> str:
    """meta.name için makul öneri: summary ilk cümlesi > operationId > method + path."""
    summary = (endpoint.get("summary") or "").strip()
    if summary:
        first_sentence = re.split(r"[.!?\n:]", summary)[0].strip()
        first_sentence = re.sub(r"[*_`#]+", "", first_sentence).strip()
        if first_sentence:
            return first_sentence[:80]
    op_id = (endpoint.get("operation_id") or "").strip()
    if op_id:
        return _humanize(op_id)
    return f"{endpoint['method'].upper()} {endpoint['path']}"


# ─────────────────────────────────────────────────────────────
#  Build a new .bru dict for a brand-new endpoint
# ─────────────────────────────────────────────────────────────

def _humanize(text: str) -> str:
    """Convert camelCase / snake_case / PascalCase to readable title."""
    # split on underscores, hyphens, and camelCase boundaries
    text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text)
    text = re.sub(r"[_\-]+", " ", text)
    return text.strip().title()


def build_new_bru(endpoint: dict, seq: int = 1) -> dict:
    method = endpoint["method"].lower()
    url = _path_to_bru_url(endpoint["base_url"], endpoint["path"])

    raw_summary = (endpoint.get("summary") or "").strip()
    raw_op_id   = (endpoint.get("operation_id") or "").strip()
    summary = raw_summary or (_humanize(raw_op_id) if raw_op_id else f"{method.upper()} {endpoint['path']}")

    bru: dict[str, Any] = {}

    # meta
    bru["meta"] = [
        {"key": "name", "value": summary, "disabled": False},
        {"key": "type", "value": "http", "disabled": False},
        {"key": "seq", "value": str(seq), "disabled": False},
    ]

    # method block
    bru[method] = [{"key": "url", "value": url, "disabled": False}]

    # headers
    consumes = endpoint.get("consumes", ["application/json"])
    content_type = consumes[0] if consumes else "application/json"
    bru["headers"] = [
        {"key": "Content-Type", "value": content_type, "disabled": False},
    ]

    # query params
    qp = endpoint.get("query_params", [])
    if qp:
        bru["params:query"] = [
            {
                "key": p["name"],
                "value": "" if p.get("example") is None else str(p["example"]),
                "disabled": not p.get("required", False),
            }
            for p in qp
        ]

    # path params — needed so Bruno shows them in the Path Variables tab
    pp = endpoint.get("path_params", [])
    if pp:
        bru["params:path"] = [
            {"key": p["name"], "value": "", "disabled": False}
            for p in pp
        ]

    # body
    body_fields = endpoint.get("body_fields", {})
    if body_fields and method in ("post", "put", "patch"):
        body_dict = {f: _build_example_value(info) for f, info in body_fields.items()}
        # Bruno requires a `body { mode: json }` block to activate the body tab
        bru["body"] = [{"key": "mode", "value": "json", "disabled": False}]
        bru["body:json"] = json.dumps(body_dict, indent=2, ensure_ascii=False)

    return bru


# ─────────────────────────────────────────────────────────────
#  Core diff / sync
# ─────────────────────────────────────────────────────────────

class SyncResult:
    def __init__(self):
        self.new_files: list[tuple[str, dict]] = []          # [(rel_path, bru_data)]
        self.updated_files: list[tuple[str, dict, list]] = [] # [(rel_path, bru_data, added_fields)]
        self.skipped: list[str] = []                          # already up-to-date


def sync(endpoints: list[dict], collection: dict[str, dict]) -> SyncResult:
    """
    Compare Swagger endpoints with an existing Bruno collection.

    - New endpoints  → create new .bru files
    - Existing requests with new body fields → add fields non-destructively
    - Existing requests that are already in sync → skip
    """
    result = SyncResult()
    index = build_collection_index(collection)

    # Track seq numbers per tag folder
    folder_seqs: dict[str, int] = {}
    used_paths: set[str] = set()  # yeni üretilen rel_path'ler (çakışma önleme)

    for ep in endpoints:
        method = ep["method"]
        norm_path = _swagger_path_normalized(ep["path"])
        # Try matching with base URL stripped
        bru_url_norm = _normalize_url(_path_to_bru_url(ep["base_url"], ep["path"]))

        # Match by (method, path) — try both the full URL and just the path portion
        match_key = None
        for candidate in [(method, bru_url_norm), (method, norm_path)]:
            if candidate in index:
                match_key = candidate
                break

        if match_key is None:
            # Brand-new endpoint
            tag = _tag_folder(ep)
            seq = folder_seqs.get(tag, 0) + 1
            folder_seqs[tag] = seq
            filename = _endpoint_filename(ep)
            # Aynı tag+filename ikinci kez üretilirse çakışmayı önle: add-user-2.bru
            trial = f"{tag}/{filename}"
            if trial in used_paths or trial in collection:
                stem, ext = filename.rsplit(".", 1)
                n = 2
                while f"{tag}/{stem}-{n}.{ext}" in used_paths:
                    n += 1
                filename = f"{stem}-{n}.{ext}"
            used_paths.add(f"{tag}/{filename}")
            rel_path = f"{tag}/{filename}"
            bru_data = build_new_bru(ep, seq)
            result.new_files.append((rel_path, bru_data))
        else:
            # Existing file — check for new fields
            rel_path = index[match_key]
            bru_data = collection[rel_path]
            added_fields = []

            # Eski bug'dan kalan çok satırlı / devasa meta.name'i düzelt
            meta_entries = bru_data.get("meta", [])
            if isinstance(meta_entries, list):
                for e in meta_entries:
                    if isinstance(e, dict) and e.get("key") == "name":
                        old_name = e.get("value", "")
                        fixed_name = _sanitize_meta_name(
                            old_name,
                            fallback=_suggest_name(ep),
                        )
                        if fixed_name != old_name:
                            bru_data = dict(bru_data)
                            bru_data["meta"] = [
                                {**m, "value": fixed_name} if m.get("key") == "name" else m
                                for m in meta_entries
                            ]
                            added_fields.append("meta.name (fixed)")

            # Fix URL format if it uses {{param}} style instead of :param
            method_key = ep["method"].lower()
            if method_key in bru_data:
                entries = bru_data[method_key]
                if isinstance(entries, list):
                    for e in entries:
                        if e.get("key") == "url":
                            fixed = re.sub(r"\{\{(\w+)\}\}", r":\1", e["value"])
                            # Only update if it changed AND it's a path param placeholder
                            # (don't touch {{baseUrl}} or other env vars)
                            # Re-apply: replace {param} style too
                            fixed_url = _path_to_bru_url(ep["base_url"], ep["path"])
                            if e["value"] != fixed_url and "{{baseUrl}}" not in e["value"]:
                                bru_data = dict(bru_data)
                                bru_data[method_key] = [
                                    {**en, "value": fixed_url} if en.get("key") == "url" else en
                                    for en in entries
                                ]
                                added_fields.append("url (fixed path params)")

            # Merge body fields
            body_fields = ep.get("body_fields", {})
            if body_fields and ep["method"] in ("POST", "PUT", "PATCH"):
                existing_body = _get_existing_json_body(bru_data)
                merged, added = _merge_body_fields(existing_body, body_fields)
                if added:
                    bru_data = dict(bru_data)
                    # Ensure body mode is set
                    if "body" not in bru_data:
                        bru_data["body"] = [{"key": "mode", "value": "json", "disabled": False}]
                    bru_data["body:json"] = json.dumps(merged, indent=2, ensure_ascii=False)
                    added_fields.extend([f"body.{f}" for f in added])

            # Merge query params
            existing_qp = _get_existing_query_param_names(bru_data)
            new_qp = [p for p in ep.get("query_params", []) if p["name"] not in existing_qp]
            if new_qp:
                bru_data = dict(bru_data)
                current = list(bru_data.get("params:query", []))
                for p in new_qp:
                    current.append({
                        "key": p["name"],
                        "value": "" if p.get("example") is None else str(p["example"]),
                        "disabled": not p.get("required", False),
                    })
                    added_fields.append(f"query.{p['name']}")
                bru_data["params:query"] = current

            # Merge path params
            existing_pp = _get_existing_path_param_names(bru_data)
            new_pp = [p for p in ep.get("path_params", []) if p["name"] not in existing_pp]
            if new_pp:
                bru_data = dict(bru_data)
                current = list(bru_data.get("params:path", []))
                for p in new_pp:
                    current.append({"key": p["name"], "value": "", "disabled": False})
                    added_fields.append(f"path.{p['name']}")
                bru_data["params:path"] = current

            if added_fields:
                result.updated_files.append((rel_path, bru_data, added_fields))
            else:
                result.skipped.append(rel_path)

    return result
