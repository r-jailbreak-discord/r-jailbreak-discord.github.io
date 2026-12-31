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
function warningCard() {
  const list = el("ul");
  warning.names.forEach(n => list.append(el("li", n)));
  return card(warning.title, [warning.text, list, el("p", "List checked " + warning.checked + ". No links on purpose.", "dim")], "verdict bad");
}

function advise(data, device, row) {
  const newer = device.versions.filter(r => compare(r.v, row.v) > 0 && !/beta|RC/i.test(r.v));
  const signedWithJb = device.versions.filter(r => r.s && r.j.length && !/beta|RC/i.test(r.v))
    .sort((a, b) => compare(b.v, a.v))[0];
  const out = [];
  if (row.j.length) {
    out.push(card("Stay on " + row.v, [
      "A jailbreak supports your device on this version:", toolList(data, row),
      "Turn off automatic updates: Settings, General, Software Update, Automatic Updates."], "verdict good"));
  } else if (/^iP(hone|ad)/.test(device.id) && exploits.some(e => inRange(e, row.v))) {
    const e = exploits.find(x => inRange(x, row.v));
    out.push(card("Stay on " + row.v + ". Do not update", [
      "No public jailbreak yet, but " + e.name + " works on iOS " + e.from + " to " + e.to + " and is fixed in later versions.",
      e.devices.includes(device.id)
        ? "Your device is on its list. Support also depends on the exact build."
        : "Your device is not on its list yet. It may be added, so staying costs you the least.",
      e.kind + ".",
      link(e.name + " project page", e.link),
      "Turn off automatic updates: Settings, General, Software Update, Automatic Updates."], "verdict good"));
  } else if (signedWithJb && compare(signedWithJb.v, row.v) !== 0) {
    out.push(card((compare(signedWithJb.v, row.v) > 0 ? "You can update to " : "You can restore to ") + signedWithJb.v, [
      "Nothing supports " + row.v + " yet, but Apple is still signing " + signedWithJb.v + ", which has:",
      toolList(data, signedWithJb),
      "Install that exact version, not the newest one. Ask in the server before you start, and back up first."], "verdict warn"));
  } else {
    out.push(card("No public jailbreak for " + row.v, [
      newer.length
        ? "Stay here if you want to jailbreak later. Older versions are more likely to get support than newer ones."
        : "This is the newest version listed for your device. Do not update further when a new one appears, if you want to jailbreak later.",
      "Update if you need the security fixes or an app that requires it. You usually cannot go back."], "verdict bad"));
  }
  // TrollStore uses a CoreTrust bug, not a jailbreak, so AppleDB does not list it here.
  const troll = /^(iPhone|iPad|iPod)/.test(device.id) && ((compare(row.v, "14.0") >= 0 && compare(row.v, "16.6.1") <= 0) || compare(row.v, "17.0") === 0);
  if (troll) out.push(card("TrollStore may work here", [
    "It covers iOS 14.0 to 16.6.1, 16.7 RC and 17.0. It installs apps permanently without a jailbreak.",
    link("TrollStore", "https://github.com/opa334/TrollStore")]));
  const signed = device.versions.filter(r => r.s).map(r => r.v);
  out.push(card("Versions Apple is signing for this device", [
    signed.length ? signed.join(", ") : "None listed.",
    el("p", "Only signed versions can normally be installed.", "dim")]));
  out.splice(1, 0, card("The usual advice", ["Stay on the lowest iOS you can. When a new exploit comes out, don't update, even if there is no jailbreak yet."]));
  if (exploits.some(e => inRange(e, row.v))) out.splice(2, 0, warningCard());
  return out;
}

// How hard the chip is to break into. Higher is better for jailbreaking.
function chip(device) {
  const m = /^([AM])(\d+)/.exec(device.chip);
  if (!m) return {rank: 0, note: "Chip protection not listed."};
  const n = Number(m[2]);
  if (m[1] === "A" && n <= 11) return {rank: 3, note: "Has the checkm8 boot ROM bug, which Apple cannot patch."};
  if ((m[1] === "A" && n >= 19) || (m[1] === "M" && n >= 5)) return {rank: 1, note: "Has Memory Integrity Enforcement, which makes jailbreaks much harder."};
  return {rank: 2, note: "Depends on software bugs, so the iOS version on it matters most."};
}

function facts(device) {
  const jb = device.versions.filter(r => r.j.length).sort((a, b) => compare(b.v, a.v))[0];
  const now = device.versions.filter(r => r.s && r.j.length).sort((a, b) => compare(b.v, a.v))[0];
  const exploit = exploits.find(e => e.devices.includes(device.id));
  return {jb, now, exploit, chip: chip(device), score: (now ? 100 : 0) + (jb ? 10 : 0) + chip(device).rank + (exploit ? 0.5 : 0)};
}

function compareDevices(data) {
  const picks = [$("first"), $("second")];
  picks.forEach(p => data.devices.forEach((d, i) => p.add(new Option(d.name + " (" + d.id + ")", i))));
  function show() {
    const two = picks.map(p => data.devices[p.value]);
    if (!two[0] || !two[1]) return $("comparison").replaceChildren();
    const info = two.map(facts);
    const best = info[0].score === info[1].score ? -1 : info[0].score > info[1].score ? 0 : 1;
    const short = d => d.name.replace(/ Wi-Fi.*$/, "");
    const neither = !info[0].now && !info[1].now;
    const answer = (best < 0
      ? "For jailbreaking there is no real difference between these two."
      : "For jailbreaking, get the " + short(two[best]) + " (" + two[best].chip + ").") +
      (neither ? " Neither can be put on a jailbreakable version today." : "") +
      " If you don't care about jailbreaking, get the one you like best.";
    const copy = el("button", "Copy answer");
    copy.type = "button";
    copy.onclick = () => navigator.clipboard.writeText(answer + " " + location.href).then(() => copy.textContent = "Copied");
    $("comparison").replaceChildren(card("Short answer", [answer, copy], "verdict " + (neither ? "warn" : "good")),
      ...two.map((d, i) => card(short(d), [
        d.chip + ". " + info[i].chip.note,
        info[i].now ? "Jailbreakable version Apple still signs: " + info[i].now.v + "."
          : info[i].jb ? "Newest version with a jailbreak: " + info[i].jb.v + ". Apple no longer signs one, so you would need a unit already on it."
          : "No public jailbreak for any version of this device yet.",
        info[i].exploit && "A unit still on iOS " + info[i].exploit.from + " to " + info[i].exploit.to + " can use the " + info[i].exploit.name + " kernel exploit. That is not a jailbreak, and a shop cannot promise which version is installed."])));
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
  $("warning").replaceChildren(warningCard());
  compareDevices(data);
  const device = $("device"), version = $("version");
  data.devices.forEach((d, i) => device.add(new Option(d.name + " (" + d.id + ")", i)));
  function chosen() { return data.devices[device.value]; }
  function fill() {
    version.length = 1;
    $("result").replaceChildren();
    const d = chosen();
    version.disabled = !d;
    version.options[0].text = d ? "Choose your version" : "Choose a device first";
    if (d) [...d.versions].sort((a, b) => compare(b.v, a.v)).forEach(r => version.add(new Option(r.v, r.v)));
  }
  function show() {
    const d = chosen(), row = d && d.versions.find(r => r.v === version.value);
    $("result").replaceChildren(...(row ? advise(data, d, row) : []));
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
  $(target).replaceChildren(...(items.length ? items.map(draw) : [card("Nothing here yet", [empty])]));
  return items;
}

function tagCard(tag) {
  const copy = el("button", "Copy");
  copy.type = "button";
  copy.onclick = () => navigator.clipboard.writeText(tag.text).then(() => copy.textContent = "Copied");
  return card(tag.name, [el("p", tag.text, "body"), copy]);
}

let tags = [];
$("backup").onclick = () => {
  const file = URL.createObjectURL(new Blob([JSON.stringify(tags, null, 2)], {type: "application/json"}));
  const a = document.createElement("a");
  a.href = file;
  a.download = "tags-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  URL.revokeObjectURL(file);
};

document.querySelectorAll(".search").forEach(box => box.oninput = () => {
  const words = box.value.toLowerCase();
  [...$(box.dataset.list).children].forEach(c => c.hidden = !c.textContent.toLowerCase().includes(words));
});

function route() {
  const name = document.getElementById(location.hash.slice(1)) ? location.hash.slice(1) : "check";
  document.querySelectorAll(".page").forEach(p => p.hidden = p.id !== name);
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  scrollTo(0, 0);
}
addEventListener("hashchange", route);
route();

const failed = target => () => $(target).replaceChildren(card("Couldn't load this", ["Reload the page to try again."]));
checker().catch(failed("result"));
content("news", "news-list", "No news posted.", n => card(n.title, [el("p", n.date + " · " + n.status, "dim"), n.detail, link("Source", n.link)])).catch(failed("news-list"));
content("issues", "issue-list", "No issues posted.", i => card(i.title, [i.answer])).catch(failed("issue-list"));
content("tags", "tag-list", "Tags have not been added yet.", tagCard).then(items => tags = items).catch(failed("tag-list"));
