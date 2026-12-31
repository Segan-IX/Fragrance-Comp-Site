/* EDC database-only assistant. Load after engine.js and app.js. */
(() => {
  const WORKER_URL = "https://edc-fragrance-assistant.sganyuiemensah.workers.dev";
  const style = document.createElement('style');
  style.textContent = `
  #edc-chat-launch{position:fixed;right:1.4rem;bottom:1.4rem;z-index:80;border:1px solid var(--border);border-radius:99px;background:var(--accent);color:var(--on-accent);padding:.85rem 1.2rem;font:600 .95rem var(--text);cursor:pointer;box-shadow:0 8px 28px #0003}
  #edc-chat{position:fixed;right:1.4rem;bottom:5.7rem;z-index:80;width:min(390px,calc(100vw - 2rem));height:min(570px,calc(100dvh - 8rem));display:flex;flex-direction:column;background:var(--card);color:var(--text-1);border:1px solid var(--border);border-radius:1rem;box-shadow:0 16px 50px #0005;overflow:hidden}
  #edc-chat[hidden]{display:none}#edc-chat header{display:flex;justify-content:space-between;align-items:center;padding:1rem;border-bottom:1px solid var(--border)}#edc-chat header strong{font:500 1.25rem var(--display)}#edc-chat header button{background:none;border:0;color:inherit;font-size:1.3rem;cursor:pointer}
  #edc-chat-log{flex:1;overflow:auto;padding:1rem;display:flex;flex-direction:column;gap:.8rem}#edc-chat-log .msg{max-width:90%;padding:.75rem .9rem;border:1px solid var(--border);border-radius:.8rem;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.92rem}#edc-chat-log .user{align-self:flex-end;background:var(--raised)}#edc-chat-log .assistant{align-self:flex-start;background:var(--bg)}
  #edc-chat-form{display:flex;gap:.5rem;padding:.8rem;border-top:1px solid var(--border)}#edc-chat-input{min-width:0;flex:1;background:var(--bg);color:var(--text-1);border:1px solid var(--border);border-radius:2rem;padding:.7rem .9rem}#edc-chat-form button{border:0;border-radius:2rem;background:var(--accent);color:var(--on-accent);padding:0 1rem;font-weight:600;cursor:pointer}#edc-chat-note{padding:0 .9rem .7rem;color:var(--text-2);font-size:.72rem}`;
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend', `
    <button id="edc-chat-launch" type="button" aria-expanded="false">Ask EDC</button>
    <section id="edc-chat" aria-label="EDC fragrance assistant" hidden>
      <header><strong>EDC Assistant</strong><button type="button" id="edc-chat-close" aria-label="Close chat">×</button></header>
      <div id="edc-chat-log" aria-live="polite"><div class="msg assistant">Ask me about perfumes, brands, notes or comparisons in the EDC catalogue.</div></div>
      <form id="edc-chat-form"><input id="edc-chat-input" maxlength="1200" placeholder="Ask about a fragrance…" autocomplete="off" required><button>Send</button></form>
      <div id="edc-chat-note">Answers are based only on records in the EDC database. Missing data is not inferred.</div>
    </section>`);
  const panel = document.getElementById('edc-chat'), launch = document.getElementById('edc-chat-launch');
  const log = document.getElementById('edc-chat-log'), input = document.getElementById('edc-chat-input');
  const add = (text, who) => { const el = document.createElement('div'); el.className = `msg ${who}`; el.textContent = text; log.append(el); log.scrollTop = log.scrollHeight; };
  const open = (yes) => { panel.hidden = !yes; launch.setAttribute('aria-expanded', String(yes)); if (yes) input.focus(); };
  launch.addEventListener('click', () => open(panel.hidden));
  document.getElementById('edc-chat-close').addEventListener('click', () => open(false));

  // Reuse the browser-side EDC engine API; do not reimplement its search/scoring.
  async function getContext(question) {
    const terms = question.match(/[\p{L}\p{N}][\p{L}\p{N}'-]{2,}/gu) || [];
    const unique = [...new Set(terms)].slice(0, 5);
    const batches = await Promise.all(unique.map(term => window.api(`/search?q=${encodeURIComponent(term)}&limit=5`).catch(() => ({ results: [] }))));
    const byId = new Map();
    batches.flatMap(x => x.results || []).forEach(p => byId.set(p.scento_id, p));
    // Expand compact search summaries to full public perfume records.
    const full = await Promise.all([...byId.keys()].slice(0, 12).map(id => window.api(`/perfume/${encodeURIComponent(id)}`).catch(() => null)));
    return full.filter(Boolean).map(p => ({
      scento_id: p.scento_id, name: p.name, brand: p.brand, concentration: p.concentration,
      family: p.family, release_year: p.release_year, gender: p.gender, accords: p.accords || [],
      perfumers: p.perfumers || [], notes: p.notes || {}, source: p.label || p.attribution || null,
      page_url: `https://segan-ix.github.io/Fragrance-Comp-Site/#/perfume/${encodeURIComponent(p.scento_id)}`
    }));
  }
  document.getElementById('edc-chat-form').addEventListener('submit', async e => {
    e.preventDefault(); const question = input.value.trim(); if (!question) return;
    add(question, 'user'); input.value = ''; const send = e.submitter; send.disabled = true; send.textContent = '…';
    const waiting = document.createElement('div'); waiting.className = 'msg assistant'; waiting.textContent = 'Searching the EDC catalogue…'; log.append(waiting);
    try {
      if (typeof window.api !== 'function') throw new Error('EDC catalogue engine is unavailable.');
      const records = await getContext(question);
      if (!records.length) { waiting.textContent = 'I could not find matching records in the EDC catalogue. Try a perfume name, brand or note.'; return; }
      const response = await fetch(WORKER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: question, records }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Assistant request failed.');
      waiting.textContent = result.answer || 'No answer was returned.';
    } catch (err) { waiting.textContent = `Sorry, the assistant is unavailable. ${err.message}`; }
    finally { send.disabled = false; send.textContent = 'Send'; log.scrollTop = log.scrollHeight; }
  });
})();
