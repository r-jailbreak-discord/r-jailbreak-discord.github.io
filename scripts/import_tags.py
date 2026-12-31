#!/usr/bin/env python3
"""Turn a GIR export into content/tags.json.

Whoever hosts GIR runs:
  mongoexport --db=botty --collection=guilds --fields=tags --jsonArray --out=guilds.json
Then:
  python3 scripts/import_tags.py guilds.json

Only the name, text and buttons are kept. Who added a tag and how often it is used stay private.
"""
import json, pathlib, sys

def main(path):
    raw = pathlib.Path(path).read_text().strip()
    docs = json.loads(raw) if raw.startswith("[") else [json.loads(line) for line in raw.splitlines()]
    tags = {}
    for doc in docs:
        for tag in doc.get("tags") or []:
            links = [{"label": str(b[0]), "url": str(b[1])} for b in tag.get("button_links") or []
                     if len(b) == 2 and b[0] and str(b[1]).startswith("https://")]
            tags[tag["name"]] = {"name": tag["name"], "text": tag["content"], **({"links": links} if links else {})}
    if not tags:
        sys.exit("No tags found. tags.json is unchanged.")
    out = pathlib.Path(__file__).resolve().parent.parent / "content" / "tags.json"
    out.write_text(json.dumps([tags[n] for n in sorted(tags, key=str.lower)], indent=1, ensure_ascii=False) + "\n")
    print(len(tags), "tags written to", out)

main(sys.argv[1])
