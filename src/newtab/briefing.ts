import type { CuratedStory } from '../shared/types';

export type RoleLens = 'all' | 'builders' | 'researchers' | 'founders';

export type TimeWindow = 'today' | 'week' | 'all';

export type SourceGroup = 'primary' | 'independent' | 'media';

export const ROLE_LENS_OPTIONS: Array<{ id: RoleLens; label: string; hint: string }> = [
  { id: 'all', label: 'All Readers', hint: 'Balanced front page across all AI formats' },
  { id: 'builders', label: 'Builders', hint: 'Repos, HN discussions & hands-on engineering posts' },
  { id: 'researchers', label: 'Researchers', hint: 'Papers, research blogs, benchmarks & model weights' },
  { id: 'founders', label: 'Founders', hint: 'Launches, strategy, policy, funding & market news' },
];

export const TIME_WINDOW_OPTIONS: Array<{ id: TimeWindow; label: string; ms: number | null }> = [
  { id: 'today', label: 'Today', ms: 24 * 60 * 60 * 1000 },
  { id: 'week', label: 'This Week', ms: 7 * 24 * 60 * 60 * 1000 },
  { id: 'all', label: 'Archive', ms: null },
];

const PRIMARY_SOURCE_RE =
  /\b(openai|google ai|hugging\s*face|nvidia|aws machine learning|arxiv|github|anthropic|deepmind|meta ai)\b/i;

const MEDIA_SOURCE_RE =
  /\b(the verge|techcrunch|ars technica|wired|mit tech review|hard fork|cnbc|bbc|npr|venturebeat|reuters|bloomberg)\b/i;

export function classifySourceGroup(sourceName: string): SourceGroup {
  if (PRIMARY_SOURCE_RE.test(sourceName)) return 'primary';
  if (MEDIA_SOURCE_RE.test(sourceName)) return 'media';
  return 'independent';
}

export interface SourceBalance {
  groups: SourceGroup[];
  hasPrimary: boolean;
  hasIndependent: boolean;
  hasMedia: boolean;
  sourceCount: number;
  isBlindspot: boolean;
}

export function getSourceBalance(story: CuratedStory): SourceBalance {
  const names = new Set<string>([story.source]);
  for (const ref of story.alsoCoveredBy ?? []) {
    if (ref.source) names.add(ref.source);
  }

  let hasPrimary = false;
  let hasIndependent = false;
  let hasMedia = false;

  for (const name of names) {
    const group = classifySourceGroup(name);
    if (group === 'primary') hasPrimary = true;
    else if (group === 'media') hasMedia = true;
    else hasIndependent = true;
  }

  const groups: SourceGroup[] = [];
  if (hasPrimary) groups.push('primary');
  if (hasIndependent) groups.push('independent');
  if (hasMedia) groups.push('media');

  // Ground News-style AI Blindspot: strong lab/community traction with zero mainstream tech media coverage.
  const highCommunitySignal =
    (story.kind === 'hn' && (story.points ?? 0) >= 100) ||
    (story.kind === 'repo' && (story.stars ?? 0) >= 5000) ||
    (story.kind === 'paper' && (story.points ?? 0) >= 40) ||
    (names.size >= 2 && !hasMedia);

  const isBlindspot = !hasMedia && highCommunitySignal;

  return {
    groups,
    hasPrimary,
    hasIndependent,
    hasMedia,
    sourceCount: names.size,
    isBlindspot,
  };
}

export function filterByTimeWindow(
  stories: CuratedStory[],
  windowId: TimeWindow,
  nowMs = Date.now()
): CuratedStory[] {
  const opt = TIME_WINDOW_OPTIONS.find((w) => w.id === windowId);
  if (!opt?.ms) return stories;
  const cutoff = nowMs - opt.ms;
  return stories.filter((s) => s.publishedAt >= cutoff);
}

const BUILDER_RE = /\b(github|repo|open[- ]source|sdk|cli|api|mcp|agent(?:s|ic)?|rag|vllm|ollama|local|inference|code|coding|python|rust|typescript|framework|server|deploy|evals?|show hn|kernel|cuda|compiler|debug(?:ging)?|docker|kubernetes|prompting|tool[- ]use|workflow|ci\/cd)\b/i;
const HARD_BUILDER_TITLE_RE = /\b(github|repo|open[- ]source|sdk|cli|api|mcp|rag|vllm|ollama|code|coding|python|rust|typescript|framework|server|deploy|kernel|cuda|compiler|debug(?:ging)?|docker|kubernetes|cli|inference|app|build(?:ing)?|developer|dev|engineering)\b/i;
const BUSINESS_TITLE_RE = /\b(strategy|playbook|budgets?|predictions?|ipo|valuation|lawsuit|funding|pricing|build vs\.?\s*buy|executives?|boardroom|merger|acquisition)\b/i;
const RESEARCHER_RE = /\b(paper|arxiv|benchmark(?:s)?|dataset(?:s)?|training|pretrain(?:ing)?|post[- ]train(?:ing)?|fine[- ]tun(?:e|ing|ed)|weights|open[- ]weights|reasoning|transformer|diffusion|attention|scaling|ablation|rlhf|grpo|theorem|multimodal|token(?:s|izer)?|architecture|interpretability|mechanistic|alignment|gradient|distill(?:ation)?|sparse|hallucinat(?:e|ion|ions)?|test[- ]time|synthetic data|eval(?:s|uation)?|metr|safety|scientific|science|math(?:ematics)?|research(?:er|ers)?|study|experiment(?:s|al)?|capabilities|discover(?:y|ed)?|frontier model)\b/i;
const FOUNDER_RE = /\b(launch(?:ed|es|ing)?|funding|billion|million|revenue|enterprise|pricing|startup(?:s)?|acquisition|acquire[sd]?|regulation|policy|product|adoption|strategy|strategic|playbook|roadmap|budgets?|build vs\.?\s*buy|release[sd]?|announcement|market|valuation|ceo|cto|cio|founder|executive|investment|invest(?:ed|s|or)?|antitrust|lawsuit|copyright|monetiz|business|b2b|ipo|series [a-d]|deals?|loans?|chips?|data\s*centers?|breach|scandal|governance|predictions?)\b/i;

export function matchesRoleLens(story: CuratedStory, lens: RoleLens): boolean {
  if (lens === 'all') return true;
  const src = story.source.toLowerCase();
  const title = story.title;
  const text = `${title} ${story.source} ${story.snippet} ${story.digest ?? ''}`;

  if (lens === 'builders') {
    if (story.category === 'GitHub Repos' || story.category === 'HN Discussed') return true;
    if (src.includes('simon willison')) return true;
    // Prevent business/strategy playbooks that casually mention "agents" from crowding Builders.
    if (BUSINESS_TITLE_RE.test(title) && !HARD_BUILDER_TITLE_RE.test(title)) return false;
    return BUILDER_RE.test(text);
  }

  if (lens === 'researchers') {
    if (story.category === 'Papers') return true;
    if (
      src.includes('berkeley') ||
      src.includes('ahead of ai') ||
      src.includes('snake oil') ||
      src.includes("lil'log") ||
      src.includes('ml street talk') ||
      src.includes('twiml')
    ) {
      return true;
    }
    return RESEARCHER_RE.test(text);
  }

  // Founders: news, newsletters, podcasts & strategic HN discussions (no raw repos/papers).
  if (story.category === 'GitHub Repos' || story.category === 'Papers') return false;
  if (story.category === 'HN Discussed') return FOUNDER_RE.test(text);
  if (story.category === 'Podcasts') return true;
  return FOUNDER_RE.test(text);
}

function computeLensBonus(story: CuratedStory, lens: RoleLens): number {
  if (lens === 'all') return 0;
  const src = story.source.toLowerCase();
  const text = `${story.title} ${story.source} ${story.snippet}`;

  if (lens === 'builders') {
    let b = 0;
    if (story.category === 'GitHub Repos') b += 2.6;
    if (story.category === 'HN Discussed') b += 2.2;
    if (src.includes('simon willison')) b += 1.8;
    if (src.includes('hugging face')) b += 1.2;
    if (BUILDER_RE.test(text)) b += 1.4;
    return b;
  }

  if (lens === 'researchers') {
    let b = 0;
    if (story.category === 'Papers') b += 2.8;
    if (src.includes('berkeley')) b += 2.0;
    if (src.includes('ahead of ai')) b += 1.8;
    if (src.includes('snake oil')) b += 1.5;
    if (RESEARCHER_RE.test(text)) b += 1.4;
    return b;
  }

  let b = 0;
  if (story.category === 'AI News') b += 2.0;
  if (story.category === 'Newsletters') b += 2.0;
  if (story.category === 'Podcasts') b += 1.4;
  if (FOUNDER_RE.test(text)) b += 1.8;
  return b;
}

export function applyRoleLens(stories: CuratedStory[], lens: RoleLens): CuratedStory[] {
  if (lens === 'all') return stories;
  const filtered = stories.filter((s) => matchesRoleLens(s, lens));
  const now = Date.now();
  return [...filtered].sort((a, b) => {
    const bucketA = Math.floor((now - a.publishedAt) / (24 * 60 * 60 * 1000));
    const bucketB = Math.floor((now - b.publishedAt) / (24 * 60 * 60 * 1000));
    const effA = a.score + computeLensBonus(a, lens) - Math.min(4, bucketA * 0.6);
    const effB = b.score + computeLensBonus(b, lens) - Math.min(4, bucketB * 0.6);
    return effB - effA || b.publishedAt - a.publishedAt;
  });
}

export interface DailyPicks {
  repo: CuratedStory | null;
  paper: CuratedStory | null;
  podcast: CuratedStory | null;
}

export function getDailyPicks(stories: CuratedStory[], excludeUrl?: string): DailyPicks {
  const pickTop = (category: string): CuratedStory | null => {
    const candidates = stories.filter(
      (s) => s.category === category && s.url !== excludeUrl
    );
    if (candidates.length === 0) return null;
    return [...candidates].sort((a, b) => b.score - a.score || b.publishedAt - a.publishedAt)[0];
  };

  return {
    repo: pickTop('GitHub Repos'),
    paper: pickTop('Papers'),
    podcast: pickTop('Podcasts'),
  };
}

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

export interface StoryGist {
  points: string[];
  readingMinutes: number | null;
  verdictLabel: string;
}

const GIST_SKIP_RE =
  /^(read more|continue reading|click here|subscribe|sign up|follow us|share this|listen now|watch now|comments|topics:|note:|update:|appeared first on|the post .* appeared first|show links|episode links|resources mentioned|sponsored by|brought to you by|use code|promo code)/i;

const GIST_SPAM_RE = /(https?:\/\/|www\.|show links|sponsored by|brought to you by|promo code|use code|go to \S+\.(?:com|ai|io|org)|sign up for free|subscribe to our|get the top \d+)/i;

const GIST_SIGNAL_RE =
  /\b(\d+%|[$€£]\d+|\d+[kmb]?\b|percent|billion|million|benchmark|release[sd]?|launch(?:ed|es)?|open[- ]source|new|paper|study|found|show[sn]?|report[sd]?|faster|cheaper|reduce[sd]?|improv(?:e|es|ed)|model|agent|api|weights|eval|security|bug|fix|law|policy|court|research)\b/i;

// Pure local, zero-token extractive gist so readers can scan 2–3 key points
// in 5 seconds and decide whether to click through to the original source.
export function buildStoryGist(story: CuratedStory): StoryGist {
  const fullText = (story.fullExcerpt || story.digest || story.snippet || '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = fullText ? fullText.split(/\s+/).length : 0;
  const readingMinutes =
    story.kind === 'podcast' || story.kind === 'repo'
      ? null
      : words >= 60
        ? Math.max(1, Math.round(words / 220))
        : null;

  const verdictLabel =
    story.kind === 'podcast'
      ? story.duration
        ? `Podcast · ${story.duration} listen`
        : 'Podcast episode'
      : story.kind === 'repo'
        ? 'Open-source repository'
        : story.kind === 'paper'
          ? 'Research paper abstract'
          : readingMinutes && readingMinutes >= 3
            ? `Deep excerpt · ~${readingMinutes} min read`
            : 'Quick read · summary below';

  if (fullText.length < 180) {
    return { points: [], readingMinutes, verdictLabel };
  }

  const rawSentences = fullText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘])/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 40 &&
        s.length <= 260 &&
        !GIST_SKIP_RE.test(s) &&
        !GIST_SPAM_RE.test(s)
    );

  if (rawSentences.length < 2) {
    return { points: [], readingMinutes, verdictLabel };
  }

  // Score sentences by factual/action signal density + ideal concise length,
  // keeping original reading order for the picked top 3 takeaways.
  const scored = rawSentences.map((text, idx) => {
    let score = 0;
    if (idx === 0) score += 2.2; // lead sentence usually states the thesis
    if (idx === 1) score += 0.8;
    const signalHits = (text.match(new RegExp(GIST_SIGNAL_RE.source, 'gi')) ?? []).length;
    score += Math.min(3.5, signalHits * 0.9);
    if (text.length >= 70 && text.length <= 185) score += 1.2;
    if (text.endsWith('?')) score -= 1.0; // rhetorical questions are weak takeaways
    return { text, idx, score };
  });

  const topPicked = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(3, scored.length))
    .sort((a, b) => a.idx - b.idx)
    .map((item) => item.text);

  // Only show the gist box when it meaningfully summarizes (at least 2 distinct points).
  return {
    points: topPicked.length >= 2 ? topPicked : [],
    readingMinutes,
    verdictLabel,
  };
}

export function formatMorningBrief(
  stories: CuratedStory[],
  picks: DailyPicks,
  lens: RoleLens
): string {
  const dateLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const lensTag = lens === 'all' ? '' : ` (${lens[0].toUpperCase()}${lens.slice(1)})`;

  const topNews = stories
    .filter((s) => s.category !== 'GitHub Repos' && s.category !== 'Papers' && s.category !== 'Podcasts')
    .slice(0, 5);
  const topFive = topNews.length >= 3 ? topNews : stories.slice(0, 5);

  const lines: string[] = [
    `AI DISPATCH — ${dateLabel}${lensTag}`,
    'Top signals from today:',
    '',
  ];

  topFive.forEach((s, i) => {
    const signals: string[] = [];
    if (s.alsoCoveredBy?.length) signals.push(`${1 + s.alsoCoveredBy.length} sources`);
    if (s.points) signals.push(`${formatCompact(s.points)} HN pts`);
    const meta = signals.length > 0 ? ` [${signals.join(' · ')}]` : '';
    lines.push(`${i + 1}. ${s.title}${meta} — ${s.source}`);
    lines.push(`   ${s.url}`);
  });

  const pickLines: string[] = [];
  if (picks.repo) {
    const stars = picks.repo.stars ? ` (★ ${formatCompact(picks.repo.stars)})` : '';
    pickLines.push(`• Repo of the Day: ${picks.repo.title}${stars} — ${picks.repo.url}`);
  }
  if (picks.paper) {
    pickLines.push(`• Paper of the Day: ${picks.paper.title} — ${picks.paper.url}`);
  }
  if (picks.podcast) {
    const dur = picks.podcast.duration ? ` (${picks.podcast.duration})` : '';
    pickLines.push(`• Listen of the Day: ${picks.podcast.title}${dur} — ${picks.podcast.url}`);
  }

  if (pickLines.length > 0) {
    lines.push('', 'Daily Picks:', ...pickLines);
  }

  lines.push('', 'Curated via AI Dispatch · https://ketankapale8.github.io/ai-dispatch/');
  return lines.join('\n');
}

export function hasMoreInside(story: CuratedStory): boolean {
  if (story.audioUrl) return true;
  if (story.kind === 'repo' || story.kind === 'paper') return true;
  const excerptLen = story.fullExcerpt?.trim().length ?? 0;
  const digestLen = story.digest?.trim().length ?? 0;
  if (excerptLen > digestLen + 120) return true;
  if (story.alsoCoveredBy && story.alsoCoveredBy.length > 0) return true;
  return false;
}

export function formatSavedMarkdown(bookmarks: CuratedStory[]): string {
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const lines: string[] = [
    `# AI Dispatch — Saved Reading List`,
    `*Exported ${dateLabel} · ${bookmarks.length} ${bookmarks.length === 1 ? 'item' : 'items'}*`,
    '',
  ];
  for (const s of bookmarks) {
    const day = new Date(s.publishedAt).toISOString().slice(0, 10);
    const meta = [s.category, s.source, day].filter(Boolean).join(' · ');
    lines.push(`## [${s.title}](${s.url})`);
    lines.push(`*${meta}*`);
    if (s.digest?.trim()) {
      lines.push('', s.digest.trim());
    }
    lines.push('');
  }
  lines.push('---', 'Curated via [AI Dispatch](https://ketankapale8.github.io/ai-dispatch/)');
  return lines.join('\n');
}
