# r/jailbreak Discord toolbox

Jailbreak checker, buying advice, news and the latest tweaks.

## Editing (on github.com, no tools needed)

Open a file in `content/`, press the pencil, edit, and commit. The site updates in a minute or two. Every change is kept in the history, so nothing is lost.

- `exploits.json`: exploits that change the update advice (versions and device identifiers)
- `warnings.json`: tools to warn people away from (names only, no links)
- `releases.json`: the Recently released picks on the Latest page, newest first: `{"name": "", "about": "", "url": "https://..."}`
- `news.json`: date, status, title, detail and a source link

This repository is public. Do not put member data, tokens or moderator-only notes in it.

## Tweaks

`scripts/tweaks.py` reads Havoc, Chariz, BigBoss and SparkDev for what each tweak needs, and the [iOS Repo Updates](https://www.ios-repo-updates.com) feed for release dates.

Prices, dates and descriptions come from Havoc and Chariz. Tool versions come from GitHub releases and headlines from a news search limited to well-known outlets.

## Device data

`data.json` comes from [AppleDB](https://appledb.dev) (MIT) and refreshes every six hours.

Older releases are listed in content/roundups.json. After editing it run `PYTHONPATH=scripts python3 scripts/roundups.py`.
