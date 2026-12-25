import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileCode2,
  FilePlus,
  FolderOpen,
  GitBranch,
  Plus,
  Send,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import type { StoredKeysState } from '../api/authStorage';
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
  const pickerRef = useRef<HTMLDivElement | null>(null);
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

  const filteredOptions = modelSearch.trim()
    ? options.filter(
        (m) =>
          m.label.toLowerCase().includes(modelSearch.trim().toLowerCase()) ||
          m.id.toLowerCase().includes(modelSearch.trim().toLowerCase())
      )
    : options;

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

        <div className="flex items-end gap-1.5 sm:gap-2 rounded-[26px] border border-zinc-200/90 bg-zinc-100/90 px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-sm focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/15 dark:border-zinc-800 dark:bg-zinc-900/95 dark:focus-within:border-emerald-400/50 dark:focus-within:ring-emerald-400/15 transition-all">
          <div className="relative shrink-0" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              disabled={isStreaming || disabled || isScanningFolder}
              className={`relative p-2 rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                pickerOpen || folderName
                  ? 'text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/20'
                  : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800'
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
              <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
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

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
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
                  ? `Ask about ${folderName}...`
                  : 'Ask Pithra'
            }
            className="flex-1 self-center resize-none bg-transparent text-zinc-900 placeholder:text-zinc-500 text-base sm:text-sm py-1.5 px-1 border-0 focus:outline-none focus:ring-0 dark:text-zinc-100 dark:placeholder:text-zinc-400 max-h-40 disabled:opacity-50 disabled:cursor-not-allowed"
          />

          <div ref={modelDropdownRef} className="relative shrink-0">
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => setIsModelDropdownOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isModelDropdownOpen}
              aria-label="Select model"
              title={activeOption ? activeOption.label : 'Select / Add Model'}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isModelDropdownOpen
                  ? 'bg-zinc-200/80 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : activeOption
                    ? 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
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
                className="absolute right-0 bottom-full mb-3 w-[calc(100vw-2rem)] max-w-xs sm:w-64 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl p-1.5 z-50"
              >
                {options.length === 0 ? (
                  <div className="px-2.5 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                    No API key connected yet. Add a key to unlock models.
                  </div>
                ) : (
                  <>
                    {options.length > 6 && (
                      <div className="p-1 pb-1.5">
                        <input
                          type="text"
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Filter models..."
                          className="w-full px-2.5 py-1 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    )}
                    <div className="space-y-0.5 max-h-64 overflow-y-auto">
                      {filteredOptions.map((m) => {
                        const isSelected = m.id === model;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onModelChange(m.id);
                              setIsModelDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-sm transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 font-medium'
                                : 'text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">{m.label}</div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 capitalize">
                                {m.provider}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                          </button>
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

          {isStreaming ? (
            <button
              onClick={onStop}
              className="p-2 rounded-full bg-zinc-200 hover:bg-zinc-300 text-zinc-900 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-100 transition-colors shrink-0 cursor-pointer"
              title="Stop generating"
              aria-label="Stop generating"
            >
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onSend}
              disabled={disabled || (!value.trim() && attachedFiles.length === 0)}
              className="p-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-35 disabled:cursor-not-allowed dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors shrink-0 cursor-pointer"
              title="Send message"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}
