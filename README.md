# AI Style Analyzer — Figma Plugin

Select multiple image layers in Figma → it sends all of them to your own backend → Claude finds
the visual style traits that are *consistent across the set* (ignoring what each image individually
depicts) → returns a ready-to-use AI image-generation prompt describing that shared style → copy it.

Works with a single image too, but the real value is 2+ images — that's what lets it separate
"this is your style" from "this is just what happened to be in one photo."

Two pieces:
- `manifest.json` + `src/` — the actual Figma plugin
- `server/` — a tiny Node backend that holds your API key and calls Claude

## 1. Get an Anthropic API key

You'll need an API key from [console.anthropic.com](https://console.anthropic.com) (separate from
your claude.ai login). Note: this plugin calls the API directly, so usage is billed per request —
not covered by a claude.ai subscription.

## 2. Run the backend

```bash
cd server
npm install
cp .env.example .env
```

Open `.env` and paste your key into `ANTHROPIC_API_KEY`. Then:

```bash
npm start
```

You should see `Style analyzer backend running on http://localhost:3001`. Leave this running
while you use the plugin.

Quick check it's alive: `curl http://localhost:3001/health` → `{"ok":true}`

## 3. Build the plugin

```bash
cd ..                # back to figma-style-analyzer/
npm install
npm run build
```

This compiles `src/code.ts` → `code.js` using esbuild (fast, no config headaches). Run
`npm run watch` instead if you want it to rebuild automatically while you edit.

## 4. Load it into Figma

1. Open the **Figma desktop app** (plugin dev import isn't available in the browser).
2. Go to **Plugins → Development → Import plugin from manifest…**
3. Select `manifest.json` from this folder.
4. It'll now show up under **Plugins → Development → AI Style Analyzer**.

## 5. Use it

1. Shift-click to select 2+ frames/rectangles that have image fills (a moodboard, a set of
   reference shots, a batch of past outputs — anything you want the *common style* of).
2. Run the plugin.
3. Confirm the backend URL field says `http://localhost:3001/analyze` (already the default).
4. Pick a target model (Midjourney, Flux, etc.) and prompt length.
5. Click **Analyze Shared Style** → **Copy Prompt**.

A single image still works (it just falls back to describing that one image's style), but the
plugin is built around finding what a *set* has in common — mismatched subjects, same lighting/
palette/rendering approach, is exactly what it's designed to isolate.

## Notes & things worth knowing

- **Why a backend at all?** Figma plugin code ships to every user who installs it — if you called
  the Anthropic API directly from the plugin, your API key would be sitting in plain sight in the
  bundle. The backend is what keeps it private.
- **`networkAccess` in `manifest.json`**: Figma plugins must declare every domain they talk to.
  `devAllowedDomains` covers your `localhost:3001` while developing. When you deploy the backend
  somewhere real (Render, Railway, a Cloudflare Worker, etc.), add that URL to `allowedDomains` and
  update the backend URL field in the plugin UI accordingly.
- **Plugin `id`** in `manifest.json` is a placeholder — Figma will assign/validate this when you
  publish; fine to leave as-is for local development.
- **Image formats**: the plugin sniffs PNG/JPEG/GIF from the byte signature; that covers what
  Figma stores for image fills.
- **Costs**: each analysis is one Claude API call carrying all selected images — still cheap per
  call, but a 6-image request costs more tokens than a 1-image one. The plugin caps requests at
  6 images (`MAX_IMAGES` in `src/ui.html` and `server/index.js`) to keep this predictable; raise
  it if you want, but more images = more tokens = slower + pricier per analysis.
- **Extending it**: the "nice features" from the original plan — style tags, confidence scores,
  negative prompts — are straightforward additions to `server/index.js`'s system prompt (ask the
  model to return structured JSON instead of plain text) and a bit more UI in `src/ui.html`. Happy
  to build any of those out next.

## Project structure

```
figma-style-analyzer/
├── manifest.json
├── package.json          # plugin build (esbuild)
├── tsconfig.json
├── src/
│   ├── code.ts            # runs in Figma's sandbox — selection + image extraction
│   └── ui.html             # plugin panel UI (vanilla JS, no framework needed here)
└── server/
    ├── package.json
    ├── index.js            # Express backend, calls Claude vision
    └── .env.example
```
