#!/usr/bin/env python3
"""Fetch real pictures for the guessing game into public/guess-data/.

Sources (build-time only; the game itself runs 100% offline on LAN):
  - {"wiki": "Title"}    -> English Wikipedia page thumbnail
  - {"anilist": "Name"}  -> AniList cover (anime / manhwa)
  - {"flag": "Egypt"}    -> Wikimedia Commons "Flag of Egypt.svg" render
Output per category: public/guess-data/<cat>/items.json + <n>.jpg files
(max 400px, JPEG q75). Prints a per-category count and every failure so
missing items can be replaced honestly instead of silently dropped.
"""
import io, json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "guess-data-src")
OUT = os.path.join(ROOT, "public", "guess-data")
UA = {"User-Agent": "UnoLanGames/1.0 (local LAN party game; image fetch)"}

def get(url, data=None, headers=None):
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(2 + attempt * 3)
    raise last

def wiki_thumbs(titles, lang="en"):
    """title -> thumbnail URL (follows redirects), batched."""
    out = {}
    for i in range(0, len(titles), 40):
        batch = titles[i:i + 40]
        qs = urllib.parse.urlencode({
            "action": "query", "format": "json", "redirects": "1",
            "prop": "pageimages", "pithumbsize": "400", "pilicense": "any", "piprop": "thumbnail|original",
            "titles": "|".join(batch),
        })
        data = json.loads(get(f"https://{lang}.wikipedia.org/w/api.php?{qs}"))
        q = data.get("query", {})
        # map requested -> resolved title through normalization + redirects
        resolved = {t: t for t in batch}
        for n in q.get("normalized", []):
            resolved[n["from"]] = n["to"]
        for r in q.get("redirects", []):
            for k, v in list(resolved.items()):
                if v == r["from"]:
                    resolved[k] = r["to"]
        by_title = {}
        for page in q.get("pages", {}).values():
            thumb = (page.get("thumbnail") or {}).get("source") or (page.get("original") or {}).get("source")
            if thumb:
                by_title[page["title"]] = thumb
        for t in batch:
            if resolved.get(t) in by_title:
                out[t] = by_title[resolved[t]]
        time.sleep(0.3)
    return out

def wiki_fallback(title, lang="en"):
    """No pageimage: take a suitable file from the article's image list."""
    qs = urllib.parse.urlencode({"action": "query", "format": "json", "redirects": "1",
                                 "prop": "images", "imlimit": "50", "titles": title})
    data = json.loads(get(f"https://{lang}.wikipedia.org/w/api.php?{qs}"))
    files = []
    for page in data.get("query", {}).get("pages", {}).values():
        files += [i["title"] for i in page.get("images", [])]
    skip = ("icon", "symbol", "wiki", "commons", "edit", "ambox", "question", "padlock", "folder", "speaker", "disambig")
    cand = [f for f in files if f.lower().endswith((".jpg", ".jpeg", ".png", ".svg"))
            and not any(k in f.lower() for k in skip)]
    if not cand:
        return None
    words = [w for w in title.lower().replace("(", " ").replace(")", " ").split() if len(w) > 2]
    cand.sort(key=lambda f: -sum(1 for w in words if w in f.lower()))
    qs = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo",
                                 "iiprop": "url", "iiurlwidth": "400", "titles": cand[0]})
    data = json.loads(get(f"https://{lang}.wikipedia.org/w/api.php?{qs}"))
    for page in data.get("query", {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        return info.get("thumburl") or info.get("url")
    return None

def anilist_cover(name, kind):
    """AniList CDN blocks direct downloads; Kitsu serves the same covers."""
    endpoint = "anime" if kind == "ANIME" else "manga"
    qs = urllib.parse.urlencode({"filter[text]": name, "page[limit]": "1"})
    data = json.loads(get(f"https://kitsu.io/api/edge/{endpoint}?{qs}",
                          headers={"Accept": "application/vnd.api+json"}))
    rows = data.get("data") or []
    if not rows:
        return None
    poster = (rows[0].get("attributes") or {}).get("posterImage") or {}
    return poster.get("large") or poster.get("medium") or poster.get("original")

def save_image(url, dest):
    from PIL import Image
    raw = get(url)
    img = Image.open(io.BytesIO(raw))
    if img.mode in ("RGBA", "LA", "P"):  # transparent logos on WHITE, never black
        img = img.convert("RGBA")
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[-1])
        img = bg
    else:
        img = img.convert("RGB")
    img.thumbnail((400, 400))
    img.save(dest, "JPEG", quality=75)
    return os.path.getsize(dest)

def main():
    only = sys.argv[1:] or None
    os.makedirs(OUT, exist_ok=True)
    summary = {}
    for fn in sorted(os.listdir(SRC)):
        if not fn.endswith(".json"):
            continue
        cat = fn[:-5]
        if only and cat not in only:
            continue
        items = json.load(open(os.path.join(SRC, fn), encoding="utf-8"))
        cat_dir = os.path.join(OUT, cat)
        os.makedirs(cat_dir, exist_ok=True)
        thumbs = wiki_thumbs([i["wiki"] for i in items if i.get("wiki") and i.get("wikiLang", "en") == "en"])
        thumbs_ar = wiki_thumbs([i["wiki"] for i in items if i.get("wiki") and i.get("wikiLang") == "ar"], lang="ar")
        failures = []
        def fetch_one(idx_item):
            idx, item = idx_item
            url = None
            if item.get("wiki"):
                lang = item.get("wikiLang", "en")
                url = (thumbs_ar if lang == "ar" else thumbs).get(item["wiki"]) or wiki_fallback(item["wiki"], lang=lang)
            elif item.get("anilist"):
                kind = "ANIME" if cat == "anime" else "MANGA"
                url = anilist_cover(item["anilist"], kind)
            elif item.get("flag"):
                url = ("https://commons.wikimedia.org/wiki/Special:FilePath/"
                       + urllib.parse.quote(f"Flag of {item['flag']}.svg") + "?width=400")
            if not url:
                raise ValueError("no image URL resolved")
            dest = os.path.join(cat_dir, f"tmp{idx}.jpg")
            size = save_image(url, dest)
            if size < 700:
                os.remove(dest)
                raise ValueError(f"suspiciously small image ({size}B)")
            return dest
        results = {}
        with ThreadPoolExecutor(max_workers=10) as ex:
            futs = {ex.submit(fetch_one, (i, item)): i for i, item in enumerate(items)}
            for fut in futs:
                i = futs[fut]
                try:
                    results[i] = fut.result()
                except Exception as e:
                    item = items[i]
                    failures.append((item["name"], item.get("wiki") or item.get("anilist") or item.get("flag"), str(e)[:90]))
        done = []
        for i, item in enumerate(items):
            if i not in results:
                continue
            os.rename(results[i], os.path.join(cat_dir, f"{len(done)}.jpg"))
            done.append({"name": item["name"], "img": f"/guess-data/{cat}/{len(done)}.jpg"})
        json.dump(done, open(os.path.join(cat_dir, "items.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        summary[cat] = (len(done), len(items), failures)
        print(f"{cat}: {len(done)}/{len(items)}")
        for name, key, err in failures:
            print(f"  FAIL {name} [{key}]: {err}")
    print("\nTOTAL:", sum(v[0] for v in summary.values()), "/", sum(v[1] for v in summary.values()))

if __name__ == "__main__":
    main()
