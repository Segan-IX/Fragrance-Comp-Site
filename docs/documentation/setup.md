# Setup and deployment

**Needed:** Git, Python 3.13, Node.js 22 or later, a Cloudflare account and a Gemini API
key from Google AI Studio.

## First time only
```powershell
cd worker
npm install
npx wrangler login
npx wrangler secret put GEMINI_API_KEY   # paste the key when asked; never put it in a file
```

## Test
```powershell
cd worker
node test.mjs
```

## Deploy the Worker
```powershell
npm run deploy
```
The address it prints must match `WORKER` in `pages/chat-widget.js`.

## Publish the site
`build_pages.py` copies the chat panel into `docs/` and adds it to the page. It needs the
local database. Then:
```powershell
cd ..
$env:PGPASSWORD = (Get-Credential postgres).GetNetworkCredential().Password
python build_pages.py
git add .
git commit -m "Update site"
git push
```

## Local development
The Worker only accepts the live site's origin, so try chat changes on the live site, or
change `SITE` temporarily while running `npm run dev` and point `WORKER` at it. Put a local
key in `worker/.dev.vars` (ignored by Git). Do not deploy the temporary change.
