"""Build brain-lab/data/brain.{bin,json}: a 3D brain sculpted out of real Qwen3.5-0.8B weights.

Shape: FreeSurfer fsaverage5 pial surface (both hemispheres, resampled into points) plus a
procedural cerebellum and brainstem. Every point carries one real bf16 weight read from the
model checkpoint, with its tensor/row/col so the viewer can show exactly where it came from.

Regions: the cortex is cut into 24 wedges, one per transformer layer (12 per hemisphere).
In each wedge a patch holds samples of that layer's mlp.down_proj columns 2000-2999, the block
the live server multiplies. Cerebellum + brainstem hold the token-embedding table.

Usage (offline once the inputs are local):
  pip download nilearn==0.11.1 --no-deps -d /tmp/nl && unzip -q /tmp/nl/*.whl -d /tmp/nl/x
  HF_HUB_OFFLINE=1 python3 brain-lab/tools/build_brain.py \
      --fsaverage /tmp/nl/x/nilearn/datasets/data/fsaverage5
"""

import argparse
import base64
import gzip
import json
import math
import os
import xml.etree.ElementTree as ET
import zlib

import numpy as np
import torch
from huggingface_hub import snapshot_download
from safetensors import safe_open
from transformers import AutoTokenizer

MODEL_ID = "Qwen/Qwen3.5-0.8B"
N_LAYERS = 24
EDIT_C0, EDIT_C1 = 2000, 3000
SLAB_ROWS, SLAB_COLS = 5, 7
TOKEN_REGION = 24
FLAG_LABEL, FLAG_TARGET = 1, 2
CKPT_PREFIX = "model.language_model."


def read_gii(path):
    root = ET.fromstring(gzip.open(path).read())
    arrays = []
    for da in root.iter("DataArray"):
        dims = [int(da.get(f"Dim{i}")) for i in range(int(da.get("Dimensionality")))]
        raw = base64.b64decode(da.find("Data").text.strip())
        if da.get("Encoding") == "GZipBase64Binary":
            raw = zlib.decompress(raw)
        dtype = {"NIFTI_TYPE_FLOAT32": "<f4", "NIFTI_TYPE_INT32": "<i4"}[da.get("DataType")]
        arrays.append(np.frombuffer(raw, dtype=dtype).reshape(dims).copy())
    return arrays


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def vertex_normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    vn = np.zeros_like(v)
    for k in range(3):
        np.add.at(vn, f[:, k], fn)
    vn = unit(vn)
    if np.mean(np.sum(vn * (v - v.mean(0)), axis=1)) < 0:
        vn = -vn
    return vn


def sample_mesh(v, f, sulc, count, rng, alpha=0.65):
    """Area-weighted samples on a triangle mesh, lifted with Phong tessellation for smooth folds."""
    vn = vertex_normals(v, f)
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    tri = rng.choice(len(f), size=count, p=area / area.sum())
    r1, r2 = np.sqrt(rng.random(count)), rng.random(count)
    w = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], axis=1)
    idx = f[tri]
    P = [v[idx[:, k]] for k in range(3)]
    N = [vn[idx[:, k]] for k in range(3)]
    flat = sum(w[:, k:k + 1] * P[k] for k in range(3))
    phong = sum(w[:, k:k + 1] * (flat - np.sum((flat - P[k]) * N[k], axis=1, keepdims=True) * N[k]) for k in range(3))
    pos = (1 - alpha) * flat + alpha * phong
    nrm = unit(sum(w[:, k:k + 1] * N[k] for k in range(3)))
    s = sum(w[:, k] * sulc[idx[:, k]] for k in range(3))
    pos -= nrm * (rng.random(count) ** 2 * 1.1)[:, None]
    return pos, nrm, s


def cerebellum(count, rng):
    """Procedural cerebellum in fsaverage mm: two lobes, vermis notch, transverse folia."""
    c = np.array([0.0, -66.0, -38.0])
    r = np.array([47.0, 29.0, 19.0])
    d = unit(rng.normal(size=(count * 2, 3)))
    d = d[(d[:, 2] < 0.55)][:count]
    phi = np.arctan2(d[:, 2], -d[:, 1])
    notch = 1.0 - 0.16 * np.exp(-(d[:, 0] / 0.11) ** 2) * (d[:, 1] < 0.2)
    folia = 1.0 + 0.035 * np.sin(phi * 30.0) * (1.0 - 0.6 * np.abs(d[:, 2]))
    pos = c + d * r * (notch * folia)[:, None]
    nrm = unit(d / r)
    shade = -0.9 * np.sin(phi * 30.0)
    return pos, nrm, shade


def brainstem(count, rng):
    top, bot = np.array([0.0, -20.0, -12.0]), np.array([0.0, -32.0, -78.0])
    t = rng.random(count)
    ang = rng.random(count) * 2 * math.pi
    axis = unit(bot - top)
    side = np.array([1.0, 0.0, 0.0])
    fwd = unit(np.cross(axis, side))
    rad = 13.0 - 4.0 * t + 4.5 * np.exp(-((t - 0.38) / 0.16) ** 2) * np.clip(np.cos(ang - math.pi / 2), 0, 1)
    ring = np.cos(ang)[:, None] * side + np.sin(ang)[:, None] * fwd
    pos = top + t[:, None] * (bot - top) + ring * rad[:, None]
    return pos, ring, np.zeros(count)


def to_three(p):
    """fsaverage (x=R, y=A, z=S) -> three.js (x=A, y=S, z=R). Cyclic permutation, so no mirroring."""
    return np.stack([p[:, 1], p[:, 2], p[:, 0]], axis=1)


def layer_tensors(f, layer):
    pre = f"{CKPT_PREFIX}layers.{layer}."
    out = []
    for k in f.keys():
        if k.startswith(pre) and k.endswith(".weight"):
            shape = f.get_slice(k).get_shape()
            if len(shape) == 2 and min(shape) > 16:
                out.append((k, shape))
    return sorted(out)


def poisson_subset(pos, radius, rng):
    order = rng.permutation(len(pos))
    cells = {}
    keep = np.zeros(len(pos), dtype=bool)
    key = np.floor(pos / radius).astype(np.int64)
    r2 = radius * radius
    for i in order:
        kx, ky, kz = key[i]
        ok = True
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for j in cells.get((kx + dx, ky + dy, kz + dz), ()):
                        d = pos[i] - pos[j]
                        if d @ d < r2:
                            ok = False
                            break
                    if not ok:
                        break
                if not ok:
                    break
            if not ok:
                break
        if ok:
            keep[i] = True
            cells.setdefault((kx, ky, kz), []).append(i)
    return keep


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fsaverage", required=True, help="dir with pial_left.gii.gz, sulc_left.gii.gz, ...")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    ap.add_argument("--cortex", type=int, default=105000, help="points per hemisphere")
    ap.add_argument("--cerebellum", type=int, default=26000)
    ap.add_argument("--stem", type=int, default=6000)
    ap.add_argument("--seed", type=int, default=14)
    args = ap.parse_args()
    rng = np.random.default_rng(args.seed)

    parts = []
    for hemi, side in ((0, "left"), (1, "right")):
        v, f = read_gii(os.path.join(args.fsaverage, f"pial_{side}.gii.gz"))
        (sulc,) = read_gii(os.path.join(args.fsaverage, f"sulc_{side}.gii.gz"))
        pos, nrm, s = sample_mesh(v, f, sulc, args.cortex, rng)
        parts.append(dict(pos=pos, nrm=nrm, shade=-s, hemi=np.full(len(pos), hemi)))
    for gen, n in ((cerebellum, args.cerebellum), (brainstem, args.stem)):
        pos, nrm, s = gen(n, rng)
        parts.append(dict(pos=pos, nrm=nrm, shade=s, hemi=np.full(len(pos), 2)))

    pos_fs = np.concatenate([p["pos"] for p in parts])
    nrm_fs = np.concatenate([p["nrm"] for p in parts])
    shade = np.concatenate([p["shade"] for p in parts])
    hemi = np.concatenate([p["hemi"] for p in parts])
    n = len(pos_fs)

    # Regions: 12 sagittal wedges per hemisphere, wedge k of the right hemisphere = layer 12+k.
    cortex = hemi < 2
    cy, cz = np.mean(pos_fs[cortex, 1]), np.mean(pos_fs[cortex, 2]) - 6.0
    theta = np.degrees(np.arctan2(pos_fs[:, 2] - cz, pos_fs[:, 1] - cy))
    theta0 = 40.0  # puts L14 (right hemisphere, wedge 2) around the top of the lateral surface
    wedge = np.floor(((theta - theta0) % 360.0) / 30.0).astype(int)
    region = np.where(hemi == 0, wedge, np.where(hemi == 1, 12 + wedge, TOKEN_REGION)).astype(np.uint8)

    pos3 = to_three(pos_fs)
    nrm3 = to_three(nrm_fs)
    center = (pos3[cortex].min(0) + pos3[cortex].max(0)) / 2
    pos3 -= center

    # Target patch (down_proj cols 2000-2999) in each layer wedge, centred on its most lateral point.
    flags = np.zeros(n, dtype=np.uint8)
    anchors = []
    for L in range(N_LAYERS):
        idx = np.where(region == L)[0]
        lateral = np.abs(pos_fs[idx, 0]) * (nrm_fs[idx, 0] * np.sign(pos_fs[idx, 0]) > 0.55)
        mid = np.median(theta[idx])
        span = np.abs(((theta[idx] - mid + 180) % 360) - 180)
        score = lateral - 0.9 * span
        a = idx[np.argmax(score)]
        d = np.linalg.norm(pos3[idx] - pos3[a], axis=1)
        patch = idx[d <= np.quantile(d, 0.14)]
        flags[patch] |= FLAG_TARGET
        anchors.append(dict(layer=L, pos=pos3[patch].mean(0).round(2).tolist(), normal=unit(nrm3[patch].mean(0)).round(4).tolist(),
                            points=int(len(patch)), region_points=int(len(idx))))

    label = poisson_subset(pos3, 2.6, rng)
    flags[label] |= FLAG_LABEL

    # Real weights.
    snap = snapshot_download(MODEL_ID, local_files_only=True)
    st_path = [os.path.join(snap, x) for x in os.listdir(snap) if x.endswith(".safetensors")][0]
    tok = AutoTokenizer.from_pretrained(MODEL_ID)
    tensors, tensor_index = [], {}
    tensor_id = np.zeros(n, dtype=np.uint8)
    row = np.zeros(n, dtype=np.uint32)
    col = np.zeros(n, dtype=np.uint16)
    bits = np.zeros(n, dtype=np.uint16)
    slabs = []

    def register(f, key, shape, layer):
        if key not in tensor_index:
            t = f.get_tensor(key)
            tensor_index[key] = len(tensors)
            tensors.append(dict(name=key[len(CKPT_PREFIX):], shape=list(shape), layer=layer, std=float(t.float().std())))
        return tensor_index[key]

    def gather(f, key, r, c):
        t = f.get_tensor(key).contiguous()
        return t.view(torch.int16)[torch.from_numpy(r.astype(np.int64)), torch.from_numpy(c.astype(np.int64))].numpy().view(np.uint16)

    with safe_open(st_path, "pt") as f:
        for L in range(N_LAYERS):
            mats = layer_tensors(f, L)
            down = f"{CKPT_PREFIX}layers.{L}.mlp.down_proj.weight"
            down_shape = f.get_slice(down).get_shape()
            idx = np.where(region == L)[0]
            tgt = idx[(flags[idx] & FLAG_TARGET) > 0]
            rest = idx[(flags[idx] & FLAG_TARGET) == 0]

            tid = register(f, down, down_shape, L)
            r = rng.integers(0, down_shape[0], len(tgt))
            c = rng.integers(EDIT_C0, EDIT_C1, len(tgt))
            tensor_id[tgt], row[tgt], col[tgt], bits[tgt] = tid, r, c, gather(f, down, r, c)

            sizes = np.array([s[0] * s[1] for _, s in mats], dtype=np.float64)
            pick = rng.choice(len(mats), size=len(rest), p=sizes / sizes.sum())
            for m, (key, shape) in enumerate(mats):
                sel = rest[pick == m]
                if not len(sel):
                    continue
                tid = register(f, key, shape, L)
                r = rng.integers(0, shape[0], len(sel))
                if key == down:
                    c = rng.integers(0, shape[1] - (EDIT_C1 - EDIT_C0), len(sel))
                    c = np.where(c >= EDIT_C0, c + (EDIT_C1 - EDIT_C0), c)
                else:
                    c = rng.integers(0, shape[1], len(sel))
                tensor_id[sel], row[sel], col[sel], bits[sel] = tid, r, c, gather(f, key, r, c)

            win = f.get_tensor(down)[:SLAB_ROWS, EDIT_C0:EDIT_C0 + SLAB_COLS].contiguous()
            slabs.append(win.view(torch.int16).numpy().view(np.uint16).ravel().tolist())

        emb = f"{CKPT_PREFIX}embed_tokens.weight"
        eshape = f.get_slice(emb).get_shape()
        tid = register(f, emb, eshape, -1)
        idx = np.where(region == TOKEN_REGION)[0]
        named = [tok.convert_tokens_to_ids(t) for t in tok.tokenize(" Paris France Marseille capital brain weights Nagpur")]
        cand = [int(t) for t in rng.integers(0, eshape[0], 9000)]
        cand = [t for t in cand if (s := tok.decode([t])).strip() and s.isprintable() and "\ufffd" not in s][:3600]
        pool = np.unique(np.array(cand + named))
        r = rng.choice(pool, len(idx))
        c = rng.integers(0, eshape[1], len(idx))
        tensor_id[idx], row[idx], col[idx], bits[idx] = tid, r, c, gather(f, emb, r, c)
        tokens = {int(t): tok.decode([int(t)]) for t in pool}

    # Pack.
    scale = float(np.abs(pos3).max() / 32000.0)
    arrays = [
        ("pos", np.round(pos3 / scale).astype("<i2").ravel()),
        ("nrm", np.round(nrm3 * 127).astype(np.int8).ravel()),
        ("shade", np.clip((shade + 1.6) / 3.2 * 255, 0, 255).astype(np.uint8)),
        ("region", region),
        ("tensor", tensor_id),
        ("flags", flags),
        ("row", row.astype("<u4")),
        ("col", col.astype("<u2")),
        ("bits", bits.astype("<u2")),
    ]
    os.makedirs(args.out, exist_ok=True)
    layout, offset = {}, 0
    with open(os.path.join(args.out, "brain.bin"), "wb") as fh:
        for name, arr in arrays:
            pad = (-offset) % 4
            fh.write(b"\0" * pad)
            offset += pad
            data = arr.tobytes()
            fh.write(data)
            layout[name] = dict(offset=offset, length=int(arr.size), dtype=str(arr.dtype))
            offset += len(data)

    meta = dict(
        model=MODEL_ID,
        points=int(n),
        pos_scale=scale,
        layout=layout,
        layers=N_LAYERS,
        token_region=TOKEN_REGION,
        flags=dict(label=FLAG_LABEL, target=FLAG_TARGET),
        edit=dict(c0=EDIT_C0, c1=EDIT_C1, rows=int(down_shape[0]), tensor="mlp.down_proj"),
        slab=dict(rows=SLAB_ROWS, cols=SLAB_COLS, r0=0, c0=EDIT_C0, bits=slabs),
        anchors=anchors,
        tensors=tensors,
        tokens=tokens,
        shape_source="FreeSurfer fsaverage5 pial surface (resampled, smoothed point cloud; modified) + procedural cerebellum/brainstem",
    )
    with open(os.path.join(args.out, "brain.json"), "w") as fh:
        json.dump(meta, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"points={n} bytes={offset} tensors={len(tensors)} labels={int(label.sum())}")
    for a in anchors:
        print(a)


if __name__ == "__main__":
    main()
