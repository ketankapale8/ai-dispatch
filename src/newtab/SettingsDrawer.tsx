import { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_PROVIDER_PRESETS,
  BRAND_MASTHEAD_TITLE,
  DEFAULT_FEEDS,
  FEEDBACK_URL,
  REFRESH_INTERVAL_OPTIONS,
} from '../shared/defaults';
import type { AiProviderPreset, FeedSource, UserSettings } from '../shared/types';

interface SettingsDrawerProps {
  open: boolean;
  settings: UserSettings;
  onClose: () => void;
  onSave: (next: UserSettings, refreshNow: boolean) => Promise<void>;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function sanitizeProvider(provider: string | undefined): AiProviderPreset {
  if (provider && provider in AI_PROVIDER_PRESETS) {
    return provider as AiProviderPreset;
  }
  return 'groq';
}

export function SettingsDrawer({ open, settings, onClose, onSave }: SettingsDrawerProps) {
  const [draft, setDraft] = useState<UserSettings>(() => ({
    ...settings,
    provider: sanitizeProvider(settings.provider),
  }));
  const [showKey, setShowKey] = useState(false);
  const [topicInput, setTopicInput] = useState('');
  const [feedName, setFeedName] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [feedTopic, setFeedTopic] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      const safeProvider = sanitizeProvider(settings.provider);
      setDraft({
        ...settings,
        provider: safeProvider,
        endpoint:
          safeProvider === settings.provider
            ? settings.endpoint
            : AI_PROVIDER_PRESETS[safeProvider].endpoint,
        model:
          safeProvider === settings.provider
            ? settings.model
            : AI_PROVIDER_PRESETS[safeProvider].defaultModel,
        topics: [...settings.topics],
        feeds: settings.feeds.map((f) => ({ ...f })),
      });
      setFeedTopic(settings.topics[0] ?? 'AI News');
      setFormError(null);
      setShowKey(false);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const matchingFeedCount = useMemo(() => {
    const topicSet = new Set(draft.topics.map((t) => t.trim().toLowerCase()).filter(Boolean));
    return draft.feeds.filter((f) => f.enabled && (topicSet.size === 0 || topicSet.has(f.topic.trim().toLowerCase()))).length;
  }, [draft.feeds, draft.topics]);

  const allAvailableTopics = useMemo(() => {
    const set = new Set<string>(draft.topics);
    for (const f of draft.feeds) {
      if (f.topic.trim()) set.add(f.topic.trim());
    }
    return Array.from(set);
  }, [draft.topics, draft.feeds]);

  if (!open) return null;

  const activePreset = AI_PROVIDER_PRESETS[draft.provider];

  const handleProviderChange = (provider: AiProviderPreset) => {
    const preset = AI_PROVIDER_PRESETS[provider];
    setDraft((prev) => ({
      ...prev,
      provider,
      endpoint: provider === 'custom' ? prev.endpoint : preset.endpoint,
      model: provider === 'custom' ? prev.model : preset.defaultModel,
    }));
  };

  const handleAddTopic = () => {
    const cleaned = topicInput.trim();
    if (!cleaned) return;
    const exists = draft.topics.some((t) => t.toLowerCase() === cleaned.toLowerCase());
    if (!exists) {
      setDraft((prev) => ({ ...prev, topics: [...prev.topics, cleaned] }));
      if (!feedTopic) setFeedTopic(cleaned);
    }
    setTopicInput('');
  };

  const handleToggleTopic = (topic: string) => {
    setDraft((prev) => {
      const exists = prev.topics.some((t) => t.toLowerCase() === topic.toLowerCase());
      return {
        ...prev,
        topics: exists
          ? prev.topics.filter((t) => t.toLowerCase() !== topic.toLowerCase())
          : [...prev.topics, topic],
      };
    });
  };

  const handleRemoveTopic = (topic: string) => {
    setDraft((prev) => ({
      ...prev,
      topics: prev.topics.filter((t) => t !== topic),
    }));
  };

  const handleToggleFeed = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      feeds: prev.feeds.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)),
    }));
  };

  const handleDeleteFeed = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      feeds: prev.feeds.filter((f) => f.id !== id),
    }));
  };

  const handleAddFeed = () => {
    setFormError(null);
    const name = feedName.trim();
    const urlRaw = feedUrl.trim();
    const topic = (feedTopic.trim() || draft.topics[0] || 'General').slice(0, 28);

    if (!name || !urlRaw) {
      setFormError('Enter both a feed name and RSS/Atom URL.');
      return;
    }

    let validUrl: string;
    try {
      const parsed = new URL(urlRaw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Protocol must be http or https');
      }
      validUrl = parsed.toString();
    } catch {
      setFormError('Enter a valid http:// or https:// feed URL.');
      return;
    }

    if (draft.feeds.some((f) => f.url.toLowerCase() === validUrl.toLowerCase())) {
      setFormError('That feed URL is already in your list.');
      return;
    }

    const newFeed: FeedSource = {
      id: `custom-${slugify(name) || 'feed'}-${Date.now().toString(36)}`,
      name,
      url: validUrl,
      topic,
      enabled: true,
      isCustom: true,
    };

    setDraft((prev) => {
      const hasTopic = prev.topics.some((t) => t.toLowerCase() === topic.toLowerCase());
      return {
        ...prev,
        topics: hasTopic ? prev.topics : [...prev.topics, topic],
        feeds: [...prev.feeds, newFeed],
      };
    });

    setFeedName('');
    setFeedUrl('');
  };

  const handleRestoreDefaults = () => {
    setDraft((prev) => {
      const customFeeds = prev.feeds.filter((f) => f.isCustom);
      return {
        ...prev,
        feeds: [...DEFAULT_FEEDS.map((f) => ({ ...f })), ...customFeeds],
      };
    });
  };

  const handleSubmit = async (refreshNow: boolean) => {
    setSaving(true);
    try {
      await onSave(
        {
          ...draft,
          mastheadTitle: BRAND_MASTHEAD_TITLE,
          maxStories: Math.max(150, Math.min(2500, Number(draft.maxStories) || 1200)),
        },
        refreshNow
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Settings">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-ink/35 backdrop-blur-[1px] transition-opacity dark:bg-black/60"
        onClick={onClose}
      />

      {/* Drawer */}
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-rule bg-newsprint font-sans text-ink shadow-2xl dark:border-rule-dark dark:bg-newsprint-dark dark:text-ink-light">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-rule px-4 py-4 sm:px-6 dark:border-rule-dark">
          <div>
            <h2 className="font-serif text-xl font-bold tracking-tight">Edition Settings</h2>
            <p className="mt-0.5 text-xs text-ink-muted dark:text-ink-lightMuted">
              Customize topics, AI curation, and local RSS sources.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-ink-muted hover:bg-newsprint-alt hover:text-ink dark:text-ink-lightMuted dark:hover:bg-newsprint-darkAlt dark:hover:text-ink-light"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="drawer-scroll flex-1 space-y-8 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
          {/* Section 1: AI Sections & Live Sources */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between border-b border-rule pb-1.5 dark:border-rule-dark">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                AI Sections & Live APIs
              </h3>
              <span className="text-[11px] text-ink-muted dark:text-ink-lightMuted">
                {matchingFeedCount} RSS {matchingFeedCount === 1 ? 'feed' : 'feeds'}
              </span>
            </div>

            <div className="space-y-2 border border-rule bg-newsprint-alt/50 p-3 text-xs dark:border-rule-dark dark:bg-newsprint-darkAlt/50">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span>
                  <strong className="font-medium">Hacker News AI</strong>
                  <span className="block text-[11px] text-ink-muted dark:text-ink-lightMuted">
                    Live upvotes & comment counts via free HN Algolia API
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.enableHnFeed}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enableHnFeed: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 accent-ink dark:accent-ink-light"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-rule pt-2 dark:border-rule-dark">
                <span>
                  <strong className="font-medium">GitHub Trending AI Repos</strong>
                  <span className="block text-[11px] text-ink-muted dark:text-ink-lightMuted">
                    Active LLM, agent, MCP & RAG repos with star counts
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.enableGithubRepos}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enableGithubRepos: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 accent-ink dark:accent-ink-light"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-rule pt-2 dark:border-rule-dark">
                <span>
                  <strong className="font-medium">Hugging Face Daily Papers</strong>
                  <span className="block text-[11px] text-ink-muted dark:text-ink-lightMuted">
                    Community-upvoted research papers with arXiv links
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.enableHfPapers}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enableHfPapers: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 accent-ink dark:accent-ink-light"
                />
              </label>
            </div>

            <p className="pt-1 text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
              Toggle the sections you want on your front page or add custom AI niches.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {allAvailableTopics.map((topic) => {
                const selected = draft.topics.some((t) => t.toLowerCase() === topic.toLowerCase());
                return (
                  <span
                    key={topic}
                    className={`inline-flex items-center gap-1 border px-2.5 py-1 text-xs transition ${
                      selected
                        ? 'border-ink bg-ink text-newsprint dark:border-ink-light dark:bg-ink-light dark:text-ink'
                        : 'border-rule bg-transparent text-ink-muted hover:border-ink/60 dark:border-rule-dark dark:text-ink-lightMuted'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTopic(topic)}
                      className="font-medium"
                    >
                      {topic}
                    </button>
                    {selected && draft.topics.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTopic(topic)}
                        className="ml-0.5 opacity-75 hover:opacity-100"
                        aria-label={`Remove topic ${topic}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTopic();
                  }
                }}
                placeholder="Add topic (e.g., Robotics, Design)"
                className="min-w-0 flex-1 border border-rule bg-white/70 px-3 py-1.5 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
              />
              <button
                type="button"
                onClick={handleAddTopic}
                className="inline-flex shrink-0 items-center gap-1 border border-ink px-3 py-1.5 text-xs font-medium hover:bg-ink hover:text-newsprint dark:border-ink-light dark:hover:bg-ink-light dark:hover:text-ink"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </section>

          {/* Section 2: AI Curation (BYOK) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between border-b border-rule pb-1.5 dark:border-rule-dark">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                AI Curation (Optional · BYOK)
              </h3>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={draft.enableAiCuration}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enableAiCuration: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 accent-ink dark:accent-ink-light"
                />
                <span>{draft.enableAiCuration ? 'Enabled' : 'Off (Smart Local)'}</span>
              </label>
            </div>

            <p className="text-xs leading-relaxed text-ink-muted dark:text-ink-lightMuted">
              Zero-key <strong>Smart Curation</strong> is active by default — it clusters multi-source stories, balances topics, and downranks clickbait locally. Enable AI only if you want optional LLM scoring and custom digests.
            </p>

            <div className={`space-y-3 transition-opacity ${draft.enableAiCuration ? '' : 'opacity-50'}`}>
              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                  Provider Preset
                </label>
                <select
                  value={draft.provider}
                  onChange={(e) => handleProviderChange(e.target.value as AiProviderPreset)}
                  className="w-full border border-rule bg-white/70 px-3 py-2 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                >
                  {(Object.keys(AI_PROVIDER_PRESETS) as AiProviderPreset[]).map((key) => (
                    <option key={key} value={key}>
                      {AI_PROVIDER_PRESETS[key].label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-ink-muted dark:text-ink-lightMuted">
                  {activePreset.note}
                </p>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                  API Key
                </label>
                <div className="relative flex">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={draft.apiKey}
                    onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                    placeholder={activePreset.keyRequired ? 'Paste your API key' : 'Optional for local / custom endpoints'}
                    className="w-full border border-rule bg-white/70 py-2 pl-3 pr-9 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light"
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-ink-muted dark:text-ink-lightMuted">
                  Stored unencrypted in your local browser storage only. Never sent anywhere except your selected endpoint.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                    Model
                  </label>
                  <input
                    type="text"
                    value={draft.model}
                    onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                    placeholder="llama-3.3-70b-versatile"
                    className="w-full border border-rule bg-white/70 px-3 py-2 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                    Max Stored (15d)
                  </label>
                  <input
                    type="number"
                    min={150}
                    max={2500}
                    value={draft.maxStories}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, maxStories: Number(e.target.value) || 1200 }))
                    }
                    className="w-full border border-rule bg-white/70 px-3 py-2 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                  Chat Completions Endpoint
                </label>
                <input
                  type="url"
                  value={draft.endpoint}
                  onChange={(e) => setDraft((prev) => ({ ...prev, endpoint: e.target.value }))}
                  placeholder="https://api.groq.com/openai/v1/chat/completions"
                  className="w-full border border-rule bg-white/70 px-3 py-2 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                />
              </div>
            </div>
          </section>

          {/* Section 3: RSS Feeds */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between border-b border-rule pb-1.5 dark:border-rule-dark">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                RSS & Atom Sources ({draft.feeds.length})
              </h3>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1 text-[11px] text-ink-muted underline-offset-2 hover:text-ink hover:underline dark:text-ink-lightMuted dark:hover:text-ink-light"
              >
                <RotateCcw className="h-3 w-3" />
                Restore defaults
              </button>
            </div>

            <div className="max-h-60 divide-y divide-rule overflow-y-auto border border-rule dark:divide-rule-dark dark:border-rule-dark">
              {draft.feeds.map((feed) => {
                const inTopics =
                  draft.topics.length === 0 ||
                  draft.topics.some((t) => t.toLowerCase() === feed.topic.toLowerCase());
                return (
                  <div
                    key={feed.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                      feed.enabled && inTopics ? '' : 'opacity-60'
                    }`}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={feed.enabled}
                        onChange={() => handleToggleFeed(feed.id)}
                        className="h-3.5 w-3.5 accent-ink dark:accent-ink-light"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{feed.name}</div>
                        <div className="truncate text-[10px] text-ink-muted dark:text-ink-lightMuted">
                          {feed.topic} · {feed.url}
                        </div>
                      </div>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleDeleteFeed(feed.id)}
                      className="shrink-0 p-1 text-ink-muted hover:text-accent dark:text-ink-lightMuted dark:hover:text-accent-dark"
                      aria-label={`Delete ${feed.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 border border-dashed border-rule p-3 dark:border-rule-dark">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                Add Custom Feed
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={feedName}
                  onChange={(e) => setFeedName(e.target.value)}
                  placeholder="Source name"
                  className="border border-rule bg-white/70 px-2.5 py-1.5 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                />
                <input
                  type="text"
                  value={feedTopic}
                  onChange={(e) => setFeedTopic(e.target.value)}
                  placeholder="Topic (e.g., AI)"
                  className="border border-rule bg-white/70 px-2.5 py-1.5 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={feedUrl}
                  onChange={(e) => setFeedUrl(e.target.value)}
                  placeholder="https://example.com/rss.xml"
                  className="min-w-0 flex-1 border border-rule bg-white/70 px-2.5 py-1.5 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                />
                <button
                  type="button"
                  onClick={handleAddFeed}
                  className="inline-flex shrink-0 items-center gap-1 border border-ink px-3 py-1.5 text-xs font-medium hover:bg-ink hover:text-newsprint dark:border-ink-light dark:hover:bg-ink-light dark:hover:text-ink"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
              {formError && <p className="text-[11px] text-accent dark:text-accent-dark">{formError}</p>}
            </div>
          </section>

          {/* Section 4: Schedule & Display */}
          <section className="space-y-3">
            <div className="border-b border-rule pb-1.5 dark:border-rule-dark">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
                Schedule & Appearance
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                  Auto Refresh
                </label>
                <select
                  value={draft.refreshIntervalMinutes}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      refreshIntervalMinutes: Number(e.target.value) || 15,
                    }))
                  }
                  className="w-full border border-rule bg-white/70 px-3 py-2 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                >
                  {REFRESH_INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-ink-muted dark:text-ink-lightMuted">
                  Stores a rolling 15-day archive locally (auto-pruned). Optional AI runs at most hourly on auto-refresh to protect free-tier limits.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                  Paper Theme
                </label>
                <select
                  value={draft.theme}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      theme: e.target.value === 'dark' ? 'dark' : 'light',
                    }))
                  }
                  className="w-full border border-rule bg-white/70 px-3 py-2 text-xs outline-none focus:border-ink dark:border-rule-dark dark:bg-newsprint-darkAlt dark:focus:border-ink-light"
                >
                  <option value="light">Light Newsprint</option>
                  <option value="dark">Dark Newsprint</option>
                </select>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-3 border-t border-rule bg-newsprint-alt px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-6 sm:py-4 dark:border-rule-dark dark:bg-newsprint-darkAlt">
          <a
            href={FEEDBACK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-center text-[11px] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink sm:text-left dark:text-ink-lightMuted dark:hover:text-ink-light"
          >
            Suggest a source / feedback
          </a>
          <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit(false)}
            className="border border-rule bg-transparent px-4 py-2 text-xs font-medium hover:border-ink disabled:opacity-50 dark:border-rule-dark dark:hover:border-ink-light"
          >
            Save
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit(true)}
            className="inline-flex items-center gap-1.5 border border-ink bg-ink px-4 py-2 text-xs font-medium text-newsprint hover:opacity-90 disabled:opacity-50 dark:border-ink-light dark:bg-ink-light dark:text-ink"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${saving ? 'animate-spin' : ''}`} />
            Save & Refresh Now
          </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
