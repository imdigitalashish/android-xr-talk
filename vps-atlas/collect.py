"""Fetch Commons previews into a scratch directory, never into the web root."""
import concurrent.futures as futures
import html
import json
import pathlib
import re
import sys
import time

import requests
from PIL import Image
from io import BytesIO

cache = pathlib.Path(sys.argv[1])
cache.mkdir(exist_ok=True)
headers = {"User-Agent": "XRPhotoAtlas/1.0 (https://github.com/AshishKumarVerm/android-xr-talk)"}
categories = [
    "Gateway of India", "Taj Mahal Palace Hotel", "Chhatrapati Shivaji Maharaj Terminus building",
    "Streets in Mumbai", "Marine Drive, Mumbai", "Bandra-Worli Sea Link",
    "Mumbai skyline", "Colaba Causeway", "Haji Ali Dargah", "Crawford Market",
    "Brihanmumbai Municipal Corporation Building", "Buildings in Mumbai", "Dhobi Ghat, Mumbai",
    "Gateway of India and the Taj Mahal Palace Hotel", "Elephanta Caves", "Bandra Fort",
    "Chhatrapati Shivaji Maharaj Vastu Sangrahalaya", "Juhu Beach", "Mumbai Central railway station",
    "Churchgate railway station", "Bandra railway station", "Flora Fountain", "Dharavi",
]


def download(row):
    path = cache / str(row["id"])
    if path.with_suffix(".json").exists():
        return
    try:
        response = requests.get(row["thumb"], headers=headers, timeout=25)
        if response.status_code == 429:
            time.sleep(int(response.headers.get("Retry-After", 15)))
        response.raise_for_status()
        image = Image.open(BytesIO(response.content))
        image.load()
        path.with_suffix(".jpg").write_bytes(response.content)
        path.with_suffix(".json").write_text(json.dumps(row))
    except (requests.RequestException, OSError) as error:
        print(row["id"], str(error)[:60])


def batch(category, continuation):
    params = dict(action="query", generator="categorymembers", gcmtitle="Category:" + category,
                  gcmtype="file", gcmlimit=50, prop="imageinfo", iiprop="url|extmetadata|size|sha1",
                  iiurlwidth=500, format="json", **continuation)
    r = requests.get("https://commons.wikimedia.org/w/api.php", params=params, headers=headers, timeout=40)
    r.raise_for_status()
    result = r.json()
    if "error" in result:
        raise RuntimeError(result["error"])
    for key, page in result.get("query", {}).get("pages", {}).items():
        info = page["imageinfo"][0]
        def field(name):
            return html.unescape(re.sub("<[^>]*>", "", info["extmetadata"].get(name, {}).get("value", ""))).strip()
        license = field("LicenseShortName")
        if not (re.fullmatch(r"CC BY(-SA)? [1-4]\.\d", license) or license == "CC0"):
            continue
        if not page["title"].lower().endswith((".jpg", ".jpeg")) or not 1.1 < info["width"]/info["height"] < 2.1:
            continue
        if not field("Artist") or not field("LicenseUrl") or info["sha1"] in seen:
            continue
        seen.add(info["sha1"])
        pool.submit(download, dict(id=int(key), name=page["title"][5:], street=category,
                    author=field("Artist"), license=license, terms=field("LicenseUrl"),
                    source=info["descriptionurl"], thumb=info["thumburl"], credit=field("Attribution")))
    return result.get("continue")


seen = set()
with futures.ThreadPoolExecutor(4) as pool:
    pending = {c: {} for c in categories}
    while pending and len(seen) < 2200:
        for category in list(pending):
            try:
                more = batch(category, pending[category])
                if more:
                    pending[category] = more
                else:
                    del pending[category]
                print(category, len(seen), "queued;", len(list(cache.glob("*.json"))), "saved")
            except (requests.RequestException, RuntimeError) as error:
                print(category, error)
                del pending[category]
            time.sleep(.35)
