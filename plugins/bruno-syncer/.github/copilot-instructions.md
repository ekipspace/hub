# Bruno Syncer – Copilot Instructions

## Project overview
`bruno-syncer` is a Python CLI tool that keeps a Bruno API collection in sync with a Swagger/OpenAPI spec.
It non-destructively merges new endpoints and new fields without overwriting saved request data.

## Tech stack
- Python 3.9+
- [Click](https://click.palletsprojects.com/) for CLI
- [PyYAML](https://pyyaml.org/) for YAML parsing
- [requests](https://requests.readthedocs.io/) for HTTP fetching

## Key modules
| File | Responsibility |
|---|---|
| `bruno_syncer/swagger_parser.py` | Load & parse Swagger 2.0 / OpenAPI 3.x specs |
| `bruno_syncer/bruno_parser.py` | Read/parse/serialize `.bru` files |
| `bruno_syncer/syncer.py` | Diff + merge logic (non-destructive) |
| `bruno_syncer/writer.py` | Write `.bru` files to disk |
| `bruno_syncer/cli.py` | Click CLI entry point |

## Development guidelines
- Always preserve existing `.bru` field values — only add missing fields/requests.
- `.bru` files use a custom key-value block format; use `parse_bru` / `serialize_bru` helpers.
- Run tests with `python -m pytest tests/` (create tests under `tests/`).
- Keep type hints compatible with Python 3.9 (use `from __future__ import annotations`).
