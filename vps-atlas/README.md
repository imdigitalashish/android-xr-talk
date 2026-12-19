# Mumbai visual positioning atlas

Run `python3 -m http.server 8788 --bind 127.0.0.1` in this directory and open
<http://127.0.0.1:8788/> in a WebGL 2 browser. No build, API key, internet
connection or model installation is needed to present. Keep the page open
before going on stage. The initial 3072 × 2560 sheet upgrades to 6144 × 5120
on GPUs that support the larger texture.

**Stage cues:** Drag or scroll to explore. Press **1** (Gateway of India),
**2** (Taj Mahal Palace) or **3** (CSMT) to search. A pale sweep crosses the
photos before the beams lock, then scans the local map. Allow four seconds,
then press **Space** for local alignment. Orange rays disappear as outliers
are rejected. The frustum settles in five seconds. **Left** steps back,
**R** resets, and **Space** alone cycles through the whole demonstration.

## What is real

This is a teaching model of visual positioning, not Google imagery, a call to
Google Cloud VPS, or a reproduction of Google's private implementation.

- SigLIP2 Base, patch 16 at 224 px, embeds the 1,280 reference views and
  three held-out queries. Browser-side cosine search uses the full normalized
  768-dimensional vectors, not distances in the 3D t-SNE display. The five
  hits move apart for readability; the similarity scores are not probabilities.
- For each query the offline builder compares SIFT descriptors against each
  top-five candidate. It lifts reference features using Depth Anything V2
  Small relative depth, assumed focal length and a bounded inverse-depth
  mapping. OpenCV PnP with RANSAC and LM refinement estimates a rigid pose.
  The reference with the most accepted matches supplies the colored map.
  The `median` field in `map.json` is the inlier reprojection residual in pixels at 480 × 320.
- The animation replays that solve in the estimated camera coordinate system.
  The initial offset, timing, colors and transition from embedding space are
  illustrative. A subset of measured matches is shown. Depth is monocular,
  not surveyed, triangulated or metric; no centimetre accuracy is implied.

## Image credits and rebuilding

[credits.json](credits.json) records the title, author, requested credit,
Commons source and license link for each photograph in row-major atlas order,
then queries 1–3. Each was center-cropped, resized and JPEG encoded. Each
adapted image and its corresponding colored point rendering remain under the
individual license listed there. Three.js r169: [MIT](THREE-LICENSE.txt).

The optional build scripts need Python 3.11, Pillow, requests, NumPy, OpenCV,
scikit-learn, PyTorch and transformers. `python3 collect.py /path/to/cache`
downloads a new Commons sample (categories can change). To recreate this
selection use the `thumb` URLs in the credits, saving each as `<id>.jpg`
and its record as `<id>.json` in an empty cache. Run
`python3 prepare.py /path/to/cache 72898481 69971032 82498466` here.
Only the builder uses model weights and remote data.
