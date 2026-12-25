import { cacheGetJson, cacheSetJson } from '../../util/redis';

export interface YouTubeVideoContext {
  videoId: string;
  url: string;
  title?: string;
  author?: string;
  durationSeconds?: number;
  description?: string;
  transcript?: string;
  transcriptLanguage?: string;
  transcriptTruncated?: boolean;
  error?: string;
}

const MAX_VIDEOS_PER_MESSAGE = 3;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_TRANSCRIPT_CHARS = 45_000;
const MAX_DESCRIPTION_CHARS = 600;

const YOUTUBE_URL_PATTERNS: RegExp[] = [
  /https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:[^\s#]*&)?v=([a-zA-Z0-9_-]{11})/gi,
  /https?:\/\/youtu\.be\/([a-zA-Z0-9_-]{11})/gi,
  /https?:\/\/(?:www\.|m\.)?youtube\.com\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/gi,
];

/**
 * Extracts up to MAX_VIDEOS_PER_MESSAGE unique 11-char YouTube video IDs from text.
 */
export function extractYouTubeVideoIds(text: string): string[] {
  const unique = new Set<string>();

  for (const pattern of YOUTUBE_URL_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const id = match[1];
      if (id) {
        unique.add(id);
        if (unique.size >= MAX_VIDEOS_PER_MESSAGE) {
          return Array.from(unique);
        }
      }
    }
  }

  return Array.from(unique);
}

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
  name?: { simpleText?: string };
}

interface PlayerResponse {
  videoDetails?: {
    title?: string;
    author?: string;
    lengthSeconds?: string;
    shortDescription?: string;
  };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: CaptionTrack[];
    };
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTimestamp(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function selectBestCaptionTrack(tracks: CaptionTrack[]): CaptionTrack | undefined {
  if (!tracks.length) return undefined;

  const isEnglish = (t: CaptionTrack) =>
    Boolean(t.languageCode && /^en\b/i.test(t.languageCode));

  return (
    tracks.find((t) => isEnglish(t) && t.kind !== 'asr') ??
    tracks.find((t) => isEnglish(t)) ??
    tracks.find((t) => t.kind !== 'asr') ??
    tracks[0]
  );
}

interface TranscriptSegment {
  startSec: number;
  text: string;
}

function groupTranscriptSegments(segments: TranscriptSegment[]): {
  text: string;
  truncated: boolean;
} {
  const lines: string[] = [];
  let bucketStart = -1;
  let bucketTexts: string[] = [];

  const flushBucket = () => {
    if (bucketTexts.length > 0 && bucketStart >= 0) {
      lines.push(`[${formatTimestamp(bucketStart)}] ${bucketTexts.join(' ')}`);
      bucketTexts = [];
    }
  };

  for (const seg of segments) {
    const clean = seg.text.trim();
    if (!clean) continue;

    if (bucketStart < 0) {
      bucketStart = seg.startSec;
    } else if (seg.startSec - bucketStart >= 30) {
      flushBucket();
      bucketStart = seg.startSec;
    }
    bucketTexts.push(clean);
  }
  flushBucket();

  const joined = lines.join('\n');
  if (joined.length > MAX_TRANSCRIPT_CHARS) {
    return {
      text: `${joined.slice(0, MAX_TRANSCRIPT_CHARS)}\n... [Transcript truncated due to length]`,
      truncated: true,
    };
  }

  return { text: joined, truncated: false };
}

function parseJson3Transcript(raw: string): TranscriptSegment[] {
  const parsed = JSON.parse(raw) as {
    events?: Array<{
      tStartMs?: number;
      segs?: Array<{ utf8?: string }>;
    }>;
  };

  const segments: TranscriptSegment[] = [];
  for (const ev of parsed.events ?? []) {
    if (!ev.segs?.length) continue;
    const text = decodeHtmlEntities(ev.segs.map((s) => s.utf8 ?? '').join(''));
    if (text) {
      segments.push({
        startSec: (ev.tStartMs ?? 0) / 1000,
        text,
      });
    }
  }
  return segments;
}

function parseXmlTranscript(raw: string): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  const regex = /<text\b[^>]*\bstart="([^"]+)"[^>]*>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const startSec = Number.parseFloat(match[1] ?? '0') || 0;
    const text = decodeHtmlEntities(match[2] ?? '');
    if (text) {
      segments.push({ startSec, text });
    }
  }
  return segments;
}

async function fetchCaptionText(
  track: CaptionTrack
): Promise<{ text: string; truncated: boolean } | null> {
  if (!track.baseUrl) return null;

  const json3Url = track.baseUrl.includes('fmt=')
    ? track.baseUrl
    : `${track.baseUrl}&fmt=json3`;

  const res = await fetch(json3Url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!res.ok) return null;

  const body = await res.text();
  if (!body.trim()) return null;

  let segments: TranscriptSegment[] = [];
  if (body.trimStart().startsWith('{')) {
    try {
      segments = parseJson3Transcript(body);
    } catch {
      segments = [];
    }
  } else {
    segments = parseXmlTranscript(body);
  }

  if (!segments.length) return null;
  return groupTranscriptSegments(segments);
}

async function fetchInnerTubePlayer(videoId: string): Promise<PlayerResponse | null> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            hl: 'en',
            gl: 'US',
          },
        },
        videoId,
      }),
    });

    if (!res.ok) return null;
    return (await res.json()) as PlayerResponse;
  } catch {
    return null;
  }
}

async function fetchWatchPagePlayer(videoId: string): Promise<PlayerResponse | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return null;

    const html = await res.text();
    const marker = 'var ytInitialPlayerResponse = ';
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) return null;

    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx === -1) return null;

    return JSON.parse(html.slice(jsonStart, endIdx)) as PlayerResponse;
  } catch {
    return null;
  }
}

async function fetchOEmbedMetadata(
  videoId: string
): Promise<{ title?: string; author?: string } | null> {
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: data.title,
      author: data.author_name,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches metadata and transcript (when available) for a single YouTube video ID.
 */
export async function fetchYouTubeVideoContext(
  videoId: string
): Promise<YouTubeVideoContext> {
  const cacheKey = `yt:video:${videoId}`;
  const cached = await cacheGetJson<YouTubeVideoContext>(cacheKey);
  if (cached) {
    return cached;
  }

  const url = `https://www.youtube.com/watch?v=${videoId}`;

  let player = await fetchInnerTubePlayer(videoId);
  let tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];

  if (!tracks.length) {
    const fallbackPlayer = await fetchWatchPagePlayer(videoId);
    if (fallbackPlayer) {
      player = {
        videoDetails: player?.videoDetails ?? fallbackPlayer.videoDetails,
        captions: fallbackPlayer.captions ?? player?.captions,
      };
      tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    }
  }

  let title = player?.videoDetails?.title;
  let author = player?.videoDetails?.author;
  const durationSeconds = player?.videoDetails?.lengthSeconds
    ? Number.parseInt(player.videoDetails.lengthSeconds, 10)
    : undefined;
  const rawDescription = player?.videoDetails?.shortDescription?.trim();
  const description = rawDescription
    ? rawDescription.length > MAX_DESCRIPTION_CHARS
      ? `${rawDescription.slice(0, MAX_DESCRIPTION_CHARS)}...`
      : rawDescription
    : undefined;

  if (!title || !author) {
    const oembed = await fetchOEmbedMetadata(videoId);
    title = title ?? oembed?.title;
    author = author ?? oembed?.author;
  }

  const bestTrack = selectBestCaptionTrack(tracks);
  let transcriptResult: { text: string; truncated: boolean } | null = null;
  if (bestTrack) {
    try {
      transcriptResult = await fetchCaptionText(bestTrack);
    } catch {
      transcriptResult = null;
    }
  }

  if (!title && !transcriptResult) {
    return {
      videoId,
      url,
      error: 'Could not retrieve video metadata or transcript from YouTube.',
    };
  }

  const result: YouTubeVideoContext = {
    videoId,
    url,
    title,
    author,
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : undefined,
    description,
    transcript: transcriptResult?.text,
    transcriptLanguage: bestTrack?.languageCode,
    transcriptTruncated: transcriptResult?.truncated,
  };
  await cacheSetJson(cacheKey, result, 1800);
  return result;
}

/**
 * Formats fetched YouTube video contexts into a structured prompt block.
 */
export function formatYouTubeContextBlock(videos: YouTubeVideoContext[]): string {
  if (!videos.length) return '';

  return videos
    .map((v) => {
      const header = [`[YOUTUBE VIDEO CONTEXT | ${v.url}]`];
      if (v.title) header.push(`Title: ${v.title}`);
      if (v.author) header.push(`Channel: ${v.author}`);
      if (v.durationSeconds !== undefined) {
        header.push(`Duration: ${formatTimestamp(v.durationSeconds)}`);
      }
      if (v.description) {
        header.push(`Description: ${v.description}`);
      }
      if (v.transcript) {
        const lang = v.transcriptLanguage ? ` (${v.transcriptLanguage})` : '';
        header.push(`Transcript${lang}:\n${v.transcript}`);
      } else {
        header.push(
          v.error
            ? `Status: ${v.error}`
            : 'Transcript: No captions or transcript are available for this video.'
        );
      }
      return header.join('\n');
    })
    .join('\n\n');
}
