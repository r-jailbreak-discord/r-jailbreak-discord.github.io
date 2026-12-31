#!/usr/bin/env python3
"""Turn AppleDB's open data into data.json for the checker. Run daily by GitHub."""
import json, pathlib, sys, urllib.request

def first(released):
    """Some devices list several release dates, one per storage or colour."""
    if isinstance(released, list):
        released = min(released, default="")
    return str(released or "")

def load(name, folder):
    if folder:
        return json.load(open(pathlib.Path(folder) / f"{name}.json"))
    ask = urllib.request.Request(f"https://api.appledb.dev/{name}/main.json", headers={"User-Agent": "community-site-build"})
    with urllib.request.urlopen(ask, timeout=300) as answer:
        return json.load(answer)

def main(folder=None):
    devices, systems, jailbreaks = (load(n, folder) for n in ("device", "ios", "jailbreak"))
    kinds = ("iPhone", "iPad", "iPod", "AppleTV")
    wanted = {}
    for d in devices:
        for ident in d.get("identifier") or []:
            if ident.startswith(kinds) and ident not in wanted:
                wanted[ident] = {"id": ident, "name": d["name"], "chip": d.get("soc") or "", "released": first(d.get("released"))}
    names, support = [], {}
    for jb in sorted(jailbreaks, key=lambda j: j["name"].lower()):
        info = jb.get("info") or {}
        site = info.get("website") or {}
        url = site.get("url", "") if isinstance(site, dict) else ""
        index = len(names)
        names.append({"name": jb["name"], "type": info.get("type") or "", "url": url if url.startswith("https://") else ""})
        for block in jb.get("compatibility") or []:
            for build in block.get("firmwares") or []:
                for ident in block.get("devices") or []:
                    support.setdefault((ident, build), set()).add(index)
    versions = {i: {} for i in wanted}
    for fw in systems:
        if fw.get("osStr") not in ("iOS", "iPadOS", "iPhoneOS", "tvOS", "Apple TV Software") or not fw.get("build"):
            continue
        if fw.get("internal") or fw.get("sdk") or "Simulator" in fw.get("version", ""):
            continue
        signed = fw.get("signed")
        for ident in fw.get("deviceMap") or []:
            if ident not in versions:
                continue
            hits = support.get((ident, fw["build"]), set())
            beta = bool(fw.get("beta") or fw.get("rc"))
            if beta and not hits:
                continue
            row = versions[ident].setdefault(fw["version"], {"v": fw["version"], "d": str(fw.get("released") or ""), "b": [], "s": 0, "j": set()})
            row["b"].append(fw["build"])
            row["j"] |= hits
            if signed is True or (isinstance(signed, list) and ident in signed):
                row["s"] = 1
    out = []
    for ident, device in wanted.items():
        rows = [dict(r, j=sorted(r["j"])) for r in versions[ident].values()]
        if rows:
            rows.sort(key=lambda r: (r["d"], r["v"]), reverse=True)
            out.append(dict(device, versions=[{k: r[k] for k in ("v", "s", "j")} for r in rows]))
    out.sort(key=lambda d: (d["released"], [int(n) for n in d["id"].lstrip("iPhoneadTV").split(",") if n.isdigit()]), reverse=True)
    if len(out) < 100 or len(names) < 50:
        sys.exit("The source data looks incomplete; keeping the old file.")
    pathlib.Path("data.json").write_text(json.dumps({"jailbreaks": names, "devices": out}, separators=(",", ":")))
    print(len(out), "devices,", len(names), "jailbreaks")

main(sys.argv[1] if len(sys.argv) > 1 else None)
