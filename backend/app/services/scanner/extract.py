"""Safe archive extraction and source-tree preparation.

Uploaded code is only ever *read* by static analysers. It is never imported, built or executed.
"""
import re
import shutil
import stat
import zipfile
from pathlib import Path

SKIP_DIRS = {".git", "node_modules", "venv", ".venv", "__pycache__", ".tox", ".mypy_cache", "site-packages"}
SOURCE_EXT = {".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".java"}
MANIFESTS = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "requirements.txt", "poetry.lock",
    "Pipfile.lock", "pom.xml", "build.gradle", "gradle.lockfile",
}


class ScanError(Exception):
    """A problem with the submitted source that should be shown to the user."""


def safe_extract(zip_path: str, dest: Path, max_bytes: int, max_files: int) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    root = dest.resolve()
    try:
        zf = zipfile.ZipFile(zip_path)
    except zipfile.BadZipFile:
        raise ScanError("The uploaded file is not a valid ZIP archive.")

    with zf:
        infos = zf.infolist()
        if len(infos) > max_files:
            raise ScanError(f"Archive contains too many files (limit {max_files}).")
        if sum(i.file_size for i in infos) > max_bytes:
            raise ScanError(f"Archive expands to more than {max_bytes // (1024 * 1024)} MB.")

        extracted = 0
        for info in infos:
            name = info.filename.replace("\\", "/")
            if info.is_dir():
                continue
            # zip-slip protection: reject absolute paths, drive letters and parent traversal
            if name.startswith("/") or re.match(r"^[A-Za-z]:", name) or ".." in name.split("/"):
                raise ScanError(f"Archive contains an unsafe path: {name}")
            if stat.S_ISLNK(info.external_attr >> 16):
                continue  # never extract symlinks
            target = (root / name).resolve()
            if root not in target.parents:
                raise ScanError(f"Archive contains an unsafe path: {name}")
            target.parent.mkdir(parents=True, exist_ok=True)
            try:
                with zf.open(info) as src, open(target, "wb") as out:
                    while True:
                        chunk = src.read(65536)
                        if not chunk:
                            break
                        extracted += len(chunk)
                        if extracted > max_bytes:  # header sizes can lie, so count real bytes too
                            raise ScanError("Archive expands beyond the allowed size.")
                        out.write(chunk)
            except RuntimeError:
                raise ScanError("Password-protected archives are not supported.")


def prune(src: Path) -> None:
    """Drop vendored / generated folders so they are not scanned."""
    for p in sorted(src.rglob("*"), key=lambda x: len(x.parts), reverse=True):
        if p.is_dir() and p.name in SKIP_DIRS:
            shutil.rmtree(p, ignore_errors=True)


def inventory(src: Path) -> dict:
    total = source = 0
    exts, manifests = set(), []
    for p in src.rglob("*"):
        if not p.is_file():
            continue
        total += 1
        if p.suffix.lower() in SOURCE_EXT:
            source += 1
            exts.add(p.suffix.lower())
        if p.name in MANIFESTS:
            manifests.append(p.name)
    return {"total_files": total, "source_files": source, "exts": exts, "manifests": manifests}
