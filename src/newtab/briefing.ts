import type { CuratedStory } from '../shared/types';

export type RoleLens = 'all' | 'builders' | 'researchers' | 'founders';

export const ROLE_LENS_OPTIONS: Array<{ id: RoleLens; label: string; hint: string }> = [
  { id: 'all', label: 'All Readers', hint: 'Balanced front page across all AI formats' },
  { id: 'builders', label: 'Builders', hint: 'Prioritizes GitHub repos, HN, tools & engineering' },
  { id: 'researchers', label: 'Researchers', hint: 'Prioritizes papers, benchmarks & model weights' },
  { id: 'founders', label: 'Founders', hint: 'Prioritizes launches, newsletters, podcasts & strategy' },
];

const BUILDER_RE = /\b(github|repo|open[- ]source|sdk|cli|api|mcp|agent|rag|vllm|ollama|local|inference|code|coding|python|rust|typescript|framework|server|deploy|eval|show hn)\b/i;
const RESEARCHER_RE = /\b(paper|arxiv|benchmark|dataset|training|pretrain|fine[- ]tun|weights|reasoning|transformer|diffusion|attention|scaling|ablation|rlhf|grpo|theorem|multimodal|token)\b/i;
const FOUNDER_RE = /\b(launch|funding|billion|million|revenue|enterprise|pricing|startup|acquisition|regulation|policy|product|adoption|strategy|release|announcement|market|valuation)\b/i;

function computeLensBonus(story: CuratedStory, lens: RoleLens): number {
  if (lens === 'all') return 0;
  const text = `${story.title} ${story.source} ${story.snippet}`;

  if (lens === 'builders') {
    let b = 0;
    if (story.category === 'GitHub Repos') b += 3.5;
    if (story.category === 'HN Discussed') b += 2.6;
    if (story.source.toLowerCase().includes('simon willison')) b += 2.0;
    if (story.source.toLowerCase().includes('hugging face')) b += 1.6;
    if (story.source.toLowerCase().includes('aws')) b += 1.2;
    if (BUILDER_RE.test(text)) b += 1.5;
    return b;
  }

  if (lens === 'researchers') {
    let b = 0;
    if (story.category === 'Papers') b += 4.0;
    if (story.source.toLowerCase().includes('berkeley')) b += 2.5;
    if (story.source.toLowerCase().includes('ahead of ai')) b += 2.2;
    if (story.source.toLowerCase().includes('snake oil')) b += 1.8;
    if (RESEARCHER_RE.test(text)) b += 1.6;
    return b;
  }

  // founders
  let b = 0;
  if (story.category === 'AI News') b += 2.4;
  if (story.category === 'Newsletters') b += 2.6;
  if (story.category === 'Podcasts') b += 1.8;
  if (FOUNDER_RE.test(text)) b += 1.8;
  return b;
}

export function applyRoleLens(stories: CuratedStory[], lens: RoleLens): CuratedStory[] {
  if (lens === 'all') return stories;
  const now = Date.now();
  return [...stories].sort((a, b) => {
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
