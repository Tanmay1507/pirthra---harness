import { createHash } from 'node:crypto';
import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { cacheGetJson, cacheSetJson } from '../../util/redis';

export interface WebPageContext {
  url: string;
  title?: string;
  content?: string;
  truncated?: boolean;
  error?: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

const MAX_URLS_PER_MESSAGE = 3;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_PAGE_CHARS = 16_000;
const MAX_SEARCH_RESULTS = 5;

const YOUTUBE_HOST_RE = /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)$/i;

/**
 * Checks whether an IPv4 or IPv6 literal is a public, routable address.
 */
export function isSafePublicIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const ipVersion = isIP(normalized);

  if (ipVersion === 4) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return false;
    }
    return true;
  }

  if (ipVersion === 6) {
    if (normalized.startsWith('::ffff:')) {
      const suffix = normalized.slice(7);
      if (isIP(suffix) === 4) {
        return isSafePublicIp(suffix);
      }
      const hexParts = suffix.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isSafePublicIp(ipv4);
        }
      }
      return false;
    }

    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('ff')
    ) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Checks whether a URL is a public http/https URL and blocks private/loopback targets (SSRF protection).
 */
export function isSafePublicUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }

  if (isIP(host) !== 0) {
    return isSafePublicIp(host);
  }

  return true;
}

/**
 * Validates a URL syntactically and verifies via DNS that it does not resolve to private/internal IPs.
 */
export async function assertSafePublicUrlWithDns(rawUrl: string): Promise<URL> {
  if (!isSafePublicUrl(rawUrl)) {
    throw new Error('Blocked unsafe or non-public URL.');
  }

  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (isIP(host) === 0) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error(`Unable to resolve hostname: ${host}`);
    }
    if (!records.length || records.some((r) => !isSafePublicIp(r.address))) {
      throw new Error('Blocked URL resolving to a private or non-public IP address.');
    }
  }

  return parsed;
}

/**
 * Fetches a public URL while preventing SSRF via DNS rebinding and HTTP redirects.
 */
export async function safePublicFetch(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = 5
): Promise<Response> {
  let currentUrl = rawUrl;
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertSafePublicUrlWithDns(currentUrl);
    const res = await fetch(currentUrl, currentInit);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return res;
      }
      currentUrl = new URL(location, currentUrl).toString();
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentInit.method === 'POST')) {
        currentInit = { ...currentInit, method: 'GET', body: undefined };
      }
      continue;
    }

    return res;
  }

  throw new Error('Too many redirects.');
}

/**
 * Extracts up to MAX_URLS_PER_MESSAGE unique non-YouTube http/https URLs from text.
 */
export function extractWebUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`]+/gi) ?? [];
  const unique = new Set<string>();

  for (const raw of matches) {
    // Strip common trailing punctuation from prose URLs
    const cleaned = raw.replace(/[),.;!?\]}>]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if (YOUTUBE_HOST_RE.test(parsed.hostname)) {
        continue;
      }
      if (!isSafePublicUrl(parsed.toString())) {
        continue;
      }
      unique.add(parsed.toString());
      if (unique.size >= MAX_URLS_PER_MESSAGE) {
        break;
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  return Array.from(unique);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return undefined;
  const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim();
  return cleaned || undefined;
}

function htmlToReadableText(html: string): string {
  let text = html
    // Remove non-content blocks
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ')
    // Preserve structural line breaks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|li|tr|h[1-6]|blockquote|pre)>/gi, '\n')
    // Strip remaining tags
    .replace(/<[^>]+>/g, ' ');

  text = decodeHtmlEntities(text)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Fetches GitHub repository tree + README or raw file content for github.com URLs.
 */
async function fetchGitHubContext(url: string): Promise<WebPageContext | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (!/^(?:www\.)?github\.com$/i.test(parsed.hostname)) {
    return null;
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  const [owner, rawRepo, kind, ref, ...restPath] = parts;
  const repo = rawRepo.replace(/\.git$/i, '');

  const ghHeaders: Record<string, string> = {
    'User-Agent': 'Pithra-AI-Harness',
    Accept: 'application/vnd.github+json',
  };
  const ghToken = process.env.GITHUB_TOKEN?.trim();
  if (ghToken) {
    ghHeaders.Authorization = `Bearer ${ghToken}`;
  }

  // Case 1: Specific file URL (github.com/owner/repo/blob/ref/path/to/file)
  if (kind === 'blob' && ref && restPath.length > 0) {
    const filePath = restPath.join('/');
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath}`;
    const res = await fetch(rawUrl, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: ghToken ? { Authorization: `Bearer ${ghToken}`, 'User-Agent': 'Pithra-AI-Harness' } : { 'User-Agent': 'Pithra-AI-Harness' },
    });

    if (res.status === 404) {
      return {
        url,
        error:
          'GitHub returned 404 Not Found (the repository or file may be private, misspelled, or deleted. For private repos, set GITHUB_TOKEN in server/.env).',
      };
    }
    if (!res.ok) {
      return { url, error: `GitHub raw fetch failed: HTTP ${res.status}` };
    }

    const rawText = await res.text();
    const truncated = rawText.length > MAX_PAGE_CHARS;
    const content = truncated
      ? `${rawText.slice(0, MAX_PAGE_CHARS)}\n... [File content truncated due to length]`
      : rawText;

    return {
      url,
      title: `${owner}/${repo} — ${filePath}`,
      content,
      truncated,
    };
  }

  // Case 2: Repository root URL (github.com/owner/repo)
  if (parts.length === 2 || kind === 'tree') {
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: ghHeaders,
    });

    if (repoRes.status === 404) {
      return {
        url,
        error:
          'GitHub returned 404 Not Found (the repository may be private, misspelled, or deleted. For private repos, set GITHUB_TOKEN in server/.env).',
      };
    }
    if (!repoRes.ok) {
      return { url, error: `GitHub API error: HTTP ${repoRes.status}` };
    }

    const repoData = (await repoRes.json()) as {
      full_name?: string;
      description?: string;
      default_branch?: string;
      language?: string;
      stargazers_count?: number;
    };

    const branch = ref || repoData.default_branch || 'main';
    const treeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: ghHeaders }
    );

    let fileListText = '';
    if (treeRes.ok) {
      const treeData = (await treeRes.json()) as {
        tree?: Array<{ path?: string; type?: string }>;
      };
      const files = (treeData.tree ?? [])
        .filter((item) => item.type === 'blob' && item.path)
        .map((item) => item.path!)
        .slice(0, 120);
      if (files.length) {
        fileListText = `Files (${files.length} shown):\n${files.map((f) => `- ${f}`).join('\n')}`;
      }
    }

    let readmeText = '';
    const readmeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/readme`,
      {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { ...ghHeaders, Accept: 'application/vnd.github.raw+json' },
      }
    );
    if (readmeRes.ok) {
      const rawReadme = await readmeRes.text();
      readmeText = rawReadme.slice(0, 6000);
    }

    const sections: string[] = [];
    if (repoData.description) sections.push(`Description: ${repoData.description}`);
    if (repoData.language) sections.push(`Primary Language: ${repoData.language}`);
    sections.push(`Default Branch: ${branch}`);
    if (fileListText) sections.push(fileListText);
    if (readmeText) sections.push(`README:\n${readmeText}`);

    const combined = sections.join('\n\n');
    const truncated = combined.length > MAX_PAGE_CHARS;

    return {
      url,
      title: `GitHub Repository: ${repoData.full_name || `${owner}/${repo}`}`,
      content: truncated ? `${combined.slice(0, MAX_PAGE_CHARS)}\n... [Truncated]` : combined,
      truncated,
    };
  }

  return null;
}

/**
 * Fetches and extracts readable text from a public web URL.
 */
export async function fetchWebPageContext(url: string): Promise<WebPageContext> {
  if (!isSafePublicUrl(url)) {
    return { url, error: 'Blocked unsafe or non-public URL.' };
  }

  const cacheKey = `web:page:${createHash('sha256').update(url).digest('hex').slice(0, 24)}`;
  const cached = await cacheGetJson<WebPageContext>(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const ghContext = await fetchGitHubContext(url);
    if (ghContext) {
      if (!ghContext.error) await cacheSetJson(cacheKey, ghContext, 900);
      return ghContext;
    }

    const res = await safePublicFetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!res.ok) {
      return { url, error: `HTTP ${res.status} ${res.statusText}` };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/') &&
      !contentType.includes('application/json') &&
      !contentType.includes('application/xml') &&
      !contentType.includes('application/xhtml+xml')
    ) {
      return {
        url,
        error: `Unsupported binary content-type (${contentType.split(';')[0]}).`,
      };
    }

    const rawBody = await res.text();
    let title: string | undefined;
    let extracted: string;

    if (contentType.includes('html') || /^\s*<!doctype\s+html/i.test(rawBody)) {
      title = extractHtmlTitle(rawBody);
      extracted = htmlToReadableText(rawBody);
    } else {
      extracted = rawBody.trim();
    }

    if (!extracted) {
      return { url, title, error: 'Page returned no readable text content.' };
    }

    const truncated = extracted.length > MAX_PAGE_CHARS;
    const content = truncated
      ? `${extracted.slice(0, MAX_PAGE_CHARS)}\n... [Page content truncated due to length]`
      : extracted;

    const result: WebPageContext = { url: res.url || url, title, content, truncated };
    await cacheSetJson(cacheKey, result, 900);
    return result;
  } catch (err) {
    return {
      url,
      error: err instanceof Error ? err.message : 'Failed to fetch URL.',
    };
  }
}

export function formatWebPageContextBlock(pages: WebPageContext[]): string {
  if (!pages.length) return '';

  return pages
    .map((p) => {
      const lines = [`[WEB PAGE CONTEXT | ${p.url}]`];
      if (p.title) lines.push(`Title: ${p.title}`);
      if (p.content) {
        lines.push(`Content:\n${p.content}`);
      } else {
        lines.push(`Status: ${p.error || 'Could not extract content.'}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

/**
 * Auto-detects whether a user message likely needs live web search / internet info.
 */
export function shouldAutoSearchWeb(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;

  // Skip if the user already pasted URLs or large code/log blocks
  if (/https?:\/\/\S+/i.test(trimmed) || trimmed.includes('```') || trimmed.length > 600) {
    return false;
  }

  return /\b(search|look up|google|browse|latest|current|recent|newest|today|yesterday|this week|this month|this year|2025|2026|2027|news|weather|price|stock|score|match|release date|released|version of|who is the|what is the latest|trending|live)\b/i.test(
    trimmed
  );
}

async function searchWithTavily(
  query: string,
  apiKey: string,
  maxResults: number
): Promise<WebSearchResult[] | null> {
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: maxResults,
        search_depth: 'basic',
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    const results = (data.results ?? [])
      .filter((r) => r.url && r.title)
      .slice(0, maxResults)
      .map((r) => ({
        title: r.title!.trim(),
        url: r.url!.trim(),
        snippet: (r.content ?? '').trim(),
      }));
    return results.length ? results : null;
  } catch {
    return null;
  }
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  const decoded = decodeHtmlEntities(rawHref);
  try {
    const full = decoded.startsWith('//') ? `https:${decoded}` : decoded;
    const parsed = new URL(full, 'https://html.duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) return uddg;
    return parsed.toString();
  } catch {
    return decoded;
  }
}

async function searchWithDuckDuckGo(
  query: string,
  maxResults: number
): Promise<WebSearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!res.ok) {
    throw new Error(`Web search failed (HTTP ${res.status})`);
  }

  const html = await res.text();
  const results: WebSearchResult[] = [];

  const titleRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi;

  const titles: Array<{ url: string; title: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = titleRegex.exec(html)) !== null && titles.length < maxResults) {
    const resultUrl = unwrapDuckDuckGoUrl(match[1] ?? '');
    const titleText = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (resultUrl && titleText) {
      titles.push({ url: resultUrl, title: titleText });
    }
  }

  const snippets: string[] = [];
  while ((match = snippetRegex.exec(html)) !== null && snippets.length < maxResults) {
    const snippetText = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    snippets.push(snippetText);
  }

  for (let i = 0; i < titles.length; i++) {
    results.push({
      title: titles[i].title,
      url: titles[i].url,
      snippet: snippets[i] ?? '',
    });
  }

  return results;
}

/**
 * Searches the live web using Tavily (if TAVILY_API_KEY is configured) or DuckDuckGo.
 */
export async function searchWeb(
  query: string,
  maxResults: number = MAX_SEARCH_RESULTS
): Promise<WebSearchResult[]> {
  const cleanQuery = query.trim().slice(0, 300);
  if (!cleanQuery) return [];

  const cacheKey = `web:search:${createHash('sha256').update(`${maxResults}:${cleanQuery}`).digest('hex').slice(0, 24)}`;
  const cached = await cacheGetJson<WebSearchResult[]>(cacheKey);
  if (cached) {
    return cached;
  }

  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    const tavilyResults = await searchWithTavily(cleanQuery, tavilyKey, maxResults);
    if (tavilyResults) {
      await cacheSetJson(cacheKey, tavilyResults, 600);
      return tavilyResults;
    }
  }

  const ddgResults = await searchWithDuckDuckGo(cleanQuery, maxResults);
  if (ddgResults.length > 0) {
    await cacheSetJson(cacheKey, ddgResults, 600);
  }
  return ddgResults;
}

export function formatWebSearchBlock(
  query: string,
  results: WebSearchResult[],
  error?: string
): string {
  const lines = [`[WEB SEARCH RESULTS | Query: "${query}"]`];

  if (error) {
    lines.push(`Status: Search failed (${error}).`);
    return lines.join('\n');
  }

  if (!results.length) {
    lines.push('Status: No web search results found.');
    return lines.join('\n');
  }

  results.forEach((r, idx) => {
    lines.push(`${idx + 1}. ${r.title}`);
    lines.push(`   URL: ${r.url}`);
    if (r.snippet) {
      lines.push(`   Snippet: ${r.snippet}`);
    }
  });

  return lines.join('\n');
}
