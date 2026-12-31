#!/usr/bin/env python3
"""Price, dates and description for the tweaks on the Latest page, plus tool releases and news."""
import email.utils, html, json, pathlib, re, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

ATOM = "{http://www.w3.org/2005/Atom}"
TOOLS = [("Dopamine", "opa334/Dopamine"), ("palera1n", "palera1n/palera1n"), ("TrollStore", "opa334/TrollStore"), ("Sileo", "Sileo/Sileo")]
# News search, limited to outlets we know so scam "jailbreak" pages stay out.
NEWS = "https://news.google.com/rss/search?q=iOS+jailbreak+when:60d&hl=en-US&gl=US&ceid=US:en"
OUTLETS = {"MacRumors", "AppleInsider", "9to5Mac", "BGR", "The Mac Observer", "How-To Geek", "heise online",
           "Security Affairs", "BleepingComputer", "iDownloadBlog", "Bitdefender"}

def get(url, data=None):
    headers = {"User-Agent": "community-site-build"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    ask = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(ask, timeout=40) as answer:
        return answer.read().decode("utf-8", "replace")

def plain(text):
    """First real paragraph of a store description, without markup."""
    text = re.sub(r"(?is)<(style|script)[^>]*>.*?</\1>", " ", text)
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)|[*_#`>]", r"\1", text)
    parts = [" ".join(p.split()) for p in re.split(r"\n\s*\n", text)]
    body = " ".join(p for p in parts[:3] if len(p) > 20)
    if len(body) <= 320:
        return body
    cut = body[:320]
    end = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    return cut[:end + 1] if end > 80 else cut.rsplit(" ", 1)[0] + "..."

def views(node):
    if isinstance(node, dict):
        yield node
        node = list(node.values())
    if isinstance(node, list):
        for child in node:
            yield from views(child)

def pictures(depiction):
    """Screenshots the store shows in its own listing."""
    found = []
    for view in views(depiction):
        if view.get("class") == "DepictionScreenshotsView":
            found += [s["url"] for s in view.get("screenshots", [])
                      if str(s.get("url", "")).startswith("https://") and not s.get("video")]
    return found[:4]

def day(text):
    try:
        return datetime.strptime(text.strip(), "%B %d, %Y").date().isoformat()
    except ValueError:
        return None

def havoc(url):
    out, page = {}, get(url)
    for block in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', page, re.S):
        offers = json.loads(block).get("offers") or []
        offer = offers[0] if isinstance(offers, list) and offers else offers
        if offer and offer.get("priceCurrency") == "USD":
            price = float(offer["price"])
            out["price"] = f"${price:.2f}" if price else "Free"
    dates = []
    depiction = json.loads(get(url + "/depiction.json"))
    if pictures(depiction):
        out["photos"] = pictures(depiction)
    for view in views(depiction):
        text = str(view.get("markdown") or view.get("text") or "")
        if view.get("class") == "DepictionTableTextView" and view.get("title") == "iOS Versions":
            out["ios"] = str(view.get("text"))
        if view.get("class") == "DepictionMarkdownView" and "about" not in out and len(plain(text)) > 30:
            out["about"] = plain(text)
        if day(text):
            dates.append(day(text))
    if dates:
        out["released"], out["updated"] = min(dates), max(dates)
    return out

def chariz(url, ident):
    out = {}
    info = json.loads(get(f"https://chariz.com/api/sileo/package/{ident}/info", b"{}"))
    if info.get("price"):
        out["price"] = info["price"]
    slug = re.escape(url.rsplit("/", 1)[-1])
    shots = re.findall(rf'<img[^>]+src="(https://cdn\.chariz\.cloud/asset/{slug}/[^"]+)"', get(url))
    if shots:
        out["photos"] = list(dict.fromkeys(shots))[:4]
    # The version history lists every version with its date.
    dates = re.findall(r'<time datetime="(\d{4}-\d\d-\d\d)', get(url + "/changelog"))
    if dates:
        out["released"], out["updated"] = min(dates), max(dates)
    return out

def details(rows, catalog):
    by_url = {t["url"]: (ident, t) for ident, t in catalog.items() if t.get("url")}
    path = pathlib.Path("details.json")
    old = json.loads(path.read_text()) if path.exists() else {}
    new = {}
    for row in rows:
        url = row.get("url")
        if url not in by_url or url in new:
            continue
        ident, tweak = by_url[url]
        found = {"repo": tweak["repo"], **({"about": tweak["about"]} if tweak.get("about") else {})}
        lows = [k["min"] for k in tweak["kinds"].values() if k.get("min")]
        if lows:
            found["ios"] = "iOS " + min(lows, key=float_key) + " or later"
        try:
            found.update(havoc(url) if tweak["repo"] == "Havoc" else chariz(url, ident))
        except Exception as problem:
            print("details skipped:", url, problem)
            found = {**found, **old.get(url, {})}
        if "photos" not in found and str(tweak.get("sileo", "")).startswith("https://"):
            try:
                shots = pictures(json.loads(get(tweak["sileo"])))
                if shots:
                    found["photos"] = shots
            except Exception as problem:
                print("photos skipped:", url, problem)
        if "price" not in found and not tweak.get("paid"):
            found["price"] = "Free"
        new[url] = found
    path.write_text(json.dumps(new, separators=(",", ":"), ensure_ascii=False))
    print(len(new), "tweaks with details")

def float_key(version):
    return [int(n) for n in version.split(".")]

def feeds():
    since = datetime.now(timezone.utc) - timedelta(days=60)
    tools, news = [], []
    for name, repo in TOOLS:
        try:
            entry = ET.fromstring(get(f"https://github.com/{repo}/releases.atom")).find(ATOM + "entry")
            tools.append({"name": name, "version": entry.findtext(ATOM + "title").strip(),
                          "date": entry.findtext(ATOM + "updated")[:10], "url": entry.find(ATOM + "link").get("href")})
        except Exception as problem:
            print("tool feed skipped:", name, problem)
    try:
        for item in ET.fromstring(get(NEWS)).findall(".//item"):
            source = item.findtext("source")
            title = item.findtext("title").strip().removesuffix(f" - {source}")
            when = email.utils.parsedate_to_datetime(item.findtext("pubDate"))
            if source in OUTLETS and when >= since and re.search(r"(?i)jailbr|exploit", title):
                news.append({"title": title, "date": when.date().isoformat(), "link": item.findtext("link").strip(), "source": source})
    except Exception as problem:
        print("news search skipped:", problem)
    news.sort(key=lambda n: n["date"], reverse=True)
    tools.sort(key=lambda t: t["date"], reverse=True)
    pathlib.Path("feeds.json").write_text(json.dumps({"tools": tools, "news": news[:15]}, separators=(",", ":"), ensure_ascii=False))
    print(len(tools), "tools,", len(news), "articles")
