import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Moon, RefreshCw, Sun } from 'lucide-react';
import { BRAND_MASTHEAD_TITLE, DEFAULT_SETTINGS, INITIAL_EDITION } from '../shared/defaults';
import { STORAGE_KEYS, type EditionState, type UserSettings } from '../shared/types';

function formatRelative(timestamp: number | null): string {
  if (!timestamp) return 'Not fetched yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function sendRefresh(): void {
  try {
    globalThis.chrome?.runtime?.sendMessage({ type: 'REFRESH_NOW' }, () => {
      void globalThis.chrome?.runtime?.lastError;
    });
  } catch {
    // Ignore message errors when worker is waking.
  }
}

function openExtensionTab(hash = ''): void {
  const runtime = globalThis.chrome?.runtime;
  const tabs = globalThis.chrome?.tabs;
  const baseUrl = runtime?.getURL
    ? runtime.getURL('src/newtab/index.html')
    : '../newtab/index.html';
  const url = `${baseUrl}${hash}`;
  if (tabs?.create) {
    void tabs.create({ url });
    window.close();
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function Popup() {
  const [edition, setEdition] = useState<EditionState>(INITIAL_EDITION);
  const [theme, setTheme] = useState<'light' | 'dark'>(DEFAULT_SETTINGS.theme);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    const storageLocal = globalThis.chrome?.storage?.local;
    if (!storageLocal) {
      setLoaded(true);
      return;
    }

    let active = true;
    void storageLocal
      .get([STORAGE_KEYS.EDITION, STORAGE_KEYS.SETTINGS])
      .then((res) => {
        if (!active) return;
        const storedSettings = res[STORAGE_KEYS.SETTINGS] as Partial<UserSettings> | undefined;
        if (storedSettings?.theme === 'dark' || storedSettings?.theme === 'light') {
          setTheme(storedSettings.theme);
        }
        const storedEdition = res[STORAGE_KEYS.EDITION] as Partial<EditionState> | undefined;
        if (storedEdition) {
          const hydrated: EditionState = {
            ...INITIAL_EDITION,
            ...storedEdition,
            stories: Array.isArray(storedEdition.stories) ? storedEdition.stories : [],
          };
          setEdition(hydrated);
          if (hydrated.stories.length === 0 && !hydrated.isRefreshing) {
            sendRefresh();
          }
        } else {
          sendRefresh();
        }
        setLoaded(true);
      });

    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area !== 'local') return;
      if (changes[STORAGE_KEYS.EDITION]?.newValue) {
        const next = changes[STORAGE_KEYS.EDITION].newValue as Partial<EditionState>;
        setEdition({
          ...INITIAL_EDITION,
          ...next,
          stories: Array.isArray(next.stories) ? next.stories : [],
        });
      }
      if (changes[STORAGE_KEYS.SETTINGS]?.newValue) {
        const next = changes[STORAGE_KEYS.SETTINGS].newValue as Partial<UserSettings>;
        if (next.theme === 'dark' || next.theme === 'light') setTheme(next.theme);
      }
    };

    globalThis.chrome?.storage?.onChanged?.addListener(onChanged);
    return () => {
      active = false;
      globalThis.chrome?.storage?.onChanged?.removeListener(onChanged);
    };
  }, []);

  const handleToggleTheme = useCallback(async () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    const storageLocal = globalThis.chrome?.storage?.local;
    if (!storageLocal) return;
    const res = await storageLocal.get(STORAGE_KEYS.SETTINGS);
    const prev = (res[STORAGE_KEYS.SETTINGS] as Partial<UserSettings> | undefined) ?? DEFAULT_SETTINGS;
    await storageLocal.set({ [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS, ...prev, theme: nextTheme } });
  }, [theme]);

  const handleRefresh = useCallback(() => {
    setEdition((prev) => ({ ...prev, isRefreshing: true }));
    sendRefresh();
  }, []);

  const topStories = edition.stories.slice(0, 6);

  return (
    <div className="w-full max-w-[380px] bg-newsprint font-serif text-ink sm:w-[380px] dark:bg-newsprint-dark dark:text-ink-light">
      {/* Compact Masthead */}
      <header className="border-b-2 border-ink px-4 pb-2.5 pt-3 dark:border-ink-light">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-serif text-[1.25rem] font-bold leading-none tracking-[0.06em]">
              {BRAND_MASTHEAD_TITLE}
            </h1>
            <p className="mt-1 font-sans text-[10px] uppercase tracking-[0.12em] text-ink-muted dark:text-ink-lightMuted">
              {edition.isRefreshing
                ? 'Typesetting latest…'
                : `Updated ${formatRelative(edition.lastFetchedAt)} · ${edition.stories.length} items`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={edition.isRefreshing}
              className="p-1.5 text-ink-muted hover:bg-newsprint-alt hover:text-ink disabled:opacity-50 dark:text-ink-lightMuted dark:hover:bg-newsprint-darkAlt dark:hover:text-ink-light"
              aria-label="Refresh edition"
              title="Refresh AI edition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${edition.isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleToggleTheme()}
              className="p-1.5 text-ink-muted hover:bg-newsprint-alt hover:text-ink dark:text-ink-lightMuted dark:hover:bg-newsprint-darkAlt dark:hover:text-ink-light"
              aria-label="Toggle color theme"
              title="Toggle light/dark newsprint"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Top 6 Headlines */}
      <main className="max-h-[380px] divide-y divide-rule overflow-y-auto px-4 dark:divide-rule-dark">
        {!loaded || (topStories.length === 0 && edition.isRefreshing) ? (
          <div className="py-10 text-center font-serif text-sm italic text-ink-muted dark:text-ink-lightMuted">
            Typesetting today&apos;s AI edition…
          </div>
        ) : topStories.length === 0 ? (
          <div className="py-10 text-center font-sans text-xs text-ink-muted dark:text-ink-lightMuted">
            No stories loaded yet. Click Refresh above or open the full edition.
          </div>
        ) : (
          topStories.map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => openExtensionTab(`#story=${encodeURIComponent(story.id)}`)}
              className="group block w-full py-2.5 text-left transition-colors hover:opacity-80"
            >
              <div className="flex items-center justify-between gap-2 font-sans text-[9.5px] uppercase tracking-[0.12em] text-ink-muted dark:text-ink-lightMuted">
                <span className="font-semibold text-accent dark:text-accent-dark">
                  {story.category}
                </span>
                <span>
                  {story.source} · {formatRelative(story.publishedAt)}
                </span>
              </div>
              <div className="mt-0.5 line-clamp-2 font-serif text-[13.5px] font-bold leading-snug group-hover:underline">
                {story.title}
              </div>
            </button>
          ))
        )}
      </main>

      {/* Footer CTA: Opens Full Broadsheet in its own tab */}
      <footer className="border-t border-rule bg-newsprint-alt px-4 pb-2 pt-3 dark:border-rule-dark dark:bg-newsprint-darkAlt">
        <button
          type="button"
          onClick={() => openExtensionTab('')}
          className="flex w-full items-center justify-center gap-1.5 border border-ink bg-ink px-4 py-2 font-sans text-[11px] font-semibold uppercase tracking-[0.12em] text-newsprint transition hover:opacity-90 dark:border-ink-light dark:bg-ink-light dark:text-ink"
        >
          <span>Open Full Broadsheet</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
        <div className="mt-1.5 text-center font-sans text-[8.5px] uppercase tracking-[0.14em] text-ink-muted/60 dark:text-ink-lightMuted/60">
          by{' '}
          <a
            href="https://ketankapale.netlify.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-rule/60 underline-offset-2 hover:text-ink dark:decoration-rule-dark/60 dark:hover:text-ink-light"
          >
            Ketan Kapale
          </a>
        </div>
      </footer>
    </div>
  );
}
