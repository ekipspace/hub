"""
bruno-syncer CLI
"""
import sys

import click

from .swagger_parser import load_spec, parse_endpoints
from .bruno_parser import load_collection
from .syncer import sync
from .writer import write_bru, ensure_collection_structure, ensure_folder


@click.command()
@click.argument("swagger_source", metavar="SWAGGER")
@click.argument("collection_dir", metavar="COLLECTION_DIR")
@click.option(
    "--dry-run", is_flag=True, default=False,
    help="Show what would change without writing any files.",
)
@click.option(
    "--verbose", "-v", is_flag=True, default=False,
    help="Print detailed information.",
)
def cli(swagger_source: str, collection_dir: str, dry_run: bool, verbose: bool):
    """
    Sync a Swagger/OpenAPI spec with a Bruno collection.

    \b
    SWAGGER        Path or URL to a Swagger/OpenAPI JSON or YAML file.
    COLLECTION_DIR Path to the root of your Bruno collection directory.

    New endpoints are added as new .bru files.
    Existing requests get new body/query/path fields merged in — saved values are never overwritten.
    """
    # ── 1. Load spec ──────────────────────────────────────────────
    click.echo(f"📄  Loading spec: {swagger_source}")
    try:
        spec = load_spec(swagger_source)
    except Exception as exc:
        click.secho(f"✗  Failed to load spec: {exc}", fg="red", err=True)
        sys.exit(1)

    endpoints = parse_endpoints(spec)
    click.echo(f"   Found {len(endpoints)} endpoints in the spec.")

    # ── 2. Load collection ────────────────────────────────────────
    click.echo(f"📁  Loading Bruno collection: {collection_dir}")
    try:
        collection = load_collection(collection_dir)
    except Exception as exc:
        click.secho(f"✗  Failed to load collection: {exc}", fg="red", err=True)
        sys.exit(1)

    click.echo(f"   Found {len(collection)} existing .bru file(s).")

    # ── 3. Diff & sync ────────────────────────────────────────────
    result = sync(endpoints, collection)

    # ── 4. Report & apply ─────────────────────────────────────────
    if not result.new_files and not result.updated_files:
        click.secho("✔  Collection is already up to date. Nothing to do.", fg="green")
        return

    if not dry_run:
        base_url = endpoints[0]["base_url"] if endpoints else ""
        ensure_collection_structure(collection_dir, base_url=base_url)

    # New files
    if result.new_files:
        click.secho(f"\n➕  New endpoints ({len(result.new_files)}):", fg="cyan", bold=True)
        for rel_path, bru_data in result.new_files:
            click.echo(f"   + {rel_path}")
            if not dry_run:
                folder = rel_path.split("/")[0] if "/" in rel_path else None
                if folder:
                    ensure_folder(collection_dir, folder)
                write_bru(collection_dir, rel_path, bru_data)

    # Updated files
    if result.updated_files:
        click.secho(f"\n🔄  Updated endpoints ({len(result.updated_files)}):", fg="yellow", bold=True)
        for rel_path, bru_data, added_fields in result.updated_files:
            click.echo(f"   ~ {rel_path}")
            for f in added_fields:
                click.echo(f"       + {f}")
            if not dry_run:
                write_bru(collection_dir, rel_path, bru_data)

    # Skipped
    if verbose and result.skipped:
        click.secho(f"\n⏭  Skipped (already in sync): {len(result.skipped)}", fg="bright_black")
        for rel_path in result.skipped:
            click.echo(f"   = {rel_path}")

    if dry_run:
        click.secho("\n⚠  Dry-run mode — no files were written.", fg="yellow")
    else:
        click.secho("\n✔  Sync complete.", fg="green")


def main():
    cli()


if __name__ == "__main__":
    main()
