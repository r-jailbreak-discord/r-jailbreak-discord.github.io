# r/jailbreak Discord toolbox

Jailbreak checker, buying advice, news, fixes and tags.

## Editing (on github.com, no tools needed)

Open a file in `content/`, press the pencil, edit, and commit. The site updates in a minute or two. Every change is kept in the history, so nothing is lost.

- `tags.json`: `[{"name": "tagname", "text": "What the tag says"}]`
- `issues.json`: `[{"title": "Problem", "answer": "Fix"}]`
- `exploits.json`: exploits that change the update advice (versions and device identifiers)
- `warnings.json`: tools to warn people away from (names only, no links)
- `news.json`: date, status, title, detail and a source link

This repository is public. Do not put member data, tokens or moderator-only notes in it.

## Tags from GIR

See the top of `scripts/import_tags.py`. Images attached to tags are not copied.

## Device data

`data.json` comes from [AppleDB](https://appledb.dev) (MIT) and refreshes every six hours.
