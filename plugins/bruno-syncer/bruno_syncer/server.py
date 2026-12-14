"""
FastAPI web server for bruno-syncer UI.
"""
from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Form, UploadFile, File
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import threading
import subprocess
import sys

from .swagger_parser import load_spec, parse_endpoints
from .bruno_parser import load_collection
from .syncer import sync
from .writer import write_bru, ensure_collection_structure, ensure_folder

app = FastAPI(title="Bruno Syncer")

# Serve static files
_static_dir = Path(__file__).parent / "static"
_static_dir.mkdir(exist_ok=True)
app.mount("/static", StaticFiles(directory=str(_static_dir)), name="static")

# Hub'ın ortak tasarım sistemi (hub.css, ikonlar, fontlar). Arayüz hub altında açıldığında
# /assets isteğini hub karşılar; sunucu tek başına çalışırken (ör. :4102) buradan verilir.
_hub_assets_dir = Path(__file__).resolve().parents[3] / "public" / "assets"
if _hub_assets_dir.is_dir():
    app.mount("/assets", StaticFiles(directory=str(_hub_assets_dir)), name="hub-assets")


@app.get("/", response_class=HTMLResponse)
async def index():
    html_file = Path(__file__).parent / "static" / "index.html"
    return HTMLResponse(html_file.read_text(encoding="utf-8"))


@app.get("/api/pick-directory")
async def pick_directory():
    """Open a native OS folder-picker dialog and return the selected path."""
    try:
        if sys.platform == "darwin":
            # macOS — use AppleScript, runs out-of-process so it won't crash uvicorn
            proc = subprocess.run(
                ["osascript", "-e", "POSIX path of (choose folder with prompt \"Select Bruno Collection Directory\")"],
                capture_output=True, text=True, timeout=120,
            )
            path = proc.stdout.strip()
            if proc.returncode != 0 or not path:
                return JSONResponse({"ok": True, "path": ""})  # user cancelled
            return JSONResponse({"ok": True, "path": path.rstrip("/")})

        elif sys.platform == "win32":
            proc = subprocess.run(
                ["powershell", "-Command",
                 "Add-Type -AssemblyName System.Windows.Forms; "
                 "$f=New-Object System.Windows.Forms.FolderBrowserDialog; "
                 "$f.ShowDialog()|Out-Null; $f.SelectedPath"],
                capture_output=True, text=True, timeout=120,
            )
            path = proc.stdout.strip()
            return JSONResponse({"ok": True, "path": path})

        else:
            # Linux — try zenity or kdialog
            for cmd in [["zenity", "--file-selection", "--directory"], ["kdialog", "--getexistingdirectory"]]:
                try:
                    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
                    return JSONResponse({"ok": True, "path": proc.stdout.strip()})
                except FileNotFoundError:
                    continue
            return JSONResponse({"ok": False, "error": "No dialog tool found. Install zenity or kdialog."}, status_code=500)

    except subprocess.TimeoutExpired:
        return JSONResponse({"ok": True, "path": ""})
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=500)


@app.post("/api/preview")
async def preview(
    swagger_url: Optional[str] = Form(None),
    swagger_file: Optional[UploadFile] = File(None),
    collection_dir: str = Form(...),
):
    """Return a dry-run preview of what would change."""
    try:
        spec = await _load_spec_from_input(swagger_url, swagger_file)
        endpoints = parse_endpoints(spec)
        collection = load_collection(collection_dir)
        result = sync(endpoints, collection)

        return JSONResponse({
            "ok": True,
            "stats": {
                "endpoints_in_spec": len(endpoints),
                "existing_files": len(collection),
                "new": len(result.new_files),
                "updated": len(result.updated_files),
                "skipped": len(result.skipped),
            },
            "new": [{"path": p} for p, _ in result.new_files],
            "updated": [
                {"path": p, "added_fields": f}
                for p, _, f in result.updated_files
            ],
        })
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)


@app.post("/api/sync")
async def do_sync(
    swagger_url: Optional[str] = Form(None),
    swagger_file: Optional[UploadFile] = File(None),
    collection_dir: str = Form(...),
):
    """Actually write the changes to disk."""
    try:
        spec = await _load_spec_from_input(swagger_url, swagger_file)
        endpoints = parse_endpoints(spec)
        collection = load_collection(collection_dir)
        result = sync(endpoints, collection)

        base_url = endpoints[0]["base_url"] if endpoints else ""
        ensure_collection_structure(collection_dir, base_url=base_url)
        for rel_path, bru_data in result.new_files:
            folder = rel_path.split("/")[0] if "/" in rel_path else None
            if folder:
                ensure_folder(collection_dir, folder)
            write_bru(collection_dir, rel_path, bru_data)
        for rel_path, bru_data, _ in result.updated_files:
            write_bru(collection_dir, rel_path, bru_data)

        return JSONResponse({
            "ok": True,
            "stats": {
                "endpoints_in_spec": len(endpoints),
                "existing_files": len(collection),
                "new": len(result.new_files),
                "updated": len(result.updated_files),
                "skipped": len(result.skipped),
            },
            "new": [{"path": p} for p, _ in result.new_files],
            "updated": [
                {"path": p, "added_fields": f}
                for p, _, f in result.updated_files
            ],
        })
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)


async def _load_spec_from_input(swagger_url, swagger_file):
    if swagger_file and swagger_file.filename:
        content = await swagger_file.read()
        with tempfile.NamedTemporaryFile(
            suffix=Path(swagger_file.filename).suffix, delete=False
        ) as tmp:
            tmp.write(content)
            tmp_path = tmp.name
        return load_spec(tmp_path)
    elif swagger_url and swagger_url.strip():
        return load_spec(swagger_url.strip())
    else:
        raise ValueError("Either a Swagger URL or file upload is required.")


def start():
    import uvicorn
    uvicorn.run("bruno_syncer.server:app", host="127.0.0.1", port=7474, reload=True)
