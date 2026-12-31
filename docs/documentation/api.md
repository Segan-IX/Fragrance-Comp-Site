# API and tools

## Worker: `POST /`

Request (from `https://segan-ix.github.io` only):

```json
{"contents": [{"role": "user", "parts": [{"text": "Notes in Dior Sauvage?"}]}], "final": false}
```

`final: true` stops further tool use and asks for an answer.

Response is Gemini's message, either text or a tool request:

```json
{"content": {"role": "model", "parts": [{"functionCall": {"name": "search_perfumes", "args": {"query": "Dior Sauvage"}, "id": "c1"}, "thoughtSignature": "..."}]}}
```

The browser replies by appending that message unchanged, then:

```json
{"role": "user", "parts": [{"functionResponse": {"name": "search_perfumes", "id": "c1", "response": {"total": 26, "perfumes": []}}}]}
```

## Validation
- 1 to 40 messages; the last from the user; at most 120,000 characters in total.
- Only text, tool calls and tool results; only the five tool names.
- A typed message is at most 600 characters.

## Errors (`{"error": "..."}`)
| Status | Meaning |
|---|---|
| 400 | Invalid request |
| 403 | Wrong origin |
| 405 | Not a POST |
| 413 | Conversation too long |
| 429 | Too many messages, or Google's limit reached |
| 502 | Gemini failed, timed out (30 s) or returned nothing |
| 503 | Key not set |

## Security
The key is a Cloudflare secret. There are no user accounts. The origin check only stops
other websites in browsers; scripts can fake it. Limits are 16 requests a minute per
visitor and 60 overall, counted per Cloudflare location, so they are approximate. A
caller who fakes the origin can still send their own conversation through, within limits.

## Tools (run in the browser)
| Tool | Input | Returns |
|---|---|---|
| `search_perfumes` | `query` | total, up to 8 records |
| `find_perfumes` | `brand`, `notes[]`, `accords[]`, `family`, `concentration`, `audience`, `perfumer`, `year_from`, `year_to` | total, up to 8 records |
| `get_perfume` | `id` | one record |
| `similar_perfumes` | `id`, `accords[]` | reference, up to 8 scored matches |
| `compare_perfumes` | `ids[]` (2 to 4) | records, shared notes, score |

Brand, note and perfumer searches are part of `find_perfumes`, so the spec's separate
`search_by_*` tools are not needed.
