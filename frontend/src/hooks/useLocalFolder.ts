import { useCallback, useMemo, useRef, useState } from 'react';
import type { FileEditProposal, WorkspaceContext } from '../types/pithra';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.cache',
  '.turbo',
  '.parcel-cache',
]);

const IGNORED_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.DS_Store',
  'Thumbs.db',
]);

const BINARY_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'bmp',
  'woff',
  'woff2',
  'ttf',
  'eot',
  'otf',
  'pdf',
  'zip',
  'tar',
  'gz',
  '7z',
  'rar',
  'mp3',
  'mp4',
  'wav',
  'mov',
  'avi',
  'exe',
  'dll',
  'so',
  'dylib',
  'bin',
]);

const MAX_FILES = 500;
const MAX_READ_BYTES = 200 * 1024; // 200 KB per file read

interface WritableFileStream {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}

interface DirectoryPickerHandle {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<DirectoryPickerHandle | FilePickerHandle>;
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle?(name: string, options?: { create?: boolean }): Promise<DirectoryPickerHandle>;
  getFileHandle?(name: string, options?: { create?: boolean }): Promise<FilePickerHandle>;
}

interface FilePickerHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable?(): Promise<WritableFileStream>;
}

type DirectoryWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryPickerHandle>;
};

export interface LocalFileEntry {
  path: string;
  readText: () => Promise<string>;
}

function isIgnoredPath(relativePath: string): boolean {
  const parts = relativePath.split('/').filter(Boolean);
  for (let i = 0; i < parts.length - 1; i++) {
    if (IGNORED_DIRS.has(parts[i])) return true;
  }
  const fileName = parts[parts.length - 1] ?? '';
  if (IGNORED_FILES.has(fileName)) return true;

  const dot = fileName.lastIndexOf('.');
  if (dot !== -1) {
    const ext = fileName.slice(dot + 1).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) return true;
  }
  return false;
}

async function readFileSafely(file: File): Promise<string> {
  if (file.size > MAX_READ_BYTES) {
    const slice = file.slice(0, MAX_READ_BYTES);
    const text = await slice.text();
    return `${text}\n\n... [Truncated at 200 KB; total size ${Math.round(file.size / 1024)} KB]`;
  }
  return file.text();
}

async function readTextSafely(text: string, totalBytes?: number): Promise<string> {
  if (text.length > MAX_READ_BYTES) {
    return `${text.slice(0, MAX_READ_BYTES)}\n\n... [Truncated at 200 KB${
      totalBytes ? `; total size ${Math.round(totalBytes / 1024)} KB` : ''
    }]`;
  }
  return text;
}

function parseGitHubUrl(rawUrl: string):
  | { kind: 'file'; owner: string; repo: string; branch: string; path: string }
  | { kind: 'tree'; owner: string; repo: string; branch?: string; subpath?: string }
  | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);

  if (host === 'raw.githubusercontent.com' && parts.length >= 4) {
    const [owner, repo, branch, ...rest] = parts;
    return { kind: 'file', owner, repo, branch, path: rest.join('/') };
  }

  if ((host === 'github.com' || host === 'www.github.com') && parts.length >= 2) {
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');

    if (parts.length === 2) {
      return { kind: 'tree', owner, repo };
    }

    if (parts[2] === 'blob' && parts.length >= 5) {
      const branch = parts[3];
      const path = parts.slice(4).join('/');
      return { kind: 'file', owner, repo, branch, path };
    }

    if (parts[2] === 'tree' && parts.length >= 4) {
      const branch = parts[3];
      const subpath = parts.slice(4).join('/');
      return { kind: 'tree', owner, repo, branch, subpath: subpath || undefined };
    }
  }

  return null;
}

export function useLocalFolder() {
  const [folderName, setFolderName] = useState<string | null>(null);
  const [entries, setEntries] = useState<LocalFileEntry[]>([]);
  const [mode, setMode] = useState<'fsa' | 'fallback' | 'bridge' | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const singleFileInputRef = useRef<HTMLInputElement | null>(null);
  const rootHandleRef = useRef<DirectoryPickerHandle | null>(null);
  const bridgeConfigRef = useRef<{ url: string; token: string } | null>(null);

  const supportsFSA =
    typeof window !== 'undefined' &&
    typeof (window as DirectoryWindow).showDirectoryPicker === 'function';

  const openFolder = useCallback(async () => {
    setError(null);

    if (!supportsFSA) {
      fallbackInputRef.current?.click();
      return;
    }

    try {
      const picker = (window as DirectoryWindow).showDirectoryPicker!;
      const rootHandle = await picker({ mode: 'readwrite' });
      bridgeConfigRef.current = null;
      rootHandleRef.current = rootHandle;

      setIsScanning(true);
      const collected: LocalFileEntry[] = [];

      const walk = async (dir: DirectoryPickerHandle, prefix: string) => {
        for await (const entry of dir.values()) {
          if (collected.length >= MAX_FILES) break;
          const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;

          if (entry.kind === 'directory') {
            if (IGNORED_DIRS.has(entry.name)) continue;
            await walk(entry, relPath);
          } else {
            if (isIgnoredPath(relPath)) continue;
            collected.push({
              path: relPath,
              readText: async () => {
                const file = await entry.getFile();
                return readFileSafely(file);
              },
            });
          }
        }
      };

      await walk(rootHandle, '');
      collected.sort((a, b) => a.path.localeCompare(b.path));

      setFolderName(rootHandle.name);
      setEntries(collected);
      setMode('fsa');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to open local folder.');
    } finally {
      setIsScanning(false);
    }
  }, [supportsFSA]);

  const handleFallbackFiles = useCallback((fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    setError(null);
    setIsScanning(true);

    try {
      const collected: LocalFileEntry[] = [];
      let detectedFolderName = 'Local Folder';

      for (let i = 0; i < fileList.length; i++) {
        if (collected.length >= MAX_FILES) break;
        const file = fileList[i];
        const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        const slashIdx = rawRel.indexOf('/');
        if (slashIdx !== -1 && i === 0) {
          detectedFolderName = rawRel.slice(0, slashIdx);
        }
        const relPath = slashIdx !== -1 ? rawRel.slice(slashIdx + 1) : rawRel;
        if (!relPath || isIgnoredPath(relPath)) continue;

        collected.push({
          path: relPath,
          readText: () => readFileSafely(file),
        });
      }

      collected.sort((a, b) => a.path.localeCompare(b.path));
      setFolderName(detectedFolderName);
      setEntries(collected);
      setMode('fallback');
    } finally {
      setIsScanning(false);
    }
  }, []);

  const openSingleFile = useCallback(() => {
    setError(null);
    if (singleFileInputRef.current) {
      singleFileInputRef.current.value = '';
      singleFileInputRef.current.click();
    }
  }, []);

  const handleSingleFiles = useCallback((fileList: FileList | null): string[] => {
    if (!fileList || fileList.length === 0) return [];

    setError(null);
    const addedPaths: string[] = [];
    const newEntries: LocalFileEntry[] = [];

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!file.name || isIgnoredPath(file.name)) continue;
      addedPaths.push(file.name);
      newEntries.push({
        path: file.name,
        readText: () => readFileSafely(file),
      });
    }

    if (newEntries.length > 0) {
      setEntries((prev) => {
        const byPath = new Map(prev.map((e) => [e.path, e]));
        for (const entry of newEntries) {
          byPath.set(entry.path, entry);
        }
        return Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
      });
    }

    return addedPaths;
  }, []);

  const importFromGitHubUrl = useCallback(
    async (rawUrl: string): Promise<{ kind: 'file' | 'folder'; addedPaths: string[] }> => {
      const target = parseGitHubUrl(rawUrl);
      if (!target) {
        throw new Error(
          'Enter a valid GitHub URL (e.g. https://github.com/owner/repo or .../blob/main/file.ts).'
        );
      }

      setError(null);
      setIsScanning(true);

      try {
        if (target.kind === 'file') {
          const rawEndpoint = `https://raw.githubusercontent.com/${encodeURIComponent(
            target.owner
          )}/${encodeURIComponent(target.repo)}/${encodeURIComponent(
            target.branch
          )}/${target.path}`;
          const res = await fetch(rawEndpoint);
          if (!res.ok) {
            throw new Error(`Failed to fetch file from GitHub (${res.status}).`);
          }
          const text = await res.text();
          const filePath = `${target.repo}/${target.path}`;
          const entry: LocalFileEntry = {
            path: filePath,
            readText: () => readTextSafely(text),
          };
          setEntries((prev) => {
            const byPath = new Map(prev.map((e) => [e.path, e]));
            byPath.set(entry.path, entry);
            return Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
          });
          return { kind: 'file', addedPaths: [filePath] };
        }

        let branch = target.branch;
        if (!branch) {
          const repoRes = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(
              target.repo
            )}`
          );
          if (!repoRes.ok) {
            throw new Error(`Unable to load GitHub repository (${repoRes.status}).`);
          }
          const repoData = (await repoRes.json()) as { default_branch?: string };
          branch = repoData.default_branch || 'main';
        }

        const treeRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(
            target.repo
          )}/git/trees/${encodeURIComponent(branch)}?recursive=1`
        );
        if (!treeRes.ok) {
          throw new Error(`Unable to load repository file tree (${treeRes.status}).`);
        }

        const treeData = (await treeRes.json()) as {
          tree?: Array<{ path: string; type: string; size?: number }>;
        };

        const prefix = target.subpath ? `${target.subpath.replace(/\/+$/, '')}/` : '';
        const collected: LocalFileEntry[] = [];

        for (const item of treeData.tree ?? []) {
          if (collected.length >= MAX_FILES) break;
          if (item.type !== 'blob') continue;
          if (prefix && !item.path.startsWith(prefix)) continue;

          const relPath = prefix ? item.path.slice(prefix.length) : item.path;
          if (!relPath || isIgnoredPath(relPath)) continue;

          const fullPath = item.path;
          const fileSize = item.size;
          const rawEndpoint = `https://raw.githubusercontent.com/${encodeURIComponent(
            target.owner
          )}/${encodeURIComponent(target.repo)}/${encodeURIComponent(branch)}/${fullPath}`;

          collected.push({
            path: relPath,
            readText: async () => {
              const res = await fetch(rawEndpoint);
              if (!res.ok) {
                throw new Error(`Failed to fetch ${relPath} (${res.status}).`);
              }
              const text = await res.text();
              return readTextSafely(text, fileSize);
            },
          });
        }

        collected.sort((a, b) => a.path.localeCompare(b.path));
        const label = target.subpath
          ? `${target.owner}/${target.repo}/${target.subpath}`
          : `${target.owner}/${target.repo}`;
        setFolderName(label);
        setEntries(collected);
        setMode('fsa');

        return { kind: 'folder', addedPaths: collected.map((c) => c.path) };
      } finally {
        setIsScanning(false);
      }
    },
    []
  );

  const clearFolder = useCallback(() => {
    rootHandleRef.current = null;
    bridgeConfigRef.current = null;
    setFolderName(null);
    setEntries([]);
    setMode(null);
    setError(null);
    if (fallbackInputRef.current) {
      fallbackInputRef.current.value = '';
    }
  }, []);

  const connectBridge = useCallback(
    async (
      rawUrl: string,
      rawToken: string
    ): Promise<{ ok: boolean; folderName?: string; fileCount?: number; error?: string }> => {
      const url = rawUrl.trim().replace(/\/$/, '');
      const token = rawToken.trim();
      if (!url || !token) {
        return { ok: false, error: 'Bridge URL and Token are required.' };
      }

      setError(null);
      setIsScanning(true);
      try {
        const res = await fetch(`${url}/tree`, {
          headers: { 'x-pithra-bridge-token': token },
        });
        const data = (await res.json().catch(() => ({}))) as {
          folderName?: string;
          files?: string[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.files)) {
          throw new Error(data.error || `Bridge connection failed (${res.status}).`);
        }

        const bridgeCfg = { url, token };
        const collected: LocalFileEntry[] = data.files.map((filePath) => ({
          path: filePath,
          readText: async () => {
            const fileRes = await fetch(
              `${bridgeCfg.url}/file?path=${encodeURIComponent(filePath)}`,
              { headers: { 'x-pithra-bridge-token': bridgeCfg.token } }
            );
            const fileData = (await fileRes.json().catch(() => ({}))) as {
              content?: string;
              error?: string;
            };
            if (!fileRes.ok || typeof fileData.content !== 'string') {
              throw new Error(fileData.error || `Failed to read ${filePath}`);
            }
            return fileData.content;
          },
        }));

        rootHandleRef.current = null;
        bridgeConfigRef.current = bridgeCfg;
        const resolvedName = data.folderName || 'VS Code Workspace';
        setFolderName(resolvedName);
        setEntries(collected);
        setMode('bridge');

        return { ok: true, folderName: resolvedName, fileCount: collected.length };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to reach local Pithra Bridge. Is it running?';
        setError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsScanning(false);
      }
    },
    []
  );

  const entryMap = useMemo(() => {
    const map = new Map<string, LocalFileEntry>();
    for (const e of entries) {
      map.set(e.path, e);
    }
    return map;
  }, [entries]);

  const readFile = useCallback(
    async (path: string): Promise<string | null> => {
      const normalized = path.replace(/^\.?\//, '');
      const entry = entryMap.get(normalized);
      if (!entry) return null;
      return entry.readText();
    },
    [entryMap]
  );

  const resolveFileHandle = useCallback(
    async (relativePath: string, create: boolean): Promise<FilePickerHandle> => {
      const root = rootHandleRef.current;
      if (!root) {
        throw new Error(
          'Direct file writing requires opening a local folder in Chrome or Edge.'
        );
      }

      if (root.queryPermission && root.requestPermission) {
        const perm = await root.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          const requested = await root.requestPermission({ mode: 'readwrite' });
          if (requested !== 'granted') {
            throw new Error('Write permission was not granted for this folder.');
          }
        }
      }

      const cleanPath = relativePath.replace(/\\/g, '/').replace(/^\.?\//, '').trim();
      const parts = cleanPath.split('/').filter(Boolean);
      if (parts.length === 0 || parts.some((p) => p === '..' || p === '.')) {
        throw new Error(`Invalid file path: "${relativePath}"`);
      }

      let dir = root;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!dir.getDirectoryHandle) {
          throw new Error('Browser does not support directory write access.');
        }
        dir = await dir.getDirectoryHandle(parts[i], { create });
      }

      const fileName = parts[parts.length - 1];
      if (!dir.getFileHandle) {
        throw new Error('Browser does not support file write access.');
      }
      return dir.getFileHandle(fileName, { create });
    },
    []
  );

  const writeFile = useCallback(
    async (
      relativePath: string,
      content: string
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const cleanPath = relativePath.replace(/\\/g, '/').replace(/^\.?\//, '').trim();
        const bridge = bridgeConfigRef.current;

        if (bridge) {
          const res = await fetch(`${bridge.url}/file`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'x-pithra-bridge-token': bridge.token,
            },
            body: JSON.stringify({ path: cleanPath, content }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) {
            return { ok: false, error: data.error || `Bridge write failed (${res.status}).` };
          }

          setEntries((prev) => {
            const exists = prev.some((e) => e.path === cleanPath);
            const nextEntry: LocalFileEntry = {
              path: cleanPath,
              readText: async () => {
                const fileRes = await fetch(
                  `${bridge.url}/file?path=${encodeURIComponent(cleanPath)}`,
                  { headers: { 'x-pithra-bridge-token': bridge.token } }
                );
                const fileData = (await fileRes.json().catch(() => ({}))) as {
                  content?: string;
                  error?: string;
                };
                if (!fileRes.ok || typeof fileData.content !== 'string') {
                  throw new Error(fileData.error || `Failed to read ${cleanPath}`);
                }
                return fileData.content;
              },
            };
            if (exists) {
              return prev.map((e) => (e.path === cleanPath ? nextEntry : e));
            }
            return [...prev, nextEntry].sort((a, b) => a.path.localeCompare(b.path));
          });

          return { ok: true };
        }

        const fileHandle = await resolveFileHandle(cleanPath, true);
        if (!fileHandle.createWritable) {
          return { ok: false, error: 'Browser does not support createWritable().' };
        }
        const writable = await fileHandle.createWritable();
        await writable.write(content);
        await writable.close();

        // Keep local file tree & reader up to date (including newly created files)
        setEntries((prev) => {
          const exists = prev.some((e) => e.path === cleanPath);
          const nextEntry: LocalFileEntry = {
            path: cleanPath,
            readText: async () => {
              const file = await fileHandle.getFile();
              return readFileSafely(file);
            },
          };
          if (exists) {
            return prev.map((e) => (e.path === cleanPath ? nextEntry : e));
          }
          return [...prev, nextEntry].sort((a, b) => a.path.localeCompare(b.path));
        });

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to write file.',
        };
      }
    },
    [resolveFileHandle]
  );

  const applyFileEdit = useCallback(
    async (edit: FileEditProposal): Promise<{ ok: boolean; error?: string }> => {
      if (edit.action === 'write') {
        return writeFile(edit.path, edit.content);
      }

      const target = edit.target ?? '';
      if (!target) {
        return { ok: false, error: 'Patch is missing target text to replace.' };
      }

      try {
        const cleanPath = edit.path.replace(/\\/g, '/').replace(/^\.?\//, '').trim();
        const bridge = bridgeConfigRef.current;

        if (bridge) {
          const res = await fetch(`${bridge.url}/patch`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-pithra-bridge-token': bridge.token,
            },
            body: JSON.stringify({
              path: cleanPath,
              target,
              content: edit.content,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) {
            return { ok: false, error: data.error || `Bridge patch failed (${res.status}).` };
          }
          return { ok: true };
        }

        const fileHandle = await resolveFileHandle(cleanPath, false);
        const file = await fileHandle.getFile();
        const currentText = await file.text();
        const usesCrlf = currentText.includes('\r\n');
        const normalizedFile = currentText.replace(/\r\n/g, '\n');
        const normalizedTarget = target.replace(/\r\n/g, '\n');
        const normalizedContent = edit.content.replace(/\r\n/g, '\n');

        let idx = normalizedFile.indexOf(normalizedTarget);
        let matchLen = normalizedTarget.length;
        if (idx === -1) {
          const trimmedTarget = normalizedTarget.trim();
          if (trimmedTarget) {
            idx = normalizedFile.indexOf(trimmedTarget);
            matchLen = trimmedTarget.length;
          }
        }
        if (idx === -1) {
          return {
            ok: false,
            error: 'Target snippet not found in file. The file may have changed.',
          };
        }

        let updatedText =
          normalizedFile.slice(0, idx) + normalizedContent + normalizedFile.slice(idx + matchLen);
        if (usesCrlf) {
          updatedText = updatedText.replace(/\n/g, '\r\n');
        }
        return writeFile(cleanPath, updatedText);
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to apply patch.',
        };
      }
    },
    [resolveFileHandle, writeFile]
  );

  const filePaths = useMemo(() => entries.map((e) => e.path), [entries]);

  const workspaceContext: WorkspaceContext | undefined = useMemo(() => {
    if (!folderName || filePaths.length === 0) return undefined;
    return {
      folderName,
      fileTree: filePaths,
    };
  }, [folderName, filePaths]);

  return {
    folderName,
    filePaths,
    mode,
    supportsFSA,
    isScanning,
    error,
    fallbackInputRef,
    singleFileInputRef,
    workspaceContext,
    openFolder,
    handleFallbackFiles,
    openSingleFile,
    handleSingleFiles,
    importFromGitHubUrl,
    readFile,
    writeFile,
    applyFileEdit,
    connectBridge,
    clearFolder,
  };
}
