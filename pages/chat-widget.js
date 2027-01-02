/* "Ask EDC": the chat panel and the catalogue tools the AI can call.
   Loads after engine.js and app.js and only reads the catalogue through api(). */
(() => {
  const WORKER = "https://edc-fragrance-assistant.sganyuiemensah.workers.dev";
  const MAX_ROUNDS = 5, MAX_HISTORY = 60000, SHOWN = 8;

  // ---- catalogue tools ----
  const fold = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const known = new Map();   // every record a tool has returned, so cards can't be invented
  const AUDIENCE = { women: "women", men: "men", unisex: "unisex" };

  async function record(id) {
    const p = await window.api(`/perfume/${encodeURIComponent(id)}`);
    known.set(p.scento_id, p);
    return Object.fromEntries(Object.entries({
      id: p.scento_id, name: p.name, brand: p.brand, concentration: p.concentration, family: p.family,
      year: p.release_year, audience: p.gender, accords: p.accords, perfumers: p.perfumers,
      top: p.notes.top, middle: p.notes.middle, base: p.notes.base,
    }).filter(([, v]) => v != null && v.length !== 0));
  }
  const records = (found) => Promise.all(found.map((p) => record(p.scento_id)));

  // Turn what was typed ("hermes") into the catalogue's own spelling ("Hermès")
  function resolve(wanted, names) {
    const w = fold(wanted);
    return names.find((n) => fold(n) === w) || null;
  }
  const close = (wanted, names) => names.filter((n) => fold(n).includes(fold(wanted))).slice(0, 8);

  const TOOLS = {
    async search_perfumes({ query }) {
      const found = await window.api(`/search?q=${encodeURIComponent(String(query || "").slice(0, 80))}&limit=${SHOWN}`);
      return { total: found.total, perfumes: await records(found.results) };
    },
    async get_perfume({ id }) {
      return record(String(id));
    },
    async find_perfumes(a) {
      const facets = await window.api("/facets");
      const params = new URLSearchParams({ limit: SHOWN, match: "all", accord_match: "all" });
      const names = {
        brand: async () => (await window.api("/brands")).map((b) => b.name),
        family: async () => facets.families,
        perfumer: async () => (await window.api("/perfumers")).map((p) => p.name),
        notes: async () => (await window.api("/notes")).map((n) => n.name),
        accords: async () => facets.accords,
      };
      for (const [key, load] of Object.entries(names)) {
        const wanted = [].concat(a[key] || []).filter(Boolean);
        if (!wanted.length) continue;
        const all = await load(), matched = [];
        for (const value of wanted) {
          const hit = resolve(value, all);
          if (!hit) return { error: `EDC has no ${key} called "${value}"`, close_matches: close(value, all) };
          matched.push(hit);
        }
        params.set(key === "accords" ? "accord" : key, matched.join(","));
      }
      if (a.concentration) params.set("concentration", fold(a.concentration).replace(/\s+/g, "-"));
      if (AUDIENCE[fold(a.audience)]) params.set("gender", fold(a.audience));
      for (const key of ["year_from", "year_to"]) if (Number.isInteger(a[key])) params.set(key, a[key]);
      if ([...params.keys()].length === 3) return { error: "Give at least one filter" };
      const found = await window.api(`/filter?${params}`);
      return { total: found.total, perfumes: await records(found.results) };
    },
    async similar_perfumes({ id, accords }) {
      const wanted = [].concat(accords || []).map(fold);
      const { similar } = await window.api(`/similar/${encodeURIComponent(id)}?limit=${wanted.length ? 300 : SHOWN}`);
      const out = [];
      for (const match of similar) {
        const r = await record(match.scento_id);
        if (wanted.every((w) => (r.accords || []).some((x) => fold(x) === w))) out.push({ score: match.score, ...r });
        if (out.length === SHOWN) break;
      }
      return { reference: await record(String(id)), matches: out };
    },
    async compare_perfumes({ ids }) {
      const chosen = [...new Set([].concat(ids || []).map(String))].slice(0, 4);
      if (chosen.length < 2) return { error: "Choose at least two different perfumes" };
      const result = await window.api(`/compare?perfumes=${chosen.map(encodeURIComponent).join(",")}`);
      return { perfumes: await Promise.all(chosen.map(record)), shared_notes: result.shared_by_all, similarity: result.similarity };
    },
  };

  async function run({ name, args, id }) {
    let response;
    try {
      response = Object.hasOwn(TOOLS, name) ? await TOOLS[name](args || {}) : { error: "Unknown tool" };
    } catch {
      response = { error: "Not found in the EDC catalogue" };
    }
    return { functionResponse: { name, response, ...(id ? { id } : {}) } };
  }

  // ---- conversation ----
  let history = [];   // only this visit; a reload starts again

  function trimmed(contents) {   // drop whole old questions, never half of a tool call
    const out = [...contents];
    const startsQuestion = (e) => e.role === "user" && e.parts.some((p) => p.text);
    while (JSON.stringify(out).length > MAX_HISTORY || out.length > 30) {
      const next = out.findIndex((e, i) => i > 0 && startsQuestion(e));
      if (next < 0) break;
      out.splice(0, next);
    }
    return out;
  }

  async function ask(question, progress, signal) {
    const contents = trimmed([...history, { role: "user", parts: [{ text: question }] }]);
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      let response;
      try {
        response = await fetch(WORKER, { method: "POST", signal, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents, final: round === MAX_ROUNDS }) });
      } catch (e) {
        if (e.name === "AbortError") throw e;
        throw new Error("The assistant can't be reached. The rest of the site still works.");
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.content) throw new Error(data.error || "The assistant is unavailable right now.");
      contents.push(data.content);   // kept exactly as sent: Gemini needs its signatures back
      const calls = data.content.parts.filter((p) => p.functionCall).map((p) => p.functionCall);
      if (!calls.length) {
        history = contents;
        return data.content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("");
      }
      progress(calls[0].name);
      contents.push({ role: "user", parts: await Promise.all(calls.map(run)) });
    }
    throw new Error("That took too many steps. Try a narrower question.");
  }

  // ---- panel ----
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;   // never HTML from a model or the catalogue
    return node;
  };
  const link = (href, className, text) => { const a = el("a", className, text); a.href = href; return a; };

  const style = el("style");
  style.textContent = `
  #edc-launch{position:fixed;right:1.25rem;bottom:1.25rem;z-index:80;display:flex;align-items:center;gap:.7rem;min-height:3.6rem;border:1px solid #10120E;border-radius:1.1rem;background:linear-gradient(#2E3228,#10120E 60%);color:#fff;padding:.5rem 1.4rem .5rem .55rem;font:600 1.05rem var(--text);cursor:pointer;box-shadow:0 0 0 4px rgb(108 191 46/.35),0 18px 36px -12px rgb(0 0 0/.55);transition:translate .4s cubic-bezier(.22,1,.36,1),box-shadow .4s}
  #edc-launch:hover{translate:0 -3px;box-shadow:0 0 0 6px rgb(108 191 46/.5),0 22px 40px -12px rgb(0 0 0/.55)}
  #edc-launch i{position:relative;width:2.6rem;height:2.6rem;border-radius:.75rem;background:linear-gradient(140deg,#8BD85F,#2F8A14);flex:none}
  #edc-launch i::before,#edc-launch i::after{content:"";position:absolute;left:.8rem;width:1rem;height:1rem;border-radius:50%}
  #edc-launch i::before{top:.5rem;background:#fff}
  #edc-launch i::after{bottom:.5rem;background:rgb(255 255 255/.65)}
  body:has(#tray:not([hidden])) #edc-launch{bottom:calc(var(--tray-h,5rem) + 1.5rem)}
  #edc-panel{position:fixed;right:1.25rem;bottom:1.25rem;z-index:90;width:min(27rem,calc(100vw - 2rem));height:min(42rem,calc(100dvh - 2.5rem));display:flex;flex-direction:column;background:var(--card);color:var(--text-1);border:1px solid var(--border);border-radius:1.4rem;box-shadow:0 24px 70px -14px rgb(0 0 0/.45);overflow:hidden;transform-origin:calc(100% - 3rem) calc(100% - 2rem)}
  #edc-panel[hidden],#edc-launch[hidden]{display:none}
  #edc-panel header{display:flex;align-items:center;gap:.25rem;padding:1rem .85rem 1rem 1.25rem;background:#14170F;color:#fff}
  #edc-panel h2{flex:1;font:500 1.35rem var(--display);margin:0}
  #edc-panel header button{background:none;border:0;border-radius:99px;color:#fff;font:600 .85rem var(--text);padding:.45rem .7rem;cursor:pointer}
  #edc-panel header button:hover{background:rgb(255 255 255/.18)}
  #edc-panel header :focus-visible{outline-color:#fff}
  #edc-log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:1.25rem;display:flex;flex-direction:column;gap:1rem;font-size:.95rem;line-height:1.55}
  #edc-log>*{flex:none}
  .edc-welcome{font:500 1.55rem/1.25 var(--display);margin:0}
  .edc-starters{display:grid;gap:.5rem}
  .edc-starters button{text-align:left;background:var(--raised);color:var(--text-1);border:1px solid var(--border);border-radius:.8rem;padding:.75rem .9rem;font:500 .92rem var(--text);cursor:pointer}
  .edc-starters button:hover,.edc-card:hover{border-color:var(--accent)}
  .edc-you{align-self:flex-end;max-width:85%;background:var(--accent);color:var(--on-accent);border-radius:1rem 1rem .25rem 1rem;padding:.65rem .9rem;margin:0;overflow-wrap:anywhere}
  .edc-answer{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
  .edc-status{margin:0;color:var(--text-2)}
  .edc-error{margin:0;border:1px solid var(--border);border-radius:.8rem;padding:.75rem .9rem}
  .edc-cards{display:grid;gap:.5rem}
  .edc-card{display:block;background:var(--bg);border:1px solid var(--border);border-radius:.8rem;padding:.7rem .9rem;text-decoration:none;color:var(--text-1)}
  .edc-card small{display:block;color:var(--text-2);font-size:.8rem}
  .edc-card strong{display:block;font:500 1.12rem/1.3 var(--display)}
  .edc-compare{justify-self:start;color:var(--accent);font-weight:600}
  #edc-form{display:flex;align-items:flex-end;gap:.5rem;padding:.75rem .85rem .5rem;border-top:1px solid var(--border)}
  #edc-input{flex:1;min-width:0;resize:none;max-height:7rem;background:var(--bg);color:var(--text-1);border:1px solid var(--border);border-radius:1.2rem;padding:.65rem .9rem;font:400 1rem/1.4 var(--text)}
  #edc-send{border:0;border-radius:99px;background:var(--accent);color:var(--on-accent);padding:.7rem 1.1rem;font:600 .92rem var(--text);cursor:pointer}
  #edc-send:disabled{opacity:.5;cursor:default}
  .edc-note{margin:0;padding:0 1rem .7rem;color:var(--text-2);font-size:.72rem;line-height:1.4}
  @media (max-width:34rem){#edc-panel{inset:0;width:auto;height:100dvh;border:0;border-radius:0}}
  @keyframes edc-rise{from{opacity:0;translate:0 14px}}
  @keyframes edc-dot{50%{opacity:.25;translate:0 -4px}}
  .edc-status::after{content:"";display:inline-block;width:.4rem;height:.4rem;margin-left:.6rem;border-radius:50%;background:var(--green);box-shadow:.65rem 0 var(--green),1.3rem 0 var(--green)}
  @media (prefers-reduced-motion:no-preference){
    .edc-starters button{animation:edc-rise .6s cubic-bezier(.22,1,.36,1) .25s backwards;transition:translate .3s,border-color .25s}
    .edc-starters button:nth-child(2){animation-delay:.33s}.edc-starters button:nth-child(3){animation-delay:.41s}.edc-starters button:nth-child(4){animation-delay:.49s}
    .edc-starters button:hover{translate:4px 0}
    .edc-you,.edc-answer,.edc-status,.edc-card,.edc-welcome{animation:edc-rise .6s cubic-bezier(.22,1,.36,1) backwards}
    .edc-card:nth-child(2){animation-delay:.1s}.edc-card:nth-child(3){animation-delay:.2s}
    .edc-status::after{animation:edc-dot .9s ease-in-out infinite}
  }
  /* liquid fill: a tilted wave rises through the button and the colours swap */
  #edc-launch,.edc-starters button,#edc-send,#edc-panel header button{position:relative;isolation:isolate;overflow:hidden;--ink:var(--accent);--on-ink:var(--on-accent)}
  #edc-launch{position:fixed;--ink:#F8F8F5;--on-ink:#10120E}
  #edc-send{--ink:var(--raised);--on-ink:var(--text-1)}
  #edc-panel header button{--ink:#fff;--on-ink:#10120E}
  :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button)::before,
  :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button)::after{content:"";position:absolute;z-index:-1;left:50%;top:115%;width:125%;min-width:9rem;aspect-ratio:1;translate:-50% 0;border-radius:43%;pointer-events:none;background:#8BD85F}
  :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button)::after{background:var(--ink)}
  @media (hover:hover){
    :is(#edc-launch,.edc-starters button,#edc-send:enabled,#edc-panel header button):hover{color:var(--on-ink)}
    :is(#edc-launch,.edc-starters button,#edc-send:enabled,#edc-panel header button):hover::before,
    :is(#edc-launch,.edc-starters button,#edc-send:enabled,#edc-panel header button):hover::after{top:50%;translate:-50% -50%}
  }
  :is(#edc-launch,.edc-starters button,#edc-send:enabled,#edc-panel header button):focus-visible{color:var(--on-ink)}
  :is(#edc-launch,.edc-starters button,#edc-send:enabled,#edc-panel header button):focus-visible::before,
  :is(#edc-launch,.edc-starters button,#edc-send:enabled,#edc-panel header button):focus-visible::after{top:50%;translate:-50% -50%}
  @media (prefers-reduced-motion:no-preference){
    @keyframes edc-swell{to{rotate:360deg}}
    #edc-launch{transition:translate .4s cubic-bezier(.22,1,.36,1),box-shadow .4s,color .35s .15s}
    #edc-send,#edc-panel header button{transition:color .35s .15s}
    .edc-starters button{transition:translate .3s,border-color .25s,color .35s .15s}
    :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button)::before{transition:top .65s cubic-bezier(.3,.8,.3,1),translate .65s cubic-bezier(.3,.8,.3,1)}
    :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button)::after{transition:top .75s cubic-bezier(.3,.8,.3,1) .1s,translate .75s cubic-bezier(.3,.8,.3,1) .1s}
    :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button):is(:hover,:focus-visible)::before{animation:edc-swell 2.6s linear infinite}
    :is(#edc-launch,.edc-starters button,#edc-send,#edc-panel header button):is(:hover,:focus-visible)::after{animation:edc-swell 3.4s linear infinite reverse}
  }`;
  document.head.append(style);

  const launch = el("button", "", "Ask EDC");
  launch.prepend(el("i"));
  launch.id = "edc-launch"; launch.type = "button";
  const panel = el("section"); panel.id = "edc-panel"; panel.hidden = true;
  panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "EDC assistant");
  panel.innerHTML = `<header><h2>Ask EDC</h2><button type="button" data-do="reset">New chat</button><button type="button" data-do="close">Close</button></header>
    <div id="edc-log" aria-live="polite"></div>
    <form id="edc-form"><textarea id="edc-input" rows="1" maxlength="600" aria-label="Your message" placeholder="Ask about a perfume"></textarea><button id="edc-send">Send</button></form>
    <p class="edc-note">Answers come from the EDC catalogue and can still be wrong. Messages are processed by Google Gemini, which may use them to improve its products, so leave out personal details.</p>`;
  document.body.append(launch, panel);
  const log = panel.querySelector("#edc-log"), input = panel.querySelector("#edc-input"),
    send = panel.querySelector("#edc-send"), form = panel.querySelector("#edc-form");
  let pending = null;

  const STARTERS = [["Find a fragrance", "Find me a perfume with "], ["Recommend something similar", "Something similar to "],
    ["Explore fragrance notes", "Show me perfumes with the note "], ["Compare two perfumes", "Compare "]];
  function welcome() {
    const starters = el("div", "edc-starters");
    for (const [label, start] of STARTERS) {
      const b = el("button", "", label); b.type = "button";
      b.addEventListener("click", () => { input.value = start; grow(); input.focus(); });
      starters.append(b);
    }
    log.replaceChildren(el("p", "edc-welcome", "Welcome to EDC. What fragrance are you looking for?"), starters);
  }

  // the panel grows out of the button and folds back into it
  const SILK = "cubic-bezier(.22,1,.36,1)";
  const shut = { opacity: 0, transform: "translateY(24px) scale(.86)", clipPath: "inset(45% 0 0 40% round 2rem)" };
  const wide = { opacity: 1, transform: "none", clipPath: "inset(0 0 0 0 round 1.5rem)" };
  const still = () => document.documentElement.dataset.still === "1" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  let moving = null;
  const open = (yes) => {
    const from = moving && !panel.hidden   // turn around from wherever it has got to
      ? (({ opacity, transform, clipPath }) => ({ opacity, transform, clipPath }))(getComputedStyle(panel)) : null;
    moving?.cancel(); moving = null;
    if (yes) {
      panel.hidden = false; panel.inert = false; launch.hidden = true;
      if (!still()) moving = panel.animate([from || shut, wide], { duration: 560, easing: SILK });
      input.focus({ preventScroll: true });
      return;
    }
    const done = () => {
      moving = null;
      panel.hidden = true; launch.hidden = false;
      if (!still()) launch.animate([{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1 }], { duration: 450, easing: SILK });
      launch.focus({ preventScroll: true });
    };
    if (still()) return done();
    panel.inert = true;
    moving = panel.animate([from || wide, shut], { duration: 380, easing: "cubic-bezier(.5,0,.75,.2)", fill: "forwards" });
    const closing = moving;
    closing.onfinish = () => { done(); closing.cancel(); };
  };
  const grow = () => { input.style.height = "auto"; input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`; };

  function answer(text) {
    const marker = text.match(/^\s*SHOW:(.*)$/im);
    const body = text.replace(/^\s*SHOW:.*$/gim, "").replace(/\*\*|__|`|^#+\s*/gm, "").replace(/^\s*\*\s+/gm, "• ").trim();
    const ids = marker ? marker[1].split(",").map((x) => x.trim())
      : [...known.values()].filter((p) => body.includes(p.name)).map((p) => p.scento_id);
    const shown = [...new Set(ids)].map((id) => known.get(id)).filter(Boolean).slice(0, SHOWN);
    const nodes = [el("p", "edc-answer", body)];
    if (shown.length) {
      const cards = el("div", "edc-cards");
      for (const p of shown) {
        const card = link(`#/perfume/${encodeURIComponent(p.scento_id)}`, "edc-card");
        card.append(el("small", "", p.brand), el("strong", "", p.name),
          el("small", "", [p.release_year, p.accords.slice(0, 3).join(", ")].filter(Boolean).join(" · ")));
        cards.append(card);
      }
      if (shown.length > 1 && shown.length <= 4) {
        cards.append(link(`#/compare?p=${shown.map((p) => encodeURIComponent(p.scento_id)).join(",")}`, "edc-compare", "Compare side by side"));
      }
      nodes.push(cards);
    }
    return nodes;
  }

  const DOING = { search_perfumes: "Searching the catalogue", find_perfumes: "Filtering the catalogue",
    get_perfume: "Reading the record", similar_perfumes: "Scoring similar perfumes", compare_perfumes: "Comparing" };

  async function submit(question) {
    if (pending || !question) return;
    if (!history.length) log.querySelectorAll(".edc-welcome,.edc-starters").forEach((n) => n.remove());
    const mine = el("p", "edc-you", question), status = el("p", "edc-status", "Thinking…");
    log.append(mine, status); log.scrollTop = log.scrollHeight;
    input.value = ""; grow(); send.disabled = true;
    pending = new AbortController();
    const current = pending;
    const timer = setTimeout(() => current.abort("slow"), 60000);
    try {
      const reply = await ask(question, (tool) => { status.textContent = `${DOING[tool] || "Working"}…`; }, current.signal);
      if (current !== pending) return;   // the chat was reset meanwhile
      status.replaceWith(...answer(reply));
    } catch (e) {
      if (current !== pending) return;
      status.className = "edc-error";
      status.textContent = current.signal.aborted ? "That took too long. Please try again." : e.message;
      input.value = question; grow();
    } finally {
      clearTimeout(timer);
      if (current === pending) { pending = null; send.disabled = false; }
    }
    log.scrollTop += mine.getBoundingClientRect().top - log.getBoundingClientRect().top - 12;
  }

  launch.addEventListener("click", () => open(true));
  panel.addEventListener("click", (e) => {
    const action = e.target.closest("[data-do]")?.dataset.do;
    if (action === "close") open(false);
    if (action === "reset") {
      pending?.abort(); pending = null; history = []; known.clear(); send.disabled = false; input.value = ""; grow(); welcome();
    }
    // on phones the panel covers the page, so get out of the way of the link
    if (e.target.closest("a") && matchMedia("(max-width:34rem)").matches) open(false);
  });
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") open(false); });
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(input.value.trim()); });
  welcome();
})();
