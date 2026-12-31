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
  tray.innerHTML = `<ul>${found.filter(Boolean).map((p) => `<li>${photo(p)}<span>${esc(p.name)}</span>
      <button class="link" data-drop="${esc(p.scento_id)}" aria-label="Remove ${esc(p.name)}">Remove</button></li>`).join("")}</ul>
    ${ids.length > 1 ? `<a class="btn solid" href="#/compare">Compare ${ids.length} perfumes</a>`
      : `<span>Pick one more to compare</span>`}`;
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
// hides items (and then empty groups) that don't contain what was typed
function quickFilter() {
  const box = main.querySelector(".quick");
  if (!box) return;
  box.addEventListener("input", () => {
    const text = box.value.trim().toLowerCase();
    main.querySelectorAll("[data-name]").forEach((el) => (el.hidden = !el.dataset.name.includes(text)));
    main.querySelectorAll("[data-group]").forEach((g) => (g.hidden = !g.querySelector("[data-name]:not([hidden])")));
    const none = main.querySelector(".none");
    if (none) none.hidden = !!main.querySelector("[data-name]:not([hidden])");
  });
}

// ---------- pages ----------
const PICK = "dior-sauvage-eau-de-parfum";
const EXAMPLE = ["creed-aventus", "armaf-club-de-nuit-intense-man"];
const BESIDE = ["armani-acqua-di-gio-eau-de-toilette", "hermes-terre-dhermes-eau-intense-vetiver", "creed-aventus"];
const FEATURED_NOTES = ["Bergamot", "Vetiver", "Vanilla"];
const ICONS = {
  search: '<circle cx="20" cy="20" r="13"/><path d="M30 30l12 12"/>',
  compare: '<rect x="8" y="16" width="26" height="26" rx="5"/><path d="M16 16v-4a5 5 0 015-5h16a5 5 0 015 5v16a5 5 0 01-5 5h-3"/>',
  leaf: '<path d="M10 40C8 18 22 8 42 8c0 22-12 34-30 30M10 42c6-12 14-19 22-24"/>',
  arrow: '<path d="M8 24h30M27 12l12 12-12 12"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 48 48" aria-hidden="true">${ICONS[name]}</svg>`;

// a small real comparison, so the first screen shows what the site does
function specimen(data) {
  const [a, b] = data.perfumes;
  const chips = (notes) => `<ul class="chiplist">${notes.slice(0, 6).map((n) => `<li>${esc(n)}</li>`).join("")}${notes.length > 6 ? `<li>${notes.length - 6} more</li>` : ""}</ul>`;
  return `<aside class="card specimen" aria-label="Example comparison">
    <div class="pair">${[a, b].map((p) => `<a href="${link(p)}">${photo(p)}<small>${esc(p.brand)}</small><span>${esc(p.name)}</span></a>`).join("")}</div>
    <p class="score">${data.similarity[0].score}<small> of 100 close</small></p>
    <h3>Notes in both</h3>${chips(data.notes.shared_by_all)}
    <a class="more" href="#/compare?p=${[a, b].map((p) => enc(p.scento_id)).join(",")}">Open this comparison ${icon("arrow")}</a>
  </aside>`;
}

async function home() {
  const [data, notes, brands, example, lead, ...found] = await Promise.all([
    once("/facets"), once("/notes"), once("/brands"),
    once(`/compare?perfumes=${EXAMPLE.join(",")}`).catch(() => null),
    ...[PICK, ...BESIDE].map((id) => once(`/perfume/${id}`).catch(() => null)),
  ]);
  const beside = found.filter(Boolean);
  const top = (list) => [...list].sort((a, b) => b.perfumes - a.perfumes).slice(0, 6);
  const featured = FEATURED_NOTES.map((name) => notes.find((n) => n.name === name)).filter(Boolean);
  return () => {
    main.innerHTML = `
      <section class="hero">
        <div class="hero-copy">
          <p class="eyebrow">Compare, explore, discover</p>
          <h1>Compare fragrances side by side</h1>
          <p>See how two to four perfumes differ, note by note. Choose from ${data.total.toLocaleString("en")} designer and niche scents.</p>
          <div class="finder pill"></div>
        </div>
        ${example ? specimen(example) : ""}
      </section>
      <nav class="shortcuts" aria-label="Start here">
        <a class="card" href="#/browse">${icon("search")}<span><strong>Search perfumes</strong>Find a perfume to compare</span></a>
        <a class="card" href="#/compare">${icon("compare")}<span><strong>Compare fragrances</strong>Side by side, up to four</span></a>
        <a class="card" href="#/notes">${icon("leaf")}<span><strong>Discover fragrances</strong>By notes and families</span></a>
      </nav>
      <div class="editorial">
        ${lead ? `<section class="card pick">
          ${photo(lead)}
          <p class="eyebrow">Editor’s pick</p>
          <h2>${esc(lead.brand)} ${esc(lead.name)}</h2>
          ${lead.family ? `<p>A ${esc(lead.family)} composition.</p>` : ""}
          ${pyramid(lead.notes)}
          <a class="btn solid" href="${link(lead)}">View details ${icon("arrow")}</a>
        </section>` : ""}
        <ul class="card beside">${beside.map((p) => `<li><a href="${link(p)}">${photo(p)}
          <span><small>${esc(p.brand)}</small><strong>${esc(p.name)}</strong><small>${esc(conc(p.concentration))}</small></span></a></li>`).join("")}</ul>
        <section class="card feature-notes">
          <p class="eyebrow">Explore by note</p>
          <h2>Fragrance notes encyclopedia</h2>
          <dl>${featured.map((n) => `<div>${photo(n)}<dt><a href="#/note/${enc(n.name)}">${esc(n.name)}</a></dt><dd>${esc(n.smell || "")}</dd></div>`).join("")}</dl>
          <a class="more" href="#/notes">Explore all notes ${icon("arrow")}</a>
        </section>
      </div>
      <section class="band"><h2><a href="#/families">Fragrance families</a></h2>
        <ul class="tiles">${data.families.map((f) => `<li><a class="card" href="#/browse?family=${enc(f)}">${esc(f)}</a></li>`).join("")}</ul></section>
      <section class="band split">
        <div class="card"><h2>Common notes</h2>${bars(top(notes), "note")}</div>
        <div class="card"><h2>Largest collections</h2>${bars(top(brands), "brand")}</div>
      </section>`;
    finder(main.querySelector(".finder"), { label: "Search perfumes, brands or notes…" });
    const pill = main.querySelector(".pill");
    pill.insertAdjacentHTML("afterbegin", icon("search"));
    pill.insertAdjacentHTML("beforeend", `<button type="button" class="go" aria-label="Search">${icon("arrow")}</button>`);
    pill.querySelector(".go").addEventListener("click", () => {
      const input = pill.querySelector("input");
      if (input.value.trim().length < 2) return input.focus();
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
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
  brands.forEach((b) => (groups[/[a-z]/i.test(b.name[0]) ? b.name[0].toUpperCase() : "#"] ||= []).push(b));
  const letters = Object.keys(groups).sort();
  return () => {
    main.innerHTML = `${pageHead("Brands", `${brands.length} perfume houses, from A to Z.`)}
      <div class="tools">${filterBox("Filter brands")}<div class="letters">${letters.map((l) =>
        `<button type="button" data-jump="${l}">${l}</button>`).join("")}</div></div>
      <p class="none" hidden>No brand matches that.</p>
      ${letters.map((l) => `<section class="section" data-group id="letter-${l}"><h2>${l}</h2>
        <ul class="directory">${groups[l].map((b) => `<li data-name="${esc(b.name.toLowerCase())}"><a href="#/brand/${enc(b.name)}">
          <strong>${esc(b.name)}</strong><small>${[b.country, plural(b.perfumes)].filter(Boolean).map(esc).join(", ")}</small></a></li>`).join("")}</ul>
      </section>`).join("")}`;
    main.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click",
      () => document.getElementById(`letter-${b.dataset.jump}`).scrollIntoView({ block: "start" })));
    quickFilter();
  };
}

async function notesPage() {
  const notes = await once("/notes");
  const groups = {};
  notes.forEach((n) => (groups[n.material_family || "Other"] ||= []).push(n));
  return () => {
    main.innerHTML = `${pageHead("Notes", `${notes.length} ingredients and accords. Open one to read how it smells.`)}
      <div class="tools">${filterBox("Filter notes")}</div>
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
    ? [item.country, item.founded && `Founded ${item.founded}`] : [item.material_family])
    .filter(Boolean).map(esc).join(", ");
  return () => {
    document.title = `${name} | EDC`;
    main.innerHTML = `${pageHead(name, [facts, esc(item.about || item.smell || "")].filter(Boolean).join("<br>"),
        [[`#/${kind}s`, kind === "brand" ? "Brands" : "Notes"]])}
      ${photo(item)}
      <h2 class="count">${plural(data.total)}</h2>
      ${grid(data.results)}
      ${pages > 1 ? `<div class="pager">
        ${page > 1 ? `<a class="btn" href="#/${kind}/${enc(name)}?page=${page - 1}">Previous</a>` : ""}
        <span>Page ${page} of ${pages}</span>
        ${page < pages ? `<a class="btn" href="#/${kind}/${enc(name)}?page=${page + 1}">Next</a>` : ""}</div>` : ""}`;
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
      ${pageHead("Perfumes", "Filter by brand, accord, family, strength, audience or notes.")}
      <button type="button" class="btn filter-toggle" aria-expanded="false">Filters</button>
      <div class="browse">
        <form class="filters">
          ${select("brand", "Brand", facets.brands)}
          ${select("concentration", "Concentration", facets.concentrations, conc)}
          ${select("family", "Family", facets.families)}
          ${facets.accords.length ? select("accord", "Main accord", facets.accords, capital) : ""}
          ${facets.genders.length ? select("gender", "Marketed to", facets.genders, gender) : ""}
          <label for="note">Notes</label>
          <input id="note" type="text" list="note-list" placeholder="Type a note, then press Enter">
          <datalist id="note-list">${facets.notes.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
          <div class="chips">${chosen.map((n) =>
            `<button type="button" data-note="${esc(n)}" aria-label="Remove ${esc(n)}">${esc(n)} ×</button>`).join("")}</div>
          ${chosen.length > 1 ? `<fieldset><legend>Show perfumes with</legend>
            <label><input type="radio" name="match" value="all" ${state.match === "all" ? "checked" : ""}> all of these notes</label>
            <label><input type="radio" name="match" value="any" ${state.match === "any" ? "checked" : ""}> any of these notes</label></fieldset>` : ""}
          <a href="#/browse">Clear filters</a>
        </form>
        <div>
          <p>${data.total.toLocaleString("en")} ${data.total === 1 ? "perfume" : "perfumes"}</p>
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
  const data = ids.length > 1 ? await api(`/compare?perfumes=${ids.map(enc).join(",")}`) : null;
  const address = () => (picks().length ? `#/compare?p=${picks().map(enc).join(",")}` : "#/compare");

  const mark = (note) => data.notes.shared_by_all.includes(note) ? "all"
    : data.notes.shared_by_some.includes(note) ? "some" : "";
  const difference = (field) => ({ true: "Differs", false: "Same", null: "Not known for all" }[data.differences[field]]);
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
      ${pageHead("Compare", data ? "" : "Choose two to four perfumes to see them side by side.")}
      ${ids.length < 4 ? `<div class="finder page-search"></div>` : ""}
      <ul class="slots">${slots}</ul>
      ${data ? `
        <div class="tools"><div class="key"><span><span style="background:var(--accent)"></span>Note in all of them</span>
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
          <p class="caption">An estimate from the data, not a measure of how they smell.</p></section>
        <div class="table-wrap"><table class="compare" style="min-width:${9 + data.perfumes.length * 12}rem">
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
      : `<p class="caption">${perfumes.length ? "Add one more to start the comparison." : "Not sure where to begin? Try an example."}</p>
         ${perfumes.length ? "" : `<a class="btn" href="#/compare?p=creed-aventus,armaf-club-de-nuit-intense-man">Compare Aventus and Club de Nuit</a>`}`}`;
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
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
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

let watcher;
function enliven() {
  // items arrive one after another
  [".grid > li", ".tiles > li", ".cards > li", ".directory > li", ".chiplist > li",
    ".pyramid dd a", ".shortcuts > a", ".scores li"].forEach((selector) =>
    main.querySelectorAll(selector).forEach((el, i) => el.style.setProperty("--i", Math.min(i, 14))));
  if (calm()) return;
  main.querySelectorAll(".score").forEach(countUp);
  // sections further down appear as they are reached
  watcher?.disconnect();
  if (!window.IntersectionObserver) return;
  watcher = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    entry.target.classList.remove("waiting");
    watcher.unobserve(entry.target);
  }), { rootMargin: "0px 0px -40px" });
  main.querySelectorAll(".band, .section, .editorial").forEach((el) => {
    if (el.getBoundingClientRect().top < innerHeight) return;
    el.classList.add("reveal", "waiting");
    watcher.observe(el);
  });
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
