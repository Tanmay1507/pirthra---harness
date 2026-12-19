import { useCallback, useMemo, useRef, useState } from 'react';
import type { WorkspaceContext } from '../types/pithra';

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

interface DirectoryPickerHandle {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<DirectoryPickerHandle | FilePickerHandle>;
}

interface FilePickerHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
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

export function useLocalFolder() {
  const [folderName, setFolderName] = useState<string | null>(null);
  const [entries, setEntries] = useState<LocalFileEntry[]>([]);
  const [mode, setMode] = useState<'fsa' | 'fallback' | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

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
      const rootHandle = await picker({ mode: 'read' });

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

  const clearFolder = useCallback(() => {
    setFolderName(null);
    setEntries([]);
    setMode(null);
    setError(null);
    if (fallbackInputRef.current) {
      fallbackInputRef.current.value = '';
    }
  }, []);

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
    workspaceContext,
    openFolder,
    handleFallbackFiles,
    readFile,
    clearFolder,
  };
}
