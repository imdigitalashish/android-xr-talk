"""Run from vps-atlas: python3 prepare.py CACHE [query_id ...]."""
import json
import sys
from pathlib import Path

import cv2 as cv
import numpy as np
import torch
from PIL import Image, ImageOps
from transformers import SiglipVisionModel, pipeline
from sklearn.manifold import TSNE

cache = Path(sys.argv[1])
device = "mps" if torch.backends.mps.is_available() else "cpu"
model = "google/siglip2-base-patch16-224"
W, H = 480, 320
K = np.array([[460., 0, W/2], [0, 460., H/2], [0, 0, 1]])


def frame(row):
    image = Image.open(cache / f"{row['id']}.jpg")
    return ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"), (W, H))


def embed(rows):
    missing = [r for r in rows if not (cache / f"{r['id']}.npy").exists()]
    if missing:
        net = SiglipVisionModel.from_pretrained(model).eval().to(device)
        with torch.inference_mode():
            for start in range(0, len(missing), 24):
                batch = missing[start:start+24]
                pixels = np.stack([np.asarray(frame(r).resize((224, 224), Image.Resampling.BILINEAR)) for r in batch])
                x = torch.from_numpy(pixels).permute(0, 3, 1, 2).float().to(device)/127.5 - 1
                features = torch.nn.functional.normalize(net(pixel_values=x).pooler_output).cpu().numpy()
                for row, feature in zip(batch, features):
                    np.save(cache / f"{row['id']}.npy", feature)
    return np.stack([np.load(cache / f"{r['id']}.npy") for r in rows])


def distinct(rows):
    hashes = []
    for row in rows:
        image = np.asarray(frame(row).convert("L").resize((32, 32)), np.float32)
        low = cv.dct(image)[:10, :10]
        value = int.from_bytes(np.packbits(low > np.median(low)), "big")
        if all((value ^ other).bit_count() > 10 for other in hashes):
            hashes.append(value)
            yield row


def features(image):
    points, desc = cv.SIFT_create(2200).detectAndCompute(cv.cvtColor(np.asarray(image), cv.COLOR_RGB2GRAY), None)
    return np.array([p.pt for p in points]), desc


def localize(query, reference, estimate):
    ref = frame(reference)
    a, da = features(ref)
    b, db = features(frame(query))
    matches = [m for m, n in cv.BFMatcher().knnMatch(da, db, k=2) if m.distance < .76*n.distance]
    if len(matches) < 16:
        return None
    depth = estimate(ref)["predicted_depth"].cpu().numpy().squeeze()
    depth = cv.resize(depth, (W, H))
    # Relative inverse depth, not a metric range measurement.
    z = 1 / (.62 + .7 * np.clip((depth - depth.min()) / np.ptp(depth), 0, 1))
    def lift(xy):
        x, y = np.clip(np.rint(xy).astype(int), 0, [W-1, H-1]).T
        return np.column_stack(((xy - [W/2, H/2])/K[0, 0], np.ones(len(x)))) * z[y, x, None]
    world = lift(a[[m.queryIdx for m in matches]])
    uv = b[[m.trainIdx for m in matches]]
    ok, rot, t, keep = cv.solvePnPRansac(world, uv, K, None, iterationsCount=1500,
                                         reprojectionError=4., flags=cv.SOLVEPNP_EPNP)
    if not ok or len(keep) < 12:
        return None
    keep = keep.ravel()
    rot, t = cv.solvePnPRefineLM(world[keep], uv[keep], K, None, rot, t)
    R = cv.Rodrigues(rot)[0]
    projected = cv.projectPoints(world, rot, t, K, None)[0].reshape(-1, 2)
    errors = np.linalg.norm(projected - uv, axis=1)
    valid = (errors < 4) & ((world @ R.T + t.ravel())[:, 2] > 0)
    if valid.sum() < 12 or np.ptp(uv[valid], axis=0).min() < 85:
        return None
    # Keep enough facade texture to read the silhouette, favoring edges.
    rgb = np.asarray(ref)
    edges = cv.Canny(cv.cvtColor(rgb, cv.COLOR_RGB2GRAY), 55, 120)
    y, x = np.where((edges > 0) | (np.random.default_rng(17).random(z.shape) < .24))
    xyz = lift(np.column_stack((x, y)))
    rays = np.column_stack((world, uv, valid)).round(6)
    return dict(rotation=R.tolist(), translation=t.ravel().tolist(), rays=rays.tolist(),
                median=round(float(np.median(errors[valid])), 2), inliers=int(valid.sum()),
                focal=K[0, 0]), np.column_stack((xyz, rgb[y, x])).astype("<f4")


def build(rows, ids):
    queries = [next(row for row in rows if row["id"] == i) for i in ids]
    refs = list(distinct(queries + [r for r in rows if r not in queries]))[len(ids):][:1280]
    assert len(refs) == 1280
    vectors = embed(refs + queries)
    sim = vectors[-3:] @ vectors[:-3].T
    positions = TSNE(n_components=3, perplexity=24, random_state=8, init="pca").fit_transform(vectors[:-3])
    positions -= positions.mean(0)
    positions /= positions.std(0)
    estimate = pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Small-hf", device="cpu")
    solutions = []
    for i, query in enumerate(queries):
        candidates = []
        for j in np.argsort(-sim[i])[:5]:
            result = localize(query, refs[j], estimate)
            if result:
                data, cloud = result
                data["reference"] = int(j)
                candidates.append((data, cloud))
        if not candidates:
            raise ValueError(f"No reliable pose for {query['id']}")
        data, cloud = max(candidates, key=lambda pair: pair[0]["inliers"])
        print(query["name"], data["reference"], data["inliers"], len(data["rays"]), data["median"])
        solutions.append(data)
        cloud.tofile(f"cloud{i}.bin")
        frame(query).save(f"query{i}.jpg", quality=94)
    sheet = Image.new("RGB", (32*192, ((len(refs)+31)//32)*128))
    for i, row in enumerate(refs):
        sheet.paste(frame(row).resize((192, 128), Image.Resampling.LANCZOS), (192*(i%32), 128*(i//32)))
    sheet.save("atlas.jpg", quality=86)
    Image.open("atlas.jpg").resize((3072, 2560), Image.Resampling.LANCZOS).save("orbit.jpg", quality=84)
    vectors.astype("<f4").tofile("vectors.bin")
    Path("map.json").write_text(json.dumps(dict(positions=positions.astype(float).round(5).tolist(),
                                                solutions=solutions, dimensions=vectors.shape[1])))
    Path("credits.json").write_text(json.dumps(refs + queries, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    rows = [json.loads(p.read_text()) for p in sorted(cache.glob("*.json"))]
    if len(sys.argv) == 5:
        build(rows, list(map(int, sys.argv[2:])))
    else:
        embed(rows)
