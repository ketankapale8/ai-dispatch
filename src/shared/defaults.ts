import type {
  AiProviderConfig,
  AiProviderPreset,
  EditionState,
  FeedSource,
  UserSettings,
} from './types';

export const BRAND_MASTHEAD_TITLE = 'AI DISPATCH';
export const BRAND_TAGLINE = 'Your Independent AI Dispatch · Updated Every 15 Minutes';
export const BRAND_TAGLINE_WEB = 'Your Independent AI Dispatch · Updated Every 45 Minutes';

export const FEEDBACK_URL =
  'https://github.com/ketankapale8/ai-dispatch/issues/new?title=Source%20suggestion%3A%20&body=Source%20name%3A%0AFeed%20URL%3A%0ASection%20(AI%20News%2C%20Newsletters%2C%20Papers%2C%20Podcasts)%3A%0A';

export const FIREFOX_ADDON_URL =
  'https://addons.mozilla.org/en-GB/firefox/addon/ai-dispatch/';

export const ARCHIVE_RETENTION_DAYS = 15;
export const FULL_EXCERPT_KEEP_COUNT = 150;
export const AI_COOLDOWN_MINUTES = 60;
export const AI_MIN_NEW_STORIES = 5;

export const AI_PROVIDER_PRESETS: Record<AiProviderPreset, AiProviderConfig> = {
  groq: {
    label: 'Groq (Free Tier)',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'llama-3.3-70b-versatile',
    keyRequired: true,
    note: 'Fast free-tier inference. Get a key at console.groq.com.',
  },
  gemini: {
    label: 'Google Gemini (OpenAI-compat)',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    defaultModel: 'gemini-2.0-flash',
    keyRequired: true,
    note: 'Generous free tier via Google AI Studio (aistudio.google.com).',
  },
  openrouter: {
    label: 'OpenRouter (Free Models)',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyRequired: true,
    note: 'Access rotating free models. Create a key at openrouter.ai.',
  },
  custom: {
    label: 'Custom OpenAI-Compatible',
    endpoint: '',
    defaultModel: '',
    keyRequired: false,
    note: 'Any fast cloud endpoint accepting POST /chat/completions in OpenAI JSON format.',
  },
};

export const DEFAULT_TOPICS: string[] = [
  'AI News',
  'HN Discussed',
  'GitHub Repos',
  'Papers',
  'Podcasts',
  'Newsletters',
];

export const DEFAULT_FEEDS: FeedSource[] = [
  // AI News & Labs
  {
    id: 'openai-news',
    name: 'OpenAI News',
    url: 'https://openai.com/news/rss.xml',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'huggingface-blog',
    name: 'Hugging Face Blog',
    url: 'https://huggingface.co/blog/feed.xml',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'mit-tech-review-ai',
    name: 'MIT Tech Review AI',
    url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'google-ai-blog',
    name: 'Google AI Blog',
    url: 'https://blog.google/technology/ai/rss/',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'simon-willison',
    name: 'Simon Willison',
    url: 'https://simonwillison.net/atom/everything/',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'techcrunch-ai',
    name: 'TechCrunch AI',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'the-verge-ai',
    name: 'The Verge AI',
    url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'ars-technica-ai',
    name: 'Ars Technica AI',
    url: 'https://arstechnica.com/ai/feed/',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'nvidia-ai-blog',
    name: 'NVIDIA Blog',
    url: 'https://blogs.nvidia.com/feed/',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'wired-ai',
    name: 'Wired AI',
    url: 'https://www.wired.com/feed/tag/ai/latest/rss',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'marktechpost',
    name: 'MarkTechPost',
    url: 'https://www.marktechpost.com/feed/',
    topic: 'AI News',
    enabled: true,
  },
  {
    id: 'bair-blog',
    name: 'Berkeley AI Research',
    url: 'https://bair.berkeley.edu/blog/feed.xml',
    topic: 'AI News',
    enabled: true,
  },
  // Curated AI Newsletters
  {
    id: 'latent-space',
    name: 'Latent Space',
    url: 'https://www.latent.space/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'interconnects',
    name: 'Interconnects',
    url: 'https://www.interconnects.ai/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'ahead-of-ai',
    name: 'Ahead of AI',
    url: 'https://magazine.sebastianraschka.com/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'one-useful-thing',
    name: 'One Useful Thing',
    url: 'https://www.oneusefulthing.org/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'import-ai',
    name: 'Import AI',
    url: 'https://importai.substack.com/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'last-week-in-ai',
    name: 'Last Week in AI',
    url: 'https://lastweekin.ai/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'ai-snake-oil',
    name: 'AI Snake Oil',
    url: 'https://www.aisnakeoil.com/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'kdnuggets',
    name: 'KDnuggets',
    url: 'https://www.kdnuggets.com/feed',
    topic: 'Newsletters',
    enabled: true,
  },
  // Research Papers
  {
    id: 'arxiv-cs-ai',
    name: 'arXiv cs.AI',
    url: 'https://rss.arxiv.org/rss/cs.AI',
    topic: 'Papers',
    enabled: true,
  },
  {
    id: 'arxiv-cs-cl',
    name: 'arXiv cs.CL',
    url: 'https://rss.arxiv.org/rss/cs.CL',
    topic: 'Papers',
    enabled: true,
  },
  {
    id: 'arxiv-cs-lg',
    name: 'arXiv cs.LG',
    url: 'https://rss.arxiv.org/rss/cs.LG',
    topic: 'Papers',
    enabled: true,
  },
  {
    id: 'arxiv-cs-cv',
    name: 'arXiv cs.CV',
    url: 'https://rss.arxiv.org/rss/cs.CV',
    topic: 'Papers',
    enabled: true,
  },
  {
    id: 'arxiv-stat-ml',
    name: 'arXiv stat.ML',
    url: 'https://rss.arxiv.org/rss/stat.ML',
    topic: 'Papers',
    enabled: true,
  },
  // AI Podcasts
  {
    id: 'practical-ai-podcast',
    name: 'Practical AI',
    url: 'https://changelog.com/practicalai/feed',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'twiml-podcast',
    name: 'TWIML AI Podcast',
    url: 'https://feeds.megaphone.fm/MLN2155636147',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'latent-space-podcast',
    name: 'Latent Space Podcast',
    url: 'https://api.substack.com/feed/podcast/1084089.rss',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'mlst-podcast',
    name: 'ML Street Talk',
    url: 'https://anchor.fm/s/1e4a0eac/podcast/rss',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'aws-ml-blog',
    name: 'AWS Machine Learning',
    url: 'https://aws.amazon.com/blogs/machine-learning/feed/',
    topic: 'Newsletters',
    enabled: true,
  },
  {
    id: 'hard-fork',
    name: 'Hard Fork',
    url: 'https://feeds.simplecast.com/l2i9YnTd',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'ai-daily-brief',
    name: 'The AI Daily Brief',
    url: 'https://anchor.fm/s/f7cac464/podcast/rss',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'cognitive-revolution-podcast',
    name: 'The Cognitive Revolution',
    url: 'https://feeds.megaphone.fm/RINTP3108857801',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'frontier-ai-podcast',
    name: 'Frontier AI',
    url: 'https://media.rss.com/frontier-ai/feed.xml',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'last-week-in-ai-podcast',
    name: 'Last Week in AI Podcast',
    url: 'https://rss.art19.com/last-week-in-ai',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'no-priors-podcast',
    name: 'No Priors',
    url: 'https://feeds.megaphone.fm/nopriors',
    topic: 'Podcasts',
    enabled: true,
  },
  {
    id: 'ai-for-the-rest-of-us',
    name: 'AI For The Rest Of Us',
    url: 'https://anchor.fm/s/119bedd58/podcast/rss',
    topic: 'Podcasts',
    enabled: true,
  },
];

export const REFRESH_INTERVAL_OPTIONS = [
  { label: 'Every 15 minutes', value: 15 },
  { label: 'Every 30 minutes', value: 30 },
  { label: 'Every 1 hour', value: 60 },
  { label: 'Every 3 hours', value: 180 },
  { label: 'Every 6 hours', value: 360 },
  { label: 'Every 12 hours', value: 720 },
  { label: 'Daily (24 hours)', value: 1440 },
] as const;

export const DEFAULT_SETTINGS: UserSettings = {
  enableAiCuration: false,
  enableHnFeed: true,
  enableGithubRepos: true,
  enableHfPapers: true,
  provider: 'groq',
  endpoint: AI_PROVIDER_PRESETS.groq.endpoint,
  apiKey: '',
  model: AI_PROVIDER_PRESETS.groq.defaultModel,
  topics: [...DEFAULT_TOPICS],
  feeds: DEFAULT_FEEDS.map((f) => ({ ...f })),
  refreshIntervalMinutes: 15,
  maxStories: 1200,
  mastheadTitle: BRAND_MASTHEAD_TITLE,
  theme: 'light',
};

export const INITIAL_EDITION: EditionState = {
  stories: [],
  lastFetchedAt: null,
  lastAiCuratedAt: null,
  lastError: null,
  isRefreshing: false,
  usedFallback: true,
};
