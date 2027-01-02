# AI Dispatch

**Your independent AI dispatch — updated automatically with zero backend, zero login, and zero tracking.**

Live Web App & PWA: **[ketankapale8.github.io/ai-dispatch](https://ketankapale8.github.io/ai-dispatch/)**  
Browser Extensions: **[Firefox Add-ons](https://addons.mozilla.org/en-GB/firefox/addon/ai-dispatch/)** *(live)* · **Microsoft Edge Add-ons** *(in review)*

---

## Why AI Dispatch?

Most AI feeds force you to bounce between 10 tabs, algorithmic timelines, and cluttered email newsletters. **AI Dispatch** brings every high-signal AI source into one calm, classic broadsheet newspaper — built to read fast and finish cleanly.

- **Zero accounts, zero database, zero telemetry:** everything runs locally inside your browser or from a static CDN-cached `edition.json`.
- **6 dedicated AI sections:**
  - **AI News** — OpenAI News, Hugging Face Blog, Google AI Blog, MIT Tech Review AI, Simon Willison, TechCrunch AI, The Verge AI, Ars Technica AI, Wired AI, MarkTechPost, NVIDIA Blog, Berkeley AI Research
  - **HN Discussed** — live Hacker News AI discussions (Algolia + Firebase fallback) with upvotes and comment links
  - **GitHub Repos** — active LLM, agent, MCP, RAG, inference, and diffusion repos with star counts and language
  - **Papers** — Hugging Face Daily Papers + arXiv `cs.AI`, `cs.CL`, `cs.LG`, `cs.CV`, `stat.ML` (cleaned abstracts)
  - **Podcasts** — The AI Daily Brief, The Cognitive Revolution, Frontier AI, AI For The Rest Of Us, Last Week in AI Podcast, No Priors, Practical AI, TWIML AI Podcast, Latent Space Podcast, ML Street Talk, Hard Fork (with inline MP3 player)
  - **Newsletters** — Latent Space, Interconnects, Ahead of AI, One Useful Thing, Import AI, Last Week in AI, AI Snake Oil, AWS Machine Learning, KDnuggets
- **Daily Picks Shelf:** highlights a **Repo of the Day**, **Paper of the Day**, and **Listen of the Day** without duplicating them in the front-page grid.
- **Role Lens (`All Readers` · `Builders` · `Researchers` · `Founders`):** instant deterministic re-ranking with zero login and zero LLM overhead.
- **`N new since last visit`:** tracks your last visit locally so returning readers immediately see only what arrived since they checked in.
- **One-click `Copy Top 5`:** copies today's Top 5 AI signals + Daily Picks formatted cleanly for Slack, WhatsApp, Teams, or Markdown.
- **15-day rolling local archive + Search:** fast client-side filtering across titles, summaries, sources, authors, and languages, plus permanent local bookmarks (`Saved`).
- **Light & dark newsprint themes**, classic broadsheet pagination, and mobile-ready PWA support (**Add to Home Screen** on Android/iOS).

---

## Web App vs. Browser Extension

| Feature | Web / PWA (GitHub Pages) | Extension (Firefox / Edge) |
| :--- | :--- | :--- |
| **Access** | Any browser or phone | One-click toolbar popup + full tab |
| **Refresh schedule** | Every ~45 min (GitHub Actions) | Every 15 min (configurable) |
| **Custom RSS feeds** | Suggest via GitHub Issues | Add/toggle/delete in Settings |
| **Full Reader View (`@mozilla/readability`)** | — *(browser CORS)* | On-demand, strictly client-side |
| **Optional BYOK Cloud AI** | — | Groq / Gemini / OpenRouter / Custom |
| **Bookmarks, Search & Themes** | `localStorage` | `chrome.storage.local` |

---

## How It Works (Zero Server Cost)

```text
37 public RSS/Atom/Podcast feeds + HN + GitHub + HF Daily Papers
                │
                ▼
   scripts/build-web-edition.mjs   (or MV3 background worker)
   • fast-xml-parser (entity-safe, zero DOMParser)
   • Jaccard title deduplication & cross-source clustering
   • Deterministic Smart Ranking (freshness + signals + diversity)
   • 15-day rolling archive (120-day window for podcasts/newsletters)
                │
                ├──► GitHub Actions cron (*/45 * * * *) ──► dist-web/edition.json ──► GitHub Pages ($0)
                └──► Extension MV3 bundle               ──► dist/ (Edge) & dist-firefox/ (Firefox)
```

---

## Local Development

**Requirements:** Node.js 22+ and npm 10+

```bash
npm install

# Local UI preview (with dev-only RSS proxy so all 37 feeds load live)
npm run dev

# Build Firefox (dist-firefox/) & Edge/Chrome (dist/) MV3 extensions
npm run build

# Build static web app + fetch live dist-web/edition.json
npm run build:web

# Preview the exact static GitHub Pages build locally
npm run preview:web
```

---

## Optional AI Summaries (GitHub Actions)

The live site runs **100% without any API key** using clean local summaries and the extractive **The Gist · Key Takeaways** box. If you fork this repo and want optional AI-written 2-sentence digests for newly fetched items only:

1. Add `GEMINI_API_KEY` (or `GROQ_API_KEY` with an active free model via `AI_MODEL`) under **Settings → Secrets and variables → Actions** — use an **unbilled free-tier project with no card attached** so hitting a quota simply falls back to local summaries at **\$0.00**.
2. The workflow summarizes at most one batch of *brand-new* unsummarized items per scheduled run — visitors never trigger API calls and never see the key.

---

## Suggest a Source or Report a Bug

Have a favorite AI blog, newsletter, research feed, or podcast?  
**[Open a Source Suggestion Issue →](https://github.com/ketankapale8/ai-dispatch/issues/new?title=Source%20suggestion%3A%20&body=Source%20name%3A%0AFeed%20URL%3A%0ASection%20(AI%20News%2C%20Newsletters%2C%20Papers%2C%20Podcasts)%3A%0A)**

---

## Privacy, Attribution & BYOK Security

- **Zero tracking:** no analytics, cookies, accounts, or backend storage.
- **Fair attribution:** all headlines display short RSS excerpts only and link directly to the original publisher.

### Extension BYOK (Bring Your Own Key) — How It Works

BYOK AI curation is **strictly opt-in and off by default**. The Firefox and Edge extensions run completely token-free out of the box.

If you choose to add your own API key in the extension settings:

- **Zero middleman:** your key is sent directly from your browser (`Authorization: Bearer ...`) to the exact endpoint you selected (`groq`, `gemini`, `openrouter`, or your custom URL). You can verify this anytime in DevTools (`F12` → Network).
- **Local-only storage (never synced):** stored in `chrome.storage.local` on that single device — never `chrome.storage.sync`.
- **No personal data sent:** only **public RSS titles, source names, and excerpts** are sent to your AI provider — never bookmarks, read history, cookies, or browsing activity.
- **Honest limitation:** `chrome.storage.local` is **unencrypted on disk** inside your browser profile (standard for client-side extensions), and your chosen AI provider's own privacy policy applies once prompts leave your device.

**4 quick safety habits for BYOK users:**
1. Use a **dedicated, free-tier key with no credit card** — worst case if leaked is \$0 and a one-click revoke.
2. If using a paid key (e.g., OpenRouter), set a **hard monthly spend cap** (\$1–\$5).
3. Skip BYOK on **shared or public computers**.
4. Inspect **DevTools → Network** anytime to confirm calls go only to your configured endpoint.

Licensed under the [MIT License](LICENSE). Developed and maintained by **[Ketan Kapale](https://ketankapale.netlify.app/)**.
