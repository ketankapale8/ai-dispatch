import { XMLParser } from 'fast-xml-parser';
import type { FeedItem, FeedSource } from '../shared/types';

const FEED_TIMEOUT_MS = 7000;
const MAX_SNIPPET_LENGTH = 280;
const MAX_EXCERPT_LENGTH = 3600;
const MAX_ITEMS_PER_FEED = 100;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  // Disable XML entity expansion so large feeds (1,000+ &amp;/&quot; entities)
  // never throw "Entity expansion limit exceeded" and stay immune to entity bombs.
  // We decode HTML entities safely ourselves in decodeHtmlEntities().
  processEntities: false,
});

function fastHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function getText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record['#text'] === 'string') return record['#text'];
    if (typeof record['__cdata'] === 'string') return record['__cdata'];
  }
  return '';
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

function cleanText(raw: string): string {
  if (!raw) return '';
  // Decode entities once first in case HTML tags are entity-escaped, then strip tags.
  const stripped = decodeHtmlEntities(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(stripped)
    .replace(/\s+/g, ' ')
    // Strip verbose arXiv RSS metadata prefix so research cards start with the actual abstract.
    .replace(/^arXiv:\S+\s+Announce Type:\s*[\w-]+\s+Abstract:\s*/i, '')
    .trim();
}

function cleanExcerpt(raw: string): string {
  if (!raw) return '';
  const withBreaks = decodeHtmlEntities(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\s*(?:\/p|\/div|\/li|\/h[1-6]|br\s*\/?)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');
  const paragraphs = decodeHtmlEntities(withBreaks)
    .split(/\n{2,}/)
    .map((p) =>
      p
        .replace(/\s+/g, ' ')
        .replace(/^arXiv:\S+\s+Announce Type:\s*[\w-]+\s+Abstract:\s*/i, '')
        .trim()
    )
    .filter((p) => p.length > 0);
  const joined = paragraphs.join('\n\n');
  if (joined.length <= MAX_EXCERPT_LENGTH) return joined;
  const sliced = joined.slice(0, MAX_EXCERPT_LENGTH);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > MAX_EXCERPT_LENGTH * 0.7 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?-]+$/, '')}…`;
}

function truncateSnippet(text: string): string {
  if (text.length <= MAX_SNIPPET_LENGTH) return text;
  const sliced = text.slice(0, MAX_SNIPPET_LENGTH);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > MAX_SNIPPET_LENGTH * 0.65 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?-]+$/, '')}…`;
}

function sanitizeHttpUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function looksLikeImageUrl(url: string): boolean {
  return /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url);
}

function looksLikeAudioUrl(url: string): boolean {
  return /\.(mp3|m4a|ogg|opus|wav)(\?|$)/i.test(url);
}

function extractAudioUrl(entry: Record<string, unknown>): string | undefined {
  for (const enc of toArray(entry.enclosure as Record<string, unknown> | Record<string, unknown>[])) {
    const url = sanitizeHttpUrl(getText(enc?.['@_url']));
    const type = getText(enc?.['@_type']);
    if (url && (type.startsWith('audio/') || looksLikeAudioUrl(url))) {
      return url;
    }
  }
  for (const link of toArray(entry.link as Record<string, unknown> | Record<string, unknown>[])) {
    if (link && typeof link === 'object') {
      const rel = getText(link['@_rel']);
      const type = getText(link['@_type']);
      const href = sanitizeHttpUrl(getText(link['@_href']));
      if (href && rel === 'enclosure' && (type.startsWith('audio/') || looksLikeAudioUrl(href))) {
        return href;
      }
    }
  }
  return undefined;
}

function formatDuration(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const totalSec = Number.parseInt(trimmed, 10);
    const mins = Math.round(totalSec / 60);
    if (mins >= 60) {
      const hrs = Math.floor(mins / 60);
      const rem = mins % 60;
      return `${hrs}h ${rem}m`;
    }
    return `${Math.max(1, mins)}m`;
  }
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':').map((p) => Number.parseInt(p, 10));
    if (parts.length === 3) {
      const mins = parts[0] * 60 + parts[1];
      return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
    }
    return `${Math.max(1, parts[0])}m`;
  }
  return undefined;
}

function inferKind(topic: string, audioUrl?: string): FeedItem['kind'] {
  const lower = topic.toLowerCase();
  if (lower === 'podcasts') return 'podcast';
  if (lower === 'papers') return 'paper';
  if (lower.includes('repo')) return 'repo';
  if (lower === 'newsletters' || audioUrl) return 'article';
  return 'article';
}

function extractImageUrl(entry: Record<string, unknown>, rawHtml: string): string | undefined {
  // 1. media:content
  for (const media of toArray(entry['media:content'] as Record<string, unknown> | Record<string, unknown>[])) {
    const url = sanitizeHttpUrl(getText(media?.['@_url']));
    const type = getText(media?.['@_type']);
    const medium = getText(media?.['@_medium']);
    if (url && (medium === 'image' || type.startsWith('image/') || looksLikeImageUrl(url) || !type)) {
      return url;
    }
  }

  // 2. media:thumbnail
  for (const thumb of toArray(entry['media:thumbnail'] as Record<string, unknown> | Record<string, unknown>[])) {
    const url = sanitizeHttpUrl(getText(thumb?.['@_url']));
    if (url) return url;
  }

  // 3. enclosure
  for (const enc of toArray(entry.enclosure as Record<string, unknown> | Record<string, unknown>[])) {
    const url = sanitizeHttpUrl(getText(enc?.['@_url']));
    const type = getText(enc?.['@_type']);
    if (url && (type.startsWith('image/') || looksLikeImageUrl(url))) {
      return url;
    }
  }

  // 4. First <img src="..."> inside description/content HTML
  if (rawHtml) {
    const decoded = decodeHtmlEntities(rawHtml);
    const imgMatch = decoded.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (imgMatch?.[1]) {
      const url = sanitizeHttpUrl(imgMatch[1]);
      if (url) return url;
    }
  }

  return undefined;
}

function extractAtomLink(linkField: unknown): string | undefined {
  const links = toArray(linkField as Record<string, unknown> | string | Array<Record<string, unknown> | string>);
  // Prefer rel="alternate" or links without rel
  for (const link of links) {
    if (typeof link === 'string') {
      const url = sanitizeHttpUrl(link);
      if (url) return url;
    } else if (link && typeof link === 'object') {
      const rel = getText(link['@_rel']);
      const href = sanitizeHttpUrl(getText(link['@_href']));
      if (href && (!rel || rel === 'alternate')) {
        return href;
      }
    }
  }
  for (const link of links) {
    if (link && typeof link === 'object') {
      const href = sanitizeHttpUrl(getText(link['@_href']));
      if (href) return href;
    }
  }
  return undefined;
}

function parseTimestamp(raw: string): number {
  if (!raw) return Date.now();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export function parseFeedXml(xmlText: string, source: FeedSource): FeedItem[] {
  const doc = parser.parse(xmlText) as Record<string, unknown>;
  const items: FeedItem[] = [];

  // RSS 2.0: rss.channel.item
  const rss = doc.rss as Record<string, unknown> | undefined;
  const channel = rss?.channel as Record<string, unknown> | undefined;
  const rdf = doc['rdf:RDF'] as Record<string, unknown> | undefined;
  const rssEntries = toArray(
    (channel?.item ?? rdf?.item) as Record<string, unknown> | Record<string, unknown>[] | undefined
  );

  for (const entry of rssEntries.slice(0, MAX_ITEMS_PER_FEED)) {
    const title = cleanText(getText(entry.title));
    const audioUrl = extractAudioUrl(entry);
    // Many podcast feeds (Buzzsprout, Megaphone, Art19) omit <link> and use UUID <guid>s.
    // Fall back to the enclosure audio URL so valid podcast episodes aren't silently dropped.
    const url =
      sanitizeHttpUrl(getText(entry.link)) ||
      sanitizeHttpUrl(getText(entry.guid)) ||
      audioUrl;
    if (!title || !url) continue;

    const rawDescription =
      getText(entry.description) ||
      getText(entry['content:encoded']) ||
      getText(entry.summary);
    const rawLong = getText(entry['content:encoded']) || rawDescription;

    const snippet = truncateSnippet(cleanText(rawDescription));
    const fullExcerpt = cleanExcerpt(rawLong);
    const publishedAt = parseTimestamp(
      getText(entry.pubDate) || getText(entry['dc:date']) || getText(entry.published)
    );
    const imageUrl = extractImageUrl(entry, rawLong || rawDescription);
    const duration = formatDuration(getText(entry['itunes:duration']));
    const authors = cleanText(
      getText(entry['dc:creator']) || getText(entry['itunes:author']) || getText(entry.author)
    );

    items.push({
      id: `${source.id}-${fastHash(url)}`,
      title,
      url,
      source: source.name,
      snippet,
      fullExcerpt: fullExcerpt || undefined,
      publishedAt,
      imageUrl,
      topic: source.topic,
      kind: inferKind(source.topic, audioUrl),
      audioUrl,
      duration,
      authors: authors || undefined,
    });
  }

  if (items.length > 0) return items;

  // Atom: feed.entry
  const atomFeed = doc.feed as Record<string, unknown> | undefined;
  const atomEntries = toArray(
    atomFeed?.entry as Record<string, unknown> | Record<string, unknown>[] | undefined
  );

  for (const entry of atomEntries.slice(0, MAX_ITEMS_PER_FEED)) {
    const title = cleanText(getText(entry.title));
    const url = extractAtomLink(entry.link) || sanitizeHttpUrl(getText(entry.id));
    if (!title || !url) continue;

    const rawContent = getText(entry.summary) || getText(entry.content);
    const rawLong = getText(entry.content) || rawContent;
    const snippet = truncateSnippet(cleanText(rawContent));
    const fullExcerpt = cleanExcerpt(rawLong);
    const publishedAt = parseTimestamp(
      getText(entry.published) || getText(entry.updated)
    );
    const imageUrl = extractImageUrl(entry, rawLong || rawContent);
    const audioUrl = extractAudioUrl(entry);
    const authorField = entry.author as Record<string, unknown> | undefined;
    const authors = cleanText(
      typeof authorField === 'object' ? getText(authorField?.name) : getText(entry.author)
    );

    items.push({
      id: `${source.id}-${fastHash(url)}`,
      title,
      url,
      source: source.name,
      snippet,
      fullExcerpt: fullExcerpt || undefined,
      publishedAt,
      imageUrl,
      topic: source.topic,
      kind: inferKind(source.topic, audioUrl),
      audioUrl,
      authors: authors || undefined,
    });
  }

  return items;
}

async function fetchSingleFeed(source: FeedSource): Promise<FeedItem[]> {
  const response = await fetch(source.url, {
    method: 'GET',
    headers: {
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`${source.name}: HTTP ${response.status}`);
  }

  const xml = await response.text();
  return parseFeedXml(xml, source);
}

export interface FetchFeedsResult {
  items: FeedItem[];
  succeededFeeds: number;
  failedFeeds: string[];
}

export async function fetchAllFeeds(feeds: FeedSource[]): Promise<FetchFeedsResult> {
  const enabledFeeds = feeds.filter((f) => f.enabled && sanitizeHttpUrl(f.url));
  const results = await Promise.allSettled(enabledFeeds.map((feed) => fetchSingleFeed(feed)));

  const items: FeedItem[] = [];
  const failedFeeds: string[] = [];
  let succeededFeeds = 0;

  results.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      succeededFeeds += 1;
      items.push(...result.value);
    } else {
      failedFeeds.push(enabledFeeds[idx]?.name ?? `Feed #${idx + 1}`);
    }
  });

  items.sort((a, b) => b.publishedAt - a.publishedAt);
  return { items, succeededFeeds, failedFeeds };
}
