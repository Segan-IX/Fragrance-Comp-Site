// For the GitHub Pages copy of EDC: answers the same addresses as main.py, in the browser.
// Scoring and comparison mirror similarity.py and comparison.py; change them together.
let store;
const loadStore = () => (store ||= fetch("data.json").then((r) => {
  if (!r.ok) throw new Error(r.status);
  return r.json();
}).then(unpack).then((d) => { d.byId = new Map(d.perfumes.map((p) => [p.scento_id, p])); return d; })
  .catch((e) => { store = null; throw e; }));

// undo build_pages.compact() and list the perfumers
function unpack(d) {
  const names = d.notes.map((n) => n.name);
  const people = new Map();
  d.perfumes = d.perfumes.map(({ from, notes: [top, middle, base], ...rest }) => {
    const [label, attribution, extra_from] = d.sources[from];
    const p = { concentration: null, family: null, release_year: null, gender: null, source_url: null,
      perfumers: [], accords: [], ...rest, label, attribution, extra_from,
      notes: { top: top.map((i) => names[i]), middle: middle.map((i) => names[i]), base: base.map((i) => names[i]) } };
    p.all = new Set([...p.notes.top, ...p.notes.middle, ...p.notes.base]);
    p.plainName = plain(p.name);
    p.plainFull = plain(`${p.brand} ${p.name}`);
    p.perfumers.forEach((n) => (people.get(n) || people.set(n, []).get(n)).push(
      { scento_id: p.scento_id, name: p.name, brand: p.brand, concentration: p.concentration, family: p.family }));
    return p;
  });
  d.perfumers = [...people].sort((a, b) => a[0].localeCompare(b[0])).map(([name, perfumes]) => ({ name, perfumes }));
  return d;
}

const fail = (code) => { throw new Error(String(code)); };
const allNotes = (p) => p.all;
const summary = ({ scento_id, brand, name, concentration, family, label, source_url, attribution }) =>
  ({ scento_id, brand, name, concentration, family, label, source_url, attribution });
const WEIGHTS = { notes: 0.35, accords: 0.30, family: 0.20, concentration: 0.10, release: 0.05 };
// Python rounds halves to the nearest even number; match it so scores agree.
const round = (x) => (Math.abs(x % 1 - 0.5) < 1e-9 ? 2 * Math.round(x / 2) : Math.round(x));

function similarity(a, b, parents) {
  const A = allNotes(a), B = allNotes(b);
  const same = (f) => (a[f] == null || b[f] == null ? null : a[f] === b[f] ? 1 : 0);
  let notes = null;
  if (A.size && B.size) {
    const exact = [...A].filter((n) => B.has(n)).length;
    const left = (x, y) => [...x].filter((n) => !y.has(n)).map((n) => parents[n] || n);
    const al = left(A, B), bl = left(B, A);
    const count = (list, f) => list.filter((x) => x === f).length;
    const related = [...new Set(al)].reduce((sum, f) => sum + Math.min(count(al, f), count(bl, f)), 0);
    notes = (exact + 0.5 * related) / (A.size + B.size - exact - related);
  }
  const release = a.release_year == null || b.release_year == null ? null
    : Math.max(0, 1 - Math.abs(a.release_year - b.release_year) / 20);
  let accords = null;
  if (a.accords.length && b.accords.length) {
    const both = a.accords.filter((x) => b.accords.includes(x)).length;
    accords = both / (a.accords.length + b.accords.length - both);
  }
  const scores = { notes, accords, family: same("family"), concentration: same("concentration"), release };
  const result = { perfumes: [a.scento_id, b.scento_id], score: null, weight_used: 0, parts: {} };
  if (notes == null) return result;
  let weight = 0, score = 0;
  for (const [k, v] of Object.entries(scores)) {
    if (v == null) continue;
    weight += WEIGHTS[k]; score += WEIGHTS[k] * v;
    result.parts[k] = Math.round(v * 100) / 100;
  }
  result.score = round((score / weight) * 100);
  result.weight_used = round(weight * 100);
  return result;
}

function compareData(found, parents) {
  const sets = found.map(allNotes);
  const union = [...new Set(sets.flatMap((s) => [...s]))].sort();
  const held = (n) => sets.filter((s) => s.has(n)).length;
  const only_in = Object.fromEntries(found.map((p, i) => [p.scento_id, [...sets[i]].filter((n) => held(n) === 1).sort()]));
  const families = {};
  found.forEach((p, i) => sets[i].forEach((n) => {
    ((families[parents[n] || n] ||= {})[p.scento_id] ||= []).push(n);
  }));
  const related_notes = Object.keys(families).sort().filter((f) => {
    const by = Object.values(families[f]);
    return by.length > 1 && new Set(by.flat()).size > 1;
  }).map((f) => ({ family: f, notes: families[f] }));
  const differs = (field) => {
    const values = found.map((p) => p[field]);
    if (new Set(values.filter((v) => v != null)).size > 1) return true;
    return values.includes(null) ? null : false;
  };
  const pairs = found.flatMap((a, i) => found.slice(i + 1).map((b) => similarity(a, b, parents)));
  return {
    perfumes: found,
    differences: Object.fromEntries(["brand", "concentration", "family", "release_year", "gender"].map((f) => [f, differs(f)])),
    notes: {
      shared_by_all: union.filter((n) => held(n) === found.length),
      shared_by_some: union.filter((n) => held(n) > 1 && held(n) < found.length),
      only_in,
    },
    related_notes,
    similarity: pairs,
  };
}

const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const trigrams = (text) => {
  const set = new Set();
  (text.match(/[\p{L}\p{N}]+/gu) || []).forEach((w) => {
    const padded = `  ${w} `;
    for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  });
  return set;
};
// close to PostgreSQL's word_similarity: the best matching run of words
function closeness(wanted, text) {
  const words = text.match(/[\p{L}\p{N}]+/gu) || [];
  let best = 0;
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j <= words.length; j++) {
      const got = trigrams(words.slice(i, j).join(" "));
      let shared = 0;
      wanted.forEach((t) => got.has(t) && shared++);
      best = Math.max(best, shared / (wanted.size + got.size - shared));
    }
  }
  return best;
}

function search(data, text, limit) {
  const q = plain(text), wanted = trigrams(q), ranked = [];
  for (const p of data.perfumes) {
    const n = p.plainName, full = p.plainFull;
    // spelling closeness is the slow part, so only try it where letters overlap
    const near = [...wanted].filter((t) => ` ${full} `.includes(t.trim())).length * 2 >= wanted.size
      ? closeness(wanted, full) : 0;
    const tier = n === q || full === q ? 1 : full.includes(q) ? 2
      : [...allNotes(p)].some((x) => plain(x) === q) ? 3 : near >= 0.5 ? 4 : 0;
    if (tier) ranked.push({ p, tier, near });
  }
  ranked.sort((a, b) => a.tier - b.tier || b.near - a.near || a.p.brand.localeCompare(b.p.brand) || a.p.name.localeCompare(b.p.name));
  return { query: text, total: ranked.length, results: ranked.slice(0, limit).map((r) => summary(r.p)) };
}

// Extra detail asked of Scento when a perfume page opens (mirrors scento_api.py).
const loose = (s) => plain(String(s || "")).replace(/[^a-z0-9]/g, "");
const overlaps = (a, b) => Boolean(loose(a) && loose(b)) && (loose(a).includes(loose(b)) || loose(b).includes(loose(a)));
const answers = new Map();
async function scento(p) {
  if (p.scento_id.startsWith("fra-")) return null;
  if (answers.has(p.scento_id)) return answers.get(p.scento_id);
  const response = await fetch(`https://www.scento.com/api/perfume/v1/perfumes/${encodeURIComponent(p.scento_id)}`,
    { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(response.status);
  const answer = await response.json();
  const d = answer.detail || {};
  const theirs = loose(d.concentration);
  const page = answer.scento_page?.url || "";
  const result = d.found === false || !overlaps(d.name, p.name) || !overlaps(d.house, p.brand)
    || (theirs && theirs !== loose(p.concentration)) ? null : {
      lede: answer.lede, year: d.year, perfumer: d.perfumer,
      seasons: d.wears?.seasons || [], hours: d.wears?.hours || [],
      url: page.startsWith("https://www.scento.com/") ? page : null,
      cite: answer.cite || "Scento Perfume API, scento.com",
    };
  answers.set(p.scento_id, result);
  return result;
}

async function api(path) {
  const data = await loadStore();
  const url = new URL(path, "https://pages.invalid");
  const [, route, ...rest] = url.pathname.split("/");
  const id = decodeURIComponent(rest.join("/"));
  const get = (key) => url.searchParams.get(key);
  const one = (x) => data.byId.get(x) || fail(404);
  if (route === "facets") return data.facets;
  if (route === "brands") return data.brands;
  if (route === "notes") return data.notes;
  if (route === "perfumers") return data.perfumers;
  if (route === "perfume") return one(id);
  if (route === "live") return { live: await scento(one(id)) };
  if (route === "search") return search(data, get("q").trim(), Number(get("limit")) || 20);
  if (route === "compare") return compareData(get("perfumes").split(",").map(one), data.parents);
  if (route === "similar") {
    const target = one(id);
    const matches = [];
    for (const other of data.perfumes) {
      if (other === target) continue;
      const r = similarity(target, other, data.parents);
      if (r.score != null) matches.push({ ...summary(other), score: r.score, weight_used: r.weight_used, parts: r.parts });
    }
    matches.sort((a, b) => b.score - a.score || b.parts.notes - a.parts.notes || b.weight_used - a.weight_used || (a.scento_id < b.scento_id ? -1 : 1));
    return { similar: matches.slice(0, Number(get("limit")) || 10) };
  }
  if (route === "filter") {
    const list = (key) => [...new Set((get(key) || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))];
    const brand = list("brand"), conc = list("concentration"), family = list("family"), notes = list("notes"),
      genders = list("gender"), accords = list("accord"), perfumers = list("perfumer");
    const from = Number(get("year_from")) || 0, to = Number(get("year_to")) || 0;
    const allAccords = get("accord_match") === "all";
    const needed = get("match") === "any" ? 1 : notes.length;
    const found = data.perfumes.filter((p) =>
      (!brand.length || brand.includes(p.brand.toLowerCase())) &&
      (!conc.length || conc.includes(p.concentration)) &&
      (!family.length || family.includes((p.family || "").toLowerCase())) &&
      (!genders.length || genders.includes(p.gender)) &&
      (!accords.length || (allAccords ? accords.every((a) => p.accords.includes(a))
        : accords.some((a) => p.accords.includes(a)))) &&
      (!perfumers.length || p.perfumers.some((n) => perfumers.includes(n.toLowerCase()))) &&
      (!from || p.release_year >= from) && (!to || (p.release_year && p.release_year <= to)) &&
      (!notes.length || [...allNotes(p)].filter((n) => notes.includes(n.toLowerCase())).length >= needed));
    if (allAccords && accords.length) {   // lead with perfumes where these accords are strongest
      const place = (p) => accords.reduce((sum, a) => sum + p.accords.indexOf(a), 0);
      const known = (p) => (p.release_year ? 1 : 0) + (p.perfumers.length ? 1 : 0);
      found.sort((a, b) => place(a) - place(b) || known(b) - known(a));
    }
    const page = Number(get("page")) || 1, limit = Number(get("limit")) || 20;
    return { total: found.length, page, results: found.slice((page - 1) * limit, page * limit).map(summary) };
  }
  return fail(404);
}
