"""
Parses Swagger/OpenAPI 2.0 and OpenAPI 3.x specs.
Returns a normalized list of endpoints and their request body schemas.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import yaml


def load_spec(source: str) -> dict:
    """Load a Swagger/OpenAPI spec from a file path or URL."""
    if source.startswith("http://") or source.startswith("https://"):
        import requests
        resp = requests.get(source, timeout=30)
        resp.raise_for_status()
        try:
            return resp.json()
        except Exception:
            return yaml.safe_load(resp.text)
    path = Path(source)
    with path.open("r", encoding="utf-8") as f:
        if path.suffix in (".yaml", ".yml"):
            return yaml.safe_load(f)
        return json.load(f)


def _resolve_ref(ref: str, spec: dict) -> dict:
    """Resolve a $ref string within the spec."""
    parts = ref.lstrip("#/").split("/")
    node = spec
    for part in parts:
        node = node[part]
    return node


def _resolve_schema(schema: Any, spec: dict, visited: set | None = None) -> dict:
    """Recursively resolve a schema, following $refs."""
    if visited is None:
        visited = set()
    if not isinstance(schema, dict):
        return {}
    if "$ref" in schema:
        ref = schema["$ref"]
        if ref in visited:
            return {}
        visited = visited | {ref}
        return _resolve_schema(_resolve_ref(ref, spec), spec, visited)
    return schema


def _extract_fields(schema: Any, spec: dict, visited: set | None = None) -> dict[str, Any]:
    """
    Flatten a JSON Schema object into {field_name: type_info} mapping.
    Handles allOf / oneOf / anyOf by merging their fields.
    """
    if visited is None:
        visited = set()
    schema = _resolve_schema(schema, spec, visited)
    if not isinstance(schema, dict):
        return {}

    fields: dict[str, Any] = {}

    # Handle allOf / oneOf / anyOf
    for combiner in ("allOf", "oneOf", "anyOf"):
        if combiner in schema:
            for sub in schema[combiner]:
                fields.update(_extract_fields(sub, spec, visited))

    props = schema.get("properties", {})
    required = set(schema.get("required", []))
    for field_name, field_schema in props.items():
        resolved = _resolve_schema(field_schema, spec, visited)
        field_type = resolved.get("type", "string")
        example = resolved.get("example", resolved.get("default", None))
        fields[field_name] = {
            "type": field_type,
            "required": field_name in required,
            "example": example,
            "description": resolved.get("description", ""),
            "enum": resolved.get("enum"),
        }
    return fields


def _get_request_body_fields(operation: dict, spec: dict, swagger_version: int) -> dict[str, Any]:
    """Extract request body fields for an operation."""
    if swagger_version == 2:
        for param in operation.get("parameters", []):
            param = _resolve_schema(param, spec)
            if param.get("in") == "body":
                schema = param.get("schema", {})
                return _extract_fields(schema, spec)
        return {}
    # OpenAPI 3.x
    body = operation.get("requestBody", {})
    body = _resolve_schema(body, spec)
    content = body.get("content", {})

    # Priority order — match by prefix so "application/json; version=1.0" also hits
    _MIME_PRIORITY = (
        "application/json",
        "application/x-www-form-urlencoded",
        "multipart/form-data",
        "text/json",
        "application/",
        "text/",
    )
    # First try exact keys, then prefix match in priority order
    for prefix in _MIME_PRIORITY:
        for mime_key in content:
            if mime_key == prefix or mime_key.startswith(prefix):
                schema = content[mime_key].get("schema", {})
                return _extract_fields(schema, spec)
    return {}


def _get_query_params(operation: dict, spec: dict) -> list[dict]:
    params = []
    for param in operation.get("parameters", []):
        param = _resolve_schema(param, spec)
        if param.get("in") == "query":
            params.append({
                "name": param.get("name", ""),
                "required": param.get("required", False),
                "type": param.get("schema", {}).get("type", "string") if "schema" in param else param.get("type", "string"),
                "description": param.get("description", ""),
                "example": param.get("example", None),
            })
    return params


def _get_path_params(operation: dict, spec: dict) -> list[dict]:
    params = []
    for param in operation.get("parameters", []):
        param = _resolve_schema(param, spec)
        if param.get("in") == "path":
            params.append({
                "name": param.get("name", ""),
                "type": param.get("schema", {}).get("type", "string") if "schema" in param else param.get("type", "string"),
                "description": param.get("description", ""),
            })
    return params


def parse_endpoints(spec: dict) -> list[dict]:
    """
    Parse all endpoints from a Swagger/OpenAPI spec.

    Returns a list of dicts with:
        - method: HTTP method (GET, POST, ...)
        - path: URL path
        - operation_id: operationId
        - summary: short description
        - tags: list of tags
        - body_fields: {field: {type, required, example, ...}}
        - query_params: list of query param dicts
        - path_params: list of path param dicts
        - consumes: list of content-type strings
        - produces: list of response content-type strings
        - base_url: server base URL
        - security: security requirements
    """
    swagger_version = 3
    if "swagger" in spec and str(spec["swagger"]).startswith("2"):
        swagger_version = 2

    # Base URL
    if swagger_version == 2:
        scheme = (spec.get("schemes") or ["https"])[0]
        host = spec.get("host", "localhost")
        base_path = spec.get("basePath", "/")
        base_url = f"{scheme}://{host}{base_path}".rstrip("/")
    else:
        servers = spec.get("servers", [{}])
        base_url = servers[0].get("url", "").rstrip("/") if servers else ""

    endpoints = []
    paths = spec.get("paths", {})
    for path, path_item in paths.items():
        if not isinstance(path_item, dict):
            continue
        # Shared parameters at path level
        path_level_params = path_item.get("parameters", [])
        for method in ("get", "post", "put", "patch", "delete", "options", "head"):
            operation = path_item.get(method)
            if not operation:
                continue
            # Merge path-level params into operation params
            merged_params = path_level_params + operation.get("parameters", [])
            op_with_merged = {**operation, "parameters": merged_params}

            consumes = operation.get("consumes", spec.get("consumes", ["application/json"]))
            produces = operation.get("produces", spec.get("produces", ["application/json"]))

            endpoints.append({
                "method": method.upper(),
                "path": path,
                "operation_id": operation.get("operationId", ""),
                "summary": operation.get("summary", operation.get("description", "")),
                "tags": operation.get("tags", ["default"]),
                "body_fields": _get_request_body_fields(op_with_merged, spec, swagger_version),
                "query_params": _get_query_params(op_with_merged, spec),
                "path_params": _get_path_params(op_with_merged, spec),
                "consumes": consumes,
                "produces": produces,
                "base_url": base_url,
                "security": operation.get("security", spec.get("security", [])),
            })
    return endpoints
