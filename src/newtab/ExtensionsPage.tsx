import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Rss,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { FIREFOX_ADDON_URL } from '../shared/defaults';

interface ExtensionsPageProps {
  onBack: () => void;
}

const SITE_BASE = 'https://ketankapale8.github.io/ai-dispatch';
const REPO_URL = 'https://github.com/ketankapale8/ai-dispatch';

const COMPARISON_ROWS: Array<{
  feature: string;
  web: string;
  extension: string;
}> = [
  {
    feature: 'Where it opens',
    web: 'Any browser URL or phone PWA',
    extension: 'Toolbar popup + full tab (v1.1.0; v1.0.0 uses New Tab)',
  },
  {
    feature: 'Refresh cadence',
    web: 'Every ~45 min (auto-polls every 15 min)',
    extension: 'Every 15 min (configurable: 15m – 24h)',
  },
  {
    feature: 'Custom RSS feeds',
    web: 'Suggest via GitHub Issues',
    extension: 'Add, toggle & delete your own feeds',
  },
  {
    feature: 'Full Reader View',
    web: 'Publisher RSS excerpts only (CORS limit)',
    extension: 'On-demand Mozilla Readability locally',
  },
  {
    feature: 'Optional AI (BYOK)',
    web: 'Not included (Smart Local + The Gist)',
    extension: 'Optional Groq / Gemini / OpenRouter / Custom',
  },
  {
    feature: 'Section & API toggles',
    web: 'Fixed 6 curated AI sections',
    extension: 'Toggle HN, GitHub, HF Papers & custom topics',
  },
  {
    feature: 'Archive & bookmarks',
    web: 'Stored in browser localStorage',
    extension: 'Stored in chrome.storage.local (never synced)',
  },
  {
    feature: 'Privacy & servers',
    web: 'Static CDN JSON, zero tracking',
    extension: 'Direct browser-to-RSS, zero middleman',
  },
];

export function ExtensionsPage({ onBack }: ExtensionsPageProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts.
    }
  };

  const curlSnippet = `curl -s ${SITE_BASE}/edition.json | head -c 400`;

  return (
    <article className="press-enter mx-auto max-w-[840px] pb-10 pt-4 sm:pt-6">
      {/* Top Back Navigation */}
      <div className="mb-5 flex items-center justify-between gap-3 border-b border-rule pb-3 font-sans text-xs sm:mb-8 dark:border-rule-dark">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium uppercase tracking-[0.1em] text-ink-muted hover:text-ink sm:tracking-[0.12em] dark:text-ink-lightMuted dark:hover:text-ink-light"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="sm:hidden">Back</span>
          <span className="hidden sm:inline">Back to Front Page</span>
        </button>
        <span className="truncate text-right font-sans text-[10px] uppercase tracking-[0.12em] text-ink-muted sm:tracking-[0.14em] dark:text-ink-lightMuted">
          Extensions &amp; Open Feeds
        </span>
      </div>

      {/* Hero */}
      <header className="border-b border-rule pb-6 sm:pb-7 dark:border-rule-dark">
        <div className="mb-2 font-sans text-[10.5px] font-semibold uppercase tracking-[0.14em] text-accent sm:text-[11px] dark:text-accent-dark">
          Get AI Dispatch Everywhere
        </div>
        <h2 className="break-words font-serif text-[1.6rem] font-bold leading-[1.16] tracking-[-0.02em] sm:text-[2.45rem]">
          The same calm AI broadsheet — supercharged in your browser.
        </h2>
        <p className="mt-3 max-w-2xl font-serif text-[15.5px] leading-[1.58] text-ink/85 sm:text-[17.5px] sm:leading-[1.6] dark:text-ink-light/85">
          The web app is instant on any phone or desktop. Install the extension for faster 15-minute updates, custom RSS feeds, full local Reader View, and optional bring-your-own-key AI.
        </p>

        {/* Browser Store Cards */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <a
            href={FIREFOX_ADDON_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between border-2 border-ink bg-ink p-4 text-newsprint transition hover:opacity-92 dark:border-ink-light dark:bg-ink-light dark:text-ink"
          >
            <div className="flex items-center justify-between font-sans text-[10px] font-semibold uppercase tracking-[0.14em] opacity-80">
              <span>Live · Approved</span>
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </div>
            <div className="mt-2 font-serif text-xl font-bold leading-snug">
              Install for Firefox
            </div>
            <div className="mt-1 font-sans text-[11px] opacity-80">
              Mozilla Add-ons · Free · v1.0.0
            </div>
          </a>

          <div className="flex flex-col justify-between border border-rule bg-newsprint-alt/60 p-4 dark:border-rule-dark dark:bg-newsprint-darkAlt/60">
            <div className="flex items-center justify-between font-sans text-[10px] font-semibold uppercase tracking-[0.14em] text-accent dark:text-accent-dark">
              <span>In Store Review</span>
              <span className="border border-accent/50 px-1.5 py-0.5 text-[9.5px] dark:border-accent-dark/50">
                Coming Soon
              </span>
            </div>
            <div className="mt-2 font-serif text-xl font-bold leading-snug text-ink/75 dark:text-ink-light/75">
              Microsoft Edge Add-on
            </div>
            <div className="mt-1 font-sans text-[11px] text-ink-muted dark:text-ink-lightMuted">
              Submitted to Partner Center · Also works on Chromium once live
            </div>
          </div>
        </div>
      </header>

      {/* Honest Comparison Table (stacked cards on mobile, table on sm+) */}
      <section className="mt-7 border-b border-rule pb-7 sm:mt-8 sm:pb-8 dark:border-rule-dark">
        <h3 className="mb-4 font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
          Web App vs. Browser Extension
        </h3>

        {/* Mobile stacked comparison cards (zero horizontal scroll) */}
        <div className="divide-y divide-rule border border-rule sm:hidden dark:divide-rule-dark dark:border-rule-dark">
          {COMPARISON_ROWS.map((row) => (
            <div key={row.feature} className="space-y-2 p-3.5 font-sans text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink dark:text-ink-light">
                {row.feature}
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-[11.5px] leading-snug">
                <div className="flex flex-col">
                  <span className="text-[9.5px] uppercase tracking-[0.12em] text-ink-muted dark:text-ink-lightMuted">
                    Web / PWA
                  </span>
                  <span className="text-ink-muted dark:text-ink-lightMuted">{row.web}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent dark:text-accent-dark">
                    Firefox Extension
                  </span>
                  <span className="font-medium text-ink dark:text-ink-light">{row.extension}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop / tablet table */}
        <div className="hidden overflow-x-auto border border-rule sm:block dark:border-rule-dark">
          <table className="w-full border-collapse text-left font-sans text-xs">
            <thead>
              <tr className="border-b border-rule bg-newsprint-alt/80 text-[10.5px] uppercase tracking-[0.12em] text-ink-muted dark:border-rule-dark dark:bg-newsprint-darkAlt/80 dark:text-ink-lightMuted">
                <th className="px-4 py-3 font-semibold">Feature</th>
                <th className="px-4 py-3 font-semibold">Web / PWA</th>
                <th className="px-4 py-3 font-semibold text-accent dark:text-accent-dark">
                  Firefox Extension
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule dark:divide-rule-dark">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="align-top">
                  <td className="px-4 py-3 font-medium text-ink dark:text-ink-light">
                    {row.feature}
                  </td>
                  <td className="px-4 py-3 text-ink-muted dark:text-ink-lightMuted">
                    {row.web}
                  </td>
                  <td className="px-4 py-3 font-medium text-ink dark:text-ink-light">
                    {row.extension}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 font-sans text-[11px] leading-relaxed text-ink-muted dark:text-ink-lightMuted">
          <strong className="text-ink dark:text-ink-light">Note:</strong> Extension <strong className="text-ink dark:text-ink-light">v1.1.0</strong> (in review) switches to a toolbar icon popup so your normal New Tab stays untouched. On v1.0.0 you can restore it anytime under <strong className="text-ink dark:text-ink-light">Settings → Home → New tabs → Firefox Home</strong>.
        </p>
      </section>

      {/* Also Works Everywhere — For Readers & Builders */}
      <section className="mt-8 border-b border-rule pb-8 dark:border-rule-dark">
        <div className="mb-1 flex items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
          <Code2 className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
          <span>Also Works Everywhere · For Readers &amp; Builders</span>
        </div>
        <p className="mb-4 font-sans text-xs text-ink-muted dark:text-ink-lightMuted">
          No walled garden — read on your phone, import into any RSS app, or plug our open JSON edition straight into your own scripts or AI agents.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="border border-rule bg-newsprint-alt/40 p-4 dark:border-rule-dark dark:bg-newsprint-darkAlt/40">
            <div className="flex items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.12em]">
              <Smartphone className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
              <span>Phone &amp; Tablet App (PWA)</span>
            </div>
            <p className="mt-1.5 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
              Open this page on iOS or Android and tap <strong className="text-ink dark:text-ink-light">Share → Add to Home Screen</strong> (or <strong className="text-ink dark:text-ink-light">Install app</strong>) for a distraction-free app icon.
            </p>
          </div>

          <div className="border border-rule bg-newsprint-alt/40 p-4 dark:border-rule-dark dark:bg-newsprint-darkAlt/40">
            <div className="flex items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.12em]">
              <Rss className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
              <span>Top 25 RSS Feed</span>
            </div>
            <p className="mt-1.5 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
              Subscribe to the curated front page inside NetNewsWire, Feedly, or Reeder.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 font-sans text-[11px]">
              <a
                href="./feed.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 border border-rule px-2.5 py-1 hover:border-ink dark:border-rule-dark dark:hover:border-ink-light"
              >
                <ExternalLink className="h-3 w-3" />
                Open feed.xml
              </a>
              <button
                type="button"
                onClick={() => void handleCopy('rss', `${SITE_BASE}/feed.xml`)}
                className="inline-flex items-center gap-1 border border-rule px-2.5 py-1 hover:border-ink dark:border-rule-dark dark:hover:border-ink-light"
              >
                {copiedId === 'rss' ? <Check className="h-3 w-3 text-accent dark:text-accent-dark" /> : <Copy className="h-3 w-3" />}
                {copiedId === 'rss' ? 'Copied!' : 'Copy URL'}
              </button>
            </div>
          </div>

          <div className="border border-rule bg-newsprint-alt/40 p-4 dark:border-rule-dark dark:bg-newsprint-darkAlt/40">
            <div className="flex items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.12em]">
              <Download className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
              <span>OPML Bundle (37 AI Feeds)</span>
            </div>
            <p className="mt-1.5 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
              Take every single AI News, Paper, Newsletter, and Podcast source with you in one click.
            </p>
            <div className="mt-3">
              <a
                href="./ai-dispatch.opml"
                download="ai-dispatch.opml"
                className="inline-flex items-center gap-1.5 border border-rule px-2.5 py-1 font-sans text-[11px] hover:border-ink dark:border-rule-dark dark:hover:border-ink-light"
              >
                <Download className="h-3 w-3" />
                Download ai-dispatch.opml
              </a>
            </div>
          </div>

          <div className="border border-rule bg-newsprint-alt/40 p-4 dark:border-rule-dark dark:bg-newsprint-darkAlt/40">
            <div className="flex items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.12em]">
              <Code2 className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
              <span>Public JSON Feed</span>
            </div>
            <p className="mt-1.5 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
              Plug today&apos;s ranked edition into your own CLI, morning brief script, or AI agent — free, no key needed.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 font-sans text-[11px]">
              <button
                type="button"
                onClick={() => void handleCopy('json', `${SITE_BASE}/edition.json`)}
                className="inline-flex items-center gap-1 border border-rule px-2.5 py-1 hover:border-ink dark:border-rule-dark dark:hover:border-ink-light"
              >
                {copiedId === 'json' ? <Check className="h-3 w-3 text-accent dark:text-accent-dark" /> : <Copy className="h-3 w-3" />}
                {copiedId === 'json' ? 'Copied!' : 'Copy JSON URL'}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('curl', curlSnippet)}
                className="inline-flex items-center gap-1 border border-rule px-2.5 py-1 hover:border-ink dark:border-rule-dark dark:hover:border-ink-light"
              >
                {copiedId === 'curl' ? <Check className="h-3 w-3 text-accent dark:text-accent-dark" /> : <Copy className="h-3 w-3" />}
                {copiedId === 'curl' ? 'Copied!' : 'Copy curl'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Honest Permissions & BYOK Privacy Note */}
      <section className="mt-8 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
        <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink dark:text-ink-light">
          <ShieldCheck className="h-4 w-4 text-accent dark:text-accent-dark" />
          <span>Permissions &amp; Privacy (Plain English)</span>
        </div>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-ink dark:text-ink-light">Zero backend, zero tracking:</strong> We don&apos;t run any server, database, analytics, or account system.
          </li>
          <li>
            <strong className="text-ink dark:text-ink-light">Why website access is requested:</strong> Used strictly to fetch RSS/Atom feeds and optional local Reader View directly from your browser — never reads browsing history, passwords, or tabs.
          </li>
          <li>
            <strong className="text-ink dark:text-ink-light">Optional BYOK AI:</strong> Off by default. If you paste your own free-tier key, it stays in <code className="font-mono text-[11px]">chrome.storage.local</code> (unencrypted on disk, never synced) and only public article excerpts are sent directly to your chosen provider.
          </li>
        </ul>
        <p className="mt-4">
          Open source under MIT —{' '}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-rule underline-offset-2 hover:text-ink dark:decoration-rule-dark dark:hover:text-ink-light"
          >
            inspect the code on GitHub →
          </a>
        </p>
      </section>
    </article>
  );
}
