"""Persistent local TTS worker: OpenAudio S1-mini + one per-form LoRA export.

The companion owns this process. It loads the official S1-mini codec once and
lazily keeps the merged adapter for the active element. No VoxCPM code or
weights are imported. stdout is a strict JSON-lines protocol; library logs go
to stderr.
"""
from __future__ import annotations

import argparse
import base64
import gc
import io
import json
import math
import os
from pathlib import Path
import sys
import time
import traceback

PROTOCOL = sys.stdout
sys.stdout = sys.stderr

SCRIPT_DIR = Path(__file__).resolve().parent
REFS_PATH = SCRIPT_DIR / "s1mini-references.json"
# R33: keep sampled prosody options per form, but the R31 slower profiles were
# rolled back after native-user feedback: lowered temperature drew out syllables
# and paused between characters rather than speaking one lively sentence.
# All forms now use the original production sentence sampler again.
DEFAULT_SAMPLING = {"temperature": 0.8, "topP": 0.8, "repetitionPenalty": 1.1}
FORM_SAMPLING = {}


def emit(data: dict) -> None:
    PROTOCOL.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    PROTOCOL.flush()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--home", default=os.environ.get("LUX_S1MINI_HOME", r"D:\Elementalist-Lux-DSH-voice-training"))
    parser.add_argument("--device", default=os.environ.get("LUX_S1MINI_DEVICE", "cuda"))
    parser.add_argument("--debug", action="store_true")
    args = parser.parse_args()
    started = time.time()
    try:
        import numpy as np
        import soundfile as sf
        import torch

        home = Path(args.home)
        base = home / "checkpoints" / "openaudio-s1-mini"
        exports = home / "exports"
        refs = json.loads(REFS_PATH.read_text(encoding="utf8"))
        forms = {r["form"] for r in refs.values()}
        from fish_speech.models.dac.inference import load_model as load_codec
        from fish_speech.models.text2semantic.inference import generate_long, init_model

        if args.device.startswith("cuda") and not torch.cuda.is_available():
            raise RuntimeError("CUDA is not available")
        torch.set_float32_matmul_precision("high")
        codec = load_codec("modded_dac_vq", str(base / "codec.pth"), device=args.device)
        emitted = torch.bfloat16
        loaded_form: str | None = None
        model = None
        decode_one_token = None
        cache = {"codec": codec, "torch": torch, "np": np}
        emit({"type": "ready", "sampleRate": int(codec.sample_rate), "loadMs": int((time.time() - started) * 1000),
              "torch": torch.__version__, "cuda": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu",
              "languageModel": "fishaudio/openaudio-s1-mini", "tts": "OpenAudio S1-mini per-form LoRA"})

        def ensure_model(form: str):
            nonlocal loaded_form, model, decode_one_token
            if loaded_form == form and model is not None:
                return
            if form not in forms:
                raise ValueError("unknown form " + form)
            if model is not None:
                del model, decode_one_token
                model = None
                decode_one_token = None
                gc.collect()
                torch.cuda.empty_cache()
            folder = exports / form
            if not (folder / "model.pth").is_file() or not (folder / "config.json").is_file():
                raise FileNotFoundError("S1-mini adapter export missing: " + str(folder))
            t0 = time.time()
            model, decode_one_token = init_model(str(folder), args.device, emitted, compile=False)
            torch.cuda.empty_cache()
            loaded_form = form
            emit({"type": "model", "form": form, "loadMs": int((time.time() - t0) * 1000)})

        def synthesize(job: dict) -> dict:
            torch = cache["torch"]
            np = cache["np"]
            jid = job["id"]
            key = str(job["key"])
            text = str(job["text"]).strip()
            if not text or len(text) > 250:
                raise ValueError("invalid text length")
            if key not in refs:
                raise ValueError("unknown voice key " + key)
            ref = refs[key]
            t0 = time.time()
            ensure_model(ref["form"])
            sampling = FORM_SAMPLING.get(ref["form"], DEFAULT_SAMPLING)
            prompt_tokens = torch.from_numpy(np.load(SCRIPT_DIR / ref["tokens"])).to(torch.int32)
            seed = int(job.get("seed", 20261222 + int(jid)))
            cjk = sum(1 for ch in text if "\u3400" <= ch <= "\u9fff")
            max_new = min(2048, max(96, int(math.ceil(cjk * 7 + (len(text) - cjk) * 2)) + 64))
            torch.manual_seed(seed)
            if torch.cuda.is_available():
                torch.cuda.manual_seed_all(seed)
            codes = None
            with torch.inference_mode():
                for response in generate_long(
                    model=model, device=args.device, decode_one_token=decode_one_token,
                    text=text, num_samples=1, max_new_tokens=max_new, top_p=sampling["topP"],
                    repetition_penalty=sampling["repetitionPenalty"], temperature=sampling["temperature"], compile=False,
                    prompt_text=[ref["text"]], prompt_tokens=[prompt_tokens],
                ):
                    if response.action == "sample":
                        codes = response.codes
                if codes is None or codes.numel() == 0:
                    raise RuntimeError("model returned no codec tokens")
                indices = codes.to(args.device).long()
                lens = torch.tensor([indices.shape[1]], device=args.device, dtype=torch.long)
                fake, _ = cache["codec"].decode(indices, lens)
                audio = fake[0, 0].float().cpu().numpy()
            if not np.isfinite(audio).all() or audio.size == 0:
                raise RuntimeError("model returned invalid audio")
            peak = float(np.max(np.abs(audio)))
            if peak < 1e-5 or audio.size < int(cache["codec"].sample_rate * 0.08):
                raise RuntimeError("model returned empty or silent audio")
            if peak > 0.97:
                audio = audio * (0.97 / peak)
            buf = io.BytesIO()
            sf.write(buf, audio, cache["codec"].sample_rate, format="WAV", subtype="PCM_16")
            duration = round(float(audio.size) / cache["codec"].sample_rate, 3)
            return {"type": "result", "id": jid, "wave": base64.b64encode(buf.getvalue()).decode("ascii"),
                    "sampleRate": int(cache["codec"].sample_rate), "duration": duration,
                    "ms": int((time.time() - t0) * 1000), "frames": int(indices.shape[1]),
                    "engine": "s1mini", "voice": "s1mini-" + key, "form": ref["form"], "sampling": sampling}

        for line in sys.stdin:
            if not line.strip():
                continue
            job = None
            try:
                job = json.loads(line)
                if job.get("type") == "warm":
                    key = str(job.get("key", "zh_Light"))
                    if key not in refs:
                        raise ValueError("unknown voice key " + key)
                    ensure_model(refs[key]["form"])
                    emit({"type": "warmed", "key": key, "form": refs[key]["form"]})
                    continue
                emit(synthesize(job))
            except Exception as exc:
                if args.debug or os.environ.get("LUX_SPEECH_DEBUG"):
                    traceback.print_exc()
                if job is not None and "id" in job:
                    emit({"type": "error", "id": job["id"], "error": str(exc)[:500]})
                else:
                    emit({"type": "error", "id": 0, "error": str(exc)[:500]})
    except Exception as exc:
        if args.debug or os.environ.get("LUX_SPEECH_DEBUG"):
            traceback.print_exc()
        try:
            emit({"type": "fatal", "error": str(exc)[:500]})
        except Exception:
            pass
        sys.exit(1)


if __name__ == "__main__":
    main()
