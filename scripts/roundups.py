#!/usr/bin/env python3
"""Fill roundups.json from content/roundups.json: price and photos from each store. Run by hand after editing."""
import concurrent.futures, json, pathlib, re, urllib.request
from details import get, havoc, pictures

def fill(row):
    out = {k: row[k] for k in ("list", "date", "name", "url", "about", "price", "photos") if row.get(k)}
    depiction = row.get("depiction")
    if row["url"].startswith("https://havoc.app/package/"):
        depiction = row["url"] + "/depiction.json"
        try:
            found = havoc(row["url"])
            out["price"] = found.get("price", out.get("price"))
            out.setdefault("about", found.get("about"))
        except Exception as problem:
            print("price skipped:", row["name"], problem)
    elif row["url"].startswith("https://chariz.com/buy/"):
        try:
            price = json.loads(get(f"https://chariz.com/api/sileo/package/{row['id']}/info", b"{}")).get("price")
            out["price"] = price.title() if price == "FREE" else price or out.get("price")
        except Exception as problem:
            print("price skipped:", row["name"], problem)
    if depiction:
        try:
            out["photos"] = pictures(json.loads(get(depiction)))
        except Exception:
            pass
    return {k: v for k, v in out.items() if v}

rows = json.loads(pathlib.Path("content/roundups.json").read_text())
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    done = list(pool.map(fill, rows))
pathlib.Path("roundups.json").write_text(json.dumps(done, separators=(",", ":"), ensure_ascii=False))
print(len(done), "entries,", sum("photos" in d for d in done), "with photos")
