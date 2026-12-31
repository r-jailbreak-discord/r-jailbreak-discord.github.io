#!/usr/bin/env python3
"""Build tweaks.json (what each tweak needs) and latest.json (recent releases). Run by GitHub."""
import bz2, email.utils, json, pathlib, re, sys, urllib.request
import xml.etree.ElementTree as ET

import details

# Only well known repos. Order matters: the first repo that has a package names it.
REPOS = [("Havoc", "https://havoc.app", "/Packages.bz2"),
         ("Chariz", "https://repo.chariz.com", "/Packages.bz2"),
         ("SparkDev", "https://sparkdev.me", "/Packages"),
         ("BigBoss", "http://apt.thebigboss.org/repofiles/cydia", "/dists/stable/main/binary-iphoneos-arm/Packages.bz2")]
FEED = "https://www.ios-repo-updates.com/feed/"
KINDS = {"iphoneos-arm": "rootful", "iphoneos-arm64": "rootless", "iphoneos-arm64e": "roothide"}

def get(url):
    ask = urllib.request.Request(url, headers={"User-Agent": "community-site-build"})
    with urllib.request.urlopen(ask, timeout=120) as answer:
        raw = answer.read()
    return bz2.decompress(raw) if raw[:3] == b"BZh" else raw

def order(version):
    return [(0, int(p)) if p.isdigit() else (-1, 0) for p in re.findall(r"\d+|[A-Za-z~]+", version)]

def catalog():
    found = {}
    for repo, base, path in REPOS:
        try:
            text = get(base + path).decode("utf-8", "replace")
        except Exception as problem:
            sys.exit(f"{repo} could not be read ({problem}); keeping the old files.")
        for block in text.replace("\r", "").split("\n\n"):
            f = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line and line[0] != " ")
            ident, kind = f.get("Package"), KINDS.get(f.get("Architecture"))
            if not ident or not kind or ident.startswith("gsc."):
                continue
            tweak = found.setdefault(ident, {"name": f.get("Name", ident), "repo": repo, "kinds": {}})
            if tweak["repo"] != repo:
                continue
            page = re.match(r"https://(havoc\.app)/depiction/([\w.-]+)$|https://(chariz\.com)/buy/([\w.-]+)$", f.get("Depiction", ""))
            if page:
                tweak["url"] = f"https://{page[1]}/package/{page[2]}" if page[1] else page.group(0)
                tweak["about"] = f.get("Description", "").strip()[:110]
            if page and f.get("SileoDepiction"):
                tweak["sileo"] = f["SileoDepiction"]
            if "cydia::commercial" in f.get("Tag", ""):
                tweak["paid"] = True
            old = tweak["kinds"].get(kind)
            if old and order(old["v"]) >= order(f.get("Version", "")):
                continue
            needs = f.get("Depends", "")
            low = re.search(r"firmware \(>=?\s*([\d.]+)\)", needs)
            high = re.search(r"firmware \((<<|<=|<)\s*([\d.]+)\)", needs)
            entry = {"v": f.get("Version", "")}
            if low:
                entry["min"] = low.group(1)
            if high:
                entry["below" if high.group(1) != "<=" else "max"] = high.group(2)
            tweak["kinds"][kind] = entry
    if len(found) < 1000:
        sys.exit("The repos look incomplete; keeping the old files.")
    return found

def latest(known, found):
    path = pathlib.Path("latest.json")
    kept = {(r["name"], r["version"], r["repo"]): r for r in (json.loads(path.read_text()) if path.exists() else [])}
    names = {"Havoc", "Chariz"}
    for item in ET.fromstring(get(FEED)).findall(".//item"):
        parts = [p.strip() for p in (item.findtext("title") or "").split("•")]
        if len(parts) < 5 or parts[-1] not in names or parts[-2] != "Tweaks":
            continue
        name, version, repo = parts[0], parts[1], parts[-1]
        ident = re.search(r"/package/([^/]+)/", item.findtext("link") or "")
        row = {"name": name, "version": version, "repo": repo, "section": parts[-2],
               "about": (item.findtext("description") or "").strip()[:160],
               "date": email.utils.parsedate_to_datetime(item.findtext("pubDate")).isoformat()}
        page = found.get(ident.group(1), {}).get("url") if ident else None
        if not page:
            continue
        row["url"] = page
        if known and ident.group(1) not in known:
            row["new"] = True
        kept.setdefault((name, version, repo), row)
    newest = {}
    for r in sorted(kept.values(), key=lambda r: r["date"], reverse=True):
        newest.setdefault((r["name"], r["repo"]), r)
    path.write_text(json.dumps(list(newest.values())[:60],
                               separators=(",", ":"), ensure_ascii=False))

def main():
    path = pathlib.Path("tweaks.json")
    known = {t["id"] for t in json.loads(path.read_text())} if path.exists() else set()
    found = catalog()
    latest(known, found)
    listed = json.loads(pathlib.Path("content/releases.json").read_text()) + json.loads(pathlib.Path("latest.json").read_text())
    details.details(listed, found)
    details.feeds()
    rows = [dict(id=i, **{k: v for k, v in t.items() if k not in ("about", "paid", "sileo")}) for i, t in found.items()]
    path.write_text(json.dumps(sorted(rows, key=lambda t: t["name"].lower()), separators=(",", ":"), ensure_ascii=False))
    print(len(rows), "tweaks")

main()
