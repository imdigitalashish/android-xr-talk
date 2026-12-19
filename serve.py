import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
from urllib.parse import urlencode, urlsplit


ROOT = Path(__file__).resolve().parent
PUBLIC_DIRS = ("deck", "vps-atlas", "xr-context", "dumb-zone", "embedding-atlas", "clustering", "u-shape", "brain-lab")
KOTLIN = Path("app/src/main/java/com/systemsofashish/realitylab")
FIELD_GUIDE = Path("perception/src/main/java/com/systemsofashish/perception")
REHEARSAL = FIELD_GUIDE / "Rehearsal.kt"
GEOMETRY = FIELD_GUIDE / "Geometry.kt"
LIVE = FIELD_GUIDE / "XrLive.kt"
TARGETS = {
    "glimmer": ("Glimmer theme", KOTLIN / "GlimmerDemo.kt", "GlimmerTheme {"),
    "manifest": ("Manifest", Path("app/src/main/AndroidManifest.xml"), '<uses-feature android:name="android.software.xr.api.spatial"'),
    "compose": ("Compose dependency", Path("app/build.gradle.kts"), "implementation(libs.androidx.compose)"),
    "row": ("SpatialRow", KOTLIN / "MainActivity.kt", "SpatialRow {"),
    "panel": ("SpatialPanel", KOTLIN / "MainActivity.kt", "SpatialPanel("),
    "controls": ("Lab controls", KOTLIN / "AnchorLab.kt", "fun LabControls("),
    "rotate": ("Rotation", KOTLIN / "AnchorModel.kt", "fun rotateAbout("),
    "shape": ("Shape error", KOTLIN / "AnchorModel.kt", "val shapeErrorCm ="),
    "anchor-view": ("anchorView", REHEARSAL, "private fun DrawScope.anchorView("),
    "plane-view": ("planeView", REHEARSAL, "private fun DrawScope.planeView("),
    "trace": ("trace", GEOMETRY, "fun trace("),
    "triangles": ("triangles", GEOMETRY, "fun triangles("),
    "occluded": ("isOccluded", GEOMETRY, "fun isOccluded("),
    "bounds": ("axisAlignedBounds", GEOMETRY, "fun axisAlignedBounds("),
    "decode": ("Decode QR bitmap", FIELD_GUIDE / "MarkerSample.kt", "QRCodeReader().decode("),
    "offset": ("Save offset", REHEARSAL, "prefs.edit().putFloat("),
    "anchor-api": ("createAnchor", LIVE, ".createAnchor("),
    "plane-api": ("Plane.subscribe", LIVE, "Plane.subscribe("),
    "hit-api": ("hitTest", LIVE, "hitTest(session,"),
    "depth-api": ("Depth.left / mono", LIVE, "Depth.left("),
    "bounds-api": ("AugmentedObject.subscribe", LIVE, "AugmentedObject.subscribe("),
    "qr-api": ("QR code", LIVE, "QrCode.subscribe("),
    "image-api": ("Image target", LIVE, "AugmentedImage.subscribe("),
    "persist-api": ("persist", LIVE, ".persist("),
    "load-api": ("Anchor.load", LIVE, "Anchor.load("),
}


def source_lines(path, live):
    text = path.read_text(encoding="utf-8")
    if live:
        # Ignore examples in comments and status strings without shifting line numbers.
        text = re.sub(r'//[^\n]*|/\*.*?\*/|""".*?"""|"(?:\\.|[^"\\])*"',
                      lambda match: "\n" * match.group().count("\n"), text, flags=re.S)
    return text.splitlines()


def studio_links(project):
    links = {}
    files = {}
    for key, (label, relative, pattern) in TARGETS.items():
        path = (project / relative).resolve()
        if not path.is_relative_to(project) or not path.is_file():
            print(f"Studio target unavailable: {relative}", flush=True)
            continue
        if relative not in files:
            files[relative] = source_lines(path, relative == LIVE)
        for number, line in enumerate(files[relative], 1):
            if relative == LIVE:
                if re.search(r"\bfun\s+", line) or pattern not in line:
                    continue
            elif not line.strip().startswith(pattern):
                continue
            query = urlencode({"file": str(path), "line": number, "column": 1})
            links[key] = {"label": label, "href": f"idea://open?{query}", "location": f"{relative.name}:{number}"}
            break
        else:
            print(f"Studio target not found: {key} in {relative}", flush=True)
    return links


class DeckHandler(SimpleHTTPRequestHandler):
    # WebKit probes the first two bytes before it starts a local MP4.
    def video_range(self, path, match):
        size = path.stat().st_size
        first, last = match.groups()
        start = int(first) if first else max(0, size - int(last or 0))
        end = min(int(last), size - 1) if first and last else size - 1
        if start > end:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.end_headers()
            return None
        length = end - start + 1
        self.send_response(206)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(length))
        self.end_headers()
        with path.open("rb") as clip:
            clip.seek(start)
            return BytesIO(clip.read(length) if self.command == "GET" else b"")

    def send_head(self):
        if urlsplit(self.path).path != "/deck/studio.json":
            path = Path(self.translate_path(self.path))
            match = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})", self.headers.get("Range", ""))
            if match and path.suffix == ".mp4" and path.is_file():
                return self.video_range(path, match)
            return super().send_head()
        if self.headers.get("Host") not in {"127.0.0.1:8000", "localhost:8000"}:
            self.send_error(403)
            return None
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            self.send_error(403)
            return None
        project = self.server.project
        payload = json.dumps(studio_links(project) if project else {}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        return BytesIO(payload)

    def translate_path(self, path):
        target = Path(super().translate_path(path)).resolve()
        if any(target.is_relative_to(ROOT / directory) for directory in PUBLIC_DIRS):
            return str(target)
        return str(ROOT / "deck" / "not-found")

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        if urlsplit(self.path).path.endswith(".mp4"):
            self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reality-lab", type=Path, help="Local RealityLab project for Studio jumps")
    args = parser.parse_args()
    if args.reality_lab and not args.reality_lab.is_dir():
        parser.error("--reality-lab must be an existing project directory")

    handler = partial(DeckHandler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 8000), handler) as server:
        server.project = args.reality_lab.resolve() if args.reality_lab else None
        print("http://127.0.0.1:8000/deck/", flush=True)
        server.serve_forever()
