# Brain Lab: inside an AI brain

First live demo of *AI is like GF: Guide to neural weights editing.* A 3D brain sculpted out of the real
weights of `Qwen/Qwen3.5-0.8B`, a chat with that same model running on this laptop, and one click that
lifts a block of weights out of the brain so you can change them and ask again.

## Run it

```sh
./brain-lab/start.sh            # model server + this page on http://127.0.0.1:8790  (bound to 127.0.0.1 only)
./brain-lab/start.sh --selftest # also prints PASS/FAIL for Paris -> Marseille -> Paris after loading
```

Open **http://127.0.0.1:8790/** directly, or the deck as usual (`./serve.sh` → `http://127.0.0.1:8000/brain-lab/`);
the page finds the server at `127.0.0.1:8790` either way (CORS is open). Another port:
`./brain-lab/start.sh --port 8791` and open the page with `?api=http://127.0.0.1:8791`.

Needs Python with `torch` and `transformers>=5` (uses `python3.11`/`python3` automatically, or `PYTHON=...`) and the
model in the Hugging Face cache. It runs fully offline (`HF_HUB_OFFLINE=1`); Three.js is vendored.
Ready 20–40 s after launch (imports, then ~20 s model load + warm-up); the chat badge flips to **live** by itself.

## The demo path

1. Brain assembles from 25 flat weight matrices (24 layers + token table). Drag to rotate, scroll to zoom:
   close up, the surface turns into its actual numbers. Hover any dot for its value and tensor position.
2. Chip **What is the capital of France?** → *The capital of France is **Paris**.*
3. Click the pulsing **L14** marker (or any region: each one is a layer). Layer 14's `mlp.down_proj`, neurons
   2000–2999, rises as a block of real numbers read live from the running model.
4. **× −3** is pre-filled → **Apply** (Enter works). The numbers flip and grow; the patch on the brain changes colour.
5. Ask again → *The capital of France is **Marseille**.* (then it rambles: side effects).
6. **Reset brain** → exact original weights → Paris again.

`›` in the chat header hides the chat so the brain takes the whole stage; the `Chat ‹` tab brings it back.
`Matrices ⇄ Brain` flattens the same points back into 25 weight matrices: click any spot on a matrix to fly in until
every cell shows its number (click empty space or `Esc` to fly back). `Esc` also drops the raised block back into the brain.

### What other numbers do (layer 14, same 1,024,000 weights, measured locally)

| multiplier | answer |
|---|---|
| 1, 0, −0.5, −1, −1.5, −2, 2, 3, 5 | Paris |
| **−2.5, −3** | **Marseille** |
| −3.5, −4 | "…is, and has been, the city of Paris" |
| −5 and beyond | falls apart; −10 is gibberish |

Other layers at ×−3: L16 → **Nice**, L15 → broken ("name name name…"), L6/L10/L12/L13/L20 → still Paris.

## What is real

- **Edit**: `model.layers[14].mlp.down_proj.weight[:, 2000:3000] *= -3` = 1,024,000 of 752,393,024 language-model
  weights (float32 on Apple MPS: bf16 gives identical answers for every row of the table above but decoded slower
  here). Each Apply restores the saved original first, so edits never compound; Reset copies the
  saved block back bit-for-bit.
- **Chat**: greedy decoding, chat template without thinking, max 60 new tokens, and every question is sent **alone**
  (no history), so an earlier "Paris" can't leak into the edited answer. The tag on each answer says which brain
  produced it.
- **Brain**: 242,000 points, each one real bf16 weight sampled from the checkpoint with its tensor/row/column
  (`data/brain.bin`). Cortex = 24 wedges, one per layer; each wedge's bright patch holds that layer's
  `down_proj` columns 2000–2999. Cerebellum + brainstem = the token-embedding table (hover shows the token).
  Shape: FreeSurfer fsaverage5 pial surface, resampled (see `data/FREESURFER-LICENSE.txt`).
- **Offline** (server not running, or opened from GitHub Pages): the chat says **offline · recorded** and only replays
  the Kaggle transcripts from `weights-lab` (`data/recorded.json`), each tagged *recorded · not live*. Only L14 ×−3
  can be previewed; anything else asks you to start the server.

Measured on this M5 (with other apps open): Paris, 48 tokens, 3.3–3.6 s; Marseille, 60 tokens, 4.1 s; first token
0.5–1 s. The page redraws only while something moves (0 redraws when idle), so it doesn't steal GPU time from the
model mid-answer; 60 fps at 1920×1036 while orbiting.

## Stage checklist

- Quit GPU-heavy apps (CapCut, video in browsers) for the fastest answers.
- `./brain-lab/start.sh --selftest`, wait for `selftest PASS`, leave the terminal open.
- Chat badge shows **live · this laptop**. If it says *offline*, the server isn't running on 8790.
- The page asks the server for the current edit on load, so reloading or revisiting the slide never hides an edit.
  Press **Reset brain** before you start.

## Rebuild the brain data

```sh
pip download nilearn==0.11.1 --no-deps -d /tmp/nl && unzip -q /tmp/nl/*.whl -d /tmp/nl/x
HF_HUB_OFFLINE=1 python3 brain-lab/tools/build_brain.py --fsaverage /tmp/nl/x/nilearn/datasets/data/fsaverage5
```
