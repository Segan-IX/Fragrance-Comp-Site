const main = document.getElementById("main");
let facets = null;
const cache = {};
const once = async (path) => (cache[path] = cache[path] || (await api(path)));

// ---------- small helpers ----------
const esc = (text) => String(text ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const enc = encodeURIComponent;
const CONCENTRATIONS = {
  "eau-de-parfum": "Eau de Parfum", "eau-de-toilette": "Eau de Toilette",
  "eau-de-cologne": "Eau de Cologne", parfum: "Parfum", extrait: "Extrait", elixir: "Elixir",
};
const conc = (c) => CONCENTRATIONS[c] || c || "Strength not recorded";
const GENDERS = { women: "Women", men: "Men", unisex: "Unisex" };
const gender = (g) => GENDERS[g] || "Unknown";
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const accordList = (accords) => `<ul class="chiplist accords">${accords.map((a) =>
  `<li><a href="#/browse?accord=${enc(a)}">${esc(capital(a))}</a></li>`).join("")}</ul>`;
const link = (p) => `#/perfume/${enc(p.scento_id)}`;
const noteLink = (n) => `<a href="#/note/${enc(n)}">${esc(n)}</a>`;

async function api(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(response.status);
  return response.json();
}

function say(message) {
  const box = document.getElementById("status");
  box.textContent = message;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => (box.textContent = ""), 3000);
}

// ---------- photographs ----------
// The MVP has none. Give a perfume, brand or note an `image_url` and it appears;
// without one the layout closes up, so there are no empty boxes.
const photo = (item) => item && item.image_url
  ? `<img class="photo" src="${esc(item.image_url)}" alt="${esc(item.name)}" loading="lazy">` : "";

// ---------- the comparison tray ----------
async function showTray() {
  const tray = document.getElementById("tray");
  const ids = picks();
  const onCompare = location.hash.startsWith("#/compare");
  const found = await Promise.all(ids.map((id) => once(`/perfume/${enc(id)}`).catch(() => null)));
  tray.hidden = !ids.length || onCompare;
  document.body.classList.toggle("has-tray", !tray.hidden);
  const shown = found.filter(Boolean);
  tray.dataset.n = shown.length;
  tray.style.setProperty("--n", shown.length || 1);
  tray.innerHTML = `<ul>${shown.map((p) => `<li>${photo(p)}<span><strong title="${esc(p.name)}">${esc(p.name)}</strong><small>${esc(p.brand)}</small></span>
      <button type="button" data-drop="${esc(p.scento_id)}" aria-label="Remove ${esc(p.name)}" title="Remove">×</button></li>`).join("")}</ul>
    <a class="btn solid" href="#/compare">${ids.length > 1 ? `Compare ${ids.length} perfumes` : "See details"}</a>`;
  // the page and the Ask EDC button keep clear of the tray, however tall it gets
  if (!tray.dataset.watched && window.ResizeObserver) {
    tray.dataset.watched = "1";
    new ResizeObserver(() => document.body.style.setProperty("--tray-h", `${tray.offsetHeight}px`)).observe(tray);
  }
}
// ---------- the comparison list (kept in this browser) ----------
function picks() {
  try { return JSON.parse(localStorage.getItem("picks")) || []; } catch { return []; }
}
function savePicks(list) {
  try { localStorage.setItem("picks", JSON.stringify(list)); } catch { say("Your browser blocked saving the list."); }
}
function toggle(id) {
  const list = picks();
  if (list.includes(id)) savePicks(list.filter((x) => x !== id));
  else if (list.length === 4) say("You can compare up to four. Remove one first.");
  else savePicks([...list, id]);
}
const label = (on) => (on ? "Added to compare" : "Add to compare");
const compareButton = (id) => {
  const on = picks().includes(id);
  return `<button class="btn" data-pick="${esc(id)}" aria-pressed="${on}">${label(on)}</button>`;
};
document.addEventListener("click", (event) => {
  const pick = event.target.closest("[data-pick]");
  const drop = event.target.closest("[data-drop]");
  if (!pick && !drop) return;
  toggle(pick ? pick.dataset.pick : drop.dataset.drop);
  document.querySelectorAll("[data-pick]").forEach((b) => {
    const on = picks().includes(b.dataset.pick);
    b.setAttribute("aria-pressed", on);
    b.textContent = label(on);
  });
  if (pick && !calm()) pick.animate([{ scale: 0.94 }, { scale: 1.04 }, { scale: 1 }], { duration: 320, easing: "ease-out" });
  showTray();
});

const cardText = (p) => `<a href="${link(p)}"><small>${esc(p.brand)}</small>
  <span class="name">${esc(p.name)}</span>
  ${p.concentration ? `<small>${esc(conc(p.concentration))}</small>` : ""}${p.family ? `<small>${esc(p.family)}</small>` : ""}</a>`;
const grid = (perfumes, extra = () => "") => `<ul class="grid">${perfumes.map((p) => `<li class="card">
  ${photo(p)}${cardText(p)}${extra(p)}${compareButton(p.scento_id)}</li>`).join("")}</ul>`;

// ---------- search box ----------
function finder(box, { label, onPick }) {
  box.innerHTML = `<input type="search" aria-label="${label}" placeholder="${label}" autocomplete="off">
    <ul class="results"></ul>`;
  const input = box.querySelector("input");
  const list = box.querySelector("ul");
  let timer, latest = 0;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const mine = ++latest;
    const q = input.value.trim();
    if (q.length < 2) { list.innerHTML = ""; return; }
    timer = setTimeout(async () => {
      try {
        const data = await api(`/search?q=${enc(q)}&limit=8`);
        if (mine !== latest) return; // a newer search has started
        list.innerHTML = data.results.map((p) => {
          const inner = `${esc(p.name)}<small>${esc([p.brand, p.concentration && conc(p.concentration)].filter(Boolean).join(", "))}</small>`;
          return onPick
            ? `<li><button type="button" data-id="${esc(p.scento_id)}">${inner}</button></li>`
            : `<li><a href="${link(p)}">${inner}</a></li>`;
        }).join("") || `<li><span>No match. Try a brand or a note, such as Vetiver.</span></li>`;
      } catch { say("Search is unavailable. Check that the server is running."); }
    }, 200);
  });
  list.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-id]");
    if (button) onPick(button.dataset.id);
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") list.innerHTML = "";
    if (e.key === "Enter" && !onPick && input.value.trim().length >= 2) {
      latest++; clearTimeout(timer); list.innerHTML = "";
      location.hash = `#/search?q=${enc(input.value.trim())}`;
    }
  });
}

function pyramid(notes) {
  return `<dl class="pyramid">${["top", "middle", "base"].map((level) => `
    <div class="${level}"><dt>${level[0].toUpperCase() + level.slice(1)} notes</dt>
    <dd>${notes[level].map(noteLink).join(" ")}</dd></div>`).join("")}</dl>`;
}

// ---------- shared page parts ----------
const plural = (n, word = "perfume") => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
const pageHead = (title, intro = "", crumbs = []) => `<div class="page-head">
  <p class="crumbs">${[["#/", "Home"], ...crumbs].map(([href, text]) => `<a href="${href}">${esc(text)}</a>`).join("<span>/</span>")}</p>
  <h1>${esc(title)}</h1>${intro ? `<p class="lede">${intro}</p>` : ""}</div>`;
const filterBox = (text) => `<input class="quick" type="search" aria-label="${text}" placeholder="${text}">`;
const initial = (name) => (/[a-z]/i.test(name[0]) ? name[0].toUpperCase() : "#");
const letterBar = (names) => `<div class="letters" role="group" aria-label="Show one letter">${["", ...[...new Set(names.map(initial))].sort()].map((l) =>
  `<button type="button" data-letter="${l}" aria-pressed="${!l}">${l || "All"}</button>`).join("")}</div>`;
// hides items (and then empty groups) that don't match the chosen letter and what was typed
function quickFilter() {
  const box = main.querySelector(".quick");
  if (!box) return;
  const letters = [...main.querySelectorAll("[data-letter]")];
  let letter = "";
  const apply = () => {
    const text = box.value.trim().toLowerCase();
    main.querySelectorAll("[data-name]").forEach((el) => (el.hidden =
      !el.dataset.name.includes(text) || (!!letter && initial(el.dataset.name) !== letter)));
    main.querySelectorAll("[data-group]").forEach((g) => (g.hidden = !g.querySelector("[data-name]:not([hidden])")));
    const none = main.querySelector(".none");
    if (none) none.hidden = !!main.querySelector("[data-name]:not([hidden])");
  };
  box.addEventListener("input", apply);
  // filtering happens where you are: nothing scrolls
  letters.forEach((b) => b.addEventListener("click", () => {
    letter = b.dataset.letter === letter ? "" : b.dataset.letter;
    letters.forEach((x) => x.setAttribute("aria-pressed", x.dataset.letter === letter));
    apply();
  }));
}

// ---------- pages ----------
const PAIR = ["creed-aventus", "armaf-club-de-nuit-intense-man"];
// more pairs the opening panel turns through
const MORE_PAIRS = [
  ["fra-51411", "fra-85193"],
  ["lancome-la-vie-est-belle-parfum", "ysl-mon-paris"],
  ["tom-ford-neroli-portofino", "fra-82830"],
  ["fra-1825", "fra-85199"],
  ["fra-77132", "fra-75805"],
];
const FEATURED_NOTES = ["Bergamot", "Vetiver", "Vanilla", "Oud", "Rose"];
const ICONS = {
  search: '<circle cx="20" cy="20" r="13"/><path d="M30 30l12 12"/>',
  compare: '<rect x="8" y="16" width="26" height="26" rx="5"/><path d="M16 16v-4a5 5 0 015-5h16a5 5 0 015 5v16a5 5 0 01-5 5h-3"/>',
  leaf: '<path d="M10 40C8 18 22 8 42 8c0 22-12 34-30 30M10 42c6-12 14-19 22-24"/>',
  plus: '<path d="M24 10v28M10 24h28"/>',
  check: '<path d="M11 25l9 9 17-19"/>',
  arrow: '<path d="M8 24h30M27 12l12 12-12 12"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 48 48" aria-hidden="true">${ICONS[name]}</svg>`;
const lines = (a, b) => `<span class="line"><b>${a}</b></span> <span class="line soft"><b>${b}</b></span>`;
const action = (href, text, kind = "solid") => `<a class="btn ${kind}" href="${href}">${text} ${icon("arrow")}</a>`;
const noteList = (p) => [...new Set([...p.notes.top, ...p.notes.middle, ...p.notes.base])];

// one row of a list that ticks in
const row = (i, mark, title, small, pill, tone = "") => `<li class="seq" style="--i:${i}"><i class="dot">${icon(mark)}</i>
  <span><strong>${esc(title)}</strong><small>${esc(small)}</small></span><em class="tag ${tone}">${esc(pill)}</em></li>`;

// the two perfumes as circles that close in on each other
function overlap(data) {
  const [a, b] = data.perfumes;
  const compareAt = `#/compare?p=${[a, b].map((p) => enc(p.scento_id)).join(",")}`;
  return `<a class="cell art" data-in="up" href="${compareAt}">
    <span class="orb left"></span><span class="orb right"></span>
    <span class="who top"><small>${esc(a.brand)}</small>${esc(a.name)}</span>
    <span class="meet">${data.notes.shared_by_all.length}<small>shared notes</small></span>
    <span class="who bottom"><small>${esc(b.brand)}</small>${esc(b.name)}</span></a>`;
}

function hero(data, example) {
  const [a, b] = example.perfumes, shared = example.notes.shared_by_all, score = example.similarity[0].score;
  return `<div class="bento">
    <section class="cell soft-card intro" data-in="left">
      <div class="squares">${["search", "compare", "leaf"].map((n, i) => `<i class="seq" style="--i:${i}">${icon(n)}</i>`).join("")}</div>
      <h3>Side by side</h3><p>Compare up to four perfumes, note by note.</p></section>
    <section class="cell soft-card weight" data-in="left"><strong data-count="35" data-suffix="%">35%</strong><p>of every closeness score comes from shared notes.</p></section>
    ${overlap(example)}
    <section class="cell white-card feed" data-in="up"><ul class="rows">
      ${shared.slice(0, 4).map((n, i) => row(i, "check", n, "In both perfumes", "Shared", i === 1 ? "dark" : i === 2 ? "good" : "")).join("")}</ul></section>
    <section class="cell green-card" data-in="right"><strong data-count="${score}">${score}</strong><p>out of 100: how close ${esc(a.name)} and ${esc(b.name)} are.</p></section>
    <section class="cell orbit" data-in="up">
      <h3><b>Start from</b><br><b>a note</b> <span>you love</span></h3>
      <span class="arc one"></span><span class="arc two"></span>
      ${FEATURED_NOTES.map((n, i) => `<a class="bead seq b${i}" style="--i:${i + 2}" href="#/note/${enc(n)}">${n}</a>`).join("")}</section>
  </div>`;
}

// how the score is made, using the example pair's real figures
function scoring(data) {
  const [a, b] = data.perfumes, parts = data.similarity[0].parts;
  const both = (x, y) => x.filter((v) => y.includes(v));
  const value = (p, field, say = (v) => v) => (p[field] ? say(p[field]) : "Not recorded");
  const shared = (list, what) => list.slice(0, 6).map((n) => [capital(n), what]);
  const percent = (part) => (part == null ? "Not scored" : `${Math.round(part * 100)}% match`);
  const tabsList = [
    ["Notes", "leaf", "Start with", "the ingredients", "Shared notes count in full, and close relatives count for half.", percent(parts.notes), shared(both(noteList(a), noteList(b)), "Shared note")],
    ["Accords", "compare", "Then the", "overall impression", "Accords are the broad feel, such as woody or fresh.", percent(parts.accords), shared(both(a.accords, b.accords), "Shared accord")],
    ["Family", "search", "Check the", "fragrance family", "Two perfumes either sit in the same family or they don't.", percent(parts.family), [a, b].map((p) => [p.name, value(p, "family")])],
    ["Strength and year", "plus", "Finish with", "strength and year", "Concentration counts for 10% and release year for 5%.", "15% of the score",
      [...[a, b].map((p) => [p.name, value(p, "concentration", conc)]), ...[a, b].map((p) => [p.name, value(p, "release_year")])]],
  ];
  const address = `#/compare?p=${[a, b].map((p) => enc(p.scento_id)).join(",")}`;
  return `<section class="chapter scoring">
    <header class="left" data-in="up"><div><h2>${lines("From first sniff", "to a clear answer")}</h2>
      <p>Here is how ${esc(a.name)} and ${esc(b.name)} are scored. Missing details are left out and the rest reweighted.</p></div>
      ${action(address, "Open comparison")}</header>
    <div class="tabs" role="tablist" data-in="up">${tabsList.map(([name], i) =>
      `<button type="button" role="tab" aria-selected="${!i}">${name}<i></i></button>`).join("")}</div>
    <div class="panes" data-in="up">${tabsList.map(([name, mark, one, two, text, verdict, rows], i) => `<div class="pane" role="tabpanel"${i ? " hidden" : ""}>
      <div class="say"><i class="square">${icon(mark)}</i><h3>${lines(one, two)}</h3><p>${text}</p></div>
      <div class="stage"><div class="sheet">
        <p class="sheet-head"><strong>${name}</strong><em class="tag good">${verdict}</em></p>
        <ol>${rows.map(([label, v], n) => `<li class="seq" style="--i:${n}"><b>${n + 1}</b><span>${esc(label)}</span><small>${esc(v)}</small>${icon("check")}</li>`).join("")
          || `<li><span>Nothing recorded in common.</span></li>`}</ol></div></div>
    </div>`).join("")}</div>
  </section>`;
}

function showcase(data, sample, families) {
  const [a, b] = data.perfumes, shared = data.notes.shared_by_all;
  const card = (n, href, art, title, text) => `<li data-in="${n < 3 ? "up" : "right"}"><a class="white-card" href="${href}">${art}
    <em class="tag dark">0${n}</em><h3>${title}</h3><p>${text}</p></a></li>`;
  return `<section class="chapter">
    <header class="split-head" data-in="up"><p>Every perfume has its notes laid out, and any two can be weighed against each other.</p>
      <h2>${lines("Notes first.", "Nothing to buy.")}</h2></header>
    <ul class="rail">
      ${card(1, `#/compare?p=${[a, b].map((p) => enc(p.scento_id)).join(",")}`,
        `<div class="art-box"><span class="bubble seq" style="--i:1">What do these two share?</span>
          <span class="bubble dark seq" style="--i:4">${esc(shared.slice(0, 3).join(", "))} and ${Math.max(0, shared.length - 3)} more.</span></div>`,
        "Shared notes, spelled out", "See exactly what overlaps and what only one of them has.")}
      ${card(2, "#/compare", `<div class="art-box green"><span class="who">${esc(a.name)}</span><strong data-count="${data.similarity[0].score}">${data.similarity[0].score}</strong><span class="who">${esc(b.name)}</span></div>`,
        "A score you can read", "Out of 100, with every part of it shown.")}
      ${sample ? card(3, link(sample), `<div class="art-box layers">${["top", "middle", "base"].map((level, i) =>
        `<span class="seq" style="--i:${i + 1}"><small>${capital(level)}</small>${esc(sample.notes[level].slice(0, 2).join(", "))}</span>`).join("")}</div>`,
        "The whole pyramid", "Top, middle and base notes, in the order they fade.") : ""}
      ${card(4, "#/families", `<div class="art-box fams">${families.slice(0, 7).map((f, i) => `<span class="seq" style="--i:${i}">${esc(f)}</span>`).join("")}</div>`,
        "Browse by family", "Find neighbours of something you already wear.")}
    </ul></section>`;
}

function assistant(data) {
  const [a, b] = data.perfumes, shared = data.notes.shared_by_all;
  const features = [["search", "Find a perfume", "Describe the notes you want and get matches from the catalogue."],
    ["compare", "Ask what is similar", "Name something you like and see what sits closest to it."],
    ["leaf", "Understand a note", "Learn what a note smells like and where it appears."]];
  return `<section class="chapter">
    <header data-in="up"><h2>${lines("Not sure what to search?", "Ask EDC instead.")}</h2>
      <p>The assistant answers from the EDC catalogue. It can still be wrong, so check the perfume page.</p></header>
    <div class="feature">
      <div class="screen" data-in="left"><p class="screen-head"><i></i>Ask EDC</p>
        <p class="msg seq" style="--i:1">What fragrance are you looking for?</p>
        <p class="msg you seq" style="--i:4">Something close to ${esc(a.name)}.</p>
        <p class="msg seq" style="--i:8">${esc(b.name)} scores ${data.similarity[0].score} of 100 against it.</p>
        <p class="msg you seq" style="--i:12">What do they share?</p>
        <p class="msg seq" style="--i:16">${esc(shared.slice(0, 3).join(", "))} and ${Math.max(0, shared.length - 3)} more notes.</p></div>
      <div data-in="right"><ul class="features">${features.map(([mark, title, text], i) =>
        `<li class="seq" style="--i:${i * 2}"><h3>${icon(mark)}${title}</h3><p>${text}</p></li>`).join("")}</ul>
        <button type="button" class="btn solid" data-ask>Ask EDC ${icon("arrow")}</button></div>
    </div></section>`;
}

function steps(data) {
  const [a, b] = data.perfumes;
  return `<section class="chapter">
    <header class="split-head reverse" data-in="up"><h2>${lines("Three steps,", "no account")}</h2>
      <p>Your list stays in your own browser, and a comparison has an address you can share.</p></header>
    <ol class="steps">
      <li data-in="left"><div class="white-card"><small>Step 1</small><h3>Search</h3><p>By name, brand or note.</p>
        <ul class="ticks"><li class="seq" style="--i:1">${icon("check")}${esc(a.name)}</li><li class="seq" style="--i:3">${icon("check")}${esc(b.name)}</li></ul></div></li>
      <li data-in="up"><div class="dark-card"><small>Step 2</small><h3>Add to compare</h3><p>Pick two, three or four.</p>
        <span class="meter"><i></i></span><small>2 of 4 places used</small>
        <ul class="ticks"><li class="seq" style="--i:3">${icon("check")}${esc(a.name)}</li><li class="seq" style="--i:5">${icon("check")}${esc(b.name)}</li></ul></div></li>
      <li data-in="right"><div class="white-card"><small>Step 3</small><h3>Compare</h3><p>Read the differences line by line.</p>
        <ul class="ticks"><li class="seq" style="--i:5">${icon("check")}Notes and accords</li><li class="seq" style="--i:7">${icon("check")}Family, strength and year</li></ul></div></li>
    </ol></section>`;
}

// what changes from one pair to the next in the opening panel
const pairHref = (data) => `#/compare?p=${data.perfumes.map((p) => enc(p.scento_id)).join(",")}`;
const feedRows = (data) => data.notes.shared_by_all.slice(0, 4)
  .map((n, i) => row(i, "check", n, "In both perfumes", "Shared", i === 1 ? "dark" : i === 2 ? "good" : "")).join("");
const closenessLine = (data) => `out of 100: how close ${esc(data.perfumes[0].name)} and ${esc(data.perfumes[1].name)} are.`;

function rotate(bento, all) {
  if (!bento || all.length < 2) return;
  bento.insertAdjacentHTML("beforeend", `<div class="picker" role="group" aria-label="Example comparisons">${all.map((d, i) =>
    `<button type="button" aria-pressed="${!i}" aria-label="${esc(d.perfumes.map((p) => p.name).join(" and "))}"><i></i></button>`).join("")}</div>`);
  const picker = bento.querySelector(".picker"), dots = [...picker.children];
  const art = bento.querySelector(".art"), feed = bento.querySelector(".rows"), green = bento.querySelector(".green-card");
  const score = green.querySelector("strong");
  let at = 0, turn = 0;
  const write = (data) => {
    const [a, b] = data.perfumes, from = Number(score.dataset.count), to = data.similarity[0].score;
    art.href = pairHref(data);
    art.querySelector(".top").innerHTML = `<small>${esc(a.brand)}</small>${esc(a.name)}`;
    art.querySelector(".bottom").innerHTML = `<small>${esc(b.brand)}</small>${esc(b.name)}`;
    art.querySelector(".meet").innerHTML = `${data.notes.shared_by_all.length}<small>shared notes</small>`;
    feed.innerHTML = feedRows(data);
    green.querySelector("p").innerHTML = closenessLine(data);
    score.dataset.count = to;
    tween(score, from, to);
  };
  const show = (next) => {
    if (next === at) return;
    at = next;
    dots.forEach((d, i) => d.setAttribute("aria-pressed", i === next));
    clearTimeout(turn);
    if (calm()) return write(all[next]);
    // out, rewrite while hidden, back in: the cards themselves never move
    bento.classList.remove("turned");
    bento.classList.add("turning");
    turn = setTimeout(() => {
      write(all[next]);
      bento.classList.remove("turning");
      bento.classList.add("turned");
    }, 420);
  };
  dots.forEach((d, i) => d.addEventListener("click", () => show(i)));
  picker.addEventListener("animationend", (e) => { if (e.animationName === "fill") show((at + 1) % all.length); });
}

async function home() {
  const [data, notes, brands, example, sample, ...more] = await Promise.all([
    once("/facets"), once("/notes"), once("/brands"),
    once(`/compare?perfumes=${PAIR.join(",")}`).catch(() => null),
    once("/perfume/dior-sauvage-eau-de-parfum").catch(() => null),
    ...MORE_PAIRS.map((pair) => once(`/compare?perfumes=${pair.join(",")}`).catch(() => null)),
  ]);
  return () => {
    main.innerHTML = `
      <section class="hero" data-in="up">
        <h1>${lines("Two scents, side by side.", "Differences made clear.")}</h1>
        <p>EDC compares ${data.total.toLocaleString("en")} designer and niche perfumes, note by note. Nothing for sale, no sign-up.</p>
        <div class="finder pill"></div>
      </section>
      ${example ? hero(data, example) : ""}
      <section class="chapter">
        <header data-in="up"><h2>${lines("A catalogue built for", "honest comparison.")}</h2>
          <p>Only perfumes with their core details filled in are shown.</p></header>
        <ul class="stats">${[
          ["left", "compare", data.total, "Perfumes", "Designer and niche scents, each with its notes laid out.", "#/browse"],
          ["up", "search", brands.length, "Brands", "From the big houses to small independent makers.", "#/brands"],
          ["right", "leaf", notes.length, "Notes", "Every note links to the perfumes that contain it.", "#/notes"],
        ].map(([from, mark, count, title, text, href]) => `<li data-in="${from}"><a class="white-card" href="${href}">
          <i class="badge seq" style="--i:1">${icon(mark)}</i><strong data-count="${count}">${count.toLocaleString("en")}</strong>
          <h3>${title}</h3><p>${text}</p></a></li>`).join("")}</ul>
      </section>
      ${example ? scoring(example) + showcase(example, sample, data.families) + assistant(example) + steps(example) : ""}`;
    finder(main.querySelector(".finder"), { label: "Perfume or note" });
    const pill = main.querySelector(".pill");
    pill.insertAdjacentHTML("beforeend", `<button type="button" class="btn solid go">Search</button>`);
    pill.querySelector(".go").addEventListener("click", () => {
      const input = pill.querySelector("input");
      if (input.value.trim().length < 2) return input.focus();
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    main.querySelector("[data-ask]")?.addEventListener("click", () => document.getElementById("edc-launch")?.click());
    tabs(main.querySelector(".scoring"));
    if (example) rotate(main.querySelector(".bento"), [example, ...more.filter(Boolean)]);
  };
}

function bars(list, kind) {
  const most = Math.max(...list.map((x) => x.perfumes));
  return `<ul class="bars">${list.map((x) => `<li><a href="#/${kind}/${enc(x.name)}">
    <span>${esc(x.name)}</span><span>${x.perfumes}</span>
    <i style="width:${(100 * x.perfumes) / most}%"></i></a></li>`).join("")}</ul>`;
}

async function brandsPage() {
  const brands = await once("/brands");
  const groups = {};
  brands.forEach((b) => (groups[initial(b.name)] ||= []).push(b));
  const letters = Object.keys(groups).sort();
  return () => {
    main.innerHTML = `${pageHead("Brands", `${brands.length} perfume houses, from A to Z.`)}
      <div class="tools">${filterBox("Filter brands")}${letterBar(brands.map((b) => b.name))}</div>
      <p class="none" hidden>No brand matches that.</p>
      ${letters.map((l) => `<section class="section" data-group id="letter-${l}"><h2>${l}</h2>
        <ul class="directory">${groups[l].map((b) => `<li data-name="${esc(b.name.toLowerCase())}"><a href="#/brand/${enc(b.name)}">
          <strong>${esc(b.name)}</strong><small>${[b.country, plural(b.perfumes)].filter(Boolean).map(esc).join(", ")}</small></a></li>`).join("")}</ul>
      </section>`).join("")}`;
    quickFilter();
  };
}

async function notesPage() {
  const notes = await once("/notes");
  const groups = {};
  notes.forEach((n) => (groups[n.material_family || "Other"] ||= []).push(n));
  return () => {
    main.innerHTML = `${pageHead("Notes", `${notes.length} ingredients and accords. Open one to read how it smells.`)}
      <div class="tools">${filterBox("Filter notes")}${letterBar(notes.map((n) => n.name))}</div>
      <p class="none" hidden>No note matches that.</p>
      ${Object.keys(groups).sort().map((g) => `<section class="section" data-group><h2>${esc(g)}</h2>
        <ul class="cards">${groups[g].map((n) => `<li data-name="${esc(n.name.toLowerCase())}"><a href="#/note/${enc(n.name)}">
          ${photo(n)}<strong>${esc(n.name)}</strong><small>${plural(n.perfumes)}</small></a></li>`).join("")}</ul>
      </section>`).join("")}`;
    quickFilter();
  };
}

async function perfumersPage() {
  const people = await once("/perfumers");
  return () => {
    main.innerHTML = `${pageHead("Perfumers", `${people.length} creators credited in the data. Most perfumes have no perfumer recorded yet.`)}
      <div class="tools">${filterBox("Filter perfumers")}</div>
      <p class="none" hidden>No perfumer matches that.</p>
      <ul class="directory">${people.map((m) => `<li data-name="${esc(m.name.toLowerCase())}"><a href="#/perfumer/${enc(m.name)}">
        <strong>${esc(m.name)}</strong><small>${plural(m.perfumes.length)}, ${esc([...new Set(m.perfumes.map((p) => p.brand))].slice(0, 2).join(", "))}</small></a></li>`).join("")}</ul>`;
    quickFilter();
  };
}

async function perfumerPage(name) {
  const person = (await once("/perfumers")).find((m) => m.name === name);
  if (!person) throw new Error("404");
  return () => {
    document.title = `${name} | EDC`;
    main.innerHTML = `${pageHead(name, `${plural(person.perfumes.length)} credited here.`, [["#/perfumers", "Perfumers"]])}
      ${grid(person.perfumes)}`;
  };
}

async function familiesPage() {
  const { families } = await once("/facets");
  const samples = await Promise.all(families.map((f) => once(`/filter?family=${enc(f)}&limit=4`)));
  return () => {
    main.innerHTML = `${pageHead("Fragrance families", "Broad groups of related scents. Names follow the source data.")}
      ${families.map((f, i) => `<section class="section"><div>
          <h2>${esc(f)}</h2>
          <p><a href="#/browse?family=${enc(f)}">See all ${plural(samples[i].total)}</a></p></div>
        <ul class="strip">${samples[i].results.map((p) => `<li class="card">${photo(p)}${cardText(p)}</li>`).join("")}</ul></section>`).join("")}`;
  };
}

// one brand or one note, with the perfumes that belong to it
async function detail(kind, name, params) {
  const page = Number(params.get("page")) || 1;
  const list = await once(`/${kind}s`);
  const item = list.find((x) => x.name === name);
  if (!item) throw new Error("404");
  const key = kind === "brand" ? "brand" : "notes";
  const data = await once(`/filter?${key}=${enc(name)}&limit=24&page=${page}`);
  const pages = Math.ceil(data.total / 24);
  const facts = (kind === "brand"
    ? [item.country, item.founded && `founded ${item.founded}`, plural(data.total)]
    : [item.material_family, `in ${plural(data.total)}`]).filter(Boolean).map(esc).join(", ");
  const step = (to, text, on) => on ? `<a class="btn" href="#/${kind}/${enc(name)}?page=${to}">${text}</a>`
    : `<span class="btn" aria-disabled="true">${text}</span>`;
  return () => {
    document.title = `${name} | EDC`;
    main.innerHTML = `${pageHead(name, [facts, esc(item.about || item.smell || "")].filter(Boolean).join("<br>"),
        [[`#/${kind}s`, kind === "brand" ? "Brands" : "Notes"]])}
      ${photo(item)}
      ${grid(data.results)}
      ${pages > 1 ? `<div class="pager">
        ${step(page - 1, "Previous", page > 1)}
        <span>Page ${page} of ${pages}</span>
        ${step(page + 1, "Next", page < pages)}</div>` : ""}`;
  };
}

async function searchPage(params) {
  const term = (params.get("q") || "").trim();
  const low = term.toLowerCase();
  let groups = [], perfumes = { total: 0, results: [] };
  if (term.length >= 2) {
    const [found, notes, brands, people, facets] = await Promise.all([
      api(`/search?q=${enc(term)}&limit=24`), once("/notes"), once("/brands"), once("/perfumers"), once("/facets")]);
    perfumes = found;
    const match = (names) => names.filter((n) => n.toLowerCase().includes(low)).slice(0, 12);
    groups = [
      ["Notes", "note", match(notes.map((x) => x.name))],
      ["Brands", "brand", match(brands.map((x) => x.name))],
      ["Perfumers", "perfumer", match(people.map((x) => x.name))],
      ["Families", "family", match(facets.families)],
    ].filter((g) => g[2].length);
  }
  return () => {
    main.innerHTML = `${pageHead(term ? `Results for “${term}”` : "Search")}
      <div class="finder page-search"></div>
      ${term.length < 2 ? `<p>Type at least two letters.</p>` : ""}
      ${groups.map(([title, kind, names]) => `<section class="section"><h2>${title}</h2><ul class="cloud">${names.map((n) =>
        `<li><a href="${kind === "family" ? `#/browse?family=${enc(n)}` : `#/${kind}/${enc(n)}`}">${esc(n)}</a></li>`).join("")}</ul></section>`).join("")}
      ${perfumes.results.length ? `<section class="band"><h2>Perfumes (${perfumes.total.toLocaleString("en")})</h2>
        ${perfumes.total > perfumes.results.length ? `<p class="caption">Showing the closest ${perfumes.results.length}. Type more to narrow them.</p>` : ""}
        ${grid(perfumes.results)}</section>` : ""}
      ${term.length >= 2 && !groups.length && !perfumes.results.length
        ? `<p class="empty">Nothing matches. Check the spelling, or <a href="#/browse">browse all perfumes</a>.</p>` : ""}`;
    finder(main.querySelector(".page-search"), { label: "Search perfumes, brands or notes" });
  };
}

async function about() {
  facets = facets || (await api("/facets"));
  const mixed = facets.accords.length > 0;   // the Fragrantica data is loaded
  return () => {
    main.innerHTML = `${pageHead("About EDC", "Eau de Contraste is a site for comparing perfumes side by side. It sells nothing.")}
      <div class="prose">
        <h2>How to compare</h2><p>Add two to four perfumes from any page, then open the comparison. Its address can be copied and shared.</p>
        <h2>How closeness is scored</h2><p>From shared notes, main accords, fragrance family, concentration and release year. Anything unknown for either perfume is left out and the rest is rescaled. Related notes count for half. It is an estimate, not a measure of smell.</p>
        <h2>Where the data comes from</h2><p>The <a href="https://www.scento.com/perfume-database">Scento Perfume Database</a>, licensed <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Entries have not been independently verified, and each one says so.</p>
        ${mixed ? `<p>Further perfumes, and accords and audience for many others, come from the <a href="https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset">Fragrantica.com Fragrance Dataset</a> by olgagmiufana1 on Kaggle, licensed <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. EDC has changed it: names are reformatted, duplicates merged, and ratings left out. The combined data is shared under the same licence, for non-commercial use only. EDC is not affiliated with Fragrantica.</p>` : ""}
        <h2>What is missing</h2><p>Many perfumes have no perfumer, family or strength recorded. There are no bottle sizes or availability details.</p>
        <h2>Photographs</h2><p>There are none yet.</p>
        <h2>Privacy</h2><p>There are no accounts, ads or tracking by EDC. Your comparison list and theme are kept in your own browser. Fonts load from Google Fonts, and the company hosting the site keeps ordinary server logs.</p>
        <p>If you use the Ask EDC assistant on the hosted site, your messages pass through Cloudflare to Google Gemini. On its free service Google may use them to improve its products, so leave out personal details.</p>
      </div>`;
  };
}

async function profile(id) {
  const [p, near] = await Promise.all([once(`/perfume/${enc(id)}`), once(`/similar/${enc(id)}?limit=6`)]);
  const house = await once(`/filter?brand=${enc(p.brand)}&limit=7`);
  const siblings = house.results.filter((s) => s.scento_id !== p.scento_id).slice(0, 6);
  return () => {
    document.title = `${p.name} by ${p.brand} | EDC`;
    main.innerHTML = `
      <p class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/browse">Perfumes</a><span>/</span><a href="#/brand/${enc(p.brand)}">${esc(p.brand)}</a></p>
      <div class="profile">
        ${photo(p)}
        <div>
          <p class="brand"><a href="#/brand/${enc(p.brand)}">${esc(p.brand)}</a></p>
          <h1>${esc(p.name)}</h1>
          ${compareButton(p.scento_id)}
          <table class="card facts">
            <tr><th scope="row">Concentration</th><td>${esc(conc(p.concentration))}</td></tr>
            <tr><th scope="row">Family</th><td>${p.family ? `<a href="#/browse?family=${enc(p.family)}">${esc(p.family)}</a>` : "Unknown"}</td></tr>
            <tr><th scope="row">Marketed to</th><td>${gender(p.gender)}</td></tr>
            <tr><th scope="row">Release year</th><td>${p.release_year || "Unknown"}</td></tr>
            <tr><th scope="row">Perfumer</th><td>${p.perfumers.map((n) => `<a href="#/perfumer/${enc(n)}">${esc(n)}</a>`).join(", ") || "Unknown"}</td></tr>
          </table>
          <p class="provenance">${esc(p.label)}.
            ${/^https:\/\//.test(p.source_url) ? `<a href="${esc(p.source_url)}">See the source</a>` : ""}
            ${p.extra_from ? `<br>Accords, audience and some other details come from the Fragrantica dataset on Kaggle, CC BY-NC-SA 4.0.` : ""}</p>
        </div>
      </div>
      <div class="live"></div>
      ${p.accords.length ? `<section class="section"><h2>Main accords</h2>${accordList(p.accords)}</section>` : ""}
      <section class="section"><h2>Composition</h2>${pyramid(p.notes)}</section>
      <section class="band"><h2>Close to it</h2>
        <p class="caption">An estimate, not a measure of how they smell.</p>
        ${grid(near.similar, (s) => `<p class="match">${s.score} of 100</p>`)}</section>
      ${siblings.length ? `<section class="band"><h2>More from ${esc(p.brand)}</h2>${grid(siblings)}
        <p><a href="#/brand/${enc(p.brand)}">See all ${plural(house.total)}</a></p></section>` : ""}`;
    showLive(main.querySelector(".live"), id);
  };
}

// asked of Scento when the page opens; the page is complete without it
async function showLive(box, id) {
  const data = await api(`/live/${enc(id)}`).catch(() => null);
  const s = data && data.live;
  if (!s) return;
  const rows = [["Release year", s.year], ["Perfumer", [].concat(s.perfumer || []).join(", ")],
    ["Seasons", s.seasons.join(", ")], ["Time of day", s.hours.join(", ")]].filter(([, v]) => v);
  box.innerHTML = `<section class="section"><h2>From Scento</h2><div>
    ${s.lede ? `<p>${esc(s.lede)}</p>` : ""}
    ${rows.length ? `<table class="card facts">${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${esc(v)}</td></tr>`).join("")}</table>` : ""}
    <p class="caption">${esc(s.cite)}.${s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener">Read on Scento</a>` : ""}</p>
  </div></section>`;
}

async function browse(params) {
  facets = facets || (await api("/facets"));
  const state = {
    brand: params.get("brand") || "", concentration: params.get("concentration") || "",
    family: params.get("family") || "", notes: params.get("notes") || "",
    gender: params.get("gender") || "", accord: params.get("accord") || "",
    match: params.get("match") || "all", page: Number(params.get("page")) || 1,
  };
  const query = new URLSearchParams(Object.entries(state).filter(([, v]) => v));
  const data = await api(`/filter?${query}`);
  const chosen = state.notes ? state.notes.split(",") : [];
  const go = (changes) => {
    const next = new URLSearchParams(Object.entries({ ...state, page: 1, ...changes }).filter(([, v]) => v));
    location.hash = `#/browse?${next}`;
  };
  const select = (key, label, values, show = (v) => v) => `
    <label for="${key}">${label}</label>
    <select id="${key}"><option value="">Any</option>${values.map((v) =>
      `<option value="${esc(v)}" ${v.toLowerCase() === state[key].toLowerCase() ? "selected" : ""}>${esc(show(v))}</option>`).join("")}</select>`;
  const pages = Math.max(1, Math.ceil(data.total / 20));

  return () => {
    main.innerHTML = `
      ${pageHead("Perfumes", `${data.total.toLocaleString("en")} ${data.total === 1 ? "perfume" : "perfumes"}. Filter by brand, accord, family, strength, audience or notes.`)}
      <button type="button" class="btn filter-toggle" aria-expanded="false">Filters</button>
      <div class="browse">
        <form class="filters">
          ${select("brand", "Brand", facets.brands)}
          ${select("concentration", "Concentration", facets.concentrations, conc)}
          ${select("family", "Family", facets.families)}
          ${facets.accords.length ? select("accord", "Main accord", facets.accords, capital) : ""}
          ${facets.genders.length ? select("gender", "Marketed to", facets.genders, gender) : ""}
          <label for="note">Notes</label>
          <input id="note" type="text" list="note-list" placeholder="Add a note">
          <datalist id="note-list">${facets.notes.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
          <div class="chips">${chosen.map((n) =>
            `<button type="button" data-note="${esc(n)}" aria-label="Remove ${esc(n)}">${esc(n)} ×</button>`).join("")}</div>
          ${chosen.length > 1 ? `<fieldset><legend>Show perfumes with</legend>
            <label><input type="radio" name="match" value="all" ${state.match === "all" ? "checked" : ""}> all of these notes</label>
            <label><input type="radio" name="match" value="any" ${state.match === "any" ? "checked" : ""}> any of these notes</label></fieldset>` : ""}
          <a href="#/browse">Clear filters</a>
        </form>
        <div>
          ${grid(data.results)}
          ${data.total ? `<div class="pager">
            <button class="btn" data-page="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""}>Previous</button>
            <span>Page ${state.page} of ${pages}</span>
            <button class="btn" data-page="${state.page + 1}" ${state.page >= pages ? "disabled" : ""}>Next</button></div>`
          : `<p class="empty">Nothing matches all of these. Remove a filter to widen the list.</p>`}
        </div>
      </div>`;
    const form = main.querySelector(".filters");
    const opener = main.querySelector(".filter-toggle");
    opener.addEventListener("click", () => opener.setAttribute("aria-expanded", form.classList.toggle("open")));
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("change", (e) => {
      if (e.target.tagName === "SELECT") go({ [e.target.id]: e.target.value });
      if (e.target.name === "match") go({ match: e.target.value });
      if (e.target.id === "note") {
        const found = facets.notes.find((n) => n.toLowerCase() === e.target.value.trim().toLowerCase());
        if (found) go({ notes: [...new Set([...chosen, found])].join(",") });
        else if (e.target.value.trim()) say("No note by that name. Pick one from the list.");
      }
    });
    form.querySelectorAll("[data-note]").forEach((b) => b.addEventListener("click",
      () => go({ notes: chosen.filter((n) => n !== b.dataset.note).join(",") })));
    main.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click",
      () => go({ page: Number(b.dataset.page) })));
  };
}

async function compare(params) {
  const shared = (params.get("p") || "").split(",").filter(Boolean);
  if (shared.length) savePicks([...new Set(shared)].slice(0, 4));
  // forget perfumes that are no longer public
  const found = await Promise.all(picks().map((id) => once(`/perfume/${enc(id)}`).catch((e) =>
    e.message === "404" ? null : Promise.reject(e))));
  const perfumes = found.filter(Boolean);
  const ids = perfumes.map((p) => p.scento_id);
  savePicks(ids);
  const data = ids.length > 1 ? await api(`/compare?perfumes=${ids.map(enc).join(",")}`)
    : ids.length ? { perfumes, similarity: [], related_notes: [], differences: {}, notes: { shared_by_all: [], shared_by_some: [] } } : null;
  const pair = ids.length > 1;
  const address = () => (picks().length ? `#/compare?p=${picks().map(enc).join(",")}` : "#/compare");

  const mark = (note) => data.notes.shared_by_all.includes(note) ? "all"
    : data.notes.shared_by_some.includes(note) ? "some" : "";
  const difference = (field) => (pair ? { true: "Differs", false: "Same", null: "Not known for all" }[data.differences[field]] : "");
  const line = (label, cell, hint = "", same = false) => `<tr class="${same ? "same" : ""}"><th scope="row">${label}<small>${hint}</small></th>
    ${data.perfumes.map((p) => `<td>${cell(p)}</td>`).join("")}</tr>`;
  const fact = (label, field, cell) => line(label, cell, difference(field), data.differences[field] === false);

  return () => {
    history.replaceState(null, "", address());
    const slots = [0, 1, 2, 3].map((i) => perfumes[i]
      ? `<li class="card">${photo(perfumes[i])}<a href="${link(perfumes[i])}">${esc(perfumes[i].name)}</a><small>${esc(perfumes[i].brand)}</small>
          <button class="link" data-remove="${esc(perfumes[i].scento_id)}">Remove</button></li>`
      : `<li class="slot"><button type="button" data-add><span>+</span>Add a perfume</button></li>`).join("");
    main.innerHTML = `
      ${pageHead("Compare", pair ? "" : data ? "Add another perfume to see the two side by side." : "Choose up to four perfumes to see them side by side.")}
      ${ids.length < 4 ? `<div class="finder page-search"></div>` : ""}
      <ul class="slots">${slots}</ul>
      ${data ? `
        ${pair ? `<div class="tools"><div class="key">${data.notes.shared_by_all.length ? `<span><span style="background:var(--accent)"></span>Note in all of them</span>` : ""}
            ${ids.length > 2 ? `<span><span style="background:var(--raised)"></span>Note in some of them</span>` : ""}</div>
          <label><input type="checkbox" id="only-diff"> Hide rows that are the same</label>
          <button type="button" class="btn" id="copy">Copy link</button></div>
        <section class="band scores"><h2>How close</h2><ul>${data.similarity.map((s) => {
            const names = s.perfumes.map((id) => data.perfumes.find((p) => p.scento_id === id).name);
            return `<li><div class="score">${s.score ?? "?"}<small>of 100</small></div>
              <span>${esc(names[0])} and ${esc(names[1])}</span><i style="width:${s.score || 0}%"></i></li>`;
          }).join("")}</ul>
          ${data.related_notes.map((r) => `<p class="caption">Related ${esc(r.family)} notes appear here:
            ${[...new Set(Object.values(r.notes).flat())].map(esc).join(", ")}.</p>`).join("")}
          <p class="caption">An estimate from the data, not a measure of how they smell.</p></section>` : ""}
        <div class="table-wrap"><table class="compare" style="--n:${data.perfumes.length}">
          <thead><tr><th class="corner"></th>${data.perfumes.map((p) => `<th scope="col">
            <a href="${link(p)}">${esc(p.name)}</a>${esc(p.brand)}</th>`).join("")}</tr></thead>
          <tbody>
            ${fact("Brand", "brand", (p) => esc(p.brand))}
            ${fact("Concentration", "concentration", (p) => esc(conc(p.concentration)))}
            ${fact("Family", "family", (p) => esc(p.family || "Unknown"))}
            ${fact("Release year", "release_year", (p) => p.release_year || "Unknown")}
            ${fact("Marketed to", "gender", (p) => gender(p.gender))}
            ${line("Main accords", (p) => esc((p.accords || []).map(capital).join(", ") || "Unknown"))}
            ${line("Perfumer", (p) => esc((p.perfumers || []).join(", ") || "Unknown"))}
            ${["top", "middle", "base"].map((level) => line(`${level[0].toUpperCase() + level.slice(1)} notes`,
              (p) => `<ul>${p.notes[level].map((n) => `<li><span class="${mark(n)}">${esc(n)}</span></li>`).join("")}</ul>`)).join("")}
            ${line("Source", (p) => esc(p.label))}
          </tbody></table></div>`
      : `<p class="caption">Not sure where to begin? Try an example.</p>
         <a class="btn" href="#/compare?p=creed-aventus,armaf-club-de-nuit-intense-man">Compare Aventus and Club de Nuit</a>`}`;
    const redraw = () => { history.replaceState(null, "", address()); showTray(); render(); };
    const box = main.querySelector(".finder");
    if (box) finder(box, { label: "Add a perfume", onPick: (id) => {
      if (picks().includes(id)) return say("That one is already here.");
      toggle(id); redraw();
    } });
    main.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => box.querySelector("input").focus()));
    main.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => { toggle(b.dataset.remove); redraw(); }));
    main.querySelector("#only-diff")?.addEventListener("change", (e) =>
      main.querySelector(".compare").classList.toggle("differences", e.target.checked));
    main.querySelector("#copy")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(location.href); say("Link copied."); }
      catch { say("Copy the address from your browser's address bar."); }
    });
  };
}

async function missing() {
  throw new Error("404");
}

// ---------- motion ----------
const calm = () => document.documentElement.dataset.still === "1"
  || matchMedia("(prefers-reduced-motion: reduce)").matches;
let shownPath = null;   // the page on screen
let morph = null;       // the perfume name that was clicked, to glide into the next title

document.addEventListener("click", (e) => {
  const to = e.target.closest('a[href^="#/perfume/"]');
  morph = to && (to.querySelector(".name, strong, span") || to);
}, true);

// Swap pages with a cross-fade where the browser can; otherwise swap at once.
function present(draw, path) {
  const kind = path === shownPath ? "quiet" : "page";
  const first = shownPath === null;
  shownPath = path;
  const update = () => { draw(); enliven(); };
  if (first || calm() || !document.startViewTransition) return update();
  const title = main.querySelector(".profile h1");
  if (morph && morph.isConnected) {
    if (title) title.style.viewTransitionName = "none";   // names must be unique
    morph.style.viewTransitionName = "title";
  }
  morph = null;
  document.documentElement.dataset.vt = kind;
  const transition = document.startViewTransition(update);
  transition.ready.catch(() => {});      // skipped transitions are not errors
  transition.finished.catch(() => {});
  return transition.updateCallbackDone;
}

function enliven() {
  // items arrive one after another
  [".grid > li", ".tiles > li", ".cards > li", ".directory > li", ".chiplist > li",
    ".pyramid dd a", ".scores li", ".slots > li"].forEach((selector) =>
    main.querySelectorAll(selector).forEach((el, i) => el.style.setProperty("--i", Math.min(i, 14))));
  main.querySelectorAll(".page-head, .section, .band, .table-wrap").forEach((el) => (el.dataset.in = "up"));
  stage();
  if (!calm()) main.querySelectorAll(".score").forEach(countUp);
}
function countUp(el) {
  const text = el.firstChild;
  const target = Number(text?.textContent);
  if (!target) return;
  const start = performance.now();
  text.textContent = "0";
  const step = (time) => {
    const t = Math.min(1, Math.max(0, (time - start) / 900));
    text.textContent = Math.round(target * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- sections that build themselves ----------
function tween(text, from, to, suffix = "") {
  const write = (v) => (text.textContent = v.toLocaleString("en") + suffix);
  if (calm()) return write(to);
  const start = performance.now();
  const step = (time) => {
    const t = Math.min(1, Math.max(0, (time - start) / 1200));
    write(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// tabs move on by themselves until someone chooses one
function tabs(root) {
  if (!root) return;
  const buttons = [...root.querySelectorAll('[role="tab"]')], panes = [...root.querySelectorAll(".pane")];
  const show = (next) => {
    buttons.forEach((b, i) => b.setAttribute("aria-selected", i === next));
    panes.forEach((p, i) => (p.hidden = i !== next));
  };
  buttons.forEach((b, i) => b.addEventListener("click", () => { root.classList.add("chosen"); show(i); }));
  root.addEventListener("animationend", (e) => {
    if (e.animationName === "fill") show((buttons.findIndex((b) => b.getAttribute("aria-selected") === "true") + 1) % buttons.length);
  });
}

// anything marked data-in waits off stage until it is scrolled to
let stagehand;
function stage() {
  stagehand?.disconnect();
  if (calm() || !window.IntersectionObserver) return;
  stagehand = new IntersectionObserver((entries) => entries.filter((e) => e.isIntersecting).forEach(({ target }, order) => {
    stagehand.unobserve(target);
    const delay = Math.min(order, 5) * 110;
    target.style.setProperty("--d", `${delay}ms`);
    target.classList.add("in");
    target.querySelectorAll("[data-count]").forEach((el) => {
      const to = Number(el.dataset.count), suffix = el.dataset.suffix || "";
      el.textContent = "0" + suffix;
      setTimeout(() => tween(el, 0, to, suffix), 450 + delay);
    });
  }), { rootMargin: "0px 0px -10%" });
  main.querySelectorAll("[data-in]").forEach((el) => {
    el.classList.add("armed");
    stagehand.observe(el);
  });
}

// the large name at the foot of every page rises as you reach it
// the header turns to glass once the page is scrolled
addEventListener("scroll", () => document.querySelector(".masthead").classList.toggle("stuck", scrollY > 24), { passive: true });

// ---------- routing ----------
let current = 0;
async function render() {
  const mine = ++current;
  const [path, search = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const [page = "", id = ""] = path.split("/");
  const params = new URLSearchParams(search);
  const section = { brand: "brands", note: "notes", perfumer: "perfumers", perfume: "browse" }[page] || page;
  document.title = "EDC | Eau de Contraste";
  document.querySelectorAll("[data-nav]").forEach((a) =>
    a.dataset.nav === section ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  showTray();
  try {
    const draw = await ({
      "": home,
      perfume: () => profile(decodeURIComponent(id)),
      browse: () => browse(params),
      search: () => searchPage(params),
      brands: brandsPage, notes: notesPage, perfumers: perfumersPage, families: familiesPage, about,
      compare: () => compare(params),
      brand: () => detail("brand", decodeURIComponent(id), params),
      note: () => detail("note", decodeURIComponent(id), params),
      perfumer: () => perfumerPage(decodeURIComponent(id)),
    }[page] || missing)();
    if (mine === current) await present(draw, path); // ignore pages the visitor has already left
  } catch (error) {
    if (mine !== current) return;
    main.innerHTML = `<div class="page-title"><h2>${error.message === "404"
      ? "We couldn’t find that page." : "The page could not load."}</h2>
      <p>${error.message === "404" ? "" : "Check that the server is running, then refresh."}</p>
      <a href="#/">Go to the homepage</a></div>`;
  }
}
window.addEventListener("hashchange", (e) => {
  if (location.hash === "#main") return;
  document.querySelector("#top-search .results").innerHTML = "";
  document.querySelector("#top-search input").value = "";
  const filtering = location.hash.startsWith("#/browse?") && e.oldURL.includes("#/browse");
  render().then(() => { if (!filtering) scrollTo(0, 0); });
});
finder(document.getElementById("top-search"), { label: "Search perfumes, brands or notes" });
const panels = { "search-toggle": "top-search", "menu-toggle": "menu" };
function openPanel(button) {
  Object.entries(panels).forEach(([b, p]) => {
    const open = b === button && document.getElementById(p).hidden;
    document.getElementById(p).hidden = !open;
    document.getElementById(b).setAttribute("aria-expanded", open);
  });
  if (button === "search-toggle") document.querySelector("#top-search input").focus();
}
Object.keys(panels).forEach((b) => document.getElementById(b).addEventListener("click", () => openPanel(b)));
window.addEventListener("hashchange", () => openPanel(null));
// the search box and menu close on Escape or a click elsewhere
document.addEventListener("keydown", (e) => { if (e.key === "Escape") openPanel(null); });
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".masthead")) openPanel(null); });
render();

// ---------- light, dark or follow the device ----------
function setTheme(mode) {
  const apply = () => {
    document.documentElement.dataset.mode = mode;
    try { localStorage.setItem("theme", mode); } catch {}
    markTheme();
  };
  if (calm() || !document.startViewTransition) return apply();
  document.documentElement.dataset.vt = "theme";
  const transition = document.startViewTransition(apply);
  transition.ready.catch(() => {});
  transition.finished.catch(() => {});
}
const lightNow = () => {
  const mode = document.documentElement.dataset.mode;
  return mode === "light" || (mode === "system" && matchMedia("(prefers-color-scheme: light)").matches);
};
function markTheme() {
  document.querySelectorAll("[data-set-mode]").forEach((b) =>
    b.setAttribute("aria-pressed", b.dataset.setMode === document.documentElement.dataset.mode));
  document.getElementById("theme-toggle").setAttribute("aria-label", lightNow() ? "Switch to dark mode" : "Switch to light mode");
}
document.getElementById("theme-toggle").addEventListener("click", () => setTheme(lightNow() ? "dark" : "light"));
document.querySelectorAll("[data-set-mode]").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.setMode)));
markTheme();
once("/facets").then((data) => {
  document.getElementById("fra-credit").hidden = !data.accords.length;
}).catch(() => {});
