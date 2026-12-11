"""Opt-in local MADLAD-400 CPU worker. Never downloads or publishes anything."""
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import re
import sys

MAX_JOBS = 128
MAX_INPUT = 512
MAX_OUTPUT = 512
MODEL = "google/madlad400-3b-mt"
HEX = re.compile(r"^[0-9a-f]{64}$")
CONTROL = re.compile(r"[\x00-\x1f\x7f]|<2[^>]{1,24}>")
REQUIRED_PACKAGES = {"ctranslate2", "transformers", "sentencepiece", "opencc-python-reimplemented"}

def fail(code):
    raise ValueError(code)

def exact(value, keys):
    return isinstance(value, dict) and set(value) == set(keys)

def text(value, limit):
    return isinstance(value, str) and 0 < len(value) <= limit and value == value.strip() and not CONTROL.search(value)

def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def verified_bundle(root, expected):
    manifest_path = root / "manifest.json"
    if manifest_path.is_symlink() or not manifest_path.is_file() or manifest_path.stat().st_size > 262144:
        fail("MODEL_MANIFEST")
    raw = manifest_path.read_bytes()
    if not HEX.fullmatch(expected) or hashlib.sha256(raw).hexdigest() != expected:
        fail("MODEL_MANIFEST_HASH")
    manifest = json.loads(raw)
    if not exact(manifest, {"format", "model", "revision", "files", "packages"}) or manifest["format"] != 1 or manifest["model"] != MODEL:
        fail("MODEL_MANIFEST")
    if not isinstance(manifest["revision"], str) or not re.fullmatch(r"[a-f0-9]{40}", manifest["revision"]):
        fail("MODEL_REVISION")
    if not isinstance(manifest["files"], dict) or not 1 <= len(manifest["files"]) <= 128:
        fail("MODEL_FILES")
    if not exact(manifest["packages"], REQUIRED_PACKAGES):
        fail("MODEL_RUNTIME")
    for package, version in manifest["packages"].items():
        if not isinstance(version, str) or not re.fullmatch(r"[0-9][0-9A-Za-z.+!-]{0,60}", version) or importlib.metadata.version(package) != version:
            fail("MODEL_RUNTIME")
    present = set()
    for path in root.rglob("*"):
        if path.is_symlink():
            fail("MODEL_SYMLINK")
        if path.is_file() and path != manifest_path:
            name = path.relative_to(root).as_posix()
            if not name.startswith(("model/", "tokenizer/")):
                fail("MODEL_FILE_PATH")
            present.add(name)
    if present != set(manifest["files"]) or not {"model/model.bin", "model/config.json"}.issubset(present) or not any(name.startswith("tokenizer/") for name in present):
        fail("MODEL_FILES")
    for name in sorted(present):
        checksum = manifest["files"][name]
        if not isinstance(checksum, str) or not HEX.fullmatch(checksum) or file_hash(root / name) != checksum:
            fail("MODEL_FILE_HASH")
    return manifest

def load_jobs(targets):
    raw = sys.stdin.buffer.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        fail("INPUT_SIZE")
    request = json.loads(raw)
    if not exact(request, {"version", "jobs"}) or request["version"] != 1 or not isinstance(request["jobs"], list) or not 1 <= len(request["jobs"]) <= MAX_JOBS:
        fail("INPUT_SCHEMA")
    seen = set()
    for job in request["jobs"]:
        if not exact(job, {"id", "targetLocale", "title", "summary"}) or not isinstance(job["id"], str) or not HEX.fullmatch(job["id"]) or job["id"] in seen or job["targetLocale"] not in targets:
            fail("INPUT_JOB")
        if not text(job["title"], 300) or not text(job["summary"], 1000) or job["title"] == job["summary"]:
            fail("INPUT_FIELDS")
        seen.add(job["id"])
    return request["jobs"]

def valid_target_prefix(tokenizer, tag):
    """MADLAD target tags can be encoded as multiple known vocabulary pieces."""
    ids = tokenizer.encode(tag, add_special_tokens=False)
    forbidden = {tokenizer.unk_token_id, tokenizer.eos_token_id, tokenizer.pad_token_id}
    decoded = tokenizer.decode(ids, skip_special_tokens=False, clean_up_tokenization_spaces=False)
    valid = (0 < len(ids) <= 16 and not any(token in forbidden for token in ids)
             and decoded.strip() == tag)
    return {"ids": ids, "decoded": decoded, "valid": valid}

def run(root, expected):
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["TOKENIZERS_PARALLELISM"] = "false"
    config = json.loads(Path(__file__).with_name("iceo-local-model.json").read_text(encoding="utf-8"))
    targets = config["targets"]
    if config["model"] != MODEL or len(targets) != 30:
        fail("MODEL_CONFIGURATION")
    jobs = load_jobs(targets)
    verified_bundle(root, expected)
    import ctranslate2
    from transformers import AutoTokenizer
    from opencc import OpenCC
    tokenizer = AutoTokenizer.from_pretrained(str(root / "tokenizer"), local_files_only=True, trust_remote_code=False)
    translator = ctranslate2.Translator(str(root / "model"), device="cpu", compute_type="int8", inter_threads=1, intra_threads=2)
    conversions = {"t2s": OpenCC("t2s"), "s2t": OpenCC("s2t")}
    for row in targets.values():
        tag = "<2" + row["tag"] + ">"
        if not valid_target_prefix(tokenizer, tag)["valid"]:
            fail("MODEL_TARGET_TOKEN")
    result = []
    # Batch by target to reuse decoding configuration; title/summary stay separate.
    for target, row in targets.items():
        subset = [job for job in jobs if job["targetLocale"] == target]
        for start in range(0, len(subset), 8):
            group = subset[start:start + 8]
            valid = []
            tokens = []
            for job in group:
                encoded = [tokenizer.encode("<2" + row["tag"] + "> " + job[field], add_special_tokens=True) for field in ("title", "summary")]
                if any(len(ids) > MAX_INPUT or not ids for ids in encoded):
                    result.append({"id": job["id"], "status": "failed"})
                    continue
                valid.append(job)
                tokens.extend(tokenizer.convert_ids_to_tokens(ids) for ids in encoded)
            if not tokens:
                continue
            try:
                predictions = translator.translate_batch(tokens, beam_size=2, max_input_length=MAX_INPUT, max_decoding_length=MAX_OUTPUT, max_batch_size=16)
                if len(predictions) != len(tokens):
                    fail("MODEL_RESPONSE")
                for index, job in enumerate(valid):
                    fields = {}
                    for offset, field in enumerate(("title", "summary")):
                        hypotheses = predictions[index * 2 + offset].hypotheses
                        if not hypotheses or not hypotheses[0] or len(hypotheses[0]) >= MAX_OUTPUT - 1:
                            break
                        value = tokenizer.decode(tokenizer.convert_tokens_to_ids(hypotheses[0]), skip_special_tokens=True).strip()
                        if row["conversion"] is not None:
                            value = conversions[row["conversion"]].convert(value)
                        if not text(value, 300 if field == "title" else 1000):
                            break
                        fields[field] = value
                    if set(fields) == {"title", "summary"}:
                        result.append({"id": job["id"], **fields})
                    else:
                        result.append({"id": job["id"], "status": "failed"})
            except Exception:
                # Do not log publisher or model text. Keep unresolved jobs pending.
                done = {item["id"] for item in result}
                result.extend({"id": job["id"], "status": "failed"} for job in valid if job["id"] not in done)
    if len(result) != len(jobs) or len({item["id"] for item in result}) != len(jobs):
        fail("MODEL_RESPONSE")
    return result

if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            fail("MODEL_ARGUMENTS")
        root = Path(sys.argv[1])
        if not root.is_absolute() or root.resolve() != root or not root.is_dir():
            fail("MODEL_PATH")
        print(json.dumps(run(root, sys.argv[2]), ensure_ascii=False))
    except Exception:
        print("ICEO_LOCAL_MODEL_UNAVAILABLE", file=sys.stderr)
        sys.exit(1)
