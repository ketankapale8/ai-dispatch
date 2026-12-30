import type { EditionState, UserSettings } from '../shared/types';
import { DEFAULT_FEEDS, DEFAULT_SETTINGS } from '../shared/defaults';
import { fetchLiveAiSources } from '../background/sources';
import { parseFeedXml } from '../background/rss';
import { buildFallbackEdition, deduplicateAndCluster } from '../background/curation';

// Strictly used by `npm run dev` when opened in a regular browser tab
// outside an extension context. Never included in production bundles.

export const DEV_PREVIEW_SETTINGS: UserSettings = {
  ...DEFAULT_SETTINGS,
  enableAiCuration: false,
  maxStories: 1500,
};

async function fetchRealRssViaDevProxy(feeds = DEFAULT_FEEDS) {
  const enabled = feeds.filter((f) => f.enabled);
  const results = await Promise.allSettled(
    enabled.map(async (source) => {
      const res = await fetch(
        `/__dev_rss_proxy?url=${encodeURIComponent(source.url)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!res.ok) return [];
      const xml = await res.text();
      return parseFeedXml(xml, source);
    })
  );

  const items = [];
  for (const r of results) {
    if (r.status === 'fulfilled') items.push(...r.value);
  }
  return items;
}

// Fetches ALL enabled real RSS/Atom/Podcast feeds + live HN/GitHub/HF Papers APIs
// so localhost:5173 mirrors the exact full experience of the loaded extension.
export async function loadDevPreviewEdition(settings: UserSettings = DEV_PREVIEW_SETTINGS): Promise<EditionState> {
  try {
    const [rssItems, apiResult] = await Promise.all([
      fetchRealRssViaDevProxy(settings.feeds),
      fetchLiveAiSources({
        enableHn: settings.enableHnFeed,
        enableGithub: settings.enableGithubRepos,
        enableHfPapers: settings.enableHfPapers,
      }),
    ]);

    const allItems = [...rssItems, ...apiResult.items];
    if (allItems.length === 0) {
      return {
        stories: [],
        lastFetchedAt: Date.now(),
        lastError: 'Could not reach live feeds in dev preview. Try refreshing.',
        isRefreshing: false,
        usedFallback: true,
      };
    }

    const clustered = deduplicateAndCluster(allItems, new Set(), 0.45);
    const ranked = buildFallbackEdition(clustered);

    const customSources = new Set(
      settings.feeds.filter((f) => f.isCustom && f.enabled).map((f) => f.name.toLowerCase())
    );

    // Always keep up to 15 newest items from every user-added custom feed so
    // slower/monthly blogs immediately appear after adding them.
    const counts = new Map<string, number>();
    const customCounts = new Map<string, number>();
    const balanced = [];
    for (const story of ranked) {
      const srcKey = story.source.toLowerCase();
      if (customSources.has(srcKey)) {
        const cc = customCounts.get(srcKey) ?? 0;
        if (cc < 15) {
          customCounts.set(srcKey, cc + 1);
          balanced.push(story);
        }
        continue;
      }
      const c = counts.get(story.category) ?? 0;
      if (c >= 250) continue;
      counts.set(story.category, c + 1);
      balanced.push(story);
    }

    return {
      stories: balanced.slice(0, 1500),
      lastFetchedAt: Date.now(),
      lastError: null,
      isRefreshing: false,
      usedFallback: true,
      stats: {
        scannedCount: allItems.length,
        keptCount: Math.min(balanced.length, 1500),
        filteredCount: Math.max(0, allItems.length - Math.min(balanced.length, 1500)),
      },
    };
  } catch {
    return {
      stories: [],
      lastFetchedAt: Date.now(),
      lastError: 'Failed to load live dev preview feeds.',
      isRefreshing: false,
      usedFallback: true,
    };
  }
}
