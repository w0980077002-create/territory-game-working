"""Offline itch.io HTML5 ZIP structural checks; never extracts or executes content.

The resulting SHA-256 manifest identifies the checked artifact, not a security,
licensing, functional, or platform approval. See https://itch.io/docs/creators/html5
"""
import argparse
import hashlib
import json
from pathlib import Path
import stat
import sys
import unicodedata
import zipfile
import zlib

# Interpret the documented MB limits conservatively as decimal bytes.
MAX_FILES = 1_000
MAX_PATH = 240
MAX_TOTAL = 500_000_000
MAX_FILE = 200_000_000
MAX_ARCHIVE = 510_000_000
MAX_ENTRIES = 4_000  # local guard against pathological directory metadata
CHUNK = 1024 * 1024


class PreflightError(ValueError):
    """ZIP is not suitable for this structural preflight."""


def validate_path(info):
    raw = info.orig_filename
    name = raw[:-1] if info.is_dir() else raw
    parts = name.split("/")
    if (
        not name or "\\" in raw or ":" in raw
        or any(unicodedata.category(c) == "Cc" for c in raw)
        or any(p in ("", ".", "..") for p in parts)
        or len(raw.encode("utf-8")) > MAX_PATH
    ):
        raise PreflightError("unsafe or overlength archive path")
    if any(ord(c) > 127 for c in raw) and not info.flag_bits & 0x800:
        raise PreflightError("non-ASCII path lacks UTF-8 ZIP flag")
    # A QA archive should contain only built assets, never maps or known
    # credential/config files. This is not a comprehensive secret scan.
    if not info.is_dir() and any(
        p.casefold() in (".git", ".env", ".npmrc", "id_rsa", "id_ed25519")
        or p.casefold().startswith(".env.")
        or p.casefold().endswith((".map", ".pem", ".key", ".p12", ".pfx"))
        for p in parts
    ):
        raise PreflightError("disallowed source-map/credential path")
    mode = stat.S_IFMT(info.external_attr >> 16)
    if mode not in (0, stat.S_IFDIR if info.is_dir() else stat.S_IFREG):
        raise PreflightError("non-regular ZIP member")
    if info.flag_bits & 1:
        raise PreflightError("encrypted ZIP member")
    if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
        raise PreflightError("unsupported ZIP compression")
    if info.is_dir() and info.file_size != 0:
        raise PreflightError("nonempty directory member")
    return name


def preflight(path):
    """Check the ZIP and return deterministic hashes of the archive and members."""
    path = Path(path)
    if not path.is_file() or path.is_symlink():
        raise PreflightError("expected a regular ZIP file")
    with path.open("rb") as raw:
        # Use one open file for both the archive hash and ZIP checks.
        raw.seek(0, 2)
        size = raw.tell()
        if size > MAX_ARCHIVE:
            raise PreflightError("archive exceeds local size ceiling")
        raw.seek(0)
        archive_hash = hashlib.sha256()
        for block in iter(lambda: raw.read(CHUNK), b""):
            archive_hash.update(block)
        raw.seek(0)
        with zipfile.ZipFile(raw) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_ENTRIES:
                raise PreflightError("too many archive entries")
            files = []
            paths = {}
            explicit = set()
            total = 0
            for info in entries:
                name = validate_path(info)
                parts = name.split("/")
                # Check duplicate files, implicit-parent case aliases, and file/
                # directory collisions even on case-insensitive filesystems.
                for i in range(1, len(parts) + 1):
                    prefix = "/".join(parts[:i])
                    key = unicodedata.normalize("NFC", prefix).casefold()
                    directory = i < len(parts) or info.is_dir()
                    expected = (prefix, directory)
                    if key in paths and paths[key] != expected:
                        raise PreflightError("case, normalization or file/directory collision")
                    paths[key] = expected
                if name in explicit:
                    raise PreflightError("duplicate ZIP member")
                explicit.add(name)
                if info.is_dir():
                    continue
                if info.file_size > MAX_FILE:
                    raise PreflightError("member exceeds single-file limit")
                total += info.file_size
                files.append(info)
                if len(files) > MAX_FILES or total > MAX_TOTAL:
                    raise PreflightError("ZIP exceeds file-count or total size limit")
            if not any(info.filename == "index.html" and info.file_size > 0 for info in files):
                raise PreflightError("nonempty root index.html required")

            manifest = []
            # Consume each member in bounded chunks, which checks the CRC and
            # avoids loading the decompressed archive into memory.
            for info in sorted(files, key=lambda item: item.filename):
                digest = hashlib.sha256()
                count = 0
                with archive.open(info) as member:
                    for block in iter(lambda: member.read(CHUNK), b""):
                        count += len(block)
                        if count > info.file_size:
                            raise PreflightError("member exceeds declared size")
                        digest.update(block)
                if count != info.file_size:
                    raise PreflightError("member size mismatch")
                manifest.append({"path": info.filename, "bytes": count, "sha256": digest.hexdigest()})
            return {
                "status": "STRUCTURAL_CHECK_ONLY",
                "archive_sha256": archive_hash.hexdigest(),
                "archive_bytes": size,
                "file_count": len(files),
                "uncompressed_bytes": total,
                "files": manifest,
            }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    args = parser.parse_args(argv)
    try:
        print(json.dumps(preflight(args.zip), ensure_ascii=False, indent=2))
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, NotImplementedError, EOFError, zlib.error) as exc:
        # Do not dump archive paths or file contents even on invalid archives.
        detail = str(exc) if isinstance(exc, PreflightError) else type(exc).__name__
        print(f"itch ZIP rejected: {detail}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
