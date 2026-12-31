# Maintenance and troubleshooting

| To change | Edit | Then |
|---|---|---|
| AI instructions | `INSTRUCTIONS` in `worker/src/index.js` | `npm run deploy` |
| A tool | Declare it in `TOOLS` (Worker), implement it in `pages/chat-widget.js` | deploy and rebuild |
| Model | `GEMINI_MODEL` in `worker/wrangler.toml` | `npm run deploy` |
| Catalogue | The database | `python build_pages.py`, commit, push |
| Chat design | `pages/chat-widget.js` | rebuild, commit, push |

Edit files in `pages/` and `static/`, never the generated copies in `docs/`.

## Troubleshooting
- **See errors:** `npx wrangler tail` in `worker`, then send a message.
- **"Free AI limit":** check your limits in Google AI Studio.
- **"AI service had a problem":** the tail shows Google's message. Check the model name and key.
- **"Can't be reached":** the Worker is not deployed, or its address differs from `WORKER`.
- **Old panel still showing:** press Ctrl+F5.

## Usage
Requests and errors: Cloudflare dashboard, Workers & Pages, the Worker, Logs and Metrics.
Model usage: Google AI Studio.
