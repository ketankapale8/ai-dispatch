import type { FeedItem } from '../shared/types';

const API_TIMEOUT_MS = 8000;

function fastHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function truncate(text: string, max = 280): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > max * 0.65 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?-]+$/, '')}…`;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function cleanHnHtml(raw: string, preserveParagraphs = false): string {
  if (!raw) return '';
  if (preserveParagraphs) {
    const withBreaks = decodeHtmlEntities(raw)
      .replace(/<\s*(?:p|\/p|br\s*\/?)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ');
    return decodeHtmlEntities(withBreaks)
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n\n');
  }
  const stripped = decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(stripped).replace(/\s+/g, ' ').trim();
}

function sanitizeHttpUrl(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface HnHit {
  objectID?: string;
  title?: string;
  url?: string;
  story_text?: string;
  points?: number;
  num_comments?: number;
  created_at?: string;
  author?: string;
}

const HN_AI_TITLE_REGEX =
  /\b(ai|llm|llms|gpt|chatgpt|claude|anthropic|openai|gemini|deepseek|llama|mistral|qwen|ollama|agent|agentic|mcp|rag|transformer|diffusion|hugging\s*face|neural|ml|machine learning|gpu|nvidia|inference|vllm|eval|reasoning|cursor|copilot|model)\b/i;

interface HnFirebaseItem {
  id?: number;
  title?: string;
  url?: string;
  text?: string;
  score?: number;
  descendants?: number;
  time?: number;
  by?: string;
  type?: string;
}

async function fetchHnViaFirebase(): Promise<FeedItem[]> {
  try {
    // Combine topstories + beststories + newstories for rich live AI coverage even if Algolia is slow.
    const [topRes, bestRes, newRes] = await Promise.allSettled([
      fetch('https://hacker-news.firebaseio.com/v0/topstories.json', { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? (r.json() as Promise<number[]>) : [])),
      fetch('https://hacker-news.firebaseio.com/v0/beststories.json', { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? (r.json() as Promise<number[]>) : [])),
      fetch('https://hacker-news.firebaseio.com/v0/newstories.json', { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? (r.json() as Promise<number[]>) : [])),
    ]);

    const idSet = new Set<number>();
    const addIds = (res: PromiseSettledResult<number[]>, limit: number) => {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        for (const id of res.value.slice(0, limit)) idSet.add(id);
      }
    };
    addIds(topRes, 300);
    addIds(bestRes, 200);
    addIds(newRes, 150);

    const sampleIds = Array.from(idSet);
    const items: FeedItem[] = [];
    const CHUNK = 80;
    for (let i = 0; i < sampleIds.length; i += CHUNK) {
      const slice = sampleIds.slice(i, i + CHUNK);
      const results = await Promise.allSettled(
        slice.map((id) =>
          fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
            signal: AbortSignal.timeout(4000),
          }).then((r) => (r.ok ? (r.json() as Promise<HnFirebaseItem>) : null))
        )
      );

      for (const res of results) {
        if (res.status !== 'fulfilled' || !res.value) continue;
        const it = res.value;
        if (it.type !== 'story' || !it.id || !it.title) continue;
        if (!HN_AI_TITLE_REGEX.test(it.title)) continue;

        const discussionUrl = `https://news.ycombinator.com/item?id=${it.id}`;
        const storyUrl = sanitizeHttpUrl(it.url) ?? discussionUrl;
        const points = Number.isFinite(it.score) ? Number(it.score) : 0;
        const commentsCount = Number.isFinite(it.descendants) ? Number(it.descendants) : 0;
        const publishedAt = Number.isFinite(it.time) ? Number(it.time) * 1000 : Date.now();
      const rawText = it.text ? cleanHnHtml(it.text, false) : '';
      const fullText = it.text ? cleanHnHtml(it.text, true) : '';

        items.push({
          id: `hn-${it.id}`,
          title: decodeHtmlEntities(it.title.trim()),
          url: storyUrl,
          source: 'Hacker News',
          snippet: rawText
            ? truncate(rawText, 280)
            : `Trending AI discussion on Hacker News with ${points} points and ${commentsCount} comments.`,
          fullExcerpt: fullText ? fullText.slice(0, 2400) : undefined,
          publishedAt,
          topic: 'HN Discussed',
          kind: 'hn',
          points,
          commentsCount,
          discussionUrl,
          authors: it.by ? `@${it.by}` : undefined,
        });
      }
      if (items.length >= 160) break;
    }

    items.sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
    return items.slice(0, 160);
  } catch {
    return [];
  }
}

export async function fetchHnAiStories(): Promise<FeedItem[]> {
  try {
    // Run focused parallel Algolia queries so we gather 100+ unique fresh AI stories.
    const terms = ['AI', 'LLM', 'OpenAI', 'Claude', 'Gemini', 'DeepSeek', 'agent', 'MCP'];
    const numericFilters = encodeURIComponent('points>5');
    const responses = await Promise.allSettled(
      terms.map((term) =>
        fetch(
          `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(term)}&tags=story&numericFilters=${numericFilters}&hitsPerPage=30`,
          { signal: AbortSignal.timeout(4500) }
        ).then((r) => (r.ok ? (r.json() as Promise<{ hits?: HnHit[] }>) : { hits: [] }))
      )
    );

    const seen = new Set<string>();
    const items: FeedItem[] = [];
    for (const result of responses) {
      if (result.status !== 'fulfilled') continue;
      const hits = Array.isArray(result.value.hits) ? result.value.hits : [];
      for (const hit of hits) {
        const objectID = hit.objectID?.trim();
        const title = hit.title?.trim();
        if (!objectID || !title || seen.has(objectID)) continue;
        seen.add(objectID);

        const discussionUrl = `https://news.ycombinator.com/item?id=${objectID}`;
        const storyUrl = sanitizeHttpUrl(hit.url) ?? discussionUrl;
        const points = Number.isFinite(hit.points) ? Number(hit.points) : 0;
        const commentsCount = Number.isFinite(hit.num_comments) ? Number(hit.num_comments) : 0;
        const publishedAt = hit.created_at ? Date.parse(hit.created_at) : Date.now();

        const rawText = hit.story_text ? cleanHnHtml(hit.story_text, false) : '';
        const fullText = hit.story_text ? cleanHnHtml(hit.story_text, true) : '';
        const snippet = rawText
          ? truncate(rawText, 280)
          : `Trending AI discussion on Hacker News with ${points} points and ${commentsCount} comments.`;

        items.push({
          id: `hn-${objectID}`,
          title: decodeHtmlEntities(title),
          url: storyUrl,
          source: 'Hacker News',
          snippet,
          fullExcerpt: fullText ? fullText.slice(0, 2400) : undefined,
          publishedAt: Number.isFinite(publishedAt) ? publishedAt : Date.now(),
          topic: 'HN Discussed',
          kind: 'hn',
          points,
          commentsCount,
          discussionUrl,
          authors: hit.author ? `@${hit.author}` : undefined,
        });
      }
    }
    if (items.length > 0) {
      items.sort((a, b) => b.publishedAt - a.publishedAt);
      return items.slice(0, 120);
    }
    return await fetchHnViaFirebase();
  } catch {
    return await fetchHnViaFirebase();
  }
}

interface GithubRepoItem {
  id?: number;
  full_name?: string;
  description?: string | null;
  html_url?: string;
  stargazers_count?: number;
  language?: string | null;
  pushed_at?: string;
  topics?: string[];
}

export async function fetchGithubAiRepos(): Promise<FeedItem[]> {
  try {
    const since = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    // Split into 5 focused queries (up to ~180–200 unique AI repos) while staying
    // inside GitHub's unauthenticated search rate limit (10 req/min).
    const queries = [
      `(llm OR transformers OR deepseek) stars:>50 pushed:>${since}`,
      `(ai-agent OR agentic OR mcp) stars:>20 pushed:>${since}`,
      `(rag OR ollama OR inference OR vllm) stars:>25 pushed:>${since}`,
      `(langchain OR langgraph OR crewai OR autogen) stars:>20 pushed:>${since}`,
      `(diffusion OR pytorch OR whisper OR fine-tuning) stars:>50 pushed:>${since}`,
    ];

    const responses = await Promise.allSettled(
      queries.map((q) =>
        fetch(
          `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=45`,
          {
            headers: { Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(API_TIMEOUT_MS),
          }
        ).then((r) => (r.ok ? (r.json() as Promise<{ items?: GithubRepoItem[] }>) : { items: [] }))
      )
    );

    const seen = new Set<string>();
    const items: FeedItem[] = [];
    for (const res of responses) {
      if (res.status !== 'fulfilled') continue;
      const repos = Array.isArray(res.value.items) ? res.value.items : [];
      for (const repo of repos) {
        const fullName = repo.full_name?.trim();
        const htmlUrl = sanitizeHttpUrl(repo.html_url);
        const key = String(repo.id ?? fullName ?? htmlUrl);
        if (!fullName || !htmlUrl || seen.has(key)) continue;
        seen.add(key);

        const stars = Number.isFinite(repo.stargazers_count) ? Number(repo.stargazers_count) : 0;
        const desc = repo.description?.trim() || 'Open-source AI repository actively maintained on GitHub.';
        const topicLine =
          Array.isArray(repo.topics) && repo.topics.length > 0
            ? `\n\nTopics: ${repo.topics.slice(0, 6).join(', ')}`
            : '';
        const publishedAt = repo.pushed_at ? Date.parse(repo.pushed_at) : Date.now();

        items.push({
          id: `gh-${repo.id ?? fastHash(htmlUrl)}`,
          title: fullName,
          url: htmlUrl,
          source: 'GitHub',
          snippet: truncate(desc, 260),
          fullExcerpt: `${desc}${topicLine}`,
          publishedAt: Number.isFinite(publishedAt) ? publishedAt : Date.now(),
          topic: 'GitHub Repos',
          kind: 'repo',
          stars,
          language: repo.language ?? undefined,
        });
      }
    }
    items.sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
    return items.slice(0, 180);
  } catch {
    return [];
  }
}

interface HfPaperAuthor {
  name?: string;
}

interface HfPaperEntry {
  title?: string;
  summary?: string;
  publishedAt?: string;
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    publishedAt?: string;
    upvotes?: number;
    authors?: HfPaperAuthor[];
  };
  numComments?: number;
}

export async function fetchHfDailyPapers(): Promise<FeedItem[]> {
  try {
    const res = await fetch('https://huggingface.co/api/daily_papers?limit=100', {
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!res.ok) return [];

    const entries = (await res.json()) as HfPaperEntry[];
    if (!Array.isArray(entries)) return [];

    const items: FeedItem[] = [];
    for (const entry of entries) {
      const p = entry.paper ?? {};
      const paperId = p.id?.trim();
      const title = (p.title ?? entry.title)?.trim();
      if (!paperId || !title) continue;

      const summary = (p.summary ?? entry.summary ?? '').replace(/\s+/g, ' ').trim();
      const rawDate = p.publishedAt ?? entry.publishedAt;
      const publishedAt = rawDate ? Date.parse(rawDate) : Date.now();
      const authorNames = Array.isArray(p.authors)
        ? p.authors
            .map((a) => a.name?.trim())
            .filter((n): n is string => Boolean(n))
            .slice(0, 4)
            .join(', ')
        : '';

      const paperUrl = `https://huggingface.co/papers/${encodeURIComponent(paperId)}`;
      const arxivUrl = `https://arxiv.org/abs/${encodeURIComponent(paperId)}`;

      items.push({
        id: `hf-paper-${fastHash(paperId)}`,
        title,
        url: paperUrl,
        source: 'HF Daily Papers',
        snippet: truncate(summary || 'Featured AI research paper on Hugging Face Daily Papers.', 280),
        fullExcerpt: summary ? truncate(summary, 1800) : undefined,
        publishedAt: Number.isFinite(publishedAt) ? publishedAt : Date.now(),
        topic: 'Papers',
        kind: 'paper',
        points: Number.isFinite(p.upvotes) ? Number(p.upvotes) : 0,
        commentsCount: Number.isFinite(entry.numComments) ? Number(entry.numComments) : 0,
        discussionUrl: arxivUrl,
        authors: authorNames || undefined,
      });
    }
    return items;
  } catch {
    return [];
  }
}

export interface LiveApiResult {
  items: FeedItem[];
  succeededSources: number;
}

export async function fetchLiveAiSources(options: {
  enableHn: boolean;
  enableGithub: boolean;
  enableHfPapers: boolean;
}): Promise<LiveApiResult> {
  const tasks: Array<Promise<FeedItem[]>> = [];
  if (options.enableHn) tasks.push(fetchHnAiStories());
  if (options.enableGithub) tasks.push(fetchGithubAiRepos());
  if (options.enableHfPapers) tasks.push(fetchHfDailyPapers());

  if (tasks.length === 0) return { items: [], succeededSources: 0 };

  const results = await Promise.allSettled(tasks);
  const items: FeedItem[] = [];
  let succeededSources = 0;

  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.length > 0) {
      succeededSources += 1;
      items.push(...r.value);
    }
  }

  return { items, succeededSources };
}
