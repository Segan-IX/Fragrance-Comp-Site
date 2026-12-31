// node test.mjs  (no network or key needed)
import assert from 'node:assert/strict';
import worker from './src/index.js';

const env = { GEMINI_API_KEY: 'test-only' };
const ask = (body, origin = 'https://segan-ix.github.io', extra = env) => worker.fetch(
  new Request('https://w.example', { method: 'POST', headers: { Origin: origin }, body: typeof body === 'string' ? body : JSON.stringify(body) }), extra);
const hello = { contents: [{ role: 'user', parts: [{ text: 'hello' }] }] };
let sent, google = () => Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: 'hi' }] } }] });
globalThis.fetch = async (url, options) => { sent = { url, body: JSON.parse(options.body) }; return google(); };
console.error = () => {};

assert.equal((await ask(hello, 'https://evil.example')).status, 403);
assert.equal((await ask('not json')).status, 400);
assert.equal((await ask({ contents: [] })).status, 400);
assert.equal((await ask({ contents: [{ role: 'user', parts: [{ inlineData: {} }] }] })).status, 400);
assert.equal((await ask({ contents: [{ role: 'user', parts: [{ text: 'x'.repeat(700) }] }] })).status, 400);
assert.equal((await ask('x'.repeat(130_000))).status, 413);
assert.equal((await ask(hello, undefined, { ...env, PER_VISITOR: { limit: async () => ({ success: false }) } })).status, 429);
assert.equal((await ask(hello, undefined, {})).status, 503);
assert.deepEqual((await (await ask(hello)).json()).content.parts, [{ text: 'hi' }]);
assert.ok(sent.body.systemInstruction && sent.body.tools[0].functionDeclarations.length === 5);
google = () => Response.json({ error: { message: 'secret detail' } }, { status: 429 });
assert.equal((await ask(hello)).status, 429);
google = () => Response.json({ error: { message: 'secret detail' } }, { status: 400 });
assert.ok(!(await (await ask(hello)).text()).includes('secret'));
google = () => { throw new Error('offline'); };
assert.equal((await ask(hello)).status, 502);
console.log('Worker tests passed');
