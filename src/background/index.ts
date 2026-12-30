import {
  AI_COOLDOWN_MINUTES,
  AI_MIN_NEW_STORIES,
  ARCHIVE_RETENTION_DAYS,
  DEFAULT_SETTINGS,
  FULL_EXCERPT_KEEP_COUNT,
  INITIAL_EDITION,
} from '../shared/defaults';
import {
  STORAGE_KEYS,
  type BackgroundMessage,
  type CuratedStory,
  type EditionState,
  type UserSettings,
} from '../shared/types';
import {
  buildFallbackEdition,
  curateBatch,
  deduplicateAndCluster,
  normalizeUrlKey,
} from './curation';
import { fetchAllFeeds } from './rss';
import { fetchLiveAiSources } from './sources';

const ALARM_NAME = 'refresh-edition';
const MAX_SEEN_URLS = 1500;
const RETENTION_MS = ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const AI_COOLDOWN_MS = AI_COOLDOWN_MINUTES * 60 * 1000;

let activeRefresh: Promise<EditionState> | null = null;

async function readSettings(): Promise<UserSettings> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  const raw = stored[STORAGE_KEYS.SETTINGS] as Partial<UserSettings> | undefined;
  if (!raw) return { ...DEFAULT_SETTINGS, feeds: DEFAULT_SETTINGS.feeds.map((f) => ({ ...f })) };
  const rawProvider = raw.provider as string | undefined;
  const provider =
    rawProvider === 'groq' ||
    rawProvider === 'gemini' ||
    rawProvider === 'openrouter' ||
    rawProvider === 'custom'
      ? rawProvider
      : 'groq';

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    provider,
    topics: Array.isArray(raw.topics) ? raw.topics : [...DEFAULT_SETTINGS.topics],
    feeds: Array.isArray(raw.feeds) ? raw.feeds : DEFAULT_SETTINGS.feeds.map((f) => ({ ...f })),
  };
}

async function readEdition(): Promise<EditionState> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.EDITION);
  const raw = stored[STORAGE_KEYS.EDITION] as Partial<EditionState> | undefined;
  return {
    ...INITIAL_EDITION,
    ...raw,
    stories: Array.isArray(raw?.stories) ? raw.stories : [],
  };
}

async function readSeenUrls(): Promise<string[]> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SEEN_URLS);
  const raw = stored[STORAGE_KEYS.SEEN_URLS];
  return Array.isArray(raw) ? raw.filter((u): u is string => typeof u === 'string') : [];
}

function shouldAttemptAi(settings: UserSettings): boolean {
  if (!settings.enableAiCuration) return false;
  if (!settings.endpoint.trim()) return false;
  if (settings.provider === 'custom') return Boolean(settings.endpoint.trim());
  return Boolean(settings.apiKey.trim());
}

async function scheduleAlarm(intervalMinutes: number): Promise<void> {
  const safeMinutes = Math.max(15, Number.isFinite(intervalMinutes) ? intervalMinutes : 15);
  await chrome.alarms.clear(ALARM_NAME);
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: safeMinutes });
}

function mergeStoryFields(existing: CuratedStory, incoming: CuratedStory): CuratedStory {
  const coverageMap = new Map<string, { source: string; url: string }>();
  for (const ref of [...(existing.alsoCoveredBy ?? []), ...(incoming.alsoCoveredBy ?? [])]) {
    const key = ref.source.toLowerCase();
    if (!coverageMap.has(key) && key !== existing.source.toLowerCase()) {
      coverageMap.set(key, ref);
    }
  }

  const preferAi = incoming.isAiCurated || existing.isAiCurated;

  return {
    ...existing,
    ...incoming,
    publishedAt: Math.max(existing.publishedAt, incoming.publishedAt),
    snippet:
      incoming.snippet.length >= existing.snippet.length ? incoming.snippet : existing.snippet,
    fullExcerpt:
      (incoming.fullExcerpt?.length ?? 0) >= (existing.fullExcerpt?.length ?? 0)
        ? incoming.fullExcerpt
        : existing.fullExcerpt,
    imageUrl: incoming.imageUrl ?? existing.imageUrl,
    audioUrl: incoming.audioUrl ?? existing.audioUrl,
    duration: incoming.duration ?? existing.duration,
    authors: incoming.authors ?? existing.authors,
    discussionUrl: incoming.discussionUrl ?? existing.discussionUrl,
    points: Math.max(existing.points ?? 0, incoming.points ?? 0) || undefined,
    commentsCount: Math.max(existing.commentsCount ?? 0, incoming.commentsCount ?? 0) || undefined,
    stars: Math.max(existing.stars ?? 0, incoming.stars ?? 0) || undefined,
    language: incoming.language ?? existing.language,
    alsoCoveredBy: Array.from(coverageMap.values()),
    isAiCurated: preferAi,
    category: incoming.isAiCurated
      ? incoming.category
      : existing.isAiCurated
        ? existing.category
        : incoming.category,
    digest: incoming.isAiCurated
      ? incoming.digest
      : existing.isAiCurated
        ? existing.digest
        : incoming.digest,
    score: incoming.isAiCurated
      ? incoming.score
      : existing.isAiCurated
        ? existing.score
        : incoming.score,
  };
}

function mergeAndPruneArchive(
  existingStories: CuratedStory[],
  freshStories: CuratedStory[],
  maxStories: number,
  nowMs: number,
  customSourceNames: Set<string> = new Set()
): { stories: CuratedStory[]; newCount: number } {
  const cutoffMs = nowMs - RETENTION_MS;
  const byUrl = new Map<string, CuratedStory>();

  const isCustom = (s: CuratedStory) => customSourceNames.has(s.source.toLowerCase());

  for (const story of existingStories) {
    if (story.publishedAt < cutoffMs && !isCustom(story)) continue;
    byUrl.set(normalizeUrlKey(story.url), story);
  }

  let newCount = 0;
  for (const story of freshStories) {
    if (story.publishedAt < cutoffMs && !isCustom(story)) continue;
    const key = normalizeUrlKey(story.url);
    const existing = byUrl.get(key);
    if (existing) {
      byUrl.set(key, mergeStoryFields(existing, story));
    } else {
      byUrl.set(key, story);
      newCount += 1;
    }
  }

  // Balance archive cap across categories so high-volume feeds (e.g. arXiv)
  // never crowd out AI News, Newsletters, GitHub Repos, HN, or Podcasts.
  // Also always preserve up to 15 newest items from each user-added custom feed.
  const byNewest = Array.from(byUrl.values()).sort((a, b) => b.publishedAt - a.publishedAt);
  const perCategoryLimit = Math.max(150, Math.ceil(maxStories / 5));
  const categoryCounts = new Map<string, number>();
  const customCounts = new Map<string, number>();
  const balanced: CuratedStory[] = [];

  for (const story of byNewest) {
    if (isCustom(story)) {
      const srcKey = story.source.toLowerCase();
      const cc = customCounts.get(srcKey) ?? 0;
      if (cc < 15) {
        customCounts.set(srcKey, cc + 1);
        balanced.push(story);
      }
      continue;
    }
    const count = categoryCounts.get(story.category) ?? 0;
    if (count >= perCategoryLimit) continue;
    categoryCounts.set(story.category, count + 1);
    balanced.push(story);
    if (balanced.length >= maxStories) break;
  }

  // Trim fullExcerpt beyond the newest 150 items to stay well under chrome.storage.local quota.
  const capped = balanced.map((story, idx) => {
    if (idx < FULL_EXCERPT_KEEP_COUNT || !story.fullExcerpt) {
      return story;
    }
    const { fullExcerpt: _dropped, ...compact } = story;
    return compact;
  });

  // Final editorial order: balance high score with recency.
  capped.sort((a, b) => {
    const dayBucketA = Math.floor((nowMs - a.publishedAt) / (12 * 60 * 60 * 1000));
    const dayBucketB = Math.floor((nowMs - b.publishedAt) / (12 * 60 * 60 * 1000));
    if (dayBucketA !== dayBucketB) return dayBucketA - dayBucketB;
    return b.score - a.score || b.publishedAt - a.publishedAt;
  });

  return { stories: capped, newCount };
}

async function runRefreshEdition(isManual: boolean): Promise<EditionState> {
  const previousEdition = await readEdition();

  await chrome.storage.local.set({
    [STORAGE_KEYS.EDITION]: {
      ...previousEdition,
      isRefreshing: true,
    } satisfies EditionState,
  });

  try {
    const settings = await readSettings();
    const seenList = await readSeenUrls();
    const seenSet = new Set(seenList);

    const topicSet = new Set(settings.topics.map((t) => t.trim().toLowerCase()).filter(Boolean));
    const topicMatchedFeeds =
      topicSet.size > 0
        ? settings.feeds.filter((f) => f.enabled && topicSet.has(f.topic.trim().toLowerCase()))
        : settings.feeds.filter((f) => f.enabled);
    const targetFeeds =
      topicMatchedFeeds.length > 0 ? topicMatchedFeeds : settings.feeds.filter((f) => f.enabled);

    if (
      targetFeeds.length === 0 &&
      !settings.enableHnFeed &&
      !settings.enableGithubRepos &&
      !settings.enableHfPapers
    ) {
      const noFeedsState: EditionState = {
        ...previousEdition,
        isRefreshing: false,
        lastError: 'No AI sources are enabled. Enable a feed or live source in Settings.',
      };
      await chrome.storage.local.set({ [STORAGE_KEYS.EDITION]: noFeedsState });
      return noFeedsState;
    }

    const [rssResult, apiResult] = await Promise.all([
      targetFeeds.length > 0
        ? fetchAllFeeds(targetFeeds)
        : Promise.resolve({ items: [], succeededFeeds: 0, failedFeeds: [] }),
      fetchLiveAiSources({
        enableHn: settings.enableHnFeed,
        enableGithub: settings.enableGithubRepos,
        enableHfPapers: settings.enableHfPapers,
      }),
    ]);

    const items = [...rssResult.items, ...apiResult.items];
    const totalSucceeded = rssResult.succeededFeeds + apiResult.succeededSources;

    if (totalSucceeded === 0 || items.length === 0) {
      const failedFetchState: EditionState = {
        ...previousEdition,
        isRefreshing: false,
        lastError: 'Could not reach any AI news sources. Showing cached 15-day history.',
      };
      await chrome.storage.local.set({ [STORAGE_KEYS.EDITION]: failedFetchState });
      return failedFetchState;
    }

    const nowMs = Date.now();
    const clustered = deduplicateAndCluster(items, seenSet, 0.45);
    const existingKeys = new Set(previousEdition.stories.map((s) => normalizeUrlKey(s.url)));
    const incomingNewCount = clustered.reduce(
      (acc, story) => (existingKeys.has(normalizeUrlKey(story.url)) ? acc : acc + 1),
      0
    );

    const aiEligible = shouldAttemptAi(settings);
    const elapsedSinceAi = nowMs - (previousEdition.lastAiCuratedAt ?? 0);
    const aiCooldownReady =
      isManual || incomingNewCount >= AI_MIN_NEW_STORIES || elapsedSinceAi >= AI_COOLDOWN_MS;

    let freshCurated: CuratedStory[];
    let usedFallback = true;
    let lastError: string | null = null;
    let lastAiCuratedAt = previousEdition.lastAiCuratedAt ?? null;

    if (aiEligible && aiCooldownReady) {
      try {
        const aiTop = await curateBatch(clustered, settings);
        const aiIds = new Set(aiTop.map((s) => s.id));
        const remainder = buildFallbackEdition(clustered.filter((s) => !aiIds.has(s.id)));
        freshCurated = [...aiTop, ...remainder];
        usedFallback = false;
        lastAiCuratedAt = nowMs;
      } catch (err) {
        freshCurated = buildFallbackEdition(clustered);
        usedFallback = true;
        lastError =
          err instanceof Error
            ? err.message
            : 'AI curation unavailable. Showing Smart Local ranking.';
      }
    } else {
      freshCurated = buildFallbackEdition(clustered);
      usedFallback = !previousEdition.stories.some((s) => s.isAiCurated);
      lastError = null;
    }

    const maxStories = Math.max(150, Math.min(2500, settings.maxStories || 1200));
    const customSourceNames = new Set(
      settings.feeds.filter((f) => f.isCustom && f.enabled).map((f) => f.name.toLowerCase())
    );
    const { stories: mergedStories } = mergeAndPruneArchive(
      previousEdition.stories,
      freshCurated,
      maxStories,
      nowMs,
      customSourceNames
    );

    const nextSeen = [...seenList];
    const nextSeenSet = new Set(seenList);
    for (const story of mergedStories) {
      const key = normalizeUrlKey(story.url);
      if (!nextSeenSet.has(key)) {
        nextSeenSet.add(key);
        nextSeen.push(key);
      }
    }
    const cappedSeen = nextSeen.slice(-MAX_SEEN_URLS);

    const scannedCount = items.length;
    const keptCount = mergedStories.length;
    const nextEdition: EditionState = {
      stories: mergedStories,
      lastFetchedAt: nowMs,
      lastAiCuratedAt,
      lastError,
      isRefreshing: false,
      usedFallback,
      stats: {
        scannedCount,
        keptCount,
        filteredCount: Math.max(0, scannedCount - keptCount),
      },
    };

    await chrome.storage.local.set({
      [STORAGE_KEYS.EDITION]: nextEdition,
      [STORAGE_KEYS.SEEN_URLS]: cappedSeen,
    });

    return nextEdition;
  } catch (err) {
    const fallbackError: EditionState = {
      ...previousEdition,
      isRefreshing: false,
      lastError: err instanceof Error ? err.message : 'Unexpected refresh error.',
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.EDITION]: fallbackError });
    return fallbackError;
  }
}

function refreshEdition(isManual = false): Promise<EditionState> {
  if (!activeRefresh) {
    activeRefresh = runRefreshEdition(isManual).finally(() => {
      activeRefresh = null;
    });
  }
  return activeRefresh;
}

// Register MV3 listeners synchronously at the top level.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void refreshEdition(false);
  }
});

chrome.runtime.onMessage.addListener((message: BackgroundMessage, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'REFRESH_NOW') {
    refreshEdition(true)
      .then((edition) => sendResponse({ ok: true, edition }))
      .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  }

  if (message.type === 'UPDATE_ALARM') {
    scheduleAlarm(message.intervalMinutes)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  }

  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    let settings = stored[STORAGE_KEYS.SETTINGS] as UserSettings | undefined;
    if (!settings) {
      settings = { ...DEFAULT_SETTINGS, feeds: DEFAULT_SETTINGS.feeds.map((f) => ({ ...f })) };
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
    }
    await scheduleAlarm(settings.refreshIntervalMinutes);
    await refreshEdition(true);
  })();
});
