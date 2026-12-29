import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Bug,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
  KeyRound,
  LogOut,
  MessageCircle,
  MessageSquare,
  Moon,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { DISCORD_INVITE_URL, GITHUB_ISSUES_URL } from '../config/links';
import type { AuthUserProfile } from '../api/authApi';
import type { Theme } from '../hooks/useTheme';
import type { SessionSummary } from '../types/pithra';

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

function buildFileTree(paths: string[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const fullPath of paths) {
    const parts = fullPath.split('/').filter(Boolean);
    let currentLevel = root;
    let accumPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumPath = accumPath ? `${accumPath}/${part}` : part;
      const isDir = i < parts.length - 1;

      let existing = currentLevel.find((n) => n.name === part && n.isDir === isDir);
      if (!existing) {
        existing = { name: part, path: accumPath, isDir, children: [] };
        currentLevel.push(existing);
      }
      currentLevel = existing.children;
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.isDir) sortNodes(node.children);
    }
  };

  sortNodes(root);
  return root;
}

function FileTreeItem({
  node,
  depth,
  expandedFolders,
  forceExpand,
  attachedFiles,
  onToggleFolder,
  onToggleAttachFile,
}: {
  node: TreeNode;
  depth: number;
  expandedFolders: Record<string, boolean>;
  forceExpand: boolean;
  attachedFiles: string[];
  onToggleFolder: (path: string) => void;
  onToggleAttachFile?: (path: string) => void;
}) {
  if (node.isDir) {
    const isExpanded = forceExpand || Boolean(expandedFolders[node.path]);
    return (
      <div>
        <button
          type="button"
          onClick={() => onToggleFolder(node.path)}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
          className="w-full flex items-center gap-1.5 pr-2 py-1 rounded text-left text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
        >
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
          )}
          <Folder className="w-3.5 h-3.5 shrink-0 text-emerald-600/80 dark:text-emerald-400/80" />
          <span className="truncate font-mono">{node.name}</span>
        </button>
        {isExpanded && (
          <div>
            {node.children.map((child) => (
              <FileTreeItem
                key={`${child.isDir ? 'd' : 'f'}:${child.path}`}
                node={child}
                depth={depth + 1}
                expandedFolders={expandedFolders}
                forceExpand={forceExpand}
                attachedFiles={attachedFiles}
                onToggleFolder={onToggleFolder}
                onToggleAttachFile={onToggleAttachFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const isAttached = attachedFiles.includes(node.path);
  return (
    <button
      type="button"
      onClick={() => onToggleAttachFile?.(node.path)}
      style={{ paddingLeft: `${depth * 12 + 22}px` }}
      className={`w-full flex items-center gap-1.5 pr-2 py-1 rounded text-left text-xs font-mono transition-colors cursor-pointer ${
        isAttached
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
      }`}
      title={isAttached ? 'Attached to prompt (click to remove)' : node.path}
    >
      <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
      <span className="truncate">{node.name}</span>
    </button>
  );
}

interface SidebarProps {
  sessions: SessionSummary[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession?: (id: string) => void;
  onRenameSession?: (id: string, title: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  user: AuthUserProfile;
  onLogout: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  hasConnectedKey: boolean;
  onOpenConnectModal: () => void;
  onOpenMcpModal: () => void;
  onOpenMemoryModal?: () => void;
  onOpenAdmin?: () => void;
  folderName?: string | null;
  folderFiles?: string[];
  attachedFiles?: string[];
  onToggleAttachFile?: (path: string) => void;
  onOpenFolder?: () => void;
}

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onRenameSession,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
  user,
  onLogout,
  theme,
  onToggleTheme,
  hasConnectedKey,
  onOpenConnectModal,
  onOpenMcpModal,
  onOpenMemoryModal,
  onOpenAdmin,
  folderName,
  folderFiles = [],
  attachedFiles = [],
  onToggleAttachFile,
  onOpenFolder,
}: SidebarProps) {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeView, setActiveView] = useState<'threads' | 'workspace'>('threads');
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(true);
  const [threadSearch, setThreadSearch] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const filteredSessions = threadSearch.trim()
    ? sessions.filter((s) =>
        (s.title || 'Untitled thread').toLowerCase().includes(threadSearch.trim().toLowerCase())
      )
    : sessions;

  const trimmedFileSearch = fileSearch.trim().toLowerCase();
  const fileTree = useMemo(() => {
    const paths = trimmedFileSearch
      ? folderFiles.filter((p) => p.toLowerCase().includes(trimmedFileSearch))
      : folderFiles;
    return buildFileTree(paths);
  }, [folderFiles, trimmedFileSearch]);

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const commitRename = () => {
    if (!editingId) return;
    const trimmed = editingTitle.trim();
    if (trimmed && onRenameSession) {
      onRenameSession(editingId, trimmed);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const userInitial = (user.name || user.email || '?').trim().charAt(0).toUpperCase();
  const showCollapsed = isCollapsed && !isMobileOpen;

  useEffect(() => {
    if (!isSettingsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setIsSettingsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSettingsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isSettingsOpen]);

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] md:static md:z-auto ${
          showCollapsed ? 'md:w-12' : 'md:w-72'
        } ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-zinc-50 dark:bg-[#18181b] flex transition-all duration-200`}
      >
        {/* VS Code Activity Bar */}
        <div className="w-12 shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-zinc-100 dark:bg-[#141417] flex flex-col items-center justify-between py-2.5">
          <div className="flex flex-col items-center gap-1.5">

            <button
              type="button"
              onClick={() => {
                if (activeView === 'threads' && !isCollapsed) {
                  onToggleCollapse();
                } else {
                  setActiveView('threads');
                  if (isCollapsed) onToggleCollapse();
                }
              }}
              className={`relative p-2 rounded-md transition-colors cursor-pointer ${
                activeView === 'threads' && !showCollapsed
                  ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70'
              }`}
              title="Threads"
              aria-label="Threads"
            >
              {activeView === 'threads' && !showCollapsed && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-emerald-500" />
              )}
              <MessageSquare className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeView === 'workspace' && !isCollapsed) {
                  onToggleCollapse();
                } else {
                  setActiveView('workspace');
                  if (isCollapsed) onToggleCollapse();
                }
              }}
              className={`relative p-2 rounded-md transition-colors cursor-pointer ${
                activeView === 'workspace' && !showCollapsed
                  ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70'
              }`}
              title="Workspace Files"
              aria-label="Workspace Files"
            >
              {activeView === 'workspace' && !showCollapsed && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-emerald-500" />
              )}
              <FolderOpen className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenMcpModal();
              }}
              className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
              title="MCP Tools"
              aria-label="MCP Tools"
            >
              <Wrench className="w-4 h-4" />
            </button>

            {onOpenMemoryModal && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onOpenMemoryModal();
                }}
                className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
                title="Thread Memory"
                aria-label="Thread Memory"
              >
                <Brain className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            {DISCORD_INVITE_URL && (
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noreferrer"
                className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition-colors"
                title="Join Discord"
                aria-label="Join Discord"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            )}
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noreferrer"
              className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition-colors"
              title="Feedback &amp; GitHub Issues"
              aria-label="Feedback &amp; GitHub Issues"
            >
              <Bug className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
              title={`Theme: ${theme}`}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setIsSettingsOpen((prev) => !prev)}
              className={`p-2 rounded-md transition-colors cursor-pointer ${
                isSettingsOpen
                  ? 'bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Explorer / Threads Panel */}
        {!showCollapsed && (
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="h-11 shrink-0 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between px-3">
              <span className="text-[11px] font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
                {activeView === 'threads' ? 'Threads' : 'Workspace'}
              </span>
              <div className="flex items-center gap-1">
                {activeView === 'threads' ? (
                  <button
                    onClick={() => {
                      onNewSession();
                      onCloseMobile?.();
                    }}
                    className="p-1 rounded text-zinc-500 hover:text-emerald-700 hover:bg-emerald-500/10 dark:text-zinc-400 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                    title="New thread"
                    aria-label="New thread"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  onOpenFolder && (
                    <button
                      onClick={onOpenFolder}
                      className="p-1 rounded text-zinc-500 hover:text-emerald-700 hover:bg-emerald-500/10 dark:text-zinc-400 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                      title="Open folder"
                      aria-label="Open folder"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                  )
                )}
                <button
                  onClick={onToggleCollapse}
                  className="hidden md:inline-flex p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Collapse panel"
                  aria-label="Collapse panel"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
                {onCloseMobile && (
                  <button
                    onClick={onCloseMobile}
                    className="md:hidden p-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    title="Close sidebar"
                    aria-label="Close sidebar"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {activeView === 'threads' ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                  {sessions.length > 0 && (
                    <div className="px-0.5 pb-1.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={threadSearch}
                          onChange={(e) => setThreadSearch(e.target.value)}
                          placeholder="Search threads..."
                          className="w-full pl-8 pr-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1e1e1e] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  )}
                  {filteredSessions.length === 0 ? (
                    <p className="px-2.5 py-4 text-xs text-zinc-500">
                      {sessions.length === 0 ? 'No threads yet.' : 'No matching threads.'}
                    </p>
                  ) : (
                    filteredSessions.map((session) => {
                      const isActive = session.id === activeSessionId;
                      const isEditing = editingId === session.id;
                      return (
                        <div
                          key={session.id}
                          onClick={() => {
                            if (isEditing) return;
                            onSelectSession(session.id);
                            onCloseMobile?.();
                          }}
                          className={`group flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs cursor-pointer transition-colors border-l-2 ${
                            isActive
                              ? 'bg-emerald-500/10 text-emerald-950 border-emerald-500 font-medium dark:text-emerald-100 dark:border-emerald-400'
                              : 'border-transparent text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <MessageSquare
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'opacity-60'
                              }`}
                            />
                            {isEditing ? (
                              <input
                                type="text"
                                autoFocus
                                value={editingTitle}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitRename();
                                  } else if (e.key === 'Escape') {
                                    setEditingId(null);
                                    setEditingTitle('');
                                  }
                                }}
                                onBlur={commitRename}
                                className="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-emerald-500 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                              />
                            ) : (
                              <span className="truncate">{session.title || 'Untitled thread'}</span>
                            )}
                          </div>

                          {isActive && !isEditing && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span className="group-hover:hidden">Active</span>
                            </span>
                          )}
                          {!isEditing && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              {onRenameSession && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingId(session.id);
                                    setEditingTitle(session.title || 'Untitled thread');
                                  }}
                                  className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 rounded hover:bg-zinc-300/60 text-zinc-500 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 transition-opacity cursor-pointer"
                                  title="Rename thread"
                                  aria-label="Rename thread"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              {onDeleteSession && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteSession(session.id);
                                  }}
                                  className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 rounded hover:bg-red-100 text-zinc-500 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400 transition-opacity cursor-pointer"
                                  title="Delete thread"
                                  aria-label="Delete thread"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Collapsible VS Code WORKSPACE section */}
                <div className="border-t border-zinc-200 dark:border-zinc-800/80">
                  <button
                    type="button"
                    onClick={() => setIsWorkspaceOpen((prev) => !prev)}
                    className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <span className="flex items-center gap-1">
                      {isWorkspaceOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <span>Workspace</span>
                    </span>
                    {folderName && (
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 normal-case truncate max-w-[110px]">
                        {folderName}
                      </span>
                    )}
                  </button>
                  {isWorkspaceOpen && (
                    <div className="px-3 pb-2.5 text-xs">
                      {folderName ? (
                        <button
                          type="button"
                          onClick={() => setActiveView('workspace')}
                          className="w-full flex items-center justify-between px-2 py-1.5 rounded bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate font-mono text-[11px]">{folderName}</span>
                          </span>
                          <span className="text-[10px] opacity-80 shrink-0">
                            {folderFiles.length} files
                          </span>
                        </button>
                      ) : (
                        onOpenFolder && (
                          <button
                            type="button"
                            onClick={onOpenFolder}
                            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Open Local Folder</span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0 p-2 space-y-2">
                {folderName ? (
                  <>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={fileSearch}
                        onChange={(e) => setFileSearch(e.target.value)}
                        placeholder={`Filter ${folderName}...`}
                        className="w-full pl-8 pr-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1e1e1e] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-0.5">
                      {fileTree.length === 0 ? (
                        <p className="px-2 py-3 text-xs text-zinc-500">No matching files.</p>
                      ) : (
                        fileTree.map((node) => (
                          <FileTreeItem
                            key={`${node.isDir ? 'd' : 'f'}:${node.path}`}
                            node={node}
                            depth={0}
                            expandedFolders={expandedFolders}
                            forceExpand={Boolean(trimmedFileSearch)}
                            attachedFiles={attachedFiles}
                            onToggleFolder={toggleFolder}
                            onToggleAttachFile={onToggleAttachFile}
                          />
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-4 gap-2">
                    <FolderOpen className="w-6 h-6 text-zinc-400" />
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      No workspace connected yet.
                    </p>
                    {onOpenFolder && (
                      <button
                        type="button"
                        onClick={onOpenFolder}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                      >
                        Open Local Folder
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div
              ref={settingsRef}
              className="relative border-t border-zinc-200 dark:border-zinc-800/80 p-2"
            >
              {isSettingsOpen && (
                <div
                  role="menu"
                  className="absolute z-50 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl p-1.5 space-y-0.5 bottom-full left-2 right-2 mb-2"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onCloseMobile?.();
                      onOpenConnectModal();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Add Keys</span>
                    </span>
                    {hasConnectedKey && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        Connected
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onCloseMobile?.();
                      onOpenMcpModal();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Add MCP Tool</span>
                  </button>

                  {onOpenMemoryModal && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsSettingsOpen(false);
                        onCloseMobile?.();
                        onOpenMemoryModal();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                      <Brain className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Thread Memory</span>
                    </button>
                  )}

                  {user.role === 'admin' && onOpenAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsSettingsOpen(false);
                        onCloseMobile?.();
                        onOpenAdmin();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Admin Console</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={onToggleTheme}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      {theme === 'dark' ? (
                        <Sun className="w-3.5 h-3.5 text-amber-500" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-zinc-600" />
                      )}
                      <span>Themes</span>
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400 capitalize">
                      {theme}
                    </span>
                  </button>

                  <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />

                  <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noreferrer"
                    role="menuitem"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onCloseMobile?.();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Bug className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Feedback / GitHub Issues</span>
                    </span>
                    <ExternalLink className="w-3 h-3 opacity-50" />
                  </a>

                  {DISCORD_INVITE_URL && (
                    <a
                      href={DISCORD_INVITE_URL}
                      target="_blank"
                      rel="noreferrer"
                      role="menuitem"
                      onClick={() => {
                        setIsSettingsOpen(false);
                        onCloseMobile?.();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Discord Community</span>
                      </span>
                      <ExternalLink className="w-3 h-3 opacity-50" />
                    </a>
                  )}

                  <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onCloseMobile?.();
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold overflow-hidden shrink-0">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      userInitial
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {user.name}
                    </div>
                    {user.email && (
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                        {user.email}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
