# Architecture

```mermaid
flowchart LR
  V[Visitor] --> W[Chat panel<br/>docs/chat-widget.js]
  W -->|conversation| C[Cloudflare Worker<br/>holds the key, rules and limits]
  C -->|conversation + rules + tool list| G[Google Gemini]
  G -->|answer, or a tool request| C --> W
  W -->|runs the tool| E[docs/engine.js]
  E --> D[(docs/data.json)]
```

| Part | Where it runs | Job |
|---|---|---|
| Chat panel and tools (`pages/chat-widget.js`) | Visitor's browser | Interface, history, runs tools |
| Catalogue engine (`pages/engine.js`) | Visitor's browser | Search, filter, compare, similarity |
| Worker (`worker/src/index.js`) | Cloudflare | Keeps the key secret, sets the rules, limits use |
| Model (Gemini) | Google | Chooses tools and words the answer |
| PostgreSQL, FastAPI | Developer's PC only | Building `data.json` |

## One question, step by step

1. The panel sends the conversation to the Worker.
2. The Worker checks it, adds the instructions and tool list, and calls Gemini.
3. Gemini asks for a tool, for example `search_perfumes`.
4. The browser runs it on the catalogue and sends the result back through the Worker.
5. This repeats (at most five model calls) until Gemini answers in words.
6. The panel shows the text, plus cards built from the catalogue records.

## Why

- The catalogue is already in the browser, so no database or second copy is needed.
- The existing engine is reused directly.
- The Worker stays small: it never loads the 8.7 MB catalogue.
- If the Worker or Gemini is down, only the chat is affected.
