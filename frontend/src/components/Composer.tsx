import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileCode2,
  FilePlus,
  FolderOpen,
  GitBranch,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Square,
  Star,
  Terminal,
  X,
} from 'lucide-react';
import { startOpenRouterOAuth, type StoredKeysState } from '../api/authStorage';
import type { AccountKeysStatus, DiscoveredModelOption } from '../api/keysApi';
import type { ProviderModel } from '../types/pithra';
import { splitProviderModel } from '../types/pithra';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  model: ProviderModel;
  onModelChange: (model: ProviderModel) => void;
  connectedKeys: StoredKeysState;
  accountKeys?: AccountKeysStatus | null;
  dynamicModels?: DiscoveredModelOption[];
  onOpenConnectModal: () => void;
  onOpenSingleFile?: () => void;
  onOpenFolder?: () => void;
  onConnectBridge?: (url: string, token: string) => Promise<{ ok: boolean; error?: string }>;
  onImportGitHubUrl?: (url: string) => Promise<'file' | 'folder'>;
  onClearFolder?: () => void;
  isScanningFolder?: boolean;
  folderName?: string | null;
  folderFiles?: string[];
  attachedFiles?: string[];
  onToggleAttachFile?: (path: string) => void;
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled = false,
  model,
  onModelChange,
  connectedKeys,
  accountKeys,
  dynamicModels = [],
  onOpenConnectModal,
  onOpenSingleFile,
  onOpenFolder,
  onConnectBridge,
  onImportGitHubUrl,
  onClearFolder,
  isScanningFolder = false,
  folderName,
  folderFiles = [],
  attachedFiles = [],
  onToggleAttachFile,
}: ComposerProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isGithubMode, setIsGithubMode] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [githubError, setGithubError] = useState<string | null>(null);
  const [isImportingGithub, setIsImportingGithub] = useState(false);
  const [isBridgeMode, setIsBridgeMode] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState('http://127.0.0.1:4179');
  const [bridgeToken, setBridgeToken] = useState('');
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [isConnectingBridge, setIsConnectingBridge] = useState(false);
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [pinnedModels, setPinnedModels] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('pithra_pinned_models');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const pickerRef = useRef<HTMLDivElement | null>(null);

  const togglePinModel = (id: string) => {
    setPinnedModels((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [id, ...prev];
      try {
        localStorage.setItem('pithra_pinned_models', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const modelDropdownRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isModelDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
        setIsModelDropdownOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsModelDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isModelDropdownOpen]);

  const hasGemini = Boolean(connectedKeys.geminiKey.trim() || accountKeys?.hasGeminiKey);
  const hasOpenRouter = Boolean(
    connectedKeys.openrouterKey.trim() || accountKeys?.hasOpenRouterKey
  );

  const availableModels = dynamicModels.filter((m) =>
    m.provider === 'gemini' ? hasGemini : hasOpenRouter
  );

  const currentProvider = splitProviderModel(model).provider;
  const isCurrentProviderConnected =
    currentProvider === 'gemini' ? hasGemini : hasOpenRouter;

  const options =
    isCurrentProviderConnected && !availableModels.some((m) => m.id === model)
      ? [{ id: model, provider: currentProvider, label: model }, ...availableModels]
      : availableModels;

  const hasFreeModels = options.some((m) => m.isFree);

  const filteredOptions = (
    options.filter((m) => {
      if (freeOnly && !m.isFree) return false;
      if (!modelSearch.trim()) return true;
      const q = modelSearch.trim().toLowerCase();
      return m.label.toLowerCase().includes(q) || m.id.toLowerCase().includes(q);
    })
  ).slice().sort((a, b) => {
    const aPinned = pinnedModels.includes(a.id) ? 1 : 0;
    const bPinned = pinnedModels.includes(b.id) ? 1 : 0;
    if (bPinned !== aPinned) return bPinned - aPinned;
    return Number(Boolean(b.isFree)) - Number(Boolean(a.isFree));
  });

  const activeOption = options.find((m) => m.id === model);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const maxHeight = 160;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value]);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen]);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? folderFiles.filter((p) => p.toLowerCase().includes(q))
      : folderFiles;
    return list.slice(0, 40);
  }, [folderFiles, query]);

  const mentionMatches = useMemo(() => {
    if (!mentionRange) return [];
    const q = mentionRange.query.trim().toLowerCase();
    const matches = q
      ? folderFiles.filter((p) => p.toLowerCase().includes(q))
      : folderFiles;
    return matches.slice(0, 12);
  }, [folderFiles, mentionRange]);

  const updateMentionFromCursor = (text: string, cursorPos: number | null) => {
    const pos = cursorPos ?? text.length;
    const before = text.slice(0, pos);
    const match = before.match(/(^|\s)@([^\s@]*)$/);
    if (match) {
      const queryText = match[2] ?? '';
      const start = pos - queryText.length - 1;
      setMentionRange({ start, end: pos, query: queryText });
      setMentionIndex(0);
    } else {
      setMentionRange(null);
    }
  };

  const selectMentionFile = (filePath: string) => {
    if (!mentionRange) return;
    const before = value.slice(0, mentionRange.start);
    const after = value.slice(mentionRange.end);
    const nextValue = `${before}@${filePath} ${after.replace(/^\s+/, '')}`;
    onChange(nextValue);
    setMentionRange(null);

    if (onToggleAttachFile && !attachedFiles.includes(filePath)) {
      onToggleAttachFile(filePath);
    }

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        const nextCursor = before.length + filePath.length + 2;
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleGithubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportGitHubUrl || !githubUrl.trim()) return;
    setGithubError(null);
    setIsImportingGithub(true);
    try {
      const kind = await onImportGitHubUrl(githubUrl.trim());
      setGithubUrl('');
      setIsGithubMode(false);
      if (kind === 'file') {
        setPickerOpen(false);
      }
    } catch (err) {
      setGithubError(err instanceof Error ? err.message : 'Failed to import from GitHub.');
    } finally {
      setIsImportingGithub(false);
    }
  };

  return (
    <footer className="shrink-0 px-3 pb-3 pt-1.5 sm:px-6 sm:pb-5 sm:pt-2 bg-transparent transition-colors">
      <div className="max-w-3xl mx-auto">
        {!hasGemini && !hasOpenRouter && (
          <div className="mb-2 px-3 py-1.5 rounded-lg border border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Unlock <code className="font-mono">:free</code> models in 1 click (no credit card required)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void startOpenRouterOAuth().catch(() => onOpenConnectModal());
                }}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
              >
                Connect OpenRouter (Free)
              </button>
              <button
                type="button"
                onClick={onOpenConnectModal}
                className="text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-300 cursor-pointer"
              >
                API Keys
              </button>
            </div>
          </div>
        )}

        {attachedFiles.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2 px-2">
            {attachedFiles.map((filePath) => (
              <span
                key={filePath}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-xs font-mono"
              >
                <FileCode2 className="w-3 h-3 shrink-0" />
                <span className="max-w-[160px] sm:max-w-[220px] truncate" title={filePath}>
                  {filePath}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleAttachFile?.(filePath)}
                  className="hover:text-emerald-950 dark:hover:text-white cursor-pointer"
                  aria-label={`Remove ${filePath}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="relative flex flex-col gap-2 rounded-xl border border-zinc-300/90 bg-zinc-50 px-3 py-2.5 shadow-sm focus-within:border-emerald-500/70 focus-within:ring-1 focus-within:ring-emerald-500/30 dark:border-zinc-700/80 dark:bg-[#252526] dark:focus-within:border-emerald-500/60 dark:focus-within:ring-emerald-500/25 transition-all">
          {mentionRange && (
            <div
              role="listbox"
              aria-label="Mention workspace file"
              className="absolute bottom-full left-0 mb-2 w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl overflow-hidden z-40"
            >
              <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <span>
                  {folderName ? `Files in ${folderName}` : 'Mention File'}
                </span>
                <span className="font-mono text-[10px]">↑↓ • Enter / Tab</span>
              </div>
              {folderFiles.length === 0 ? (
                <div className="p-3 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span>No folder connected yet.</span>
                  {onOpenFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setMentionRange(null);
                        onOpenFolder();
                      }}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                    >
                      Open Folder
                    </button>
                  )}
                </div>
              ) : mentionMatches.length === 0 ? (
                <div className="p-3 text-xs text-zinc-500 dark:text-zinc-400">
                  No files matching &ldquo;{mentionRange.query}&rdquo;
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto p-1 space-y-0.5">
                  {mentionMatches.map((filePath, idx) => {
                    const isHighlighted = idx === mentionIndex;
                    const isAttached = attachedFiles.includes(filePath);
                    return (
                      <button
                        key={filePath}
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectMentionFile(filePath);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-xs font-mono transition-colors cursor-pointer ${
                          isHighlighted
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                            : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="truncate">{filePath}</span>
                        </span>
                        {isAttached && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">
                            attached
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            disabled={disabled}
            onChange={(e) => {
              onChange(e.target.value);
              updateMentionFromCursor(e.target.value, e.target.selectionStart);
            }}
            onClick={(e) => {
              updateMentionFromCursor(value, e.currentTarget.selectionStart);
            }}
            onKeyDown={(e) => {
              if (mentionRange && mentionMatches.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionIndex((prev) => (prev + 1) % mentionMatches.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionIndex((prev) => (prev - 1 + mentionMatches.length) % mentionMatches.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  const chosen = mentionMatches[mentionIndex] ?? mentionMatches[0];
                  if (chosen) selectMentionFile(chosen);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setMentionRange(null);
                  return;
                }
              }

              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!disabled) {
                  onSend();
                }
              }
            }}
            placeholder={
              disabled
                ? 'Connect an API key to start chatting...'
                : folderName
                  ? `Ask Pithra anything about ${folderName}... (type @ to mention a file)`
                  : 'Ask Pithra anything about your workspace... (type @ to mention a file)'
            }
            className="w-full resize-none bg-transparent text-zinc-900 placeholder:text-zinc-500 text-base sm:text-sm py-0.5 border-0 focus:outline-none focus:ring-0 dark:text-zinc-100 dark:placeholder:text-zinc-400 max-h-40 disabled:opacity-50 disabled:cursor-not-allowed"
          />

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <div className="relative shrink-0" ref={pickerRef}>
                <button
                  type="button"
                  onClick={() => setPickerOpen((prev) => !prev)}
                  disabled={isStreaming || disabled || isScanningFolder}
                  className={`relative p-1.5 rounded-md border transition-colors cursor-pointer disabled:opacity-40 ${
                    pickerOpen || folderName
                      ? 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/20'
                      : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1e1e1e] text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                  title={
                    isScanningFolder
                      ? 'Scanning folder...'
                      : folderName
                        ? `Local folder: ${folderName} — Attach file or manage`
                        : 'Add file or local folder'
                  }
                  aria-label="Add file or local folder"
                  aria-expanded={pickerOpen}
                >
                  <Plus className="w-4 h-4" />
                </button>

            {pickerOpen && (
              <div className="absolute bottom-12 left-0 z-30 w-[calc(100vw-1.5rem)] max-w-80 sm:w-72 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl overflow-hidden">
                {isGithubMode ? (
                  <form onSubmit={handleGithubSubmit} className="p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Add from GitHub URL
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsGithubMode(false);
                          setGithubError(null);
                        }}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        Back
                      </button>
                    </div>
                    <input
                      type="url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/owner/repo"
                      autoFocus
                      required
                      disabled={isImportingGithub}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500"
                    />
                    {githubError && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 leading-snug">
                        {githubError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={isImportingGithub || !githubUrl.trim()}
                      className="w-full py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors cursor-pointer"
                    >
                      {isImportingGithub ? 'Importing...' : 'Import Code'}
                    </button>
                  </form>
                ) : isBridgeMode ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!onConnectBridge || isConnectingBridge) return;
                      setBridgeError(null);
                      setIsConnectingBridge(true);
                      const res = await onConnectBridge(bridgeUrl, bridgeToken);
                      setIsConnectingBridge(false);
                      if (res.ok) {
                        setIsBridgeMode(false);
                        setPickerOpen(false);
                      } else {
                        setBridgeError(res.error || 'Unable to connect to bridge.');
                      }
                    }}
                    className="p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Connect VS Code Bridge
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsBridgeMode(false);
                          setBridgeError(null);
                        }}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        Back
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Run <code className="px-1 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 font-mono">npx pithra-bridge</code> in your VS Code terminal, then paste the token:
                    </p>
                    <input
                      type="url"
                      value={bridgeUrl}
                      onChange={(e) => setBridgeUrl(e.target.value)}
                      placeholder="http://127.0.0.1:4179"
                      required
                      disabled={isConnectingBridge}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                    <input
                      type="text"
                      value={bridgeToken}
                      onChange={(e) => setBridgeToken(e.target.value)}
                      placeholder="Bridge Token"
                      autoFocus
                      required
                      disabled={isConnectingBridge}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                    {bridgeError && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 leading-snug">
                        {bridgeError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={isConnectingBridge || !bridgeUrl.trim() || !bridgeToken.trim()}
                      className="w-full py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors cursor-pointer"
                    >
                      {isConnectingBridge ? 'Connecting...' : 'Connect Workspace'}
                    </button>
                  </form>
                ) : (
                  <>
                <div className="p-1.5 space-y-0.5">
                  {onOpenSingleFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        onOpenSingleFile();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <FilePlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Add Single File</span>
                    </button>
                  )}

                  {onOpenFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        onOpenFolder();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{folderName ? 'Change Local Folder' : 'Open Local Folder'}</span>
                    </button>
                  )}

                  {onConnectBridge && (
                    <button
                      type="button"
                      onClick={() => {
                        setBridgeError(null);
                        setIsBridgeMode(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Connect VS Code Bridge</span>
                    </button>
                  )}

                  {onImportGitHubUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setGithubError(null);
                        setIsGithubMode(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <GitBranch className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Add Code by GitHub URL</span>
                    </button>
                  )}
                </div>

                {folderName && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800">
                    <div className="px-2.5 py-2 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 bg-zinc-50/80 dark:bg-zinc-900/60">
                      <div className="flex items-center gap-1.5 min-w-0 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate" title={folderName}>
                          {folderName}
                        </span>
                        <span className="text-[11px] font-mono opacity-75 shrink-0">
                          ({folderFiles.length})
                        </span>
                      </div>
                      {onClearFolder && (
                        <button
                          type="button"
                          onClick={() => {
                            setPickerOpen(false);
                            onClearFolder();
                          }}
                          className="p-1 rounded text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:text-zinc-400 dark:hover:text-red-400 dark:hover:bg-red-500/15 transition-colors cursor-pointer shrink-0"
                          title="Disconnect local folder"
                          aria-label="Disconnect local folder"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {folderFiles.length > 0 && (
                      <div className="p-2 border-b border-zinc-200 dark:border-zinc-800">
                        <input
                          type="text"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder={`Filter files in ${folderName}...`}
                          autoFocus
                          className="w-full px-2.5 py-1.5 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    )}
                    <div className="max-h-52 overflow-y-auto p-1">
                      {folderFiles.length === 0 ? (
                        <div className="px-3 py-4 text-xs text-zinc-500 text-center">
                          No readable files in this folder
                        </div>
                      ) : filteredFiles.length === 0 ? (
                        <div className="px-3 py-4 text-xs text-zinc-500 text-center">
                          No matching files
                        </div>
                      ) : (
                        filteredFiles.map((filePath) => {
                          const isSelected = attachedFiles.includes(filePath);
                          return (
                            <button
                              key={filePath}
                              type="button"
                              onClick={() => {
                                onToggleAttachFile?.(filePath);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                              }`}
                            >
                              <span className="truncate">{filePath}</span>
                              {isSelected && <span className="text-[10px] shrink-0">Added</span>}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
                  </>
                )}
              </div>
            )}
              </div>

              {onOpenSingleFile && (
                <button
                  type="button"
                  onClick={onOpenSingleFile}
                  disabled={isStreaming || disabled}
                  className="p-1.5 rounded-md border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1e1e1e] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                  title="Attach file"
                  aria-label="Attach file"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
              )}

              <div ref={modelDropdownRef} className="relative shrink-0">
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => setIsModelDropdownOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isModelDropdownOpen}
              aria-label="Select model"
              title={activeOption ? activeOption.label : 'Select / Add Model'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700/80 text-xs font-mono transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isModelDropdownOpen
                  ? 'bg-zinc-200/80 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : activeOption
                    ? 'bg-white/70 text-zinc-700 hover:bg-zinc-200/70 hover:text-zinc-900 dark:bg-[#1e1e1e] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                    : 'text-amber-700 hover:bg-amber-100/80 dark:text-amber-300 dark:hover:bg-amber-500/15'
              }`}
            >
              <span className="max-w-[90px] sm:max-w-[140px] truncate">
                {activeOption ? activeOption.label : 'Select Model'}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 shrink-0 ${
                  isModelDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isModelDropdownOpen && (
              <div
                role="listbox"
                className="absolute left-0 bottom-full mb-3 w-[calc(100vw-2rem)] max-w-xs sm:w-64 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl p-1.5 z-50"
              >
                {options.length === 0 ? (
                  <div className="px-2.5 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                    No API key connected yet. Add a key to unlock models.
                  </div>
                ) : (
                  <>
                    {(options.length > 4 || hasFreeModels) && (
                      <div className="p-1 pb-1.5 flex items-center gap-1.5">
                        {options.length > 4 && (
                          <input
                            type="text"
                            value={modelSearch}
                            onChange={(e) => setModelSearch(e.target.value)}
                            placeholder="Filter models..."
                            className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500"
                          />
                        )}
                        {hasFreeModels && (
                          <button
                            type="button"
                            onClick={() => setFreeOnly((prev) => !prev)}
                            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors shrink-0 cursor-pointer ${
                              freeOnly
                                ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-zinc-950 dark:border-emerald-500'
                                : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800 dark:hover:bg-zinc-800'
                            }`}
                          >
                            Free
                          </button>
                        )}
                      </div>
                    )}
                    <div className="space-y-0.5 max-h-64 overflow-y-auto">
                      {filteredOptions.map((m) => {
                        const isSelected = m.id === model;
                        const isPinned = pinnedModels.includes(m.id);
                        return (
                          <div
                            key={m.id}
                            className={`group w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-left text-sm transition-colors ${
                              isSelected
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 font-medium'
                                : 'text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900'
                            }`}
                          >
                            <button
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                onModelChange(m.id);
                                setIsModelDropdownOpen(false);
                              }}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate">{m.label}</span>
                                {m.isFree && (
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 shrink-0">
                                    Free
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 capitalize">
                                {m.provider}
                              </div>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  togglePinModel(m.id);
                                }}
                                className={`p-1 rounded transition-colors cursor-pointer ${
                                  isPinned
                                    ? 'text-amber-500 hover:text-amber-600'
                                    : 'opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-amber-500'
                                }`}
                                title={isPinned ? 'Unpin model' : 'Pin model'}
                                aria-label={isPinned ? 'Unpin model' : 'Pin model'}
                              >
                                <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                              </button>
                              {isSelected && (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <div
                  className={
                    options.length > 0
                      ? 'mt-1.5 pt-1.5 border-t border-zinc-200 dark:border-zinc-800'
                      : 'mt-1'
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsModelDropdownOpen(false);
                      onOpenConnectModal();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <div>{options.length > 0 ? 'Add Model / Manage Keys' : 'Add Model'}</div>
                      <div className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                        Connect Gemini or OpenRouter key
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            )}
              </div>

              {folderName && (
                <span className="hidden sm:inline-flex items-center px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700/80 bg-white/70 dark:bg-[#1e1e1e] text-[11px] font-mono text-zinc-600 dark:text-zinc-400 truncate max-w-[180px]">
                  {folderName} (workspace)
                </span>
              )}
            </div>

          {isStreaming ? (
            <button
              onClick={onStop}
              className="p-1.5 rounded-md bg-zinc-200 hover:bg-zinc-300 text-zinc-900 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-100 transition-colors shrink-0 cursor-pointer"
              title="Stop generating"
              aria-label="Stop generating"
            >
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onSend}
              disabled={disabled || (!value.trim() && attachedFiles.length === 0)}
              className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs disabled:opacity-35 disabled:cursor-not-allowed dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors shrink-0 cursor-pointer"
              title="Send message"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
          </div>
        </div>
      </div>
    </footer>
  );
}
