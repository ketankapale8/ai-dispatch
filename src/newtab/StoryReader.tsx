import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  FileText,
  Headphones,
  Loader2,
  MessageSquare,
  RotateCw,
  Sparkles,
  Star,
} from 'lucide-react';
import type { CuratedStory, UserSettings } from '../shared/types';
import { buildStoryGist, getSourceBalance } from './briefing';
import { loadReaderView, type ReaderArticle } from './readerView';
import { runStoryAiLens, type StoryLensMode } from './storyAi';

interface StoryReaderProps {
  story: CuratedStory;
  settings: UserSettings;
  isWebMode?: boolean;
  isBookmarked: boolean;
  relatedStories: CuratedStory[];
  onBack: () => void;
  onSelectStory: (story: CuratedStory) => void;
  onToggleBookmark: (story: CuratedStory) => void;
  onMarkRead: (url: string) => void;
  onOpenSettings: () => void;
}

function formatFullDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatRelative(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function formatCompactCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

function ReaderImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (failed) return null;
  return (
    <figure className={loaded ? 'my-5 sm:my-7' : 'pointer-events-none h-0 overflow-hidden opacity-0'}>
      <div className="overflow-hidden border border-rule bg-white dark:border-rule-dark">
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className="mx-auto max-h-[460px] w-full object-contain"
        />
      </div>
    </figure>
  );
}

export function StoryReader({
  story,
  settings,
  isWebMode = false,
  isBookmarked,
  relatedStories,
  onBack,
  onSelectStory,
  onToggleBookmark,
  onMarkRead,
  onOpenSettings,
}: StoryReaderProps) {
  const [copied, setCopied] = useState(false);
  const [artifactCopied, setArtifactCopied] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [audioBuffering, setAudioBuffering] = useState(false);
  const [audioRetry, setAudioRetry] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [readProgress, setReadProgress] = useState(0);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [readerArticle, setReaderArticle] = useState<ReaderArticle | null>(null);

  const [lensMode, setLensMode] = useState<StoryLensMode | null>(null);
  const [lensLoading, setLensLoading] = useState(false);
  const [lensOutput, setLensOutput] = useState<string | null>(null);
  const [lensError, setLensError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    setCopied(false);
    setArtifactCopied(false);
    setAudioError(false);
    setAudioBuffering(false);
    setAudioRetry(0);
    setReadProgress(0);
    setReaderLoading(false);
    setReaderError(null);
    setReaderArticle(null);
    setLensMode(null);
    setLensLoading(false);
    setLensOutput(null);
    setLensError(null);
  }, [story.id]);

  // Force a fresh metadata load when switching episodes or retrying on mobile browsers.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !story.audioUrl) return;
    setAudioError(false);
    setAudioBuffering(false);
    try {
      el.load();
    } catch {
      // Ignore load errors in restricted contexts.
    }
  }, [story.id, story.audioUrl, audioRetry]);

  useEffect(() => {
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 60) {
        setReadProgress(0);
        return;
      }
      const pct = Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100));
      setReadProgress(pct);
    };
    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress);
    return () => {
      window.removeEventListener('scroll', updateProgress);
      window.removeEventListener('resize', updateProgress);
    };
  }, [story.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const bodyText = story.fullExcerpt?.trim() || story.digest || story.snippet;
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const showSeparateDigest =
    Boolean(story.isAiCurated && story.digest) &&
    paragraphs.join(' ').trim() !== story.digest.trim() &&
    !paragraphs[0]?.startsWith(story.digest.slice(0, 60));

  const coverageCount = 1 + (story.alsoCoveredBy?.length ?? 0);
  const balance = getSourceBalance(story);
  const gist = buildStoryGist(story);
  const canTryReaderView = !isWebMode && story.kind !== 'podcast' && story.kind !== 'repo';

  const gistCharLen = gist.points.join(' ').length;
  const bodyCharLen = paragraphs.join(' ').length;
  const hideRedundantExcerpt =
    !readerArticle &&
    !showSeparateDigest &&
    gist.points.length >= 2 &&
    bodyCharLen > 0 &&
    bodyCharLen <= gistCharLen * 1.25;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(story.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts.
    }
  };

  const handleLoadReaderView = async () => {
    setReaderLoading(true);
    setReaderError(null);
    try {
      const article = await loadReaderView(story.url);
      setReaderArticle(article);
    } catch (err) {
      setReaderError(
        err instanceof Error
          ? err.message
          : 'Could not extract Reader View. Open the original article below.'
      );
    } finally {
      setReaderLoading(false);
    }
  };

  const handleRunLens = async (mode: StoryLensMode) => {
    setLensMode(mode);
    setLensLoading(true);
    setLensError(null);
    setLensOutput(null);
    try {
      const extraText = readerArticle
        ? readerArticle.blocks.map((b) => b.text).join('\n\n')
        : undefined;
      const result = await runStoryAiLens(story, mode, settings, extraText);
      setLensOutput(result);
    } catch (err) {
      setLensError(err instanceof Error ? err.message : 'AI lens request failed.');
    } finally {
      setLensLoading(false);
    }
  };

  const artifactAction = (() => {
    if (story.kind === 'repo' && /^https?:\/\/github\.com\/[^/]+\/[^/]+/i.test(story.url)) {
      const cleanRepo = story.url.replace(/\/+$/, '').replace(/\.git$/i, '');
      const match = cleanRepo.match(/^(https?:\/\/github\.com\/[^/]+\/[^/?#]+)/i);
      if (match) {
        return { label: 'Copy git clone', value: `git clone ${match[1]}.git` };
      }
    }
    if (story.kind === 'paper') {
      const year = new Date(story.publishedAt).getFullYear();
      const authorPart = story.authors ? `${story.authors}. ` : '';
      return {
        label: 'Copy Citation',
        value: `${authorPart}"${story.title}." ${story.source} (${year}). ${story.url}`,
      };
    }
    const bullets = gist.points.length > 0
      ? `\n\nKey takeaways:\n${gist.points.map((p) => `- ${p}`).join('\n')}`
      : story.digest
        ? `\n\n${story.digest}`
        : '';
    return {
      label: 'Copy Markdown Brief',
      value: `### ${story.title}\n*Source: ${story.source}*${bullets}\n\nRead original: ${story.url}`,
    };
  })();

  const handleCopyArtifact = async () => {
    try {
      await navigator.clipboard.writeText(artifactAction.value);
      setArtifactCopied(true);
      setTimeout(() => setArtifactCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts.
    }
  };

  const primaryCtaLabel =
    story.kind === 'repo'
      ? `View Repository on GitHub`
      : story.kind === 'paper'
        ? `Open Paper on ${story.source}`
        : story.kind === 'podcast'
          ? story.audioUrl && story.url === story.audioUrl
            ? `Open Direct Audio`
            : `Open Episode Page`
          : `Read Full Article at ${story.source}`;

  return (
    <>
      {/* Razor-thin Reading Progress Hairline — outside transformed <article> so position: fixed pins to viewport top */}
      {readProgress > 0 && (
        <div
          aria-hidden="true"
          className="fixed left-0 right-0 top-0 z-50 h-[2px] bg-rule/40 dark:bg-rule-dark/50"
        >
          <div
            className="h-full bg-accent transition-[width] duration-100 ease-out dark:bg-accent-dark"
            style={{ width: `${readProgress}%` }}
          />
        </div>
      )}

      <article className="press-enter mx-auto max-w-[760px] pb-8 pt-6">

      {/* Navigation Bar */}
      <div className="mb-5 flex items-center justify-between gap-3 border-b border-rule pb-3 font-sans text-xs sm:mb-8 dark:border-rule-dark">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium uppercase tracking-[0.1em] text-ink-muted hover:text-ink sm:tracking-[0.12em] dark:text-ink-lightMuted dark:hover:text-ink-light"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="sm:hidden">Back</span>
          <span className="hidden sm:inline">Back to Front Page</span>
        </button>

        <div className="flex shrink-0 items-center gap-3.5 sm:gap-4">
          <button
            type="button"
            onClick={() => onToggleBookmark(story)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap py-1 text-[11px] uppercase tracking-[0.1em] ${
              isBookmarked
                ? 'font-semibold text-accent dark:text-accent-dark'
                : 'text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'bookmark-stamp fill-current' : ''}`} />
            <span>{isBookmarked ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap py-1 text-[11px] uppercase tracking-[0.1em] text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Category & Meta */}
      <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-sans text-[11px] uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
        <span className="font-semibold text-accent dark:text-accent-dark">
          {story.category}
        </span>
        <span aria-hidden="true">·</span>
        <span>{story.source}</span>
        <span aria-hidden="true">·</span>
        <span>{formatRelative(story.publishedAt)}</span>
        {story.duration && (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Headphones className="h-3 w-3" />
              {story.duration}
            </span>
          </>
        )}
      </div>

      {/* Headline */}
      <h2 className="break-words font-serif text-[1.75rem] font-bold leading-[1.16] tracking-[-0.02em] sm:text-[2.45rem]">
        {story.title}
      </h2>

      {story.authors && (
        <p className="mt-2 font-sans text-xs text-ink-muted dark:text-ink-lightMuted">
          By {story.authors}
        </p>
      )}

      {/* Dateline & Factual Signal Strip */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y border-rule py-2.5 font-sans text-[11px] text-ink-muted dark:border-rule-dark dark:text-ink-lightMuted">
        <span>{formatFullDate(story.publishedAt)}</span>
        {story.stars !== undefined && story.stars > 0 && (
          <span className="inline-flex items-center gap-1 font-medium text-ink dark:text-ink-light">
            <Star className="h-3 w-3 text-accent dark:text-accent-dark" />
            {formatCompactCount(story.stars)} stars
            {story.language ? ` · ${story.language}` : ''}
          </span>
        )}
        {story.points !== undefined && story.points > 0 && (
          <span className="font-medium text-ink dark:text-ink-light">
            ▲ {formatCompactCount(story.points)} {story.kind === 'paper' ? 'upvotes' : 'points'}
          </span>
        )}
        {story.commentsCount !== undefined && story.commentsCount > 0 && story.discussionUrl && (
          <a
            href={story.discussionUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline decoration-rule underline-offset-2 hover:text-ink dark:decoration-rule-dark dark:hover:text-ink-light"
          >
            <MessageSquare className="h-3 w-3" />
            <span>{story.commentsCount} comments</span>
          </a>
        )}
        <span className="inline-flex items-center gap-1">
          {story.isAiCurated ? (
            <>
              <Sparkles className="h-3 w-3 text-accent dark:text-accent-dark" />
              <span>AI Curated · {story.score.toFixed(1)}/10</span>
            </>
          ) : (
            <span>
              Smart Curated · {coverageCount}{' '}
              {coverageCount === 1 ? 'source' : 'sources'}
            </span>
          )}
        </span>
        {balance.isBlindspot && (
          <span className="border border-accent/70 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-accent dark:border-accent-dark/70 dark:text-accent-dark">
            Community Blindspot
          </span>
        )}
        {balance.groups.map((group) => (
          <span
            key={group}
            className="border border-rule px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.1em] dark:border-rule-dark"
          >
            {group === 'primary'
              ? 'Lab / Primary'
              : group === 'media'
                ? 'Media'
                : 'Indie / HN'}
          </span>
        ))}
      </div>

      {/* Inline Minimalist Podcast Player */}
      {story.audioUrl && (
        <section className="mt-6 border-2 border-ink bg-newsprint-alt p-4 dark:border-ink-light dark:bg-newsprint-darkAlt">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-accent dark:text-accent-dark">
            <span className="inline-flex items-center gap-1.5">
              <Headphones className="h-3.5 w-3.5" />
              Audio Episode Player
              {audioBuffering && !audioError && (
                <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-medium tracking-[0.1em] text-ink-muted dark:text-ink-lightMuted">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Buffering…
                </span>
              )}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setAudioError(false);
                  setAudioBuffering(true);
                  setAudioRetry((n) => n + 1);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light"
                title="Reload audio stream if playback stalls at 0:00"
              >
                <RotateCw className="h-3 w-3" />
                <span>Reload</span>
              </button>
              {story.duration && (
                <span className="text-ink-muted dark:text-ink-lightMuted">{story.duration}</span>
              )}
            </div>
          </div>
          <audio
            key={`${story.id}-${audioRetry}`}
            ref={audioRef}
            controls
            playsInline
            preload="metadata"
            src={story.audioUrl}
            onPlay={(e) => {
              if (e.currentTarget.readyState < 3) {
                setAudioBuffering(true);
              }
            }}
            onWaiting={() => setAudioBuffering(true)}
            onStalled={() => setAudioBuffering(true)}
            onCanPlay={() => setAudioBuffering(false)}
            onPlaying={() => {
              setAudioBuffering(false);
              setAudioError(false);
            }}
            onTimeUpdate={(e) => {
              if (e.currentTarget.currentTime > 0) setAudioBuffering(false);
            }}
            onError={() => {
              setAudioBuffering(false);
              setAudioError(true);
            }}
            className="w-full max-w-full"
          />
          {audioError ? (
            <p className="mt-2 font-sans text-[11px] text-accent dark:text-accent-dark">
              Audio stream could not load here — tap “Reload” above or click “Open Episode Page” below to listen on {story.source}.
            </p>
          ) : (
            audioBuffering && (
              <p className="mt-2 font-sans text-[10.5px] text-ink-muted dark:text-ink-lightMuted">
                Connecting to {story.source} audio stream… (takes a second on mobile redirects).
              </p>
            )
          )}
        </section>
      )}

      {/* Editorial Digest Box */}
      {showSeparateDigest && (
        <aside className="mt-6 border-l-2 border-accent bg-newsprint-alt px-4 py-3.5 sm:px-5 sm:py-4 dark:border-accent-dark dark:bg-newsprint-darkAlt">
          <div className="mb-1 font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-accent dark:text-accent-dark">
            AI Summary
          </div>
          <p className="break-words font-serif text-[15.5px] leading-[1.6] text-ink sm:text-[16px] dark:text-ink-light">
            {story.digest}
          </p>
        </aside>
      )}

      {/* 5-Second "The Gist" Box (zero-token extractive takeaways when AI summary isn't present) */}
      {!showSeparateDigest && gist.points.length >= 2 && (
        <aside className="mt-6 border border-rule bg-newsprint-alt/75 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-rule-dark dark:bg-newsprint-darkAlt/75">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 font-sans text-[10px] font-semibold uppercase tracking-[0.16em]">
            <span className="text-accent dark:text-accent-dark">The Gist · Key Takeaways</span>
            <span className="font-medium text-ink-muted dark:text-ink-lightMuted">
              {gist.verdictLabel}
            </span>
          </div>
          <ul className="space-y-2 font-serif text-[15px] leading-[1.58] text-ink sm:text-[15.5px] dark:text-ink-light">
            {gist.points.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent dark:bg-accent-dark"
                />
                <span className="min-w-0 break-words">{point}</span>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {/* Hero Image */}
      {story.imageUrl && <ReaderImage src={story.imageUrl} alt={story.title} />}

      {/* Body Content: On-Demand Reader View OR RSS Excerpt */}
      {readerArticle ? (
        <div className="mt-6">
          <div className="mb-4 flex items-center justify-between border-b border-rule pb-2 font-sans text-[11px] text-ink-muted dark:border-rule-dark dark:text-ink-lightMuted">
            <span>
              Reader View · ~{readerArticle.readingMinutes} min read
              {readerArticle.siteName ? ` · ${readerArticle.siteName}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setReaderArticle(null)}
              className="underline underline-offset-2 hover:text-ink dark:hover:text-ink-light"
            >
              Show feed summary
            </button>
          </div>
          <div className="space-y-4 break-words font-serif text-[16.5px] leading-[1.7] text-ink/92 sm:text-[18px] sm:leading-[1.74] dark:text-ink-light/92">
            {readerArticle.blocks.map((block, idx) => {
              if (block.tag === 'h2') {
                return (
                  <h3 key={idx} className="pt-4 font-serif text-2xl font-bold tracking-tight">
                    {block.text}
                  </h3>
                );
              }
              if (block.tag === 'h3') {
                return (
                  <h4 key={idx} className="pt-2 font-serif text-xl font-bold">
                    {block.text}
                  </h4>
                );
              }
              if (block.tag === 'blockquote') {
                return (
                  <blockquote
                    key={idx}
                    className="border-l-2 border-rule pl-4 italic text-ink-muted dark:border-rule-dark dark:text-ink-lightMuted"
                  >
                    {block.text}
                  </blockquote>
                );
              }
              if (block.tag === 'li') {
                return (
                  <p key={idx} className="pl-5">
                    • {block.text}
                  </p>
                );
              }
              return <p key={idx}>{block.text}</p>;
            })}
          </div>
        </div>
      ) : hideRedundantExcerpt ? null : (
        <div className="mt-6 space-y-4 break-words font-serif text-[16.5px] leading-[1.7] text-ink/92 sm:text-[18px] sm:leading-[1.72] dark:text-ink-light/92">
          {paragraphs.length > 0 ? (
            paragraphs.map((para, idx) => <p key={idx}>{para}</p>)
          ) : (
            <p className="italic text-ink-muted dark:text-ink-lightMuted">
              The publisher did not include a summary preview in their feed. Load Reader View or open the original article below.
            </p>
          )}
        </div>
      )}

      {/* Optional On-Demand Reader View Button */}
      {canTryReaderView && !readerArticle && (
        <div className="mt-6 font-sans text-xs">
          <button
            type="button"
            disabled={readerLoading}
            onClick={() => void handleLoadReaderView()}
            className="inline-flex items-center gap-1.5 border border-rule bg-transparent px-3.5 py-2 font-medium hover:border-ink disabled:opacity-60 dark:border-rule-dark dark:hover:border-ink-light"
          >
            {readerLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Extracting Reader View locally…</span>
              </>
            ) : (
              <>
                <FileText className="h-3.5 w-3.5" />
                <span>Load Full Reader View (Local)</span>
              </>
            )}
          </button>
          <p className="mt-1.5 text-[11px] text-ink-muted dark:text-ink-lightMuted">
            Parsed on-demand inside your browser using Mozilla Readability — identical to Firefox Reader View. Never bypasses paywalls.
          </p>
          {readerError && (
            <p className="mt-2 text-[11px] text-accent dark:text-accent-dark">{readerError}</p>
          )}
        </div>
      )}

      {/* Optional AI Reading Lens (hidden on static web edition) */}
      {!isWebMode && (
      <section className="mt-7 border border-rule bg-newsprint-alt/60 p-4 font-sans dark:border-rule-dark dark:bg-newsprint-darkAlt/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted dark:text-ink-lightMuted">
            <Sparkles className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
            AI Reading Lens (Optional)
          </span>
          {!settings.enableAiCuration && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[11px] underline underline-offset-2 text-ink-muted hover:text-ink dark:text-ink-lightMuted dark:hover:text-ink-light"
            >
              Enable with free API key
            </button>
          )}
        </div>

        {settings.enableAiCuration && (
          <>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {(
                [
                  { mode: 'simple', label: 'Explain Simply' },
                  { mode: 'takeaways', label: '3 Key Takeaways' },
                  { mode: 'build', label: 'What to Build' },
                ] as Array<{ mode: StoryLensMode; label: string }>
              ).map((item) => (
                <button
                  key={item.mode}
                  type="button"
                  disabled={lensLoading}
                  onClick={() => void handleRunLens(item.mode)}
                  className={`border px-3 py-1.5 font-medium transition disabled:opacity-50 ${
                    lensMode === item.mode
                      ? 'border-ink bg-ink text-newsprint dark:border-ink-light dark:bg-ink-light dark:text-ink'
                      : 'border-rule hover:border-ink dark:border-rule-dark dark:hover:border-ink-light'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {lensLoading && (
              <p className="mt-3 inline-flex items-center gap-2 text-xs text-ink-muted dark:text-ink-lightMuted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Thinking with {settings.model}…
              </p>
            )}
            {lensError && (
              <p className="mt-3 text-xs text-accent dark:text-accent-dark">{lensError}</p>
            )}
            {lensOutput && (
              <div className="mt-3 space-y-2 border-t border-rule pt-3 font-serif text-[15.5px] leading-[1.6] dark:border-rule-dark">
                {lensOutput
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
              </div>
            )}
          </>
        )}
      </section>
      )}

      {/* Source Attribution CTA */}
      <div className="mt-8 border border-rule bg-newsprint-alt p-4 sm:p-5 dark:border-rule-dark dark:bg-newsprint-darkAlt">
        <p className="font-sans text-xs text-ink-muted dark:text-ink-lightMuted">
          Always attributed to <strong className="text-ink dark:text-ink-light">{story.source}</strong>. Continue to the original source for full formatting, code blocks, and publisher context.
        </p>
        <div className="mt-4 flex flex-col gap-2.5 font-sans text-xs sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <a
            href={story.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onMarkRead(story.url)}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 border border-ink bg-ink px-4 py-2.5 text-center font-medium text-newsprint hover:opacity-90 sm:py-2 dark:border-ink-light dark:bg-ink-light dark:text-ink"
          >
            <span className="break-words">{primaryCtaLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          </a>

          {story.discussionUrl && story.discussionUrl !== story.url && (
            <a
              href={story.discussionUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 border border-rule px-4 py-2.5 font-medium hover:border-ink sm:py-2 dark:border-rule-dark dark:hover:border-ink-light"
            >
              <span>{story.kind === 'paper' ? 'View on arXiv' : 'HN Discussion'}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={() => void handleCopyArtifact()}
            className="inline-flex items-center justify-center gap-1.5 border border-rule px-4 py-2.5 font-medium hover:border-ink sm:py-2 dark:border-rule-dark dark:hover:border-ink-light"
          >
            {artifactCopied ? (
              <>
                <Check className="h-3.5 w-3.5 text-accent dark:text-accent-dark" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>{artifactAction.label}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onBack}
            className="border border-rule px-4 py-2.5 font-medium hover:border-ink sm:py-2 dark:border-rule-dark dark:hover:border-ink-light"
          >
            Keep Reading Edition
          </button>
        </div>
      </div>

      {/* Also Covered By */}
      {story.alsoCoveredBy && story.alsoCoveredBy.length > 0 && (
        <section className="mt-8 border-t border-rule pt-5 dark:border-rule-dark">
          <h3 className="font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
            Additional Coverage on This Story
          </h3>
          <div className="mt-3 flex flex-wrap gap-2 font-sans text-xs">
            {story.alsoCoveredBy.map((ref) => (
              <a
                key={`${ref.source}-${ref.url}`}
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onMarkRead(ref.url)}
                className="inline-flex items-center gap-1 border border-rule px-3 py-1.5 hover:border-ink dark:border-rule-dark dark:hover:border-ink-light"
              >
                <span>{ref.source}</span>
                <ArrowUpRight className="h-3 w-3" />
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Keep Reading in Same Edition */}
      {relatedStories.length > 0 && (
        <section className="mt-10 border-t border-rule pt-6 dark:border-rule-dark">
          <h3 className="mb-4 font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted dark:text-ink-lightMuted">
            More From Today’s AI Edition
          </h3>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            {relatedStories.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStory(item)}
                className="group border-t border-rule pt-3 text-left dark:border-rule-dark"
              >
                <div className="font-sans text-[10px] font-semibold uppercase tracking-[0.14em] text-accent dark:text-accent-dark">
                  {item.category}
                </div>
                <div className="mt-1 font-serif text-sm font-bold leading-snug group-hover:underline">
                  {item.title}
                </div>
                <div className="mt-1.5 font-sans text-[10px] uppercase tracking-wider text-ink-muted dark:text-ink-lightMuted">
                  {item.source}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </article>
    </>
  );
}
