# bruno-syncer

A CLI tool that syncs a **Swagger / OpenAPI** spec with a **Bruno** API collection.

- ✅ Adds **new endpoints** as `.bru` files (organised by tag folder)
- ✅ Merges **new request body fields, query params, and path params** into existing files
- ✅ Never overwrites values you've already saved in your Bruno requests
- ✅ Supports Swagger 2.0, OpenAPI 3.x (JSON or YAML)
- ✅ Works with local files **and** remote URLs

---

## Installation

```bash
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e .
```

---

## Usage

```bash
bruno-syncer SWAGGER COLLECTION_DIR [OPTIONS]
```

| Argument | Description |
|---|---|
| `SWAGGER` | Path or URL to your Swagger/OpenAPI JSON or YAML file |
| `COLLECTION_DIR` | Path to the root folder of your Bruno collection |

### Options

| Flag | Description |
|---|---|
| `--dry-run` | Preview changes without writing any files |
| `-v / --verbose` | Show skipped (already-in-sync) files |

### Examples

```bash
# Sync from a local file
bruno-syncer ./api/openapi.yaml ./my-bruno-collection

# Sync from a remote URL
bruno-syncer https://api.example.com/swagger.json ./my-bruno-collection

# Preview what would change (no files written)
bruno-syncer ./api/openapi.yaml ./my-bruno-collection --dry-run

# Show all details including unchanged files
bruno-syncer ./api/openapi.yaml ./my-bruno-collection --verbose
```

---

## How it works

1. **Load spec** — reads the Swagger/OpenAPI document (local or HTTP).
2. **Load collection** — recursively reads every `.bru` file in your collection directory.
3. **Diff** — matches spec endpoints to collection files by `(METHOD, path)`.
4. **Sync**:
   - Missing endpoints → new `.bru` file created under `<tag>/` sub-folder.
   - Existing endpoint with new fields → fields appended non-destructively.
   - Everything already in sync → skipped.
5. **Write** — updated/new `.bru` files are written to disk.

---

## Project structure

```
bruno_syncer/
  cli.py            ← Click CLI entry point
  swagger_parser.py ← Loads & parses Swagger/OpenAPI specs
  bruno_parser.py   ← Reads/parses/serialises .bru files
  syncer.py         ← Diff & merge logic
  writer.py         ← Writes .bru files to disk
pyproject.toml
```
