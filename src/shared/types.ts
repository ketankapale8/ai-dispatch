export type StoryKind = 'article' | 'hn' | 'repo' | 'paper' | 'podcast';

export interface FeedSource {
  id: string;
  name: string;
  url: string;
  topic: string;
  enabled: boolean;
  isCustom?: boolean;
}

export interface FeedItem {
  id: string;
  title: string;
  url: string;
  source: string;
  snippet: string;
  fullExcerpt?: string;
  publishedAt: number;
  imageUrl?: string;
  topic: string;
  kind?: StoryKind;
  points?: number;
  commentsCount?: number;
  discussionUrl?: string;
  stars?: number;
  language?: string;
  audioUrl?: string;
  duration?: string;
  authors?: string;
}

export interface RelatedCoverage {
  source: string;
  url: string;
}

export interface ClusteredStory extends FeedItem {
  alsoCoveredBy: RelatedCoverage[];
}

export interface CuratedStory extends ClusteredStory {
  score: number;
  category: string;
  digest: string;
  isAiCurated: boolean;
}

export type AiProviderPreset = 'groq' | 'gemini' | 'openrouter' | 'custom';

export type ThemeMode = 'light' | 'dark';

export interface AiProviderConfig {
  label: string;
  endpoint: string;
  defaultModel: string;
  keyRequired: boolean;
  note: string;
}

export interface UserSettings {
  enableAiCuration: boolean;
  enableHnFeed: boolean;
  enableGithubRepos: boolean;
  enableHfPapers: boolean;
  provider: AiProviderPreset;
  endpoint: string;
  apiKey: string;
  model: string;
  topics: string[];
  feeds: FeedSource[];
  refreshIntervalMinutes: number;
  maxStories: number;
  mastheadTitle: string;
  theme: ThemeMode;
}

export interface EditionStats {
  scannedCount: number;
  keptCount: number;
  filteredCount: number;
  succeededSources?: number;
  totalSources?: number;
  degraded?: boolean;
}

export interface EditionState {
  stories: CuratedStory[];
  lastFetchedAt: number | null;
  lastAiCuratedAt?: number | null;
  lastError: string | null;
  isRefreshing: boolean;
  usedFallback: boolean;
  stats?: EditionStats;
}

export type BackgroundMessage =
  | { type: 'REFRESH_NOW' }
  | { type: 'UPDATE_ALARM'; intervalMinutes: number };

export const STORAGE_KEYS = {
  SETTINGS: 'broadsheet_settings',
  EDITION: 'broadsheet_edition',
  SEEN_URLS: 'broadsheet_seen_urls',
  READ_URLS: 'broadsheet_read_urls',
  BOOKMARKS: 'broadsheet_bookmarks',
} as const;
