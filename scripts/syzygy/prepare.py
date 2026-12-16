"""Run with Python 3 and Rust's wasm32-unknown-unknown target to rebuild the browser asset."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED

os.chdir(Path(__file__).resolve().parent)
base = "https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/"
target = Path("target")
target.mkdir(exist_ok=True)
entries = []
for line in Path("sha256").read_text().splitlines():
    digest, name = line.split()
    path = target / name
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        subprocess.run(["curl", "-fsSL", "--retry", "3", base + name, "-o", path], check=True)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Invalid checksum for {name}")
    entries.append(f'("{name}", include_bytes!("{name}")),\n')
(target / "tables.rs").write_text("&[\n" + "".join(entries) + "]")
subprocess.run(["cargo", "build", "--locked", "--release", "--target", "wasm32-unknown-unknown"], check=True)
shutil.copyfile(target / "wasm32-unknown-unknown/release/endrush_syzygy.wasm", "../../src/engine/syzygy.wasm")
with ZipFile("../../public/syzygy-source.zip", "w", compression=ZIP_DEFLATED) as archive:
    for file in ["Cargo.toml", "Cargo.lock", "lib.rs", "prepare.py", "sha256"]:
        archive.write(file)
