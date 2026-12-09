"""One-off benchmark, synthetic DLKT text only, no publishing or paid APIs."""
import hashlib
import importlib.metadata
import importlib.util
import json
import os
from pathlib import Path
import re
import resource
import subprocess
import sys
import time
import urllib.request

BASE_MODEL = "google/madlad400-3b-mt"
# Quantization candidate for the isolated benchmark only, not a production approval.
DISTRIBUTION = "cstr/madlad400-3b-ct2-int8"
REVISION = "fd0b55729c074372eb84b52b9309a00dc65c40c4"
PINNED = {
    "model.bin": "890ed3b7e4654dcf1b9e7f2ce6ce641447462e782881e81aac443568eb1ca702",
    "tokenizer.json": "a2799ccc696b752ba00c34f58726bfe253a04921ceb6cfc620400f560474790b",
}
FILES = {
    "model": ["config.json", "model.bin", "shared_vocabulary.json"],
    "tokenizer": ["added_tokens.json", "special_tokens_map.json", "spiece.model", "tokenizer.json", "tokenizer_config.json"],
}
PACKAGES = ["ctranslate2", "transformers", "sentencepiece", "opencc-python-reimplemented"]
HERE = Path(__file__).resolve().parent

def checksum(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def provision(root):
    root.mkdir(mode=0o700, parents=True, exist_ok=False)
    hashes = {}
    started = time.monotonic()
    for folder, files in FILES.items():
        dest = root / folder
        dest.mkdir(mode=0o700)
        for name in files:
            url = "https://huggingface.co/" + DISTRIBUTION + "/resolve/" + REVISION + "/" + name
            limit = 3_300_000_000 if name == "model.bin" else 32 * 1024 * 1024
            result = dest / name
            count = 0
            request = urllib.request.Request(url, headers={"User-Agent": "DLKT-ICEO-isolated-model-benchmark/1"})
            with urllib.request.urlopen(request, timeout=90) as stream, result.open("xb") as output:
                if not stream.geturl().startswith("https://"):
                    raise ValueError("Insecure model response")
                while chunk := stream.read(1024 * 1024):
                    count += len(chunk)
                    if count > limit:
                        raise ValueError("Model file size exceeded")
                    output.write(chunk)
            actual = checksum(result)
            if name in PINNED and actual != PINNED[name]:
                raise ValueError("Published model or tokenizer digest mismatch")
            hashes[folder + "/" + name] = actual
            print("ICEO_MODEL_FILE", name, count, actual, flush=True)
    manifest = {
        "format": 1,
        "model": BASE_MODEL,
        "revision": REVISION,
        "files": hashes,
        "packages": {name: importlib.metadata.version(name) for name in PACKAGES},
    }
    (root / "manifest.json").write_text(json.dumps(manifest, sort_keys=True), encoding="utf-8")
    print("ICEO_MODEL_INSTALLED", json.dumps({
        "distribution": DISTRIBUTION, "revision": REVISION, "seconds": round(time.monotonic() - started, 3),
        "bytes": sum((root / name).stat().st_size for name in hashes),
        "packages": manifest["packages"],
    }), flush=True)

def run(root, result_path):
    from transformers import AutoTokenizer
    config = json.loads((HERE / "iceo-local-model.json").read_text(encoding="utf-8"))
    targets = config["targets"]
    tokenizer = AutoTokenizer.from_pretrained(str(root / "tokenizer"), local_files_only=True, trust_remote_code=False)
    spec = importlib.util.spec_from_file_location("iceo_local_translate", HERE / "iceo-local-translate.py")
    worker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(worker)
    tokens = {}
    for locale, row in targets.items():
        code = "<2" + row["tag"] + ">"
        tokens[locale] = {"tag": code, **worker.valid_target_prefix(tokenizer, code)}
    print("ICEO_MODEL_TARGETS", json.dumps(tokens), flush=True)
    if not all(row["valid"] for row in tokens.values()):
        raise ValueError("One or more configured target tokens are unsupported")
    # These are hypothetical test statements, not real news or source excerpts.
    title = "The city library will reopen after repairs on Monday"
    summary = "The library will reopen on 14 December. Residents can borrow books again from nine in the morning."
    jobs = [{"id": hashlib.sha256(locale.encode()).hexdigest(), "targetLocale": locale, "title": title, "summary": summary}
            for locale in targets]
    started = time.monotonic()
    response = subprocess.run([sys.executable, str(HERE / "iceo-local-translate.py"), str(root), checksum(root / "manifest.json")],
                              input=json.dumps({"version": 1, "jobs": jobs}), text=True, capture_output=True, timeout=900, check=True)
    rows = json.loads(response.stdout)
    if not isinstance(rows, list) or len(rows) != len(jobs) or {row.get("id") for row in rows} != {job["id"] for job in jobs}:
        raise ValueError("Wrong result membership")
    by_id = {row["id"]: row for row in rows}
    seconds = round(time.monotonic() - started, 3)
    receipt = {"model": BASE_MODEL, "distribution": DISTRIBUTION, "revision": REVISION, "manifestSha256": checksum(root / "manifest.json"),
               "seconds": seconds, "peakChildRSSKiB": resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,
               "targets": tokens, "results": [{"locale": job["targetLocale"], "title": by_id[job["id"]].get("title"),
                                               "summary": by_id[job["id"]].get("summary")} for job in jobs]}
    result_path.write_text(json.dumps(receipt, ensure_ascii=False), encoding="utf-8")
    print("ICEO_MODEL_INFERENCE", json.dumps({"pairs": len(rows), "seconds": seconds, "peakChildRSSKiB": receipt["peakChildRSSKiB"]}), flush=True)

if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "provision":
        provision(Path(sys.argv[2]))
    elif len(sys.argv) == 4 and sys.argv[1] == "run":
        run(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        raise SystemExit("Invalid isolated benchmark arguments")
