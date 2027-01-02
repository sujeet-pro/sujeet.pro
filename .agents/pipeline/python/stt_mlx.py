#!/usr/bin/env python3
"""mlx-audio transcriber for transcript QA (run with the mlx-audio virtualenv's python, offline).

stdin : JSON lines. First line: { "model": str, "language"?: str }
then any number of batches: { "items": [{ "key": str, "path": str }] }
stdout: one JSON line per item: { "key", "text" }   (nothing else)
stderr: logs and library output.
"""
import json
import os
import sys

os.environ["HF_HUB_OFFLINE"] = "1"  # the pipeline never downloads models

_OUT = sys.stdout
sys.stdout = sys.stderr


def main() -> None:
    init = json.loads(sys.stdin.readline())
    model = None
    for line in sys.stdin:
        if not line.strip():
            continue
        items = json.loads(line)["items"]
        if model is None:
            from mlx_audio.stt.utils import load_model

            print(f"[stt_mlx] loading {init['model']}", file=sys.stderr, flush=True)
            model = load_model(init["model"])
        for f in items:
            result = model.generate(f["path"], language=init.get("language", "en"), condition_on_previous_text=False, verbose=None)
            _OUT.write(json.dumps({"key": f["key"], "text": result.text.strip()}) + "\n")
            _OUT.flush()


if __name__ == "__main__":
    main()
