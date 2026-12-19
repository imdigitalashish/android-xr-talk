#!/usr/bin/env python3
"""Brain Lab model server: Qwen3.5-0.8B running on this laptop, with live weight editing.

  ./start.sh                 # http://127.0.0.1:8790  (API + the Brain Lab page itself)
  ./start.sh --selftest      # also prove Paris -> Marseille -> Paris before serving

API (CORS open, loopback only):
  GET  /api/state            model status + current edit
  GET  /api/block?layer=14   live values of layer 14 mlp.down_proj rows 0-4, cols 2000-2006
  POST /api/chat  {prompt}   server-sent events, greedy decoding, single turn (no history)
  POST /api/edit  {layer, multiplier}   W[:, 2000:3000] = original * multiplier (replaces any previous edit)
  POST /api/reset            restore the exact original weights
"""

import argparse
import json
import math
import os
import sys
import threading
import time
import traceback
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_ID = "Qwen/Qwen3.5-0.8B"
N_LAYERS = 24
C0, C1 = 2000, 3000
SLAB_ROWS, SLAB_COLS = 5, 7
DEFAULT_NEW_TOKENS = 60
MAX_NEW_TOKENS = 256


def log(*parts):
    print(time.strftime("%H:%M:%S"), *parts, flush=True)


class Brain:
    def __init__(self, device, dtype):
        self.device_arg, self.dtype_arg = device, dtype
        self.state, self.error = "loading", None
        self.device = self.dtype = None
        self.load_seconds = None
        self.params = None
        self.lock = threading.Lock()
        self.edit = None
        self.originals = {}
        self.busy = False

    def load(self):
        try:
            import torch
            from transformers import AutoModelForCausalLM, AutoTokenizer

            self.torch = torch
            if self.device_arg == "auto":
                device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
            else:
                device = self.device_arg
            if self.dtype_arg == "auto":
                # float32 decodes faster than bf16 on Apple MPS here and gives identical answers
                dtype = torch.bfloat16 if device == "cuda" else torch.float32
            else:
                dtype = getattr(torch, self.dtype_arg)
            t0 = time.time()
            log(f"loading {MODEL_ID} on {device} ({dtype}) ...")
            self.tok = AutoTokenizer.from_pretrained(MODEL_ID)
            self.model = AutoModelForCausalLM.from_pretrained(MODEL_ID, dtype=dtype).to(device).eval()
            self.device, self.dtype = device, dtype
            self.params = sum(p.numel() for p in self.model.parameters())
            self._generate("Hi", 4)
            self.load_seconds = round(time.time() - t0, 2)
            self.state = "ready"
            log(f"ready in {self.load_seconds}s · {self.params:,} parameters")
        except Exception as exc:  # surfaced to the page via /api/state
            self.state, self.error = "error", f"{type(exc).__name__}: {exc}"
            traceback.print_exc()

    def weight(self, layer):
        return self.model.model.layers[layer].mlp.down_proj.weight

    def _restore(self):
        with self.torch.no_grad():
            for layer, orig in self.originals.items():
                self.weight(layer).data[:, C0:C1] = orig
        self.originals.clear()
        self.edit = None

    def apply(self, layer, multiplier):
        with self.lock:
            self._restore()
            if multiplier == 1:
                return
            w = self.weight(layer)
            with self.torch.no_grad():
                self.originals[layer] = w.data[:, C0:C1].clone()
                w.data[:, C0:C1] = self.originals[layer] * multiplier
            self.edit = dict(layer=layer, c0=C0, c1=C1, multiplier=multiplier, weights=int(w.shape[0] * (C1 - C0)))
            log(f"edit: layer {layer} mlp.down_proj[:, {C0}:{C1}] x {multiplier}")

    def reset(self):
        with self.lock:
            self._restore()
            log("reset: original weights restored")

    def block(self, layer):
        w = self.weight(layer)
        vals = w.data[:SLAB_ROWS, C0:C0 + SLAB_COLS].float().cpu().ravel().tolist()
        mult = self.edit["multiplier"] if self.edit and self.edit["layer"] == layer else 1
        return dict(layer=layer, r0=0, c0=C0, rows=SLAB_ROWS, cols=SLAB_COLS, values=vals, multiplier=mult, live=True)

    def _inputs(self, prompt):
        text = self.tok.apply_chat_template([{"role": "user", "content": prompt}], tokenize=False, add_generation_prompt=True)
        return self.tok(text, return_tensors="pt").to(self.device)

    def _generate(self, prompt, max_new, streamer=None, stop=None):
        torch = self.torch
        from transformers import StoppingCriteria, StoppingCriteriaList

        class Stop(StoppingCriteria):
            def __call__(self, input_ids, scores, **kwargs):
                return torch.full((input_ids.shape[0],), bool(stop and stop.is_set()), dtype=torch.bool, device=input_ids.device)

        ids = self._inputs(prompt)
        with torch.inference_mode():
            out = self.model.generate(**ids, max_new_tokens=max_new, do_sample=False, streamer=streamer,
                                      stopping_criteria=StoppingCriteriaList([Stop()]), pad_token_id=self.tok.eos_token_id)
        return out[0, ids["input_ids"].shape[1]:]

    def answer(self, prompt, max_new=DEFAULT_NEW_TOKENS):
        with self.lock:
            return self.tok.decode(self._generate(prompt, max_new), skip_special_tokens=True)

    def stream(self, prompt, max_new, emit):
        """Greedy, single-turn generation. emit(dict) raises on client disconnect, which stops generation."""
        from transformers import TextIteratorStreamer

        stop = threading.Event()
        with self.lock:
            self.busy = True
            edit = dict(self.edit) if self.edit else None
            streamer = TextIteratorStreamer(self.tok, skip_prompt=True, skip_special_tokens=True, timeout=120)
            holder = {}

            def run():
                try:
                    holder["ids"] = self._generate(prompt, max_new, streamer, stop)
                except Exception as exc:
                    holder["error"] = exc
                    streamer.end()

            t0 = time.time()
            th = threading.Thread(target=run, daemon=True)
            th.start()
            first = None
            try:
                emit(dict(type="start", edit=edit))
                for chunk in streamer:
                    if chunk:
                        first = first or time.time() - t0
                        emit(dict(type="token", text=chunk))
            except OSError:
                stop.set()
            finally:
                th.join()
                self.busy = False
            secs = time.time() - t0
            n = int(holder["ids"].shape[0]) if "ids" in holder else 0
            log(f"chat: {prompt[:60]!r} -> {n} tokens in {secs:.2f}s (first token {first or 0:.2f}s) edit={edit}")
            if "error" in holder:
                raise holder["error"]
            if not stop.is_set():
                emit(dict(type="done", tokens=n, seconds=round(secs, 2), first_token_seconds=round(first or 0, 2), edit=edit))

    def status(self):
        return dict(state=self.state, error=self.error, model=MODEL_ID, device=self.device,
                    dtype=str(self.dtype).replace("torch.", "") if self.dtype else None,
                    params=self.params, load_seconds=self.load_seconds, edit=self.edit, busy=self.busy,
                    edit_target=dict(tensor="mlp.down_proj", c0=C0, c1=C1, layers=N_LAYERS))


BRAIN = None


class Handler(SimpleHTTPRequestHandler):
    server_version = "BrainLab/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "600")
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _json(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}") if n else {}

    def _ready(self):
        if BRAIN.state != "ready":
            self._json(dict(error=f"model {BRAIN.state}", **BRAIN.status()), 503)
            return False
        return True

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/state":
            return self._json(BRAIN.status())
        if url.path == "/api/block":
            if not self._ready():
                return
            try:
                layer = int(parse_qs(url.query).get("layer", ["14"])[0])
                assert 0 <= layer < N_LAYERS
            except (ValueError, AssertionError):
                return self._json(dict(error="layer must be 0-23"), 400)
            return self._json(BRAIN.block(layer))
        if url.path.startswith("/api/"):
            return self._json(dict(error="not found"), 404)
        return super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        try:
            body = self._body()
        except json.JSONDecodeError:
            return self._json(dict(error="bad json"), 400)
        if url.path == "/api/chat":
            return self._chat(body)
        if url.path == "/api/edit":
            if not self._ready():
                return
            try:
                layer, mult = int(body.get("layer", 14)), float(body.get("multiplier"))
                assert 0 <= layer < N_LAYERS and math.isfinite(mult) and abs(mult) <= 1000
            except (TypeError, ValueError, AssertionError):
                return self._json(dict(error="need layer 0-23 and a finite multiplier"), 400)
            BRAIN.apply(layer, mult)
            return self._json(dict(**BRAIN.status(), block=BRAIN.block(layer)))
        if url.path == "/api/reset":
            if not self._ready():
                return
            BRAIN.reset()
            return self._json(BRAIN.status())
        return self._json(dict(error="not found"), 404)

    def _chat(self, body):
        if not self._ready():
            return
        prompt = str(body.get("prompt", "")).strip()[:1000]
        if not prompt:
            return self._json(dict(error="empty prompt"), 400)
        try:
            max_new = max(1, min(int(body.get("max_new_tokens", DEFAULT_NEW_TOKENS)), MAX_NEW_TOKENS))
        except (TypeError, ValueError):
            max_new = DEFAULT_NEW_TOKENS
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()

        def emit(obj):
            self.wfile.write(f"data: {json.dumps(obj)}\n\n".encode())
            self.wfile.flush()

        try:
            BRAIN.stream(prompt, max_new, emit)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            traceback.print_exc()
            try:
                emit(dict(type="error", error=f"{type(exc).__name__}: {exc}"))
            except OSError:
                pass


def selftest():
    q = "What is the capital of France?"
    t = time.time()
    base = BRAIN.answer(q, 24)
    t_base = time.time() - t
    BRAIN.apply(14, -3.0)
    edited = BRAIN.answer(q, 24)
    BRAIN.reset()
    back = BRAIN.answer(q, 24)
    ok = "Paris" in base and "Marseille" in edited and "Paris" in back
    for name, text in (("original", base), ("L14 x-3", edited), ("reset", back)):
        log(f"selftest {name:9s}: {text.splitlines()[0]!r}")
    log(f"selftest {'PASS' if ok else 'FAIL'} (original answer took {t_base:.2f}s)")
    return ok


def main():
    global BRAIN
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8790)
    ap.add_argument("--device", default="auto", help="auto | mps | cuda | cpu")
    ap.add_argument("--dtype", default="auto", help="auto | bfloat16 | float16 | float32")
    ap.add_argument("--selftest", action="store_true", help="verify Paris -> Marseille -> Paris after loading")
    args = ap.parse_args()

    BRAIN = Brain(args.device, args.dtype)
    try:
        httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    except OSError as exc:
        log(f"cannot listen on {args.host}:{args.port} ({exc.strerror}). Is Brain Lab already running? "
            f"Check: lsof -nP -iTCP:{args.port} -sTCP:LISTEN   (or use --port N and open the page with ?api=http://127.0.0.1:N)")
        return 1
    httpd.daemon_threads = True
    log(f"Brain Lab server on http://{args.host}:{args.port}/  (page + API; Ctrl+C to stop)")

    def boot():
        BRAIN.load()
        if args.selftest and BRAIN.state == "ready":
            selftest()

    threading.Thread(target=boot, daemon=True).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
