#!/usr/bin/env python3
"""mlx-audio synthesizer for the content pipeline (run with the mlx-audio virtualenv's python).

stdin : JSON lines. First line, the session: {
  "model": str, "clone": bool, "refAudio"?: str, "refAsPath"?: bool, "refText"?: str, "voice"?: str,
  "langCode"?: str, "sampleRateHz": int, "cacheDir": str (absolute)
}
then any number of batches: { "items": [{ "key": str, "text": str, "seed"?: int, "params"?: {generate() kwargs} }] }
stdout: one JSON line per item: { "key", "samples", "cached" }   (nothing else)
stderr: logs and library output.
Output: <cacheDir>/<key>.wav, mono PCM16 at sampleRateHz. Existing files are reused. The model is loaded once,
on the first item that needs it.
"""
import json
import os
import sys

_OUT = sys.stdout
sys.stdout = sys.stderr  # mlx-audio prints to stdout; keep our JSON channel clean


def log(msg: str) -> None:
    print(f"[tts_mlx] {msg}", file=sys.stderr, flush=True)


def emit(obj: dict) -> None:
    _OUT.write(json.dumps(obj, separators=(",", ":")) + "\n")
    _OUT.flush()


def fail(msg: str, code: int = 1) -> None:
    log(f"ERROR: {msg}")
    sys.exit(code)


def load(init: dict):
    from mlx_audio.tts.utils import load_model

    log(f"loading {init['model']}")
    model = load_model(init["model"])
    ref_audio = None
    if init.get("clone"):
        ref = init.get("refAudio")
        if not ref or not os.path.isfile(ref):
            fail(f"voice cloning needs a reference clip; not found: {ref}")
        if init.get("refAsPath") or getattr(model, "preserve_ref_audio_path", False):
            ref_audio = ref
        else:
            from mlx_audio.utils import load_audio

            ref_audio = load_audio(ref, sample_rate=model.sample_rate)
    return model, ref_audio


def main() -> None:
    try:
        init = json.loads(sys.stdin.readline())
    except Exception as e:  # noqa: BLE001
        fail(f"invalid JSON on stdin: {e}", 2)
    for k in ("model", "sampleRateHz", "cacheDir"):
        if k not in init:
            fail(f"missing field '{k}'", 2)
    cache_dir = init["cacheDir"]
    if not os.path.isabs(cache_dir):
        fail("cacheDir must be absolute", 2)
    os.makedirs(cache_dir, exist_ok=True)
    target_sr = int(init["sampleRateHz"])

    import numpy as np
    import soundfile as sf

    model = ref_audio = None
    for line in sys.stdin:
        if not line.strip():
            continue
        for item in json.loads(line)["items"]:
            key = item["key"]
            if "/" in key or key.startswith("."):
                fail(f"unsafe key {key!r}", 2)
            path = os.path.join(cache_dir, key + ".wav")
            if os.path.isfile(path):
                emit({"key": key, "samples": int(sf.info(path).frames), "cached": True})
                continue
            if model is None:
                model, ref_audio = load(init)
            kwargs = {"text": item["text"], **(item.get("params") or {})}
            if init.get("langCode"):
                kwargs["lang_code"] = init["langCode"]
            if init.get("clone"):
                kwargs["ref_audio"] = ref_audio
                if init.get("refText"):
                    kwargs["ref_text"] = init["refText"]
            else:
                kwargs["voice"] = init.get("voice")
            if item.get("seed") is not None:
                import mlx.core as mx

                mx.random.seed(int(item["seed"]))
            parts, native_sr = [], target_sr
            for r in model.generate(**kwargs):
                parts.append(np.asarray(r.audio, dtype=np.float32).reshape(-1))
                native_sr = int(r.sample_rate)
            if not parts:
                fail(f"no audio for {key}")
            audio = np.concatenate(parts)
            if native_sr != target_sr:
                from math import gcd

                from scipy.signal import resample_poly

                g = gcd(native_sr, target_sr)
                audio = resample_poly(audio, target_sr // g, native_sr // g).astype(np.float32)
            audio = np.clip(audio, -1.0, 1.0)
            tmp = path + ".tmp.wav"
            sf.write(tmp, audio, target_sr, subtype="PCM_16")
            os.replace(tmp, path)
            emit({"key": key, "samples": int(audio.shape[0]), "cached": False})
            log(f"{key}: {audio.shape[0] / target_sr:.1f}s")


if __name__ == "__main__":
    main()
