# Decision log

| Decision | Reason | Rejected |
|---|---|---|
| Gemini, not the OpenAI API in the spec | Has a free tier | OpenAI is billed |
| Tools run in the browser | Catalogue and engine are already there | Loading 8.7 MB in the Worker; a hosted database |
| Model picks tools | Understands follow-ups | Searching each word of the question, which returned unrelated perfumes |
| Flash-Lite model | Light task, three or so calls per question | Larger Flash model |
| No model training or embeddings | Facts come from records | A trained model would invent facts |
| Cards built from records | Perfume details cannot be invented there | Model-written links |
| Chat only on the hosted build | The Worker accepts only that origin | Adding it to the local server |

## Known limits
- Answer sentences can still be wrong or stray from the catalogue.
- Free-tier limits can stop the chat, and Google may use messages to improve its products.
- Many records lack a concentration, family or perfumer.
- The same perfume can appear in several versions.
- Rate limits are approximate, and the origin check can be faked outside browsers.

## Next steps (not built)
- Record real questions that fail and adjust the instructions or tools.
- Add a bot check (Cloudflare Turnstile) if the endpoint is abused.
