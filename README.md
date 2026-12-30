# AI Dispatch

Your independent AI dispatch on the New Tab page — updated every 15 minutes. Built with **Vite + React + TypeScript + Tailwind CSS** as a Manifest V3 extension for **Firefox Add-ons (free)** and **Microsoft Edge Add-ons (free)** — plus unpacked Chrome.

## Features

- **Classic Broadsheet + Infinite Scroll**: Warm light/dark newsprint palette, editorial serif typography, lead story spotlight, responsive 3-column hairline grid, and smooth infinite scrolling across **hundreds of live AI items** per section.
- **15-Minute Auto-Refresh & 15-Day Rolling Archive**: Refreshes automatically every **15 minutes** (configurable up to daily), merges live signals (HN points/comments, GitHub stars, corroboration) in place, trims `fullExcerpt` past the latest 150 items to stay tiny in `chrome.storage.local`, and auto-prunes items older than 15 days (bookmarks stay saved permanently). Includes a fast **Search 15-day archive** bar.
- **Dedicated AI Sections (Zero Keys Required, 31 RSS Feeds + 3 Live APIs)**:
  - **AI News** — OpenAI News, Hugging Face Blog, MIT Tech Review AI, Google AI Blog, Simon Willison, TechCrunch AI, The Verge AI, Ars Technica AI, VentureBeat AI, Wired AI, MarkTechPost, Berkeley AI Research
  - **HN Discussed** — Live Hacker News AI stories via parallel HN Algolia queries (up to 120 unique discussions with upvotes & comment links)
  - **GitHub Repos** — Active LLM / AI-agent / MCP / RAG / inference repositories via GitHub Search API (up to 110 repos with stars & language)
  - **Papers** — Hugging Face Daily Papers (up to 100) + arXiv `cs.AI`, `cs.CL`, `cs.LG`, `cs.CV`, `stat.ML`
  - **Podcasts** — Practical AI, TWIML AI, Latent Space Podcast, ML Street Talk, Gradient Dissent, Hard Fork (with inline HTML5 audio player)
  - **Newsletters** — Latent Space, Interconnects, Ahead of AI, One Useful Thing, Import AI, Last Week in AI, AI Snake Oil, KDnuggets
- **Smart Local Ranking & Clustering**: Merges duplicate coverage across sources (attaching HN points/comments onto matching lab blog posts), boosts corroborated & high-signal items, balances section diversity, and downranks clickbait.
- **In-App Story Reader**: Click any story to open a calm reader page with RSS excerpts, inline podcast audio playback, bookmarks (`Saved`), related stories, and an on-demand **Mozilla Readability** local Reader View (strictly client-side, never bypasses paywalls).
- **Optional Cloud AI (BYOK)**: Works completely without AI. Optionally enable a fast free-tier key (**Groq**, **Google Gemini**, **OpenRouter**, or any custom OpenAI-compatible cloud endpoint) for AI batch scoring, digests, and the per-story **AI Reading Lens** (*Explain Simply*, *3 Key Takeaways*, *What to Build*).
- **Privacy First**: Zero developer backend, zero analytics, zero tracking. Everything stays in `chrome.storage.local`.

## Build

```bash
npm install
npm run build
```

Emits two store-ready bundles:

- `dist/` — **Microsoft Edge Add-ons** (and unpacked Chrome) using MV3 `background.service_worker`
- `dist-firefox/` — **Firefox Add-ons (AMO)** using MV3 `background.scripts` and `browser_specific_settings.gecko` (including `data_collection_permissions: { required: ["none"] }`)

## Local Testing

- **Firefox (free to publish):** open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist-firefox/manifest.json`.
- **Microsoft Edge (free to publish):** open `edge://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/`.
- **Chrome (local unpacked):** open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/`.

> Note: `npm run dev` opens a localhost UI preview fetching CORS-friendly public APIs (HN, GitHub, HF Papers). Full RSS/Podcast feeds and on-demand Readability Reader View require loading the compiled extension (`dist-firefox/` or `dist/`) because regular web tabs block cross-site fetching.

## Before Publishing

1. Update `"id"` in `public/manifest.firefox.json` to your own unique add-on ID (e.g. `ai-dispatch@yourdomain.com`).
2. Update `FEEDBACK_URL` in `src/shared/defaults.ts` to your Google Form or GitHub Issues URL.
3. Run `npm run build` and zip the contents of each folder (not the wrapping folder itself):
   ```powershell
   Compress-Archive -Path dist-firefox\* -DestinationPath ai-dispatch-firefox.zip -Force
   Compress-Archive -Path dist\* -DestinationPath ai-dispatch-edge.zip -Force
   ```
4. Upload free at **Firefox AMO** (`https://addons.mozilla.org/developers/`) and **Microsoft Edge Partner Center** (`https://partner.microsoft.com/dashboard/microsoftedge/overview`).
