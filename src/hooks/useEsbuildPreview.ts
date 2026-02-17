import { useState, useEffect, useCallback, useRef } from 'react';
import * as esbuild from 'esbuild-wasm';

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

export type BuildStatus = 'idle' | 'initializing' | 'loading' | 'building' | 'ready' | 'error';

interface UseEsbuildPreviewReturn {
  buildStatus: BuildStatus;
  previewHtml: string | null;
  error: string | null;
  isReady: boolean;
  rebuild: () => Promise<void>;
}

let esbuildInitialized = false;

export function useEsbuildPreview(): UseEsbuildPreviewReturn {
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

  const buildWithEsbuild = useCallback(async (files: ProjectFileEntry[]) => {
    setBuildStatus('building');
    setError(null);

    try {
      // Find entry point (src/main.tsx or src/index.tsx)
      const entryFile = files.find(f =>
        f.file_path === 'src/main.tsx' ||
        f.file_path === 'src/index.tsx' ||
        f.file_path === 'src/main.jsx' ||
        f.file_path === 'src/index.jsx'
      );

      if (!entryFile) {
        throw new Error('No entry point found (src/main.tsx or src/index.tsx)');
      }

      // Find index.html
      const indexHtml = files.find(f => f.file_path === 'index.html');
      if (!indexHtml) {
        throw new Error('No index.html found');
      }

      // Create a map of file paths to content for resolution
      const fileMap = new Map<string, string>();
      files.forEach(f => {
        if (!f.is_binary) {
          fileMap.set('/' + f.file_path, f.content);
          fileMap.set(f.file_path, f.content);
        }
      });

      // Build with esbuild
      const result = await esbuild.build({
        stdin: {
          contents: entryFile.content,
          loader: entryFile.file_path.endsWith('.tsx') ? 'tsx' : 'jsx',
          resolveDir: '/src',
          sourcefile: entryFile.file_path,
        },
        bundle: true,
        write: false,
        format: 'esm',
        target: 'es2020',
        jsx: 'automatic',
        jsxDev: true,
        plugins: [
          {
            name: 'virtual-fs',
            setup(build) {
              // Resolve imports to virtual file system
              build.onResolve({ filter: /.*/ }, (args) => {
                // Handle external modules (node_modules)
                if (!args.path.startsWith('.') && !args.path.startsWith('/')) {
                  return { path: args.path, external: true };
                }

                // Resolve relative paths
                let resolvedPath = args.path;
                if (args.path.startsWith('.')) {
                  const dir = args.importer.substring(0, args.importer.lastIndexOf('/'));
                  resolvedPath = dir + '/' + args.path;
                }

                // Normalize path
                resolvedPath = resolvedPath.replace(/\/\.\//g, '/').replace(/\/[^/]+\/\.\.\//g, '/');

                // Try different extensions
                const extensions = ['', '.tsx', '.ts', '.jsx', '.js'];
                for (const ext of extensions) {
                  const pathWithExt = resolvedPath + ext;
                  if (fileMap.has(pathWithExt)) {
                    return { path: pathWithExt, namespace: 'virtual' };
                  }
                }

                // Try index files
                for (const ext of ['/index.tsx', '/index.ts', '/index.jsx', '/index.js']) {
                  const indexPath = resolvedPath + ext;
                  if (fileMap.has(indexPath)) {
                    return { path: indexPath, namespace: 'virtual' };
                  }
                }

                return { path: resolvedPath, namespace: 'virtual' };
              });

              // Load files from virtual file system
              build.onLoad({ filter: /.*/, namespace: 'virtual' }, (args) => {
                const content = fileMap.get(args.path);
                if (!content) {
                  return {
                    errors: [{
                      text: `File not found: ${args.path}`,
                      location: null,
                    }],
                  };
                }

                const ext = args.path.split('.').pop() || '';
                const loader = ['tsx', 'ts', 'jsx', 'js', 'json', 'css'].includes(ext)
                  ? ext as esbuild.Loader
                  : 'js';

                return {
                  contents: content,
                  loader,
                };
              });
            },
          },
        ],
      });

      if (result.errors.length > 0) {
        throw new Error(result.errors.map(e => e.text).join('\n'));
      }

      const bundledJs = result.outputFiles?.[0]?.text || '';

      // Create HTML with bundled JavaScript
      let html = indexHtml.content;

      // Replace script src with inline script
      html = html.replace(
        /<script[^>]*src=["'][^"']*["'][^>]*><\/script>/gi,
        ''
      );

      // Inject bundled script before </body>
      const inlineScript = `
<script type="module">
${bundledJs}
</script>
      `;

      if (html.includes('</body>')) {
        html = html.replace('</body>', `${inlineScript}\n</body>`);
      } else {
        html += inlineScript;
      }

      setPreviewHtml(html);
      setBuildStatus('ready');
      setIsReady(true);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Build failed';
      setError(message);
      setBuildStatus('error');
      console.error('Build error:', err);
    }
  }, []);

  const initialize = useCallback(async () => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    try {
      // Initialize esbuild WASM
      if (!esbuildInitialized) {
        setBuildStatus('initializing');
        await esbuild.initialize({
          wasmURL: 'https://unpkg.com/esbuild-wasm@0.24.2/esbuild.wasm',
        });
        esbuildInitialized = true;
      }

      // Load project files
      setBuildStatus('loading');
      const files = await loadProjectCode();
      filesRef.current = files;

      // Build project
      await buildWithEsbuild(files);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Initialization failed';
      setError(message);
      setBuildStatus('error');
      hasInitializedRef.current = false;
    }
  }, [buildWithEsbuild]);

  const rebuild = useCallback(async () => {
    if (filesRef.current.length > 0) {
      await buildWithEsbuild(filesRef.current);
    }
  }, [buildWithEsbuild]);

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
