import { useState, useEffect, useCallback, useRef } from 'react';

interface ProjectFileEntry {
  id: string;
  project_id: string;
  file_path: string;
  content: string;
  size: number;
  metadata: unknown;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  page_id: string;
  mime_type: string;
  is_binary: boolean;
}

export type BuildStatus = 'idle' | 'loading' | 'processing' | 'ready' | 'error';

interface UseSimplePreviewReturn {
  buildStatus: BuildStatus;
  previewHtml: string | null;
  error: string | null;
  isReady: boolean;
  rebuild: () => Promise<void>;
}

export function useSimplePreview(): UseSimplePreviewReturn {
  const [buildStatus, setBuildStatus] = useState<BuildStatus>('idle');
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const hasInitializedRef = useRef(false);
  const filesRef = useRef<ProjectFileEntry[]>([]);

  const loadProjectCode = async (): Promise<ProjectFileEntry[]> => {
    const response = await fetch('/project-code.json');
    if (!response.ok) {
      throw new Error('Failed to load project-code.json');
    }
    return response.json();
  };

  const createPreviewHtml = useCallback((files: ProjectFileEntry[]) => {
    setBuildStatus('processing');
    setError(null);

    try {
      // Find the main entry file
      const entryFile = files.find(f =>
        f.file_path === 'src/main.tsx' ||
        f.file_path === 'src/main.jsx' ||
        f.file_path === 'src/index.tsx' ||
        f.file_path === 'src/index.jsx'
      );

      if (!entryFile) {
        throw new Error('No entry point found (src/main.tsx or src/index.tsx)');
      }

      // Find index.html
      const indexHtmlFile = files.find(f => f.file_path === 'index.html');

      // Find CSS files
      const cssFiles = files.filter(f => f.file_path.endsWith('.css') && !f.is_binary);
      const cssContent = cssFiles.map(f => f.content).join('\n');

      // Create a map of all source files for module resolution
      const fileMap: Record<string, string> = {};
      files.forEach(f => {
        if (!f.is_binary) {
          fileMap[f.file_path] = f.content;
          fileMap['/' + f.file_path] = f.content;
        }
      });

      // Create the preview HTML
      const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Preview</title>
  <style>${cssContent}</style>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
</head>
<body>
  <div id="root"></div>

  <script type="text/babel" data-type="module">
    const { useState, useEffect, useCallback, useRef, useMemo, useContext, createContext } = React;

    // Helper to resolve file paths
    const fileMap = ${JSON.stringify(fileMap)};

    function resolveImport(importPath, currentFile) {
      // Handle relative imports
      if (importPath.startsWith('.')) {
        const currentDir = currentFile.substring(0, currentFile.lastIndexOf('/'));
        let resolved = currentDir + '/' + importPath;

        // Normalize path
        const parts = resolved.split('/');
        const stack = [];
        for (const part of parts) {
          if (part === '..') {
            stack.pop();
          } else if (part !== '.' && part !== '') {
            stack.push(part);
          }
        }
        resolved = stack.join('/');

        // Try different extensions
        const extensions = ['', '.tsx', '.ts', '.jsx', '.js'];
        for (const ext of extensions) {
          const pathWithExt = resolved + ext;
          if (fileMap[pathWithExt]) {
            return fileMap[pathWithExt];
          }
        }

        // Try index files
        for (const ext of ['/index.tsx', '/index.ts', '/index.jsx', '/index.js']) {
          const indexPath = resolved + ext;
          if (fileMap[indexPath]) {
            return fileMap[indexPath];
          }
        }

        throw new Error('Module not found: ' + importPath + ' from ' + currentFile);
      }

      return null;
    }

    // Simple module loader
    const modules = {};

    function requireModule(path) {
      if (modules[path]) {
        return modules[path].exports;
      }

      const code = fileMap[path];
      if (!code) {
        throw new Error('Module not found: ' + path);
      }

      const module = { exports: {} };
      modules[path] = module;

      // Very basic module execution (this is simplified)
      // In a real implementation, you'd need proper module parsing

      return module.exports;
    }

    // Main entry point code
    const mainCode = \`${entryFile.content.replace(/`/g, '\\`').replace(/\$/g, '\\$')}\`;

    // Execute the main code
    try {
      eval(mainCode);
    } catch (err) {
      console.error('Error executing main code:', err);
      document.body.innerHTML = '<div style="padding: 20px; color: red;">Error: ' + err.message + '</div>';
    }
  </script>
</body>
</html>
      `;

      setPreviewHtml(html);
      setBuildStatus('ready');
      setIsReady(true);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Processing failed';
      setError(message);
      setBuildStatus('error');
      console.error('Processing error:', err);
    }
  }, []);

  const initialize = useCallback(async () => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    try {
      // Load project files
      setBuildStatus('loading');
      const files = await loadProjectCode();
      filesRef.current = files;

      // Create preview
      createPreviewHtml(files);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Initialization failed';
      setError(message);
      setBuildStatus('error');
      hasInitializedRef.current = false;
    }
  }, [createPreviewHtml]);

  const rebuild = useCallback(async () => {
    if (filesRef.current.length > 0) {
      createPreviewHtml(filesRef.current);
    }
  }, [createPreviewHtml]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  return {
    buildStatus,
    previewHtml,
    error,
    isReady,
    rebuild,
  };
}
