import { Readability } from '@mozilla/readability';

export interface ReaderBlock {
  tag: 'h2' | 'h3' | 'p' | 'blockquote' | 'li';
  text: string;
}

export interface ReaderArticle {
  title?: string;
  byline?: string;
  siteName?: string;
  blocks: ReaderBlock[];
  readingMinutes: number;
}

const MAX_BLOCKS = 90;

function extractSafeBlocks(htmlContent: string): ReaderBlock[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();

  const nodes = doc.body.querySelectorAll('h2, h3, p, blockquote, li');
  for (const node of Array.from(nodes)) {
    if (blocks.length >= MAX_BLOCKS) break;
    const tagName = node.tagName.toLowerCase();
    if (tagName === 'p' && node.closest('blockquote, li')) continue;

    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (text.length < (tagName === 'h2' || tagName === 'h3' ? 4 : 25)) continue;
    if (seenText.has(text)) continue;
    seenText.add(text);

    if (
      tagName === 'h2' ||
      tagName === 'h3' ||
      tagName === 'p' ||
      tagName === 'blockquote' ||
      tagName === 'li'
    ) {
      blocks.push({ tag: tagName, text });
    }
  }

  return blocks;
}

// Client-side, strictly on-demand Reader View (same approach as Firefox Reader View).
// Never uses dangerouslySetInnerHTML: extracts plain React text blocks only.
export async function loadReaderView(url: string): Promise<ReaderArticle> {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Only HTTP/HTTPS articles can be loaded.');
  }

  // In the loaded extension, fetch directly via MV3 host_permissions.
  // Strictly during `npm run dev` on localhost, route through the dev-only proxy.
  const isExtension = Boolean(globalThis.chrome?.runtime?.id);
  const fetchTarget = isExtension
    ? parsedUrl.toString()
    : import.meta.env.DEV
      ? `/__dev_rss_proxy?url=${encodeURIComponent(parsedUrl.toString())}`
      : parsedUrl.toString();

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  let response: Response;
  try {
    response = await fetch(fetchTarget, {
      method: 'GET',
      headers: { Accept: 'text/html,application/xhtml+xml' },
      signal: controller.signal,
    });
  } catch {
    throw new Error('Could not reach publisher page for Reader View. Open the original link below.');
  } finally {
    window.clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Publisher returned HTTP ${response.status}. Open the original link instead.`);
  }

  const html = await response.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Set <base> so Readability resolves relative links cleanly when parsing.
  const baseEl = doc.createElement('base');
  baseEl.href = parsedUrl.toString();
  doc.head.appendChild(baseEl);

  const parsed = new Readability(doc, { charThreshold: 200 }).parse();
  if (!parsed?.content) {
    throw new Error('Could not extract a clean article view for this page. Open the original source below.');
  }

  const blocks = extractSafeBlocks(parsed.content);
  if (blocks.length === 0) {
    throw new Error('The publisher page did not expose readable article text. Open the original source below.');
  }

  const wordCount = blocks.reduce((acc, b) => acc + b.text.split(/\s+/).length, 0);
  const readingMinutes = Math.max(1, Math.round(wordCount / 220));

  return {
    title: parsed.title?.trim() || undefined,
    byline: parsed.byline?.trim() || undefined,
    siteName: parsed.siteName?.trim() || undefined,
    blocks,
    readingMinutes,
  };
}
