import { useMemo, useState, type ComponentPropsWithoutRef } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Code2, Copy, Download, Eye } from 'lucide-react';

interface MarkdownMessageProps {
  content: string;
}

const DANGEROUS_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'link',
]);

function sanitizeAndBuildSvgDataUrl(rawSvg: string): string | null {
  const trimmed = rawSvg.trim();
  if (!trimmed.toLowerCase().includes('<svg') || !trimmed.toLowerCase().includes('</svg>')) {
    return null;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'image/svg+xml');
    if (doc.querySelector('parsererror')) {
      return null;
    }

    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') {
      return null;
    }

    const walk = (el: Element) => {
      const children = Array.from(el.children);
      for (const child of children) {
        if (DANGEROUS_SVG_TAGS.has(child.tagName.toLowerCase())) {
          child.remove();
          continue;
        }
        walk(child);
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim().toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if (
          (name === 'href' || name === 'xlink:href' || name === 'src') &&
          (val.startsWith('javascript:') || val.startsWith('data:text/html'))
        ) {
          el.removeAttribute(attr.name);
        }
      }
    };

    walk(root);

    if (!root.getAttribute('xmlns')) {
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }

    const serialized = new XMLSerializer().serializeToString(root);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
  } catch {
    return null;
  }
}

function isSvgCodeBlock(language: string | undefined, codeText: string): boolean {
  const lang = language?.toLowerCase();
  if (lang === 'svg') return true;
  if (lang === 'xml' || lang === 'html' || !lang) {
    const trimmed = codeText.trim().toLowerCase();
    return trimmed.startsWith('<svg') && trimmed.includes('</svg>');
  }
  return false;
}

function preprocessMarkdown(content: string): string {
  // Wrap standalone <svg>...</svg> blocks outside fenced code blocks into ```svg fences
  const fenceSplit = content.split(/(```[\s\S]*?```)/g);
  return fenceSplit
    .map((segment, index) => {
      // Odd indices are already inside ```...``` fenced blocks
      if (index % 2 === 1) return segment;
      return segment.replace(/<svg\b[\s\S]*?<\/svg>/gi, (match) => `\n\`\`\`svg\n${match}\n\`\`\`\n`);
    })
    .join('');
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const match = /language-([\w-]+)/.exec(className || '');
  const language = match?.[1];
  const codeText = String(children ?? '').replace(/\n$/, '');

  const isSvg = isSvgCodeBlock(language, codeText);
  const svgDataUrl = useMemo(
    () => (isSvg ? sanitizeAndBuildSvgDataUrl(codeText) : null),
    [isSvg, codeText]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write may fail in restricted contexts
    }
  };

  const handleDownloadSvg = () => {
    if (!svgDataUrl) return;
    const link = document.createElement('a');
    link.href = svgDataUrl;
    link.download = 'image.svg';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const showPreview = Boolean(svgDataUrl) && viewMode === 'preview';

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
        <span>{svgDataUrl ? 'svg' : language || 'code'}</span>
        <div className="flex items-center gap-3">
          {svgDataUrl && (
            <>
              <div className="inline-flex items-center rounded border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 transition-colors cursor-pointer ${
                    viewMode === 'preview'
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                  aria-label="Preview SVG"
                >
                  <Eye className="w-3 h-3" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('code')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 transition-colors cursor-pointer ${
                    viewMode === 'code'
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                  aria-label="View SVG code"
                >
                  <Code2 className="w-3 h-3" />
                  <span>Code</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                aria-label="Download SVG"
              >
                <Download className="w-3 h-3" />
                <span>Save</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            aria-label="Copy code"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      {showPreview ? (
        <div className="p-4 flex items-center justify-center bg-white dark:bg-zinc-950/60 overflow-x-auto">
          <img
            src={svgDataUrl!}
            alt="Generated SVG"
            className="max-w-full max-h-[420px] h-auto object-contain"
          />
        </div>
      ) : (
        <pre className="overflow-x-auto p-3 text-xs leading-relaxed font-mono text-zinc-800 dark:text-zinc-200">
          <code className={className}>{codeText}</code>
        </pre>
      )}
    </div>
  );
}

const markdownComponents: Components = {
  p: ({ children }) => <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>,
  h1: ({ children }) => (
    <h1 className="mt-5 mb-2.5 first:mt-0 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-4 mb-2 first:mt-0 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-3.5 mb-1.5 first:mt-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-3 mb-1 first:mt-0 text-sm font-medium text-zinc-900 dark:text-zinc-100">
      {children}
    </h4>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-zinc-950 dark:text-white">{children}</strong>
  ),
  em: ({ children }) => <em className="italic text-zinc-700 dark:text-zinc-300">{children}</em>,
  del: ({ children }) => (
    <del className="line-through text-zinc-500 dark:text-zinc-400">{children}</del>
  ),
  ul: ({ children }) => (
    <ul className="mb-3 last:mb-0 list-disc pl-5 space-y-1 marker:text-emerald-600 dark:marker:text-emerald-400">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-3 last:mb-0 list-decimal pl-5 space-y-1 marker:text-emerald-600 dark:marker:text-emerald-400 marker:font-medium">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed pl-0.5">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-emerald-500/70 pl-3.5 py-0.5 text-zinc-600 dark:text-zinc-400 italic bg-emerald-50/40 dark:bg-emerald-950/20 rounded-r">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-4 border-zinc-200 dark:border-zinc-800" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-emerald-700 dark:text-emerald-400 underline decoration-emerald-500/40 underline-offset-2 hover:decoration-emerald-500 transition-colors"
    >
      {children}
    </a>
  ),
  img: ({ src, alt }) => {
    const safeSrc =
      src &&
      (src.startsWith('https://') ||
        src.startsWith('http://') ||
        src.startsWith('data:image/'))
        ? src
        : undefined;
    if (!safeSrc) return null;
    return (
      <img
        src={safeSrc}
        alt={alt || 'Image'}
        loading="lazy"
        className="my-3 max-w-full max-h-[420px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 object-contain"
      />
    );
  },
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-zinc-100/90 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-800">
      {children}
    </thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">{children}</tbody>
  ),
  tr: ({ children }) => (
    <tr className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors">{children}</tr>
  ),
  th: ({ children }) => <th className="px-3 py-2 font-semibold">{children}</th>,
  td: ({ children }) => <td className="px-3 py-2">{children}</td>,
  pre: ({ children }) => <>{children}</>,
  code: ({
    className,
    children,
    ...props
  }: ComponentPropsWithoutRef<'code'> & { node?: unknown }) => {
    const isBlock = Boolean(className) || String(children ?? '').includes('\n');
    if (isBlock) {
      return <CodeBlock className={className}>{children}</CodeBlock>;
    }
    return (
      <code
        {...props}
        className="px-1.5 py-0.5 mx-0.5 rounded bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700/70 font-mono text-[12.5px] text-emerald-800 dark:text-emerald-300"
      >
        {children}
      </code>
    );
  },
};

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  const processedContent = useMemo(() => preprocessMarkdown(content), [content]);
  return (
    <div className="min-w-0 break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {processedContent}
      </ReactMarkdown>
    </div>
  );
}
