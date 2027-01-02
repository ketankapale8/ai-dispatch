import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Check,
  Copy,
  Download,
  Headphones,
  MessageSquare,
  Moon,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  Sun,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BRAND_MASTHEAD_TITLE,
  BRAND_TAGLINE,
  BRAND_TAGLINE_WEB,
  DEFAULT_SETTINGS,
  FEEDBACK_URL,
  INITIAL_EDITION,
} from '../shared/defaults';
import {
  STORAGE_KEYS,
  type AiProviderPreset,
  type BackgroundMessage,
  type CuratedStory,
  type EditionState,
  type UserSettings,
} from '../shared/types';
import {
  applyRoleLens,
  filterByTimeWindow,
  formatMorningBrief,
  formatSavedMarkdown,
  getDailyPicks,
  getSourceBalance,
  hasMoreInside,
  ROLE_LENS_OPTIONS,
  TIME_WINDOW_OPTIONS,
  type RoleLens,
  type TimeWindow,
} from './briefing';
import { ExtensionsPage } from './ExtensionsPage';
import { SettingsDrawer } from './SettingsDrawer';
import { StoryReader } from './StoryReader';

const LAST_VISIT_KEY = 'ai_dispatch_last_visit';
const ROLE_LENS_KEY = 'ai_dispatch_role_lens';
const MUTED_SOURCES_KEY = 'ai_dispatch_muted_sources';
const STREAK_KEY = 'ai_dispatch_streak';

interface DailyStreak {
  count: number;
  lastDate: string;
}

function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

const MAX_READ_URLS = 300;
const MAX_BOOKMARKS = 120;
const FIRST_PAGE_SIZE = 25; // 1 lead story + 24 grid stories (8 clean rows of 3)
const NEXT_PAGE_SIZE = 24;  // 8 clean rows of 3

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

const IS_WEB_BUILD =
  typeof __AI_DISPATCH_WEB__ !== 'undefined' && __AI_DISPATCH_WEB__ === true;

function readLocalJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or private-browsing errors.
  }
}

function sanitizeProvider(value: string | undefined): AiProviderPreset {
  if (value === 'groq' || value === 'gemini' || value === 'openrouter' || value === 'custom') {
    return value;
  }
  return 'groq';
}

const SECTION_ORDER = ['AI News', 'HN Discussed', 'GitHub Repos', 'Papers', 'Podcasts', 'Newsletters'];

function formatDateline(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return 'Not fetched yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatCompactCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

function readStoryIdFromHash(): string | null {
  const hash = window.location.hash;
  if (!hash.startsWith('#story=')) return null;
  try {
    return decodeURIComponent(hash.slice('#story='.length)) || null;
  } catch {
    return null;
  }
}

function isExtensionsHash(): boolean {
  return window.location.hash === '#extensions';
}

function sendBackgroundMessage(message: BackgroundMessage): Promise<void> {
  return new Promise((resolve) => {
    try {
      const runtime = globalThis.chrome?.runtime;
      if (!runtime?.sendMessage) {
        resolve();
        return;
      }
      runtime.sendMessage(message, () => {
        void globalThis.chrome?.runtime?.lastError;
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

interface StoryImageProps {
  src: string;
  alt: string;
  className: string;
  eager?: boolean;
}

function StoryImage({ src, alt, className, eager = false }: StoryImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      className={`${className} ${
        loaded
          ? 'border border-rule bg-white dark:border-rule-dark'
          : 'pointer-events-none max-h-0 border-0 opacity-0'
      }`}
    />
  );
}

function SourceBalanceBadges({ story }: { story: CuratedStory }) {
  const balance = getSourceBalance(story);
  const showGroups = balance.sourceCount >= 2;
  if (!showGroups && !balance.isBlindspot) return null;

  const groupLabel: Record<'primary' | 'independent' | 'media', string> = {
    primary: 'Lab / Primary',
    independent: 'Indie / HN',
    media: 'Media',
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 font-sans text-[9.5px] uppercase tracking-[0.11em]">
      {balance.isBlindspot && (
        <span
          className="border border-accent/70 px-1.5 py-0.5 font-semibold text-accent dark:border-accent-dark/70 dark:text-accent-dark"
          title="High lab or community traction with zero mainstream tech media coverage"
        >
          Blindspot
        </span>
      )}
      {showGroups &&
        balance.groups.map((group) => (
          <span
            key={group}
            className="border border-rule px-1.5 py-0.5 text-ink-muted dark:border-rule-dark dark:text-ink-lightMuted"
          >
            {groupLabel[group]}
          </span>
        ))}
    </div>
  );
}

function SignalBadges({ story }: { story: CuratedStory }) {
  const hasAny =
    Boolean(story.stars) ||
    Boolean(story.points) ||
    Boolean(story.commentsCount && story.discussionUrl) ||
    Boolean(story.duration);

  return (
    <>
      {hasAny && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-[10.5px] uppercase tracking-[0.06em] text-ink-muted dark:text-ink-lightMuted">
          {story.stars !== undefined && story.stars > 0 && (
            <span className="inline-flex items-center gap-1 font-medium text-ink dark:text-ink-light">
              <Star className="h-3 w-3 text-accent dark:text-accent-dark" />
              {formatCompactCount(story.stars)}
              {story.language ? ` · ${story.language}` : ''}
            </span>
          )}
          {story.points !== undefined && story.points > 0 && (
            <span className="font-medium text-ink dark:text-ink-light">
              ▲ {formatCompactCount(story.points)} {story.kind === 'paper' ? 'upvotes' : 'pts'}
            </span>
          )}
          {story.commentsCount !== undefined && story.commentsCount > 0 && story.discussionUrl && (
            <a
              href={story.discussionUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-ink hover:underline dark:hover:text-ink-light"
            >
              <MessageSquare className="h-3 w-3" />
              {story.commentsCount}
            </a>
          )}
          {story.duration && (
            <span className="inline-flex items-center gap-1">
              <Headphones className="h-3 w-3" />
              {story.duration}
            </span>
          )}
        </div>
      )}
      <SourceBalanceBadges story={story} />
    </>
  );
}

interface AlsoCoveredProps {
  story: CuratedStory;
  onMarkRead: (url: string) => void;
}

function AlsoCovered({ story, onMarkRead }: AlsoCoveredProps) {
  if (!story.alsoCoveredBy || story.alsoCoveredBy.length === 0) return null;
  return (
    <div className="mt-2 break-words font-sans text-[11px] leading-snug text-ink-muted dark:text-ink-lightMuted">
      <span>Also covered by: </span>
      {story.alsoCoveredBy.slice(0, 3).map((ref, idx) => (
        <span key={`${ref.source}-${ref.url}`}>
          {idx > 0 && <span className="mx-1">·</span>}
          <a
            href={ref.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onMarkRead(ref.url)}
            className="underline decoration-rule underline-offset-2 hover:text-ink hover:decoration-ink dark:decoration-rule-dark dark:hover:text-ink-light dark:hover:decoration-ink-light"
          >
            {ref.source}
          </a>
        </span>
      ))}
    </div>
  );
}

export function App() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [edition, setEdition] = useState<EditionState>(INITIAL_EDITION);
  const [readUrls, setReadUrls] = useState<Set<string>>(new Set());
  const [bookmarks, setBookmarks] = useState<CuratedStory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [roleLens, setRoleLens] = useState<RoleLens>(() => {
    const saved = readLocalJson<string>(ROLE_LENS_KEY);
    if (saved === 'builders' || saved === 'researchers' || saved === 'founders') return saved;
    return 'all';
  });
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('all');
  const [blindspotsOnly, setBlindspotsOnly] = useState<boolean>(false);
  const [lastVisitAt, setLastVisitAt] = useState<number | null>(null);
  const [showNewOnly, setShowNewOnly] = useState<boolean>(false);
  const [mutedSources, setMutedSources] = useState<string[]>(() => {
    const saved = readLocalJson<unknown>(MUTED_SOURCES_KEY);
    return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === 'string') : [];
  });
  const [streak, setStreak] = useState<DailyStreak>(() => {
    const saved = readLocalJson<DailyStreak>(STREAK_KEY);
    if (saved && typeof saved.count === 'number' && typeof saved.lastDate === 'string') {
      const today = getLocalDateKey();
      const yest = getYesterdayKey();
      if (saved.lastDate === today || saved.lastDate === yest) return saved;
    }
    return { count: 0, lastDate: '' };
  });
  const [briefCopied, setBriefCopied] = useState<boolean>(false);
  const [refreshNote, setRefreshNote] = useState<'updated' | 'latest' | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeStoryId, setActiveStoryId] = useState<string | null>(() => readStoryIdFromHash());
  const [activeStorySnapshot, setActiveStorySnapshot] = useState<CuratedStory | null>(null);
  const [extensionsOpen, setExtensionsOpen] = useState<boolean>(() => isExtensionsHash());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const didTriggerInitialFetch = useRef(false);
  const lastFetchedAtRef = useRef<number | null>(null);
  const isRefreshingRef = useRef(false);
  const lastWebCheckRef = useRef<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    lastFetchedAtRef.current = edition.lastFetchedAt;
    isRefreshingRef.current = edition.isRefreshing;
  }, [edition.lastFetchedAt, edition.isRefreshing]);

  const bookmarkIds = useMemo(() => new Set(bookmarks.map((b) => b.url)), [bookmarks]);

  useEffect(() => {
    const onHashChange = () => {
      setActiveStoryId(readStoryIdFromHash());
      setExtensionsOpen(isExtensionsHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  useEffect(() => {
    document.title = 'AI Dispatch';
  }, []);

  // Track previous visit locally so returning readers see "N new since last visit"
  useEffect(() => {
    const now = Date.now();
    const recordVisit = async () => {
      const storageLocal = globalThis.chrome?.storage?.local;
      if (storageLocal) {
        try {
          const res = await storageLocal.get(LAST_VISIT_KEY);
          const prev = Number(res[LAST_VISIT_KEY]);
          if (Number.isFinite(prev) && prev > 0 && now - prev > 5 * 60 * 1000) {
            setLastVisitAt(prev);
          }
          await storageLocal.set({ [LAST_VISIT_KEY]: now });
        } catch {
          // Ignore storage read errors.
        }
      } else {
        const prev = Number(readLocalJson<number>(LAST_VISIT_KEY));
        if (Number.isFinite(prev) && prev > 0 && now - prev > 5 * 60 * 1000) {
          setLastVisitAt(prev);
        }
        writeLocalJson(LAST_VISIT_KEY, now);
      }
    };
    void recordVisit();
  }, []);

  useEffect(() => {
    let active = true;

    const hydrate = async () => {
      try {
        const storageLocal = globalThis.chrome?.storage?.local;
        if (!storageLocal) {
          if (IS_WEB_BUILD) {
            const savedTheme = readLocalJson<'light' | 'dark'>(STORAGE_KEYS.SETTINGS);
            if (savedTheme === 'dark' || savedTheme === 'light') {
              setSettings((prev) => ({ ...prev, theme: savedTheme }));
            }
            const savedReads = readLocalJson<string[]>(STORAGE_KEYS.READ_URLS);
            if (Array.isArray(savedReads)) {
              setReadUrls(new Set(savedReads.filter((u): u is string => typeof u === 'string')));
            }
            const savedBookmarks = readLocalJson<CuratedStory[]>(STORAGE_KEYS.BOOKMARKS);
            if (Array.isArray(savedBookmarks)) {
              setBookmarks(savedBookmarks);
            }
            setEdition({ ...INITIAL_EDITION, isRefreshing: true });
            setLoaded(true);
            try {
              const res = await fetch(`./edition.json?t=${Date.now()}`);
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const data = (await res.json()) as Partial<EditionState>;
              if (active) {
                setEdition({
                  ...INITIAL_EDITION,
                  ...data,
                  stories: Array.isArray(data.stories) ? data.stories : [],
                  isRefreshing: false,
                });
              }
            } catch {
              if (active) {
                setEdition({
                  ...INITIAL_EDITION,
                  isRefreshing: false,
                  lastError: 'Could not load edition.json yet. Try refreshing in a moment.',
                });
              }
            }
            return;
          }
          if (import.meta.env.DEV) {
            const { DEV_PREVIEW_SETTINGS, loadDevPreviewEdition } = await import('./devPreview');
            if (active) {
              setSettings(DEV_PREVIEW_SETTINGS);
              setEdition({ ...INITIAL_EDITION, isRefreshing: true });
              setLoaded(true);
            }
            const liveEdition = await loadDevPreviewEdition();
            if (active) {
              setEdition(liveEdition);
            }
          }
          return;
        }

        const stored = await storageLocal.get([
          STORAGE_KEYS.SETTINGS,
          STORAGE_KEYS.EDITION,
          STORAGE_KEYS.READ_URLS,
          STORAGE_KEYS.BOOKMARKS,
        ]);
        if (!active) return;

        const storedSettings = stored[STORAGE_KEYS.SETTINGS] as Partial<UserSettings> | undefined;
        if (storedSettings) {
          setSettings({
            ...DEFAULT_SETTINGS,
            ...storedSettings,
            provider: sanitizeProvider(storedSettings.provider),
            mastheadTitle: BRAND_MASTHEAD_TITLE,
            topics: Array.isArray(storedSettings.topics)
              ? storedSettings.topics
              : [...DEFAULT_SETTINGS.topics],
            feeds: Array.isArray(storedSettings.feeds)
              ? storedSettings.feeds
              : DEFAULT_SETTINGS.feeds.map((f) => ({ ...f })),
          });
        }

        const storedEdition = stored[STORAGE_KEYS.EDITION] as Partial<EditionState> | undefined;
        if (storedEdition) {
          const hydrated: EditionState = {
            ...INITIAL_EDITION,
            ...storedEdition,
            stories: Array.isArray(storedEdition.stories) ? storedEdition.stories : [],
          };
          setEdition(hydrated);
          if (hydrated.stories.length === 0 && !hydrated.isRefreshing && !didTriggerInitialFetch.current) {
            didTriggerInitialFetch.current = true;
            void sendBackgroundMessage({ type: 'REFRESH_NOW' });
          }
        } else if (!didTriggerInitialFetch.current) {
          didTriggerInitialFetch.current = true;
          void sendBackgroundMessage({ type: 'REFRESH_NOW' });
        }

        const storedReads = stored[STORAGE_KEYS.READ_URLS];
        if (Array.isArray(storedReads)) {
          setReadUrls(new Set(storedReads.filter((u): u is string => typeof u === 'string')));
        }

        const storedBookmarks = stored[STORAGE_KEYS.BOOKMARKS];
        if (Array.isArray(storedBookmarks)) {
          setBookmarks(storedBookmarks as CuratedStory[]);
        }
      } catch {
        // Ignore storage errors outside extension context.
      } finally {
        if (active) setLoaded(true);
      }
    };

    void hydrate();

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local') return;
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
        setSettings((prev) => ({
          ...prev,
          ...next,
          mastheadTitle: BRAND_MASTHEAD_TITLE,
          topics: Array.isArray(next.topics) ? next.topics : prev.topics,
          feeds: Array.isArray(next.feeds) ? next.feeds : prev.feeds,
        }));
      }
      if (changes[STORAGE_KEYS.READ_URLS]?.newValue) {
        const next = changes[STORAGE_KEYS.READ_URLS].newValue;
        if (Array.isArray(next)) {
          setReadUrls(new Set(next.filter((u): u is string => typeof u === 'string')));
        }
      }
      if (changes[STORAGE_KEYS.BOOKMARKS]?.newValue) {
        const next = changes[STORAGE_KEYS.BOOKMARKS].newValue;
        if (Array.isArray(next)) {
          setBookmarks(next as CuratedStory[]);
        }
      }
    };

    globalThis.chrome?.storage?.onChanged?.addListener(onStorageChanged);
    return () => {
      active = false;
      globalThis.chrome?.storage?.onChanged?.removeListener(onStorageChanged);
    };
  }, []);

  useEffect(() => {
    if (!edition.lastError) {
      setDismissedError(null);
    }
  }, [edition.lastError]);

  const categories = useMemo(() => {
    const unique = new Set<string>();
    for (const story of edition.stories) {
      if (story.category?.trim()) unique.add(story.category.trim());
    }
    const sorted = Array.from(unique).sort((a, b) => {
      const ia = SECTION_ORDER.indexOf(a);
      const ib = SECTION_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    const list = ['All'];
    if (bookmarks.length > 0) list.push('Saved');
    return [...list, ...sorted];
  }, [edition.stories, bookmarks.length]);

  useEffect(() => {
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory('All');
    }
  }, [categories, selectedCategory]);

  const newSinceCount = useMemo(() => {
    if (!lastVisitAt) return 0;
    return edition.stories.reduce((acc, s) => (s.publishedAt > lastVisitAt ? acc + 1 : acc), 0);
  }, [edition.stories, lastVisitAt]);

  const mutedSet = useMemo(
    () => new Set(mutedSources.map((s) => s.toLowerCase())),
    [mutedSources]
  );

  const visibleStories = useMemo(
    () =>
      mutedSet.size === 0
        ? edition.stories
        : edition.stories.filter((s) => !mutedSet.has(s.source.toLowerCase())),
    [edition.stories, mutedSet]
  );

  const handleMuteSource = useCallback((sourceName: string) => {
    setMutedSources((prev) => {
      if (prev.some((s) => s.toLowerCase() === sourceName.toLowerCase())) return prev;
      const next = [...prev, sourceName];
      writeLocalJson(MUTED_SOURCES_KEY, next);
      return next;
    });
  }, []);

  const handleUnmuteSource = useCallback((sourceName: string) => {
    setMutedSources((prev) => {
      const next = prev.filter((s) => s.toLowerCase() !== sourceName.toLowerCase());
      writeLocalJson(MUTED_SOURCES_KEY, next);
      return next;
    });
  }, []);

  const handleClearMutedSources = useCallback(() => {
    setMutedSources([]);
    writeLocalJson(MUTED_SOURCES_KEY, []);
  }, []);

  const handleExportSaved = useCallback(() => {
    if (bookmarks.length === 0) return;
    const md = formatSavedMarkdown(bookmarks);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-dispatch-saved-${getLocalDateKey()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [bookmarks]);

  const filterResult = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const runMatch = (
      category: string,
      win: TimeWindow,
      lens: RoleLens,
      blindOnly: boolean,
      newOnly: boolean
    ): CuratedStory[] => {
      let base =
        category === 'Saved'
          ? bookmarks
          : category === 'All'
            ? visibleStories
            : visibleStories.filter(
                (s) => s.category.trim().toLowerCase() === category.toLowerCase()
              );

      if (category !== 'Saved') {
        base = filterByTimeWindow(base, win);
      }

      if (blindOnly) {
        base = base.filter((s) => getSourceBalance(s).isBlindspot);
      }

      if (newOnly && lastVisitAt) {
        base = base.filter((s) => s.publishedAt > lastVisitAt);
      }

      if (q) {
        base = base.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.snippet.toLowerCase().includes(q) ||
            s.digest.toLowerCase().includes(q) ||
            s.source.toLowerCase().includes(q) ||
            s.category.toLowerCase().includes(q) ||
            (s.authors?.toLowerCase().includes(q) ?? false) ||
            (s.language?.toLowerCase().includes(q) ?? false)
        );
      }

      if (category === 'Saved') return base;
      return applyRoleLens(base, lens);
    };

    const exact = runMatch(selectedCategory, timeWindow, roleLens, blindspotsOnly, showNewOnly);
    if (exact.length > 0 || q || selectedCategory === 'Saved' || edition.stories.length === 0) {
      return { stories: exact, fallbackNotice: null as string | null };
    }

    const sectionLabel = selectedCategory === 'All' ? 'stories' : selectedCategory;
    const lensLabel = ROLE_LENS_OPTIONS.find((o) => o.id === roleLens)?.label ?? roleLens;
    const winLabel = timeWindow === 'today' ? 'the last 24h' : 'this week';

    // Honest widening step 1: expand time window (and drop new-only gate if it blocked matches)
    // while keeping the reader's tab + Role Lens + Blindspots intact.
    const nextWindows: TimeWindow[] =
      timeWindow === 'today' ? ['week', 'all'] : timeWindow === 'week' ? ['all'] : ['all'];
    const newModes = showNewOnly ? [true, false] : [false];
    for (const keepNew of newModes) {
      for (const w of nextWindows) {
        if (keepNew === showNewOnly && w === timeWindow) continue;
        const widened = runMatch(selectedCategory, w, roleLens, blindspotsOnly, keepNew);
        if (widened.length > 0) {
          const destLabel = w === 'week' ? 'this week' : 'the archive';
          const reason =
            showNewOnly && !keepNew
              ? `No new ${sectionLabel} since your last visit${roleLens !== 'all' ? ` for ${lensLabel}` : ''}`
              : `No new ${sectionLabel} in ${winLabel}${roleLens !== 'all' ? ` for ${lensLabel}` : ''}`;
          return {
            stories: widened,
            fallbackNotice: `${reason}${blindspotsOnly ? ' (Blindspots)' : ''} — showing the latest from ${destLabel}.`,
          };
        }
      }
    }

    // Honest widening step 2: drop lens / blindspots / new-only inside the same section.
    const relaxed = runMatch(selectedCategory, 'all', 'all', false, false);
    if (relaxed.length > 0) {
      const filterDesc = [
        roleLens !== 'all' ? lensLabel : null,
        blindspotsOnly ? 'Blindspots' : null,
        showNewOnly ? 'new since last visit' : null,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        stories: relaxed,
        fallbackNotice: `No ${sectionLabel} matched ${filterDesc || 'that window'} — showing the latest ${sectionLabel} instead.`,
      };
    }

    return { stories: exact, fallbackNotice: null as string | null };
  }, [
    edition.stories,
    visibleStories,
    bookmarks,
    selectedCategory,
    searchQuery,
    showNewOnly,
    lastVisitAt,
    roleLens,
    timeWindow,
    blindspotsOnly,
  ]);

  const filteredStories = filterResult.stories;
  const fallbackNotice = filterResult.fallbackNotice;

  const dailyPicks = useMemo(
    () => getDailyPicks(visibleStories, filteredStories[0]?.url),
    [visibleStories, filteredStories]
  );

  // Track daily 5-Min Morning Read streak strictly in localStorage.
  const morningChecklist = useMemo(
    () =>
      [
        { label: 'Lead', story: filteredStories[0] ?? null },
        { label: 'Repo', story: dailyPicks.repo },
        { label: 'Paper', story: dailyPicks.paper },
        { label: 'Listen', story: dailyPicks.podcast },
      ].filter((item): item is { label: string; story: CuratedStory } => Boolean(item.story)),
    [filteredStories, dailyPicks]
  );

  const morningDoneCount = useMemo(
    () => morningChecklist.filter((item) => readUrls.has(item.story.url)).length,
    [morningChecklist, readUrls]
  );

  useEffect(() => {
    if (
      selectedCategory !== 'All' ||
      roleLens !== 'all' ||
      blindspotsOnly ||
      timeWindow !== 'all' ||
      searchQuery.trim() ||
      showNewOnly ||
      morningChecklist.length < 3 ||
      morningDoneCount < morningChecklist.length
    ) {
      return;
    }
    const today = getLocalDateKey();
    setStreak((prev) => {
      if (prev.lastDate === today) return prev;
      const nextCount = prev.lastDate === getYesterdayKey() ? prev.count + 1 : 1;
      const next: DailyStreak = { count: nextCount, lastDate: today };
      writeLocalJson(STREAK_KEY, next);
      return next;
    });
  }, [
    selectedCategory,
    roleLens,
    blindspotsOnly,
    timeWindow,
    searchQuery,
    showNewOnly,
    morningChecklist.length,
    morningDoneCount,
  ]);

  const handleChangeRoleLens = useCallback((next: RoleLens) => {
    setRoleLens(next);
    writeLocalJson(ROLE_LENS_KEY, next);
    setCurrentPage(1);
  }, []);

  const handleCopyBrief = useCallback(async () => {
    const text = formatMorningBrief(filteredStories, dailyPicks, roleLens);
    try {
      await navigator.clipboard.writeText(text);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2200);
    } catch {
      // Clipboard API unavailable in restricted contexts.
    }
  }, [filteredStories, dailyPicks, roleLens]);

  const activeStory = useMemo(() => {
    if (!activeStoryId) return null;
    return (
      edition.stories.find((s) => s.id === activeStoryId) ??
      bookmarks.find((b) => b.id === activeStoryId) ??
      (activeStorySnapshot?.id === activeStoryId ? activeStorySnapshot : null)
    );
  }, [activeStoryId, edition.stories, bookmarks, activeStorySnapshot]);

  const relatedStories = useMemo(() => {
    if (!activeStory) return [];
    const sameTopic = edition.stories.filter(
      (s) =>
        s.id !== activeStory.id &&
        s.category.toLowerCase() === activeStory.category.toLowerCase()
    );
    const others = edition.stories.filter(
      (s) =>
        s.id !== activeStory.id &&
        s.category.toLowerCase() !== activeStory.category.toLowerCase()
    );
    return [...sameTopic, ...others].slice(0, 3);
  }, [activeStory, edition.stories]);

  const totalPages = useMemo(() => {
    const count = filteredStories.length;
    if (count <= FIRST_PAGE_SIZE) return 1;
    return 1 + Math.ceil((count - FIRST_PAGE_SIZE) / NEXT_PAGE_SIZE);
  }, [filteredStories.length]);

  const safePage = Math.min(currentPage, totalPages);

  const pageStories = useMemo(() => {
    if (safePage === 1) return filteredStories.slice(0, FIRST_PAGE_SIZE);
    const start = FIRST_PAGE_SIZE + (safePage - 2) * NEXT_PAGE_SIZE;
    return filteredStories.slice(start, start + NEXT_PAGE_SIZE);
  }, [filteredStories, safePage]);

  const showDailyPicks =
    safePage === 1 &&
    selectedCategory === 'All' &&
    roleLens === 'all' &&
    !blindspotsOnly &&
    timeWindow === 'all' &&
    !searchQuery.trim() &&
    !showNewOnly &&
    Boolean(dailyPicks.repo || dailyPicks.paper || dailyPicks.podcast);

  const pickedUrls = useMemo(() => {
    const set = new Set<string>();
    if (dailyPicks.repo) set.add(dailyPicks.repo.url);
    if (dailyPicks.paper) set.add(dailyPicks.paper.url);
    if (dailyPicks.podcast) set.add(dailyPicks.podcast.url);
    return set;
  }, [dailyPicks]);

  const leadStory = safePage === 1 ? (pageStories[0] ?? null) : null;
  const rawSecondary = safePage === 1 ? pageStories.slice(1) : pageStories;
  const secondaryStories = showDailyPicks
    ? rawSecondary.filter((s) => !pickedUrls.has(s.url))
    : rawSecondary;
  const hasAnyStory = filteredStories.length > 0;
  const pageNumbers = useMemo(() => buildPageNumbers(safePage, totalPages), [safePage, totalPages]);

  const handleGoToPage = useCallback((page: number) => {
    const clamped = Math.max(1, Math.min(totalPages, page));
    setCurrentPage(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [totalPages]);

  // Reset to page 1 when switching section tabs, time window, blindspots, or search query
  useEffect(() => {
    setCurrentPage(1);
    setFocusedIndex(-1);
  }, [selectedCategory, searchQuery, timeWindow, blindspotsOnly]);

  // Reset keyboard focus highlight when paging
  useEffect(() => {
    setFocusedIndex(-1);
  }, [safePage]);

  const handleMarkRead = useCallback((url: string) => {
    setReadUrls((prev) => {
      if (prev.has(url)) return prev;
      const nextList = [...Array.from(prev), url].slice(-MAX_READ_URLS);
      const storageLocal = globalThis.chrome?.storage?.local;
      if (storageLocal) {
        void storageLocal.set({ [STORAGE_KEYS.READ_URLS]: nextList });
      } else {
        writeLocalJson(STORAGE_KEYS.READ_URLS, nextList);
      }
      return new Set(nextList);
    });
  }, []);

  const handleToggleBookmark = useCallback((story: CuratedStory) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.url === story.url);
      const next = exists
        ? prev.filter((b) => b.url !== story.url)
        : [story, ...prev].slice(0, MAX_BOOKMARKS);
      const storageLocal = globalThis.chrome?.storage?.local;
      if (storageLocal) {
        void storageLocal.set({ [STORAGE_KEYS.BOOKMARKS]: next });
      } else {
        writeLocalJson(STORAGE_KEYS.BOOKMARKS, next);
      }
      return next;
    });
  }, []);

  const handleOpenStory = useCallback(
    (story: CuratedStory) => {
      handleMarkRead(story.url);
      setExtensionsOpen(false);
      setActiveStorySnapshot(story);
      setActiveStoryId(story.id);
      window.location.hash = `story=${encodeURIComponent(story.id)}`;
    },
    [handleMarkRead]
  );

  const handleOpenExtensions = useCallback(() => {
    setActiveStoryId(null);
    setActiveStorySnapshot(null);
    setExtensionsOpen(true);
    window.location.hash = 'extensions';
  }, []);

  // Keyboard-first reading shortcuts: / search, j/k navigate, Enter/o open, s save, n/p page, ? help
  useEffect(() => {
    if (activeStory || extensionsOpen || drawerOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      const isTyping =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (isTyping && target) {
          target.blur();
          return;
        }
        setFocusedIndex(-1);
        return;
      }

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === '?') {
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === 'n' || e.key === ']') {
        if (safePage < totalPages) handleGoToPage(safePage + 1);
        return;
      }

      if (e.key === 'p' || e.key === '[') {
        if (safePage > 1) handleGoToPage(safePage - 1);
        return;
      }

      if (pageStories.length === 0) return;

      if (e.key === 'j') {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev < pageStories.length - 1 ? prev + 1 : 0;
          const el = document.querySelector(`[data-story-idx="${next}"]`);
          if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
        return;
      }

      if (e.key === 'k') {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev > 0 ? prev - 1 : pageStories.length - 1;
          const el = document.querySelector(`[data-story-idx="${next}"]`);
          if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
        return;
      }

      if (focusedIndex >= 0 && focusedIndex < pageStories.length) {
        const current = pageStories[focusedIndex];
        if (e.key === 'Enter' || e.key === 'o') {
          e.preventDefault();
          handleOpenStory(current);
          return;
        }
        if (e.key === 's') {
          e.preventDefault();
          handleToggleBookmark(current);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeStory,
    extensionsOpen,
    drawerOpen,
    shortcutsOpen,
    safePage,
    totalPages,
    pageStories,
    focusedIndex,
    handleGoToPage,
    handleOpenStory,
    handleToggleBookmark,
  ]);

  const handleCloseStory = useCallback(() => {
    setActiveStoryId(null);
    setActiveStorySnapshot(null);
    setExtensionsOpen(false);
    if (window.location.hash.startsWith('#story=') || window.location.hash === '#extensions') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const checkWebEdition = useCallback((silent: boolean) => {
    if (!IS_WEB_BUILD || isRefreshingRef.current) return;
    lastWebCheckRef.current = Date.now();
    const prevFetched = lastFetchedAtRef.current ?? 0;
    if (!silent) {
      setDismissedError(null);
      setRefreshNote(null);
    }
    setEdition((prev) => ({ ...prev, isRefreshing: true }));
    void fetch(`./edition.json?t=${Date.now()}`)
      .then((r) =>
        r.ok
          ? (r.json() as Promise<Partial<EditionState>>)
          : Promise.reject(new Error(`HTTP ${r.status}`))
      )
      .then((data) => {
        const nextFetched = typeof data.lastFetchedAt === 'number' ? data.lastFetchedAt : 0;
        const isNewer = nextFetched > prevFetched;
        setEdition((prev) =>
          isNewer || prev.stories.length === 0
            ? {
                ...INITIAL_EDITION,
                ...data,
                stories: Array.isArray(data.stories) ? data.stories : [],
                isRefreshing: false,
              }
            : { ...prev, isRefreshing: false }
        );
        if (isNewer || !silent) {
          setRefreshNote(isNewer ? 'updated' : 'latest');
          window.setTimeout(() => setRefreshNote(null), isNewer ? 4500 : 3000);
        }
      })
      .catch(() =>
        setEdition((prev) => ({
          ...prev,
          isRefreshing: false,
          lastError: silent ? prev.lastError : 'Could not check for a newer edition right now.',
        }))
      );
  }, []);

  // Auto-refresh open web tabs every 15 minutes and when returning after >5 minutes away.
  useEffect(() => {
    if (!IS_WEB_BUILD) return;
    lastWebCheckRef.current = Date.now();
    const interval = window.setInterval(() => {
      checkWebEdition(true);
    }, 15 * 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastWebCheckRef.current > 5 * 60 * 1000) {
        checkWebEdition(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkWebEdition]);

  const handleRefreshNow = useCallback(() => {
    setDismissedError(null);
    setRefreshNote(null);
    if (!globalThis.chrome?.runtime?.sendMessage) {
      if (IS_WEB_BUILD) {
        checkWebEdition(false);
        return;
      }
      if (import.meta.env.DEV) {
        setEdition((prev) => ({ ...prev, isRefreshing: true }));
        void import('./devPreview').then(({ loadDevPreviewEdition }) =>
          loadDevPreviewEdition(settings).then((liveEdition) => setEdition(liveEdition))
        );
      }
      return;
    }
    setEdition((prev) => ({ ...prev, isRefreshing: true }));
    void sendBackgroundMessage({ type: 'REFRESH_NOW' });
  }, [settings, checkWebEdition]);

  const handleToggleTheme = useCallback(async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    const nextSettings: UserSettings = { ...settings, theme: nextTheme };
    setSettings(nextSettings);
    const storageLocal = globalThis.chrome?.storage?.local;
    if (storageLocal) {
      await storageLocal.set({ [STORAGE_KEYS.SETTINGS]: nextSettings });
    } else {
      writeLocalJson(STORAGE_KEYS.SETTINGS, nextTheme);
    }
  }, [settings]);

  const handleSaveSettings = useCallback(async (next: UserSettings, refreshNow: boolean) => {
    const lockedNext: UserSettings = { ...next, mastheadTitle: BRAND_MASTHEAD_TITLE };
    setSettings(lockedNext);
    await globalThis.chrome?.storage?.local?.set({ [STORAGE_KEYS.SETTINGS]: lockedNext });
    await sendBackgroundMessage({
      type: 'UPDATE_ALARM',
      intervalMinutes: lockedNext.refreshIntervalMinutes,
    });
    if (refreshNow) {
      setDismissedError(null);
      if (!globalThis.chrome?.runtime?.sendMessage) {
        if (import.meta.env.DEV) {
          setEdition((prev) => ({ ...prev, isRefreshing: true }));
          const { loadDevPreviewEdition } = await import('./devPreview');
          const liveEdition = await loadDevPreviewEdition(lockedNext);
          setEdition(liveEdition);
        }
        return;
      }
      setEdition((prev) => ({ ...prev, isRefreshing: true }));
      await sendBackgroundMessage({ type: 'REFRESH_NOW' });
    }
  }, []);

  const showErrorBanner = Boolean(edition.lastError && edition.lastError !== dismissedError);
  const isAiActive = edition.stories.some((s) => s.isAiCurated);

  return (
    <div className="paper-grain min-h-screen overflow-x-clip bg-newsprint text-ink transition-colors duration-200 dark:bg-newsprint-dark dark:text-ink-light">
      <div className="safe-page-pad mx-auto max-w-[1200px]">
        {/* Top Utility Strip */}
        <header className="mb-3">
          <div className="flex items-start justify-between gap-2 pb-2 font-sans text-[11px] text-ink-muted sm:items-center dark:text-ink-lightMuted">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
              {IS_WEB_BUILD ? (
                <span className="inline-flex items-center gap-1.5 border border-rule px-2 py-0.5 uppercase tracking-[0.09em] dark:border-rule-dark">
                  {isAiActive ? (
                    <>
                      <Sparkles className="h-3 w-3 text-accent dark:text-accent-dark" />
                      <span>AI Curated</span>
                    </>
                  ) : (
                    <span>Smart Curated</span>
                  )}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 border border-rule px-2 py-0.5 uppercase tracking-[0.09em] hover:border-ink hover:text-ink dark:border-rule-dark dark:hover:border-ink-light dark:hover:text-ink-light"
                  title={
                    isAiActive
                      ? 'Edition scored and summarized by your configured AI model'
                      : 'Ranked locally using HN points, GitHub stars, paper upvotes, story clustering, freshness, and clickbait filtering — zero API key required.'
                  }
                >
                  {isAiActive ? (
                    <>
                      <Sparkles className="h-3 w-3 text-accent dark:text-accent-dark" />
                      <span>AI Curated</span>
                    </>
                  ) : (
                    <span>Smart Curated</span>
                  )}
                </button>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`inline-block h-1.5 w-1.5 rounded-full bg-accent dark:bg-accent-dark ${
                    edition.isRefreshing ? 'dispatch-dot-live' : ''
                  }`}
                />
                <span>Updated {formatRelativeTime(edition.lastFetchedAt)}</span>
              </span>
              {edition.stats?.degraded && (
                <span
                  className="inline-flex items-center gap-1 border border-accent/60 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] text-accent dark:border-accent-dark/60 dark:text-accent-dark"
                  title="Some upstream RSS feeds failed to respond on the latest refresh; showing available sources plus cached items."
                >
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>
                    Partial sources ({edition.stats.succeededSources ?? '?'}/
                    {edition.stats.totalSources ?? '?'})
                  </span>
                </span>
              )}
              {edition.stats && edition.stats.filteredCount > 0 ? (
                <span
                  className="hidden text-ink-muted/85 sm:inline dark:text-ink-lightMuted/85"
                  title={`${edition.stats.scannedCount.toLocaleString()} raw items scanned locally — ${edition.stats.filteredCount.toLocaleString()} duplicates & low-signal items filtered out`}
                >
                  · {edition.stats.scannedCount.toLocaleString()} scanned →{' '}
                  {edition.stats.keptCount.toLocaleString()} kept
                </span>
              ) : (
                edition.stories.length > 0 && (
                  <span className="hidden text-ink-muted/80 sm:inline dark:text-ink-lightMuted/80">
                    · 15-day archive ({edition.stories.length})
                  </span>
                )
              )}
              {newSinceCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowNewOnly((prev) => !prev);
                    setCurrentPage(1);
                  }}
                  className={`border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.07em] transition sm:text-[10.5px] sm:tracking-[0.08em] ${
                    showNewOnly
                      ? 'border-accent bg-accent text-newsprint dark:border-accent-dark dark:bg-accent-dark dark:text-ink'
                      : 'border-accent/60 text-accent hover:bg-accent hover:text-newsprint dark:border-accent-dark/60 dark:text-accent-dark dark:hover:bg-accent-dark dark:hover:text-ink'
                  }`}
                >
                  {showNewOnly ? `Showing ${newSinceCount} new ×` : `${newSinceCount} new`}
                  <span className="hidden sm:inline">{showNewOnly ? '' : ' since last visit'}</span>
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              {IS_WEB_BUILD && !extensionsOpen && (
                <button
                  type="button"
                  onClick={handleOpenExtensions}
                  className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center gap-1.5 border border-rule px-2 py-1 text-[11px] font-medium hover:border-ink hover:text-ink sm:min-h-0 sm:min-w-0 sm:px-2.5 dark:border-rule-dark dark:hover:border-ink-light dark:hover:text-ink-light"
                  title="Install Firefox extension, compare Web vs. Extension, RSS/OPML & JSON feed"
                  aria-label="Extensions and open feeds"
                >
                  <Puzzle className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
                  <span className="hidden sm:inline">Extension</span>
                </button>
              )}
              {edition.stories.length > 0 && !activeStory && !extensionsOpen && (
                <button
                  type="button"
                  onClick={() => void handleCopyBrief()}
                  className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center gap-1.5 border border-rule px-2 py-1 text-[11px] font-medium hover:border-ink hover:text-ink sm:min-h-0 sm:min-w-0 sm:px-2.5 dark:border-rule-dark dark:hover:border-ink-light dark:hover:text-ink-light"
                  title="Copy Top 5 AI Dispatch formatted for Slack, WhatsApp, or Markdown"
                  aria-label="Copy Top 5 brief"
                >
                  {briefCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
                      <span className="hidden sm:inline">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Copy Top 5</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleRefreshNow}
                disabled={edition.isRefreshing}
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center gap-1.5 px-2 py-1 hover:bg-newsprint-alt hover:text-ink disabled:opacity-60 sm:min-h-0 sm:min-w-0 dark:hover:bg-newsprint-darkAlt dark:hover:text-ink-light"
                title={
                  IS_WEB_BUILD
                    ? 'Check for a newer edition (auto-updates every 45 minutes)'
                    : 'Refresh AI edition'
                }
                aria-label="Refresh edition"
              >
                {refreshNote === 'updated' || refreshNote === 'latest' ? (
                  <Check className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
                ) : (
                  <RefreshCw className={`h-3.5 w-3.5 ${edition.isRefreshing ? 'animate-spin' : ''}`} />
                )}
                <span className="hidden sm:inline">
                  {edition.isRefreshing
                    ? 'Typesetting…'
                    : refreshNote === 'updated'
                      ? 'New edition!'
                      : refreshNote === 'latest'
                        ? 'Up to date'
                        : 'Refresh'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleTheme()}
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center p-1.5 hover:bg-newsprint-alt hover:text-ink sm:min-h-0 sm:min-w-0 dark:hover:bg-newsprint-darkAlt dark:hover:text-ink-light"
                title={settings.theme === 'dark' ? 'Switch to light newsprint' : 'Switch to dark newsprint'}
                aria-label="Toggle color theme"
              >
                {settings.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>

            {!IS_WEB_BUILD && (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2 py-1 hover:bg-newsprint-alt hover:text-ink dark:hover:bg-newsprint-darkAlt dark:hover:text-ink-light"
                  title="Settings & Sources"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Settings</span>
                </button>
              )}
            </div>
          </div>

          {/* Locked Brand Masthead */}
          <div className="broadsheet-double-rule px-1 py-4 text-center sm:py-6">
            <button
              type="button"
              onClick={handleCloseStory}
              className="font-serif text-[2rem] font-bold leading-none tracking-[0.04em] sm:text-5xl sm:tracking-[0.06em]"
            >
              {BRAND_MASTHEAD_TITLE}
            </button>
            <div className="mt-2 flex flex-col items-center justify-center gap-x-2 gap-y-1 font-sans text-[10px] uppercase tracking-[0.12em] text-ink-muted sm:flex-row sm:flex-wrap sm:text-[11px] sm:tracking-[0.14em] dark:text-ink-lightMuted">
              <span>{formatDateline(new Date())}</span>
              {(IS_WEB_BUILD ? BRAND_TAGLINE_WEB : BRAND_TAGLINE)
                .split('·')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((part) => (
                  <span key={part} className="inline-flex items-center gap-x-2">
                    <span aria-hidden="true" className="hidden sm:inline">
                      ·
                    </span>
                    <span>{part}</span>
                  </span>
                ))}
            </div>
          </div>

          {/* Subtle ink-pour progress ribbon while fetching fresh dispatches */}
          {edition.isRefreshing && edition.stories.length > 0 && (
            <div className="mt-0" aria-live="polite">
              <div className="press-brew-track">
                <div className="press-brew-bar" />
              </div>
              <div className="flex items-center justify-center gap-2 py-1.5 font-sans text-[10px] uppercase tracking-[0.14em] text-accent dark:text-accent-dark">
                <span aria-hidden="true" className="inline-flex h-2.5 items-end gap-[2px]">
                  <span className="brew-eq-bar inline-block h-full w-[2px] bg-current" style={{ animationDelay: '0ms' }} />
                  <span className="brew-eq-bar inline-block h-full w-[2px] bg-current" style={{ animationDelay: '180ms' }} />
                  <span className="brew-eq-bar inline-block h-full w-[2px] bg-current" style={{ animationDelay: '360ms' }} />
                </span>
                <span>Typesetting latest dispatches…</span>
              </div>
            </div>
          )}

          {/* Section Filter & 15-Day Search Bar */}
          {!activeStory && !extensionsOpen && categories.length > 1 && (
            <nav
              aria-label="AI sections"
              className="flex flex-col border-b border-rule font-sans sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 dark:border-rule-dark"
            >
              <div className="no-scrollbar flex items-center gap-4 overflow-x-auto py-2.5 sm:gap-5">
                {categories.map((cat) => {
                  const active = cat === selectedCategory;
                  const label = cat === 'Saved' ? `Saved (${bookmarks.length})` : cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`whitespace-nowrap border-b-2 pb-1 text-[11px] uppercase tracking-[0.12em] transition sm:tracking-[0.14em] ${
                        active
                          ? 'border-ink font-semibold text-ink dark:border-ink-light dark:text-ink-light'
                          : 'border-transparent text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 pb-2.5 lg:pb-0">
                <div className="relative flex w-full items-center sm:w-auto">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-muted sm:left-2 sm:h-3 sm:w-3 dark:text-ink-lightMuted" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search archive…"
                    aria-label="Search archive"
                    className="w-full border border-rule bg-white/60 py-1.5 pl-8 pr-8 text-[16px] outline-none placeholder:text-ink-muted/70 focus:border-ink sm:w-52 sm:py-1 sm:pl-7 sm:pr-6 sm:text-[11px] dark:border-rule-dark dark:bg-newsprint-darkAlt dark:placeholder:text-ink-lightMuted/60 dark:focus:border-ink-light"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 p-0.5 text-ink-muted hover:text-ink sm:right-1.5 dark:text-ink-lightMuted dark:hover:text-ink-light"
                    >
                      <X className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    </button>
                  )}
                </div>
                <span className="hidden shrink-0 text-[11px] text-ink-muted lg:inline dark:text-ink-lightMuted">
                  {filteredStories.length} {filteredStories.length === 1 ? 'item' : 'items'}
                </span>
              </div>
            </nav>
          )}

          {/* Subtle Role Lens, Blindspot & Time-Window Bar */}
          {!activeStory && !extensionsOpen && loaded && edition.stories.length > 0 && selectedCategory !== 'Saved' && (
            <div className="flex flex-col gap-2 border-b border-rule/70 py-2 font-sans text-[10.5px] lg:flex-row lg:items-center lg:justify-between dark:border-rule-dark/70">
              <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto">
                <span className="mr-1 shrink-0 uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                  Lens:
                </span>
                {ROLE_LENS_OPTIONS.map((opt) => {
                  const active = roleLens === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeRoleLens(opt.id)}
                      title={opt.hint}
                      className={`shrink-0 whitespace-nowrap border px-2.5 py-1 uppercase tracking-[0.1em] transition sm:px-2 sm:py-0.5 ${
                        active
                          ? 'border-ink bg-ink text-newsprint dark:border-ink-light dark:bg-ink-light dark:text-ink'
                          : 'border-transparent text-ink-muted hover:border-rule hover:text-ink dark:text-ink-lightMuted dark:hover:border-rule-dark dark:hover:text-ink-light'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <span aria-hidden="true" className="mx-1 shrink-0 text-rule dark:text-rule-dark">
                  |
                </span>
                <button
                  type="button"
                  onClick={() => setBlindspotsOnly((prev) => !prev)}
                  title="High-traction AI repos, papers, and discussions missed by mainstream tech media"
                  className={`shrink-0 whitespace-nowrap border px-2.5 py-1 uppercase tracking-[0.1em] transition sm:px-2 sm:py-0.5 ${
                    blindspotsOnly
                      ? 'border-accent bg-accent text-newsprint dark:border-accent-dark dark:bg-accent-dark dark:text-ink'
                      : 'border-accent/50 text-accent hover:bg-accent hover:text-newsprint dark:border-accent-dark/50 dark:text-accent-dark dark:hover:bg-accent-dark dark:hover:text-ink'
                  }`}
                >
                  Blindspots
                </button>
              </div>

              <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto">
                {TIME_WINDOW_OPTIONS.map((w) => {
                  const active = timeWindow === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setTimeWindow(w.id)}
                      className={`shrink-0 whitespace-nowrap border px-2.5 py-1 uppercase tracking-[0.1em] transition sm:px-2 sm:py-0.5 ${
                        active
                          ? 'border-ink bg-ink text-newsprint dark:border-ink-light dark:bg-ink-light dark:text-ink'
                          : 'border-transparent text-ink-muted hover:border-rule hover:text-ink dark:text-ink-lightMuted dark:hover:border-rule-dark dark:hover:text-ink-light'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact active-filter summary / honest fallback banner */}
          {!activeStory &&
            !extensionsOpen &&
            loaded &&
            selectedCategory !== 'Saved' &&
            (fallbackNotice ||
              roleLens !== 'all' ||
              blindspotsOnly ||
              timeWindow !== 'all' ||
              showNewOnly ||
              searchQuery.trim()) && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b py-1.5 font-sans text-[10.5px] ${
                  fallbackNotice
                    ? 'border-accent/35 bg-newsprint-alt/65 px-2.5 text-ink dark:border-accent-dark/35 dark:bg-newsprint-darkAlt/65 dark:text-ink-light'
                    : 'border-rule/50 text-ink-muted dark:border-rule-dark/50 dark:text-ink-lightMuted'
                }`}
              >
                <span>
                  {fallbackNotice ? (
                    fallbackNotice
                  ) : (
                    <>
                      Showing{' '}
                      <strong className="font-semibold text-ink dark:text-ink-light">
                        {filteredStories.length}
                      </strong>{' '}
                      {filteredStories.length === 1 ? 'item' : 'items'}
                      {roleLens !== 'all'
                        ? ` · ${ROLE_LENS_OPTIONS.find((o) => o.id === roleLens)?.label ?? roleLens}`
                        : ''}
                      {blindspotsOnly ? ' · Blindspots' : ''}
                      {timeWindow !== 'all'
                        ? ` · ${TIME_WINDOW_OPTIONS.find((w) => w.id === timeWindow)?.label ?? timeWindow}`
                        : ''}
                      {showNewOnly ? ' · New since last visit' : ''}
                      {searchQuery.trim() ? ` · “${searchQuery.trim()}”` : ''}
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setBlindspotsOnly(false);
                    setShowNewOnly(false);
                    setTimeWindow('all');
                    handleChangeRoleLens('all');
                  }}
                  className="shrink-0 whitespace-nowrap underline decoration-rule underline-offset-2 hover:text-ink dark:decoration-rule-dark dark:hover:text-ink-light"
                >
                  Reset filters
                </button>
              </div>
            )}
          {/* Compact Muted Sources recovery strip (web only, shown only when sources are muted) */}
          {!activeStory && !extensionsOpen && IS_WEB_BUILD && mutedSources.length > 0 && selectedCategory !== 'Saved' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule/50 py-1.5 font-sans text-[10.5px] text-ink-muted dark:border-rule-dark/50 dark:text-ink-lightMuted">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1 uppercase tracking-[0.1em]">
                  <VolumeX className="h-3 w-3" />
                  Muted:
                </span>
                {mutedSources.map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => handleUnmuteSource(src)}
                    title={`Unmute ${src}`}
                    className="inline-flex items-center gap-1 border border-rule px-1.5 py-0.5 text-[10px] hover:border-ink hover:text-ink dark:border-rule-dark dark:hover:border-ink-light dark:hover:text-ink-light"
                  >
                    <span>{src}</span>
                    <X className="h-2.5 w-2.5" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleClearMutedSources}
                className="shrink-0 whitespace-nowrap underline decoration-rule underline-offset-2 hover:text-ink dark:decoration-rule-dark dark:hover:text-ink-light"
              >
                Unmute all
              </button>
            </div>
          )}

          {/* Export Saved (.md) bar when viewing Bookmarks */}
          {!activeStory && !extensionsOpen && selectedCategory === 'Saved' && bookmarks.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule/70 py-2 font-sans text-[11px] text-ink-muted dark:border-rule-dark/70 dark:text-ink-lightMuted">
              <span>
                <strong className="font-semibold text-ink dark:text-ink-light">{bookmarks.length}</strong>{' '}
                saved {bookmarks.length === 1 ? 'item' : 'items'} (stored locally on this device)
              </span>
              <button
                type="button"
                onClick={handleExportSaved}
                className="inline-flex items-center gap-1.5 border border-rule px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.1em] hover:border-ink hover:text-ink dark:border-rule-dark dark:hover:border-ink-light dark:hover:text-ink-light"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Saved (.md)</span>
              </button>
            </div>
          )}
        </header>

        {/* Non-blocking Fail-Open Notice */}
        {showErrorBanner && (
          <div className="mb-6 flex items-center justify-between gap-3 border border-rule bg-newsprint-alt px-4 py-2 font-sans text-xs text-ink-muted dark:border-rule-dark dark:bg-newsprint-darkAlt dark:text-ink-lightMuted">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent dark:text-accent-dark" />
              <span>{edition.lastError}</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedError(edition.lastError)}
              className="shrink-0 p-0.5 hover:text-ink dark:hover:text-ink-light"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Dedicated Extensions & Open Feeds Sub-Page */}
        {extensionsOpen ? (
          <ExtensionsPage onBack={handleCloseStory} />
        ) : activeStory ? (
            <StoryReader
              story={activeStory}
              settings={settings}
              isWebMode={IS_WEB_BUILD}
              isBookmarked={bookmarkIds.has(activeStory.url)}
              relatedStories={relatedStories}
              onBack={handleCloseStory}
              onSelectStory={handleOpenStory}
              onToggleBookmark={handleToggleBookmark}
              onMarkRead={handleMarkRead}
              onOpenSettings={() => setDrawerOpen(true)}
            />
        ) : !loaded || (edition.stories.length === 0 && edition.isRefreshing) ? (
          <div className="py-16">
            <p className="mb-8 text-center font-serif text-lg italic text-ink-muted dark:text-ink-lightMuted">
              Typesetting today’s AI edition…
            </p>
            <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="space-y-3 border-t border-rule pt-4 dark:border-rule-dark">
                  <div className="h-2.5 w-16 animate-pulse bg-rule/60 dark:bg-rule-dark" />
                  <div className="h-6 w-full animate-pulse bg-rule/50 dark:bg-rule-dark/80" />
                  <div className="h-6 w-4/5 animate-pulse bg-rule/50 dark:bg-rule-dark/80" />
                  <div className="h-3.5 w-full animate-pulse bg-rule/35 dark:bg-rule-dark/50" />
                  <div className="h-3.5 w-3/4 animate-pulse bg-rule/35 dark:bg-rule-dark/50" />
                </div>
              ))}
            </div>
          </div>
        ) : !hasAnyStory ? (
          searchQuery.trim() || roleLens !== 'all' || blindspotsOnly || timeWindow !== 'all' || showNewOnly ? (
            <div className="mx-auto max-w-md py-20 text-center">
              <h2 className="font-serif text-2xl font-bold">No matching stories in this view.</h2>
              <p className="mt-2 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
                {searchQuery.trim()
                  ? `Nothing matched “${searchQuery.trim()}” in this view.`
                  : 'No stories matched this filter combination right now. Reset to view the full archive across All Readers.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setBlindspotsOnly(false);
                  setShowNewOnly(false);
                  setTimeWindow('all');
                  handleChangeRoleLens('all');
                }}
                className="mt-6 border border-ink bg-ink px-4 py-2 font-sans text-xs font-medium text-newsprint hover:opacity-90 dark:border-ink-light dark:bg-ink-light dark:text-ink"
              >
                Show All Readers (Archive)
              </button>
            </div>
          ) : (
            <div className="mx-auto max-w-md py-20 text-center">
              <h2 className="font-serif text-2xl font-bold">No AI dispatches on the press yet.</h2>
              <p className="mt-2 font-sans text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
                Refresh to pull the latest AI news, Hacker News discussions, GitHub repos, papers, and podcasts.
              </p>
              <div className="mt-6 flex flex-col items-stretch justify-center gap-2.5 font-sans text-xs sm:flex-row sm:items-center sm:gap-3">
                <button
                  type="button"
                  onClick={handleRefreshNow}
                  className="inline-flex items-center justify-center gap-1.5 border border-ink bg-ink px-4 py-2.5 font-medium text-newsprint hover:opacity-90 sm:py-2 dark:border-ink-light dark:bg-ink-light dark:text-ink"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Fetch Latest AI Edition
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="border border-rule px-4 py-2.5 font-medium hover:border-ink sm:py-2 dark:border-rule-dark dark:hover:border-ink-light"
                >
                  Configure Sources
                </button>
              </div>
            </div>
          )
        ) : (
          <main
            key={`${selectedCategory}-${roleLens}-${timeWindow}-${blindspotsOnly}-${showNewOnly}-${safePage}`}
            className="press-enter"
          >
            {/* Lead Story (Page 1 spotlight) */}
            {leadStory && (
            <article
              data-story-idx={0}
              className={`border-b border-rule pb-8 pt-6 dark:border-rule-dark ${
                focusedIndex === 0 ? 'ring-1 ring-ink/50 ring-offset-4 ring-offset-newsprint dark:ring-ink-light/50 dark:ring-offset-newsprint-dark' : ''
              }`}
            >
              <div
                className={
                  leadStory.imageUrl
                    ? 'grid grid-cols-1 items-start gap-8 lg:grid-cols-12'
                    : 'max-w-4xl'
                }
              >
                <div
                  className={`transition-opacity ${leadStory.imageUrl ? 'lg:col-span-7' : ''} ${
                    readUrls.has(leadStory.url) ? 'opacity-65' : ''
                  }`}
                >
                  <div className="mb-2.5 flex items-center gap-2 font-sans text-[11px] uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                    <span className="font-semibold text-accent dark:text-accent-dark">
                      {leadStory.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(leadStory.publishedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{leadStory.isAiCurated ? 'Lead Pick' : 'Top Story'}</span>
                  </div>

                  <h2 className="break-words font-serif text-[1.85rem] font-bold leading-[1.14] tracking-[-0.02em] sm:text-4xl lg:text-[2.6rem]">
                    <button
                      type="button"
                      onClick={() => handleOpenStory(leadStory)}
                      className="headline-link text-left text-ink dark:text-ink-light"
                    >
                      {leadStory.title}
                    </button>
                  </h2>

                  {leadStory.digest && (
                    <p className="mt-4 max-w-2xl font-serif text-[17px] leading-[1.6] text-ink/90 dark:text-ink-light/90">
                      {leadStory.digest}
                    </p>
                  )}

                  <SignalBadges story={leadStory} />

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-sans text-xs">
                    {hasMoreInside(leadStory) && (
                      <button
                        type="button"
                        onClick={() => handleOpenStory(leadStory)}
                        className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.08em] text-ink hover:underline dark:text-ink-light"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{leadStory.kind === 'podcast' ? 'Play Episode' : 'Read Brief'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(leadStory)}
                      className={`inline-flex items-center gap-1 uppercase tracking-[0.08em] ${
                        bookmarkIds.has(leadStory.url)
                          ? 'font-semibold text-accent dark:text-accent-dark'
                          : 'text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light'
                      }`}
                    >
                      <Bookmark
                        className={`h-3.5 w-3.5 ${bookmarkIds.has(leadStory.url) ? 'bookmark-stamp fill-current' : ''}`}
                      />
                      <span>{bookmarkIds.has(leadStory.url) ? 'Saved' : 'Save'}</span>
                    </button>
                    <a
                      href={leadStory.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleMarkRead(leadStory.url)}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.08em] text-ink-muted hover:text-ink hover:underline dark:text-ink-lightMuted dark:hover:text-ink-light"
                    >
                      <span>{leadStory.source}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  <AlsoCovered story={leadStory} onMarkRead={handleMarkRead} />
                </div>

                {leadStory.imageUrl && (
                  <button
                    type="button"
                    onClick={() => handleOpenStory(leadStory)}
                    className="block w-full text-left lg:col-span-5"
                  >
                    <StoryImage
                      src={leadStory.imageUrl}
                      alt={leadStory.title}
                      eager
                      className="max-h-[340px] w-full object-contain transition duration-300 hover:opacity-95"
                    />
                  </button>
                )}
              </div>
            </article>
            )}

            {/* Structured Daily Picks Shelf + 5-Min Morning Checklist (Page 1 of All, no active search) */}
            {showDailyPicks && (
              <section
                aria-label="Daily Picks"
                className="border-b border-rule bg-newsprint-alt/45 dark:border-rule-dark dark:bg-newsprint-darkAlt/45"
              >
                {(() => {
                  const checklistItems = [
                    { label: 'Lead', story: leadStory },
                    { label: 'Repo', story: dailyPicks.repo },
                    { label: 'Paper', story: dailyPicks.paper },
                    { label: 'Listen', story: dailyPicks.podcast },
                  ].filter((item): item is { label: string; story: CuratedStory } => Boolean(item.story));
                  const doneCount = checklistItems.filter((item) => readUrls.has(item.story.url)).length;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-rule/70 px-4 py-2 font-sans text-[10px] uppercase tracking-[0.13em] sm:px-5 dark:border-rule-dark/70">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold text-ink-muted dark:text-ink-lightMuted">
                          5-Min Morning Read:
                        </span>
                        {checklistItems.map((item) => {
                          const done = readUrls.has(item.story.url);
                          return (
                            <button
                              key={item.label}
                              type="button"
                              onClick={() => handleOpenStory(item.story)}
                              className={`inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                                done
                                  ? 'font-semibold text-accent dark:text-accent-dark'
                                  : 'text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`inline-flex h-3 w-3 items-center justify-center rounded-full border text-[8px] ${
                                  done
                                    ? 'border-accent bg-accent text-newsprint dark:border-accent-dark dark:bg-accent-dark dark:text-ink'
                                    : 'border-rule dark:border-rule-dark'
                                }`}
                              >
                                {done ? '✓' : ''}
                              </span>
                              <span className={done ? 'line-through decoration-current/60' : ''}>
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <span className="flex items-center gap-2 whitespace-nowrap font-semibold text-ink-muted dark:text-ink-lightMuted">
                        {streak.count > 0 && (
                          <span className="border border-accent/50 px-1.5 py-0.5 text-[9.5px] text-accent dark:border-accent-dark/50 dark:text-accent-dark">
                            {streak.count}-day streak
                          </span>
                        )}
                        <span>
                          {doneCount === checklistItems.length && checklistItems.length > 0
                            ? 'Caught up ✓'
                            : `${doneCount} / ${checklistItems.length} read`}
                        </span>
                      </span>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-1 md:grid-cols-3">
                  {[
                    { label: 'Repo of the Day', story: dailyPicks.repo },
                    { label: 'Paper of the Day', story: dailyPicks.paper },
                    { label: 'Listen of the Day', story: dailyPicks.podcast },
                  ]
                    .filter((p): p is { label: string; story: CuratedStory } => Boolean(p.story))
                    .map((pick, idx) => (
                      <button
                        key={pick.label}
                        type="button"
                        onClick={() => handleOpenStory(pick.story)}
                        className={`group flex min-w-0 flex-col px-4 py-4 text-left transition hover:bg-newsprint-alt sm:px-5 sm:py-5 dark:hover:bg-newsprint-darkAlt ${
                          idx > 0 ? 'border-t border-rule md:border-l md:border-t-0 dark:border-rule-dark' : ''
                        }`}
                      >
                        <div className="font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-accent dark:text-accent-dark">
                          {pick.label}
                        </div>
                        <div className="mt-1.5 break-words font-serif text-[1.02rem] font-bold leading-snug group-hover:underline">
                          {pick.story.title}
                        </div>
                        <div className="mt-auto flex flex-wrap items-center gap-x-2 pt-2.5 font-sans text-[10.5px] uppercase tracking-[0.06em] text-ink-muted dark:text-ink-lightMuted">
                          <span>{pick.story.source}</span>
                          {pick.story.stars ? <span>· ★ {pick.story.stars.toLocaleString()}</span> : null}
                          {pick.story.points ? <span>· ▲ {pick.story.points}</span> : null}
                          {pick.story.duration ? <span>· {pick.story.duration}</span> : null}
                        </div>
                      </button>
                    ))}
                </div>
              </section>
            )}

            {/* Secondary Stories Grid */}
            {secondaryStories.length > 0 && (
              <section
                aria-label="More AI dispatches"
                className="grid grid-cols-1 gap-x-0 md:grid-cols-2 lg:grid-cols-3"
              >
                {secondaryStories.map((story, index) => {
                  const isRead = readUrls.has(story.url);
                  const isSaved = bookmarkIds.has(story.url);
                  const dividerClasses = [
                    index % 2 === 1 ? 'md:border-l md:pl-7' : 'md:pr-7',
                    index % 3 !== 0 ? 'lg:border-l lg:pl-7' : 'lg:border-l-0 lg:pl-0',
                    index % 3 !== 2 ? 'lg:pr-7' : 'lg:pr-0',
                  ].join(' ');

                  const cardIdx = safePage === 1 ? index + 1 : index;
                  const isFocused = focusedIndex === cardIdx;
                  return (
                    <article
                      key={story.id}
                      data-story-idx={cardIdx}
                      style={index < 6 ? { animationDelay: `${index * 35}ms` } : undefined}
                      className={`press-stagger flex min-w-0 flex-col border-b border-rule py-6 transition-opacity sm:py-7 dark:border-rule-dark ${dividerClasses} ${
                        isRead ? 'opacity-60' : ''
                      } ${isFocused ? 'bg-newsprint-alt/70 ring-1 ring-inset ring-ink/35 dark:bg-newsprint-darkAlt/70 dark:ring-ink-light/35' : ''}`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 font-sans text-[10px] uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                        <span className="font-semibold text-accent dark:text-accent-dark">
                          {story.category}
                        </span>
                        <div className="flex items-center gap-2">
                          <span>{formatRelativeTime(story.publishedAt)}</span>
                          {IS_WEB_BUILD && selectedCategory !== 'Saved' && (
                            <button
                              type="button"
                              onClick={() => handleMuteSource(story.source)}
                              className="p-0.5 opacity-60 hover:text-ink hover:opacity-100 dark:hover:text-ink-light"
                              title={`Mute ${story.source} on this device`}
                              aria-label={`Mute ${story.source}`}
                            >
                              <VolumeX className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleBookmark(story)}
                            className={`p-0.5 hover:text-ink dark:hover:text-ink-light ${
                              isSaved ? 'text-accent dark:text-accent-dark' : ''
                            }`}
                            title={isSaved ? 'Remove bookmark' : 'Save for later'}
                            aria-label={isSaved ? 'Remove bookmark' : 'Save story'}
                          >
                            <Bookmark className={`h-3 w-3 ${isSaved ? 'bookmark-stamp fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>

                      <h3 className="break-words font-serif text-[1.2rem] font-bold leading-[1.24] tracking-[-0.01em] sm:text-[1.22rem]">
                        <button
                          type="button"
                          onClick={() => handleOpenStory(story)}
                          className="headline-link text-left text-ink dark:text-ink-light"
                        >
                          {story.title}
                        </button>
                      </h3>

                      {story.digest && (
                        <p className="mt-2.5 flex-1 break-words font-serif text-[14.5px] leading-[1.55] text-ink/85 dark:text-ink-light/85">
                          {story.digest}
                        </p>
                      )}

                      <SignalBadges story={story} />

                      <div className="mt-4 pt-1 font-sans text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {hasMoreInside(story) ? (
                            <button
                              type="button"
                              onClick={() => handleOpenStory(story)}
                              className="inline-flex shrink-0 items-center gap-1 font-semibold uppercase tracking-[0.06em] text-ink hover:underline dark:text-ink-light"
                            >
                              <span>{story.kind === 'podcast' ? 'Play episode' : 'Read brief'}</span>
                            </button>
                          ) : (
                            <span />
                          )}
                          <a
                            href={story.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleMarkRead(story.url)}
                            className="inline-flex min-w-0 max-w-full items-center gap-0.5 uppercase tracking-[0.06em] text-ink-muted hover:text-ink hover:underline dark:text-ink-lightMuted dark:hover:text-ink-light"
                          >
                            <span className="truncate">{story.source}</span>
                            <ArrowUpRight className="h-3 w-3 shrink-0" />
                          </a>
                        </div>
                        <AlsoCovered story={story} onMarkRead={handleMarkRead} />
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

            {/* Classic Broadsheet Pagination (single hairline rule above via last card's border-b) */}
            {totalPages > 1 ? (
              <nav
                aria-label="Pagination"
                className="flex flex-col items-center gap-3 pb-2 pt-7 font-sans text-xs sm:flex-row sm:justify-between"
              >
                <span className="text-[11px] uppercase tracking-[0.12em] text-ink-muted dark:text-ink-lightMuted">
                  Page {safePage} of {totalPages} · {filteredStories.length} items
                </span>

                <div className="flex flex-wrap items-center justify-center gap-0.5 sm:gap-1">
                  <button
                    type="button"
                    disabled={safePage === 1}
                    onClick={() => handleGoToPage(safePage - 1)}
                    className="border border-rule px-2 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.05em] hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-[11px] sm:tracking-[0.08em] dark:border-rule-dark dark:hover:border-ink-light"
                  >
                    Prev
                  </button>

                  {pageNumbers.map((entry, idx) =>
                    entry === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-0.5 text-ink-muted sm:px-2 dark:text-ink-lightMuted"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={entry}
                        type="button"
                        onClick={() => handleGoToPage(entry)}
                        aria-current={entry === safePage ? 'page' : undefined}
                        className={`min-w-[28px] border px-1.5 py-1.5 text-[10.5px] font-medium transition sm:min-w-[32px] sm:px-2 sm:text-[11px] ${
                          entry === safePage
                            ? 'border-ink bg-ink text-newsprint dark:border-ink-light dark:bg-ink-light dark:text-ink'
                            : 'border-rule text-ink-muted hover:border-ink hover:text-ink dark:border-rule-dark dark:text-ink-lightMuted dark:hover:border-ink-light dark:hover:text-ink-light'
                        }`}
                      >
                        {entry}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={safePage === totalPages}
                    onClick={() => handleGoToPage(safePage + 1)}
                    className="border border-rule px-2 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.05em] hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-[11px] sm:tracking-[0.08em] dark:border-rule-dark dark:hover:border-ink-light"
                  >
                    Next
                  </button>
                </div>
              </nav>
            ) : (
              selectedCategory !== 'Saved' && (
                <div className="mx-auto mt-10 max-w-md py-4 text-center">
                  <div className="mx-auto mb-3 h-px w-16 bg-rule dark:bg-rule-dark" />
                  <p className="font-serif text-base italic text-ink-muted dark:text-ink-lightMuted">
                    {filteredStories.length} {filteredStories.length === 1 ? 'item' : 'items'} in this section — you’re all caught up.
                  </p>
                </div>
              )
            )}
          </main>
        )}

        {/* Quiet Editorial Footer — caps & dots matching masthead, credit right-aligned on desktop */}
        <footer className="mt-6 flex flex-col items-center gap-2 border-t border-rule pt-5 text-center font-sans text-[10px] uppercase tracking-[0.12em] text-ink-muted sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-2 sm:pt-4 sm:text-left sm:text-[10.5px] sm:tracking-[0.13em] dark:border-rule-dark dark:text-ink-lightMuted">
          <div className="flex flex-col items-center gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1">
            <span className="whitespace-nowrap">Zero backend · Local storage · No tracking</span>
            <span aria-hidden="true" className="hidden text-rule sm:inline dark:text-rule-dark">
              |
            </span>
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
              <a
                href={FEEDBACK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-nowrap underline decoration-rule/70 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink dark:decoration-rule-dark/80 dark:hover:text-ink-light dark:hover:decoration-ink-light"
              >
                Suggest a source
              </a>
              {IS_WEB_BUILD && (
                <>
                  <span aria-hidden="true" className="text-rule dark:text-rule-dark">
                    ·
                  </span>
                  <a
                    href="./feed.xml"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap underline decoration-rule/70 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink dark:decoration-rule-dark/80 dark:hover:text-ink-light dark:hover:decoration-ink-light"
                  >
                    RSS
                  </a>
                  <span aria-hidden="true" className="text-rule dark:text-rule-dark">
                    ·
                  </span>
                  <a
                    href="./ai-dispatch.opml"
                    download="ai-dispatch.opml"
                    className="whitespace-nowrap underline decoration-rule/70 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink dark:decoration-rule-dark/80 dark:hover:text-ink-light dark:hover:decoration-ink-light"
                  >
                    OPML
                  </a>
                </>
              )}
              <span aria-hidden="true" className="hidden text-rule sm:inline dark:text-rule-dark">
                ·
              </span>
              <button
                type="button"
                onClick={() => setShortcutsOpen((prev) => !prev)}
                className="hidden whitespace-nowrap uppercase tracking-[inherit] underline decoration-rule/70 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink sm:inline dark:decoration-rule-dark/80 dark:hover:text-ink-light dark:hover:decoration-ink-light"
                title="Keyboard shortcuts (?)"
              >
                Shortcuts (?)
              </button>
              {!IS_WEB_BUILD && (
                <>
                  <span aria-hidden="true" className="text-rule dark:text-rule-dark">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="whitespace-nowrap uppercase tracking-[inherit] underline decoration-rule/70 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink dark:decoration-rule-dark/80 dark:hover:text-ink-light dark:hover:decoration-ink-light"
                  >
                    Sources & optional AI
                  </button>
                </>
              )}
            </div>
          </div>
          <span className="whitespace-nowrap text-[10px] tracking-[0.12em] text-ink-muted/85 sm:ml-auto sm:text-right dark:text-ink-lightMuted/85">
            Developed and maintained by{' '}
            <a
              href="https://ketankapale.netlify.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-rule/70 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink dark:decoration-rule-dark/80 dark:hover:text-ink-light dark:hover:decoration-ink-light"
            >
              Ketan Kapale
            </a>
          </span>
        </footer>
      </div>

      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 px-4 backdrop-blur-[1px] dark:bg-black/60"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="press-enter w-full max-w-sm border border-ink bg-newsprint p-6 font-sans text-xs shadow-xl dark:border-ink-light dark:bg-newsprint-dark"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-rule pb-2 dark:border-rule-dark">
              <h3 className="font-serif text-lg font-bold">Keyboard Shortcuts</h3>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="p-1 text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="space-y-2.5 text-[11.5px]">
              {[
                ['/', 'Focus archive search'],
                ['j / k', 'Next / previous story'],
                ['Enter / o', 'Open focused story'],
                ['s', 'Save / unsave focused story'],
                ['n / p', 'Next / previous page'],
                ['Esc', 'Close reader or clear selection'],
                ['?', 'Toggle this legend'],
              ].map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted dark:text-ink-lightMuted">{label}</dt>
                  <dd className="border border-rule bg-newsprint-alt px-2 py-0.5 font-mono text-[10.5px] dark:border-rule-dark dark:bg-newsprint-darkAlt">
                    {key}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}

      <SettingsDrawer
        open={drawerOpen}
        settings={settings}
        onClose={() => setDrawerOpen(false)}
        onSave={handleSaveSettings}
      />
    </div>
  );
}
