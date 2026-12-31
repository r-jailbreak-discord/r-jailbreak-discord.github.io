"use strict";
const $ = id => document.getElementById(id);

// Text from the data and content files is only ever set as text, never as HTML.
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function link(text, url) {
  const a = el("a", text);
  if (/^https:\/\//.test(url)) a.href = url;
  a.rel = "noopener";
  return a;
}
function card(title, lines, cls) {
  const box = el("div", undefined, "card " + (cls || ""));
  box.append(el("h2", title));
  lines.filter(Boolean).forEach(line => box.append(typeof line === "string" ? el("p", line) : line));
  return box;
}
function fold(title, lines, cls) {
  const box = el("details", undefined, cls);
  box.append(el("summary", title));
  lines.filter(Boolean).forEach(line => box.append(typeof line === "string" ? el("p", line) : line));
  return box;
}

function compare(a, b) {
  const parts = v => v.split(" ")[0].split(".").map(Number);
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

function toolList(data, row) {
  const list = el("ul");
  row.j.forEach(i => {
    const jb = data.jailbreaks[i], item = el("li");
    item.append(jb.url ? link(jb.name, jb.url) : jb.name);
    if (jb.type && jb.type !== "None") item.append(" (" + jb.type.toLowerCase() + ")");
    list.append(item);
  });
  return list;
}

let exploits = [];
const inRange = (e, v) => compare(v, e.from) >= 0 && compare(v, e.to) <= 0 && !/^27\.3/.test(v);

let warning;
function warningBox() {
  return fold(warning.title, [warning.text, el("p", warning.names.join(", ") + "."), el("p", "Checked " + warning.checked + ". No links on purpose.", "note")], "alone");
}

function advise(data, device, row) {
  const stable = r => !/beta|RC/i.test(r.v);
  const target = device.versions.filter(r => r.s && r.j.length && stable(r)).sort((a, b) => compare(b.v, a.v))[0];
  const exploit = /^iP(hone|ad)/.test(device.id) && exploits.find(e => inRange(e, row.v));
  const noAuto = "Turn off automatic updates in Settings, General, Software Update.";
  const out = [];
  if (row.j.length) {
    out.push(card("Stay on " + row.v, ["You can jailbreak this now with:", toolList(data, row), noAuto], "verdict good"));
  } else if (exploit) {
    out.push(card("Don't update", [
      "There's no jailbreak for " + row.v + " yet. " + exploit.name + " is a kernel exploit for iOS " + exploit.from + " to " + exploit.to + ", and later versions fix it.",
      exploit.devices.includes(device.id) ? "Your device is on its list, though not every build works." : "Your device isn't on its list yet.",
      noAuto, link(exploit.name + " on GitHub", exploit.link)], "verdict good"));
  } else if (target && compare(target.v, row.v) !== 0) {
    out.push(card((compare(target.v, row.v) > 0 ? "Update to " : "You can restore to ") + target.v, [
      "Nothing works on " + row.v + " yet. Apple still signs " + target.v + ", which has:",
      toolList(data, target),
      "Install that version, not the newest one. Back up first and ask in the server."], "verdict warn"));
  } else {
    out.push(card("No jailbreak yet", [
      "Nothing public works on " + row.v + ". Stay on the lowest iOS you can if you want one later.",
      "Update only if you need a security fix or an app requires it. You usually can't go back."], "verdict bad"));
  }
  // TrollStore uses a CoreTrust bug, not a jailbreak, so AppleDB does not list it here.
  const troll = /^(iPhone|iPad|iPod)/.test(device.id) && ((compare(row.v, "14.0") >= 0 && compare(row.v, "16.6.1") <= 0) || compare(row.v, "17.0") === 0);
  const signed = device.versions.filter(r => r.s).map(r => r.v);
  const more = el("div", undefined, "group");
  if (troll) more.append(fold("TrollStore works here", ["It installs apps permanently without a jailbreak. It covers iOS 14.0 to 16.6.1, 16.7 RC and 17.0.", link("TrollStore on GitHub", "https://github.com/opa334/TrollStore")]));
  more.append(fold("What Apple is signing", [signed.length ? signed.join(", ") : "Nothing listed.", el("p", "You can normally only install signed versions.", "note")]));
  out.push(more);
  if (exploits.some(e => inRange(e, row.v))) out.push(warningBox());
  return out;
}

// How hard the chip is to break into. Higher is better for jailbreaking.
function chip(device) {
  const m = /^([AM])(\d+)/.exec(device.chip);
  if (!m) return {rank: 0, note: "No chip information."};
  const n = Number(m[2]);
  if (m[1] === "A" && n <= 11) return {rank: 3, note: "Has checkm8, a boot ROM bug Apple can't patch."};
  if ((m[1] === "A" && n >= 19) || (m[1] === "M" && n >= 5)) return {rank: 1, note: "Has Memory Integrity Enforcement, which makes jailbreaks much harder."};
  return {rank: 2, note: "Needs software bugs, so the iOS version matters most."};
}

function facts(device) {
  const jb = device.versions.filter(r => r.j.length).sort((a, b) => compare(b.v, a.v))[0];
  const now = device.versions.filter(r => r.s && r.j.length).sort((a, b) => compare(b.v, a.v))[0];
  const exploit = exploits.find(e => e.devices.includes(device.id));
  return {jb, now, exploit, chip: chip(device), score: (now ? 100 : 0) + (jb ? 10 : 0) + chip(device).rank + (exploit ? 0.5 : 0)};
}

// The server's "latest jailbreakable iOS" chart, built from the data so it never goes stale.
function jailbreakChart(devices) {
  const rows = {"iPhone and iPod": new Map(), "iPad": new Map()};
  let highest = "0";
  devices.forEach(d => {
    const kind = d.id.startsWith("iPad") ? "iPad" : /^iP(hone|od)/.test(d.id) ? "iPhone and iPod" : null;
    const best = d.versions.filter(r => r.j.length && !/beta|RC/i.test(r.v)).sort((a, b) => compare(b.v, a.v))[0];
    if (!kind || !best || compare(best.v, "12.0") < 0) return;
    if (compare(best.v, highest) > 0) highest = best.v;
    // One name per model: drop the radio and size variants.
    const name = d.name.replace(/ Wi-Fi.*| \((GSM|CDMA|Global|US|China mainland)\)/g, "").replace(/^iPhone /, "");
    const row = rows[kind].get(best.v) || {names: new Set(), chips: new Set()};
    row.names.add(name);
    row.chips.add(d.chip.replace(" Pro", ""));
    rows[kind].set(best.v, row);
  });
  const box = el("div");
  box.append(el("h2", "Newest iOS you can jailbreak", "ask"),
    el("p", "Nothing public jailbreaks a version above " + highest + ". A newer device missing here can't be jailbroken yet. Devices older than these all can, on their newest version.", "hint"));
  const group = el("div", undefined, "group");
  Object.entries(rows).forEach(([kind, map]) => {
    const parts = [...map].sort((a, b) => compare(b[0], a[0])).map(([version, row]) => {
      const line = el("div", undefined, "model");
      line.append(el("strong", version), el("span", [...row.names].join(", ")), el("small", [...row.chips].join(", ")));
      return line;
    });
    group.append(fold(kind, parts));
  });
  box.append(group);
  return box;
}

// Device lists grouped by kind, newest first.
function addDevices(select, devices) {
  [["iPhone", "iPhone"], ["iPad", "iPad"], ["iPod", "iPod touch"], ["AppleTV", "Apple TV"]].forEach(([prefix, label]) => {
    const group = document.createElement("optgroup");
    group.label = label;
    devices.forEach((d, i) => d.id.startsWith(prefix) && group.append(new Option(d.name, i)));
    select.append(group);
  });
}

function compareDevices(data) {
  const picks = [$("first"), $("second")];
  picks.forEach(p => addDevices(p, data.devices));
  function show() {
    const two = picks.map(p => data.devices[p.value]);
    if (!two[0] || !two[1]) return $("comparison").replaceChildren();
    const info = two.map(facts);
    const best = info[0].score === info[1].score ? -1 : info[0].score > info[1].score ? 0 : 1;
    const short = d => d.name.replace(/ Wi-Fi.*$/, "");
    const title = best < 0 ? "No real difference" : "Get the " + short(two[best]);
    const why = best < 0 ? "Neither is better for jailbreaking." : "It's the better one for jailbreaking.";
    const neither = !info[0].now && !info[1].now;
    const rest = (neither ? " Neither can be put on a jailbreakable version today." : "") + " If you don't plan to jailbreak, pick the one you like.";
    const copy = el("button", "Copy answer");
    copy.type = "button";
    copy.onclick = () => navigator.clipboard.writeText(title + ". " + why + rest + " " + location.href).then(() => copy.textContent = "Copied");
    const details = el("div", undefined, "group");
    two.forEach((d, i) => {
      const box = fold(short(d).includes(d.chip) ? short(d) : short(d) + ", " + d.chip, [
        info[i].chip.note,
        info[i].now ? "Apple still signs " + info[i].now.v + ", which can be jailbroken."
          : info[i].jb ? "Jailbreaks stop at " + info[i].jb.v + ", which Apple no longer signs."
          : "No public jailbreak for any version yet.",
        info[i].exploit && "On iOS " + info[i].exploit.from + " to " + info[i].exploit.to + " it can run the " + info[i].exploit.name + " kernel exploit, which isn't a jailbreak. Shops can't promise a version."]);
      box.open = true;
      details.append(box);
    });
    $("comparison").replaceChildren(card(title, [why + rest, copy], "verdict " + (neither ? "warn" : "good")), details);
    history.replaceState(null, "", "?a=" + encodeURIComponent(two[0].id) + "&b=" + encodeURIComponent(two[1].id) + "#compare");
  }
  picks.forEach(p => p.onchange = show);
  const query = new URLSearchParams(location.search);
  ["a", "b"].forEach((k, i) => {
    const index = data.devices.findIndex(d => d.id === query.get(k));
    if (index >= 0) picks[i].value = index;
  });
  show();
}

async function checker() {
  const data = await (await fetch("data.json")).json();
  exploits = await (await fetch("content/exploits.json", {cache: "no-cache"})).json();
  warning = await (await fetch("content/warnings.json", {cache: "no-cache"})).json();
  $("warning").replaceChildren(warningBox());
  compareDevices(data);
  const device = $("device"), version = $("version");
  addDevices(device, data.devices);
  $("chart").replaceChildren(jailbreakChart(data.devices));
  function chosen() { return data.devices[device.value]; }
  function fill() {
    version.value = "";
    $("result").replaceChildren();
    selected = null;
    tweakAnswer();
    const d = chosen();
    version.disabled = !d;
    version.querySelectorAll("optgroup").forEach(g => g.remove());
    if (!d) return;
    let group;
    [...d.versions].sort((a, b) => compare(b.v, a.v)).forEach(r => {
      const major = "iOS " + r.v.split(".")[0].split(" ")[0];
      if (!group || group.label !== major) { group = document.createElement("optgroup"); group.label = major; version.append(group); }
      group.append(new Option(r.v, r.v));
    });
  }
  function show() {
    const d = chosen(), row = d && d.versions.find(r => r.v === version.value);
    $("result").replaceChildren(...(row ? advise(data, d, row) : []));
    selected = row ? {device: d, row} : null;
    tweakAnswer();
    if (row) history.replaceState(null, "", "?device=" + encodeURIComponent(d.id) + "&version=" + encodeURIComponent(row.v) + "#check");
  }
  device.onchange = fill;
  version.onchange = show;
  const query = new URLSearchParams(location.search);
  const index = data.devices.findIndex(d => d.id === query.get("device"));
  if (index >= 0) { device.value = index; fill(); version.value = query.get("version"); show(); }
}

async function content(name, target, empty, draw) {
  const items = await (await fetch("content/" + name + ".json", {cache: "no-cache"})).json();
  $(target).replaceChildren(...(items.length ? items.map(draw) : [el("p", empty, "card")]));
  return items;
}

// "Can I get this tweak on my device?" answered from what the repos say each tweak needs.
let selected = null, catalog;
function tweakFit(tweak, row) {
  const notes = [];
  const want = compare(row.v, "15.0") >= 0 ? ["rootless", "roothide", "rootful"] : ["rootful", "rootless"];
  const fits = k => (!k.min || compare(row.v, k.min) >= 0) && (!k.below || compare(row.v, k.below) < 0) && (!k.max || compare(row.v, k.max) <= 0);
  const kind = want.find(name => tweak.kinds[name] && fits(tweak.kinds[name]));
  if (!kind) return card("No", [tweak.name + " doesn't list support for iOS " + row.v + "."], "verdict bad");
  const k = tweak.kinds[kind];
  notes.push("Get " + tweak.name + " " + k.v + " from " + tweak.repo + ".");
  if (compare(row.v, "15.0") >= 0 && kind === "rootful") notes.push("It's only built for rootful jailbreaks, so it won't install on a rootless one.");
  else notes.push("Use the " + kind + " version.");
  if (!k.min && !k.below && !k.max) notes.push("The developer lists no iOS range, so check its page first.");
  const sure = k.min && !(compare(row.v, "15.0") >= 0 && kind === "rootful");
  return card(sure ? "Yes" : "Maybe", notes, "verdict " + (sure ? "good" : "warn"));
}

async function tweakAnswer() {
  $("tweak").hidden = !selected;
  const words = $("tweak-name").value.trim().toLowerCase();
  if (!selected || words.length < 3) return $("tweak-answer").replaceChildren();
  catalog = catalog || fetch("tweaks.json").then(r => r.ok ? r.json() : Promise.reject());
  let list;
  try { list = await catalog; } catch { catalog = null; return $("tweak-answer").replaceChildren(el("p", "Couldn't load the tweak list. Try again.", "card")); }
  if (!selected || words !== $("tweak-name").value.trim().toLowerCase()) return;
  const hits = list.filter(t => t.name.toLowerCase().includes(words))
    .sort((a, b) => (b.name.toLowerCase() === words) - (a.name.toLowerCase() === words));
  const {device, row} = selected;
  let answer;
  if (!hits.length) answer = [card("Not found", ["Nothing by that name on Havoc, Chariz, BigBoss or SparkDev."])];
  else if (!row.j.length) answer = [card("No", [
    hits[0].name + " needs a jailbreak, and there isn't one for " + device.name + " on iOS " + row.v + ".",
    exploits.some(e => inRange(e, row.v)) ? "Don't use unofficial Terminus apps that claim to do the same." : "Stay on your iOS version if you want it later."], "verdict bad")];
  else answer = [tweakFit(hits[0], row)];
  const copy = el("button", "Copy answer");
  copy.type = "button";
  copy.onclick = () => navigator.clipboard.writeText([...answer[0].querySelectorAll("h2, p")].map(n => n.textContent).join(" ") + " " + location.href).then(() => copy.textContent = "Copied");
  if (hits.length) answer[0].append(copy);
  $("tweak-answer").replaceChildren(...answer);
}
$("tweak-name").oninput = tweakAnswer;

document.querySelectorAll(".search[data-list]").forEach(box => box.oninput = () => {
  const words = box.value.toLowerCase();
  $(box.dataset.list).querySelectorAll("details").forEach(c => c.hidden = !c.textContent.toLowerCase().includes(words));
});

function route() {
  const name = document.getElementById(location.hash.slice(1)) ? location.hash.slice(1) : "check";
  document.querySelectorAll(".page").forEach(p => p.hidden = p.id !== name);
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  scrollTo(0, 0);
}
addEventListener("hashchange", route);
route();

const failed = target => () => $(target).replaceChildren(el($(target).tagName === "UL" ? "li" : "p", "Couldn't load this. Reload to try again."));
checker().catch(failed("result"));
content("news", "news-list", "No news yet.", n => card(n.title, [el("p", n.status + ", " + n.date, "note"), n.detail, link("Source", n.link)])).catch(failed("news-list"));
const shortDay = text => new Date(text.length === 10 ? text + "T12:00:00" : text).toLocaleDateString(undefined, {month: "short", day: "numeric", year: "numeric"});

function photos(name, list) {
  const strip = el("div", undefined, "photos");
  list.forEach((src, i) => {
    const img = el("img");
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.alt = name + " screenshot " + (i + 1);
    img.onerror = () => img.remove();
    img.src = src;
    strip.append(img);
  });
  return strip;
}

// Each tweak is its own cell: name, price and date up front, the rest when opened.
function releaseCell(t, info) {
  const d = info[t.url] || {};
  const box = el("details", undefined, "cell");
  const head = el("summary"), words = el("span", undefined, "words");
  const updated = d.updated || (t.date && t.date.slice(0, 10));
  words.append(el("strong", t.name));
  words.append(el("small", [d.released ? "Released " + shortDay(d.released) : updated && "Updated " + shortDay(updated), d.repo || t.repo].filter(Boolean).join(", ") || t.about));
  head.append(words);
  if (d.price) head.append(el("span", d.price, "price"));
  box.append(head, el("p", d.about || t.about));
  if (d.photos) box.append(photos(t.name, d.photos));
  const facts = el("dl");
  [["Price", d.price], ["Released", d.released && shortDay(d.released)], ["Updated", updated && shortDay(updated)],
   ["Version", t.version], ["Works on", d.ios]].forEach(([name, value]) => value && facts.append(el("dt", name), el("dd", value)));
  if (facts.children.length) box.append(facts);
  if (t.url) {
    const go = link((d.price && d.price !== "Free" ? "Buy on " : "View on ") + (d.repo || t.repo || "the store"), t.url);
    go.className = "go";
    box.append(go);
  }
  return box;
}

const json = name => fetch(name, {cache: "no-cache"}).then(r => r.ok ? r.json() : Promise.reject());
Promise.all([json("content/releases.json"), json("latest.json"), json("details.json").catch(() => ({}))]).then(async ([picks, auto, info]) => {
  const picked = new Set(picks.map(t => t.name.toLowerCase()));
  // One list, newest release first. Anything we can't link to is left out.
  const day = t => (info[t.url] || {}).released || "";
  const all = picks.concat(auto.filter(t => !picked.has(t.name.toLowerCase())).slice(0, 30))
    .filter(t => /^https:\/\//.test(t.url || "")).sort((a, b) => day(b).localeCompare(day(a)));
  const older = await json("roundups.json").catch(() => []);
  const have = new Set(all.map(t => t.name.toLowerCase()));
  const cells = all.map(t => [day(t), releaseCell(t, info)])
    .concat(older.filter(t => !have.has(t.name.toLowerCase())).map(t => [t.date, olderCell(t)]));
  $("releases").replaceChildren(...cells.sort((a, b) => b[0].localeCompare(a[0])).map(c => c[1]));
}).catch(() => $("releases").replaceChildren(el("p", "Couldn't load this. Reload to try again.", "card")));

json("feeds.json").then(({tools, news}) => {
  $("tools").replaceChildren(...tools.map(t => {
    const box = el("details", undefined, "cell"), head = el("summary"), words = el("span", undefined, "words");
    words.append(el("strong", t.name + " " + t.version.replace(/^v/, "").replace(new RegExp("^" + t.name + " ", "i"), "")), el("small", "Released " + shortDay(t.date)));
    head.append(words, el("span", "Free", "price"));
    const go = link("Release notes on GitHub", t.url);
    go.className = "go";
    box.append(head, go);
    return box;
  }));
  $("web").replaceChildren(...news.map(n => {
    const row = el("a", undefined, "story");
    row.href = /^https:\/\//.test(n.link) ? n.link : "#news";
    row.rel = "noopener";
    row.append(el("strong", n.title), el("small", n.source + ", " + shortDay(n.date)));
    return row;
  }));
}).catch(failed("tools"));

// Older releases: the same cell, with screenshots instead of preview links.
function olderCell(t) {
  const site = new URL(t.url).hostname.replace(/^(www|repo|cydia)\./, "");
  const box = el("details", undefined, "cell"), head = el("summary"), words = el("span", undefined, "words");
  const when = t.date.length === 7 ? new Date(t.date + "-15T12:00:00").toLocaleDateString(undefined, {month: "long", year: "numeric"}) : shortDay(t.date);
  words.append(el("strong", t.name), el("small", "Listed " + when + ", " + site));
  head.append(words);
  if (t.price) head.append(el("span", t.price, "price"));
  box.append(head);
  if (t.about) box.append(el("p", t.about));
  if (t.photos) box.append(photos(t.name, t.photos));
  const go = link((t.price && t.price !== "Free" ? "Buy on " : "View on ") + site, t.url);
  go.className = "go";
  box.append(go);
  return box;
}
