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

interface UseEsbuildBundleReturn {
  buildStatus: BuildStatus;
  previewHtml: string | null;
  error: string | null;
  isReady: boolean;
  rebuild: () => Promise<void>;
}

let esbuildInitialized = false;

// Cache for CDN-fetched modules (persists across rebuilds)
const cdnCache = new Map<string, string>();

// Fetch a module from esm.sh CDN with caching
// Uses ?bundle to inline all deps, and ?external= to keep specified deps as bare imports
async function fetchFromCDN(packageSpec: string, external?: string[]): Promise<string> {
  const cacheKey = packageSpec + (external ? `|ext=${external.join(',')}` : '');
  if (cdnCache.has(cacheKey)) {
    return cdnCache.get(cacheKey)!;
  }
  
  let url = `https://esm.sh/${packageSpec}?bundle&target=es2020`;
  if (external && external.length > 0) {
    url += `&external=${external.join(',')}`;
  }
  console.log('[esbuild] Fetching from CDN:', url);
  
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${packageSpec} from CDN: ${response.status}`);
  }
  
  const code = await response.text();
  
  // Safety: rewrite any esm.sh URL imports for external packages back to bare specifiers
  // In case ?external= didn't fully work
  let processedCode = code;
  if (external) {
    for (const ext of external) {
      // Match: from "https://esm.sh/react@..." or from "/v135/react@..."
      const urlPattern = new RegExp(
        `from\\s+["'](?:https?://esm\\.sh)?/v\\d+/${ext.replace('/', '\\/')}@[^"']*["']`,
        'g'
      );
      processedCode = processedCode.replace(urlPattern, `from "${ext}"`);
      // Also match simpler esm.sh URLs: from "https://esm.sh/react@18..."
      const simpleUrlPattern = new RegExp(
        `from\\s+["']https?://esm\\.sh/${ext.replace('/', '\\/')}@[^"']*["']`,
        'g'
      );
      processedCode = processedCode.replace(simpleUrlPattern, `from "${ext}"`);
    }
  }
  
  cdnCache.set(cacheKey, processedCode);
  return processedCode;
}

// Helper to normalize paths
function normalizePath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  const result: string[] = [];

  for (const part of parts) {
    if (part === '..') {
      result.pop();
    } else if (part !== '.') {
      result.push(part);
    }
  }

  return result.join('/');
}

// Helper to resolve relative imports
function resolveImport(importPath: string, importer: string): string {
  if (importPath.startsWith('.')) {
    const importerDir = importer.substring(0, importer.lastIndexOf('/'));
    const resolved = normalizePath(importerDir + '/' + importPath);
    return resolved;
  }
  return importPath;
}

export function useEsbuildBundle(): UseEsbuildBundleReturn {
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
      console.log('[esbuild] Building project...');

      // Find entry point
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

      // Create file map for virtual file system
      const fileMap = new Map<string, string>();
      files.forEach(f => {
        if (!f.is_binary) {
          fileMap.set(f.file_path, f.content);
        }
      });

      // Collect all CSS
      const cssFiles = files.filter(f => f.file_path.endsWith('.css') && !f.is_binary);
      const cssContent = cssFiles.map(f => f.content).join('\n');

      // Virtual file system plugin
      const virtualFsPlugin: esbuild.Plugin = {
        name: 'virtual-fs',
        setup(build) {
          // ----- Shim modules for external packages -----
          // These return references to UMD globals loaded via <script> tags

          const shimModules: Record<string, string> = {
            'react': `
              const R = window.React;
              export default R;
              export const {
                useState, useEffect, useRef, useCallback, useMemo, useContext, useReducer,
                useLayoutEffect, useImperativeHandle, useDebugValue, useDeferredValue,
                useTransition, useId, useSyncExternalStore, useInsertionEffect,
                createContext, createElement, cloneElement, isValidElement,
                Children, Fragment, StrictMode, Suspense, lazy, memo, forwardRef,
                createRef, Component, PureComponent, startTransition, version
              } = R;
            `,
            'react-dom': `
              const RD = window.ReactDOM;
              export default RD;
              export const { createPortal, flushSync, findDOMNode, hydrate, render, unmountComponentAtNode } = RD;
            `,
            'react-dom/client': `
              const RD = window.ReactDOM;
              export const createRoot = RD.createRoot;
              export const hydrateRoot = RD.hydrateRoot;
              export default { createRoot: RD.createRoot, hydrateRoot: RD.hydrateRoot };
            `,
            'react/jsx-runtime': `
              const R = window.React;
              export const Fragment = R.Fragment;
              export function jsx(type, props, key) {
                const { children, ...rest } = props || {};
                if (key !== undefined) rest.key = key;
                if (children !== undefined) {
                  if (Array.isArray(children)) return R.createElement(type, rest, ...children);
                  return R.createElement(type, rest, children);
                }
                return R.createElement(type, rest);
              }
              export const jsxs = jsx;
            `,
            'react/jsx-dev-runtime': `
              const R = window.React;
              export const Fragment = R.Fragment;
              export function jsxDEV(type, props, key, isStatic, source, self) {
                const { children, ...rest } = props || {};
                if (key !== undefined) rest.key = key;
                if (children !== undefined) {
                  if (Array.isArray(children)) return R.createElement(type, rest, ...children);
                  return R.createElement(type, rest, children);
                }
                return R.createElement(type, rest);
              }
            `,
            'lucide-react': 'cdn', // Will be fetched from esm.sh at build time
            'react-router': `
              export function useNavigate() { return function(to) { window.location.hash = to; }; }
              export function useLocation() { return { pathname: window.location.pathname, search: window.location.search, hash: window.location.hash }; }
              export function useParams() { return {}; }
              export function useSearchParams() { const sp = new URLSearchParams(window.location.search); return [sp, function(v) { window.location.search = v.toString(); }]; }
            `,
            'react-router-dom': `
              const R = window.React;
              export function useNavigate() { return function(to) { window.location.hash = to; }; }
              export function useLocation() { return { pathname: window.location.pathname, search: window.location.search, hash: window.location.hash }; }
              export function useParams() { return {}; }
              export function useSearchParams() { const sp = new URLSearchParams(window.location.search); return [sp, function(v) { window.location.search = v.toString(); }]; }
              export function BrowserRouter(props) { return R.createElement(R.Fragment, null, props.children); }
              export function HashRouter(props) { return R.createElement(R.Fragment, null, props.children); }
              export function Routes(props) {
                const children = R.Children.toArray(props.children);
                const path = window.location.pathname;
                for (const child of children) {
                  if (!child.props) continue;
                  const routePath = child.props.path;
                  if (routePath === '*' || routePath === path || routePath === '/' || !routePath) {
                    return child.props.element || R.createElement(R.Fragment, null, child.props.children);
                  }
                }
                if (children.length > 0) {
                  const first = children[0];
                  return first.props.element || R.createElement(R.Fragment, null, first.props.children);
                }
                return null;
              }
              export function Route() { return null; }
              export function Link(props) {
                return R.createElement('a', { ...props, href: props.to || props.href }, props.children);
              }
              export function NavLink(props) {
                return R.createElement('a', { ...props, href: props.to || props.href, className: typeof props.className === 'function' ? props.className({ isActive: false }) : props.className }, props.children);
              }
              export function Navigate(props) { return null; }
              export function Outlet() { return null; }
            `,
          };

          // Resolve imports
          build.onResolve({ filter: /.*/ }, (args) => {
            // Entry point - resolve directly from file map
            if (args.kind === 'entry-point') {
              if (fileMap.has(args.path)) {
                return { path: args.path, namespace: 'virtual' };
              }
            }

            // Check if this is a CDN-fetched module (marker value 'cdn')
            if (shimModules[args.path] === 'cdn') {
              return { path: args.path, namespace: 'cdn' };
            }

            // Check if this is a shimmed external package
            if (shimModules[args.path]) {
              return { path: args.path, namespace: 'shim' };
            }

            // Handle URL imports from CDN code (e.g., https://esm.sh/...)
            if (args.path.startsWith('https://') || args.path.startsWith('http://')) {
              return { path: args.path, namespace: 'cdn-url' };
            }

            // Handle absolute path imports from CDN code (e.g., /v135/...)
            if ((args.namespace === 'cdn' || args.namespace === 'cdn-url') && args.path.startsWith('/')) {
              return { path: `https://esm.sh${args.path}`, namespace: 'cdn-url' };
            }

            // Handle relative imports
            if (args.path.startsWith('.')) {
              const importer = args.importer || entryFile.file_path;
              const resolved = resolveImport(args.path, importer);

              // Check if it's a CSS file - we handle CSS separately
              if (resolved.endsWith('.css') || args.path.endsWith('.css')) {
                return { path: resolved, namespace: 'css-stub' };
              }

              // Try different extensions
              const extensions = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];
              for (const ext of extensions) {
                const pathWithExt = resolved + ext;
                if (fileMap.has(pathWithExt)) {
                  return { path: pathWithExt, namespace: 'virtual' };
                }
              }

              // If not found, return as-is and let onLoad handle the error
              return { path: resolved, namespace: 'virtual' };
            }

            // Absolute path imports (like @/ aliases)
            if (args.path.startsWith('@/')) {
              const resolved = args.path.replace('@/', 'src/');

              // Check if it's a CSS file
              if (resolved.endsWith('.css')) {
                return { path: resolved, namespace: 'css-stub' };
              }

              // Try different extensions
              const extensions = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];
              for (const ext of extensions) {
                const pathWithExt = resolved + ext;
                if (fileMap.has(pathWithExt)) {
                  return { path: pathWithExt, namespace: 'virtual' };
                }
              }

              return { path: resolved, namespace: 'virtual' };
            }

            // Other absolute paths
            // Check if it's a CSS file
            if (args.path.endsWith('.css')) {
              return { path: args.path, namespace: 'css-stub' };
            }

            const extensions = ['', '.tsx', '.ts', '.jsx', '.js'];
            for (const ext of extensions) {
              const pathWithExt = args.path + ext;
              if (fileMap.has(pathWithExt)) {
                return { path: pathWithExt, namespace: 'virtual' };
              }
            }

            // External module - check if CDN or shimmed
            if (shimModules[args.path] === 'cdn') {
              return { path: args.path, namespace: 'cdn' };
            }
            if (shimModules[args.path]) {
              return { path: args.path, namespace: 'shim' };
            }
            return { path: args.path, external: true };
          });

          // Load shim modules
          build.onLoad({ filter: /.*/, namespace: 'shim' }, (args) => {
            const contents = shimModules[args.path];
            if (contents) {
              return { contents, loader: 'js' };
            }
            return { contents: 'export default {};', loader: 'js' };
          });

          // Load CDN modules (e.g., lucide-react fetched from esm.sh)
          build.onLoad({ filter: /.*/, namespace: 'cdn' }, async (args) => {
            console.log('[esbuild] Loading CDN module:', args.path);
            try {
              // Fetch from esm.sh with react/react-dom as externals
              // so esbuild can resolve those to our shim modules
              const code = await fetchFromCDN(args.path, ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime']);
              return { contents: code, loader: 'js' };
            } catch (err) {
              console.error('[esbuild] CDN fetch failed for', args.path, err);
              return {
                errors: [{
                  text: `Failed to fetch ${args.path} from CDN: ${err instanceof Error ? err.message : String(err)}`,
                  location: null,
                }],
              };
            }
          });

          // Load URL imports from CDN code (handles esm.sh internal URLs)
          build.onLoad({ filter: /.*/, namespace: 'cdn-url' }, async (args) => {
            console.log('[esbuild] Loading CDN URL:', args.path);
            try {
              if (cdnCache.has(args.path)) {
                return { contents: cdnCache.get(args.path)!, loader: 'js' };
              }
              const response = await fetch(args.path);
              if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
              }
              const code = await response.text();
              cdnCache.set(args.path, code);
              return { contents: code, loader: 'js' };
            } catch (err) {
              console.error('[esbuild] CDN URL fetch failed:', args.path, err);
              return {
                errors: [{
                  text: `Failed to fetch ${args.path}: ${err instanceof Error ? err.message : String(err)}`,
                  location: null,
                }],
              };
            }
          });

          // Load files
          build.onLoad({ filter: /.*/, namespace: 'virtual' }, (args) => {
            let content = fileMap.get(args.path);

            if (!content) {
              console.error('[esbuild] File not found:', args.path);
              return {
                errors: [{
                  text: `File not found: ${args.path}`,
                  location: null,
                }],
              };
            }

            // Replace import.meta.env references with empty object
            content = content.replace(/import\.meta\.env\.\w+/g, '""');
            content = content.replace(/import\.meta\.env/g, '{}');

            // Fix incorrect imports: BrowserRouter, Routes, Route should come from react-router-dom, not react-router
            // Match: from "react-router" or from 'react-router'
            content = content.replace(
              /from\s+['"]react-router['"]/g,
              'from "react-router-dom"'
            );

            const ext = args.path.split('.').pop() || '';
            let loader: esbuild.Loader = 'js';

            if (['tsx', 'ts', 'jsx', 'js', 'json'].includes(ext)) {
              loader = ext as esbuild.Loader;
            }

            return {
              contents: content,
              loader,
            };
          });

          // Handle CSS imports - return empty module since CSS is injected separately
          build.onLoad({ filter: /\.css$/, namespace: 'css-stub' }, () => {
            return {
              contents: '// CSS is handled separately',
              loader: 'js',
            };
          });
        },
      };

      // Bundle with esbuild - using IIFE format so no ESM imports in output
      const result = await esbuild.build({
        entryPoints: [entryFile.file_path],
        bundle: true,
        write: false,
        format: 'iife',
        target: 'es2020',
        jsx: 'automatic',
        jsxDev: true,
        plugins: [virtualFsPlugin],
        // No externals - everything is shimmed or bundled
        logLevel: 'info',
      });

      console.log('[esbuild] ✓ Bundle complete');

      if (result.warnings.length > 0) {
        console.warn('[esbuild] Warnings:', result.warnings);
      }

      if (result.errors.length > 0) {
        console.error('[esbuild] Errors:', result.errors);
        const errorMessages = result.errors.map(e =>
          `${e.location?.file || 'unknown'}:${e.location?.line || '?'}: ${e.text}`
        ).join('\n');
        throw new Error('Build errors:\n' + errorMessages);
      }

      const bundledJs = result.outputFiles?.[0]?.text || '';

      if (!bundledJs) {
        throw new Error('No output from esbuild');
      }

      // Create preview HTML
      console.log('[esbuild] Creating preview HTML...');
      let html = indexHtml.content;

      // Remove original script tags FIRST (before we inject our own)
      html = html.replace(/<script[^>]*src=["'][^"']*["'][^>]*><\/script>/gi, '');
      html = html.replace(/<script[^>]*type=["']module["'][^>]*>[\s\S]*?<\/script>/gi, '');

      // Check if CSS uses Tailwind v4 (@import 'tailwindcss')
      const usesTailwindV4 = cssContent.includes("@import 'tailwindcss'") || cssContent.includes('@import "tailwindcss"');
      
      // Strip the @import 'tailwindcss' directive and stylelint comments from collected CSS
      let processedCss = cssContent;
      if (usesTailwindV4) {
        processedCss = processedCss
          .replace(/@import\s+['"]tailwindcss['"];?\s*/g, '')
          .replace(/\/\*\s*stylelint-disable\s+at-rule-no-unknown\s*\*\/\s*/g, '');
      }

      // Inject CSS into <head>
      if (usesTailwindV4) {
        // @tailwindcss/browser@4 processes <style type="text/tailwindcss"> at runtime
        const tailwindScript = `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>`;
        const cssTag = `<style type="text/tailwindcss">\n@import "tailwindcss";\n${processedCss}\n</style>`;
        if (html.includes('</head>')) {
          html = html.replace('</head>', `${tailwindScript}\n${cssTag}\n</head>`);
        } else {
          html = tailwindScript + cssTag + html;
        }
      } else {
        const cssTag = `<style>${processedCss}</style>`;
        if (html.includes('</head>')) {
          html = html.replace('</head>', `${cssTag}\n</head>`);
        } else {
          html = cssTag + html;
        }
      }

      // Load React and ReactDOM as UMD globals - single instance guaranteed
      const reactScripts = `
<script crossorigin src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
      `;

      // Escape </script> in bundled code to prevent breaking HTML
      const safeBundledJs = bundledJs.replace(/<\/script>/gi, '<\\/script>');

      // Inject bundled code as a plain script (IIFE format, no imports needed)
      const scriptTag = `
${reactScripts}
<script>
// Error handling for the preview
window.addEventListener('error', function(e) {
  console.error('[Preview] Error:', e.error || e.message);
});

window.addEventListener('unhandledrejection', function(e) {
  console.error('[Preview] Unhandled rejection:', e.reason);
});

console.log('[Preview] React version:', React.version);
console.log('[Preview] Executing bundled code...');

try {
${safeBundledJs}
  console.log('[Preview] Module loaded successfully');
} catch(err) {
  console.error('[Preview] Execution error:', err);
  document.getElementById('root').innerHTML = '<div style="padding:20px;color:red;font-family:monospace;white-space:pre-wrap">Error: ' + err.message + '\\n\\n' + (err.stack || '') + '</div>';
}
</script>
      `;

      if (html.includes('</body>')) {
        html = html.replace('</body>', `${scriptTag}\n</body>`);
      } else {
        html += scriptTag;
      }

      console.log('[esbuild] HTML length:', html.length);
      console.log('[esbuild] Bundled JS preview:', bundledJs.substring(0, 200));
      console.log('[esbuild] HTML preview:', html.substring(0, 500));

      setPreviewHtml(html);
      setBuildStatus('ready');
      setIsReady(true);
      console.log('[esbuild] ✓ Preview ready!');

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Build failed';
      console.error('[esbuild] Build failed:', err);
      setError(message);
      setBuildStatus('error');
    }
  }, []);

  const initialize = useCallback(async () => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    try {
      // Initialize esbuild WASM
      if (!esbuildInitialized) {
        setBuildStatus('initializing');
        console.log('[esbuild] Initializing...');
        await esbuild.initialize({
          wasmURL: 'https://cdn.jsdelivr.net/npm/esbuild-wasm@0.24.2/esbuild.wasm',
        });
        esbuildInitialized = true;
        console.log('[esbuild] ✓ Initialized');
      }

      // Load project files
      setBuildStatus('loading');
      const files = await loadProjectCode();
      console.log('[esbuild] ✓ Loaded', files.length, 'files');
      filesRef.current = files;

      // Build project
      await buildWithEsbuild(files);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Initialization failed';
      console.error('[esbuild] Initialization failed:', err);
      setError(message);
      setBuildStatus('error');
      hasInitializedRef.current = false;
    }
  }, [buildWithEsbuild]);

  const rebuild = useCallback(async () => {
    try {
      // Reload the project files from JSON
      setBuildStatus('loading');
      const files = await loadProjectCode();
      filesRef.current = files;
      console.log('[esbuild] ✓ Reloaded', files.length, 'files');
      
      // Rebuild with the fresh files
      await buildWithEsbuild(files);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Rebuild failed';
      console.error('[esbuild] Rebuild failed:', err);
      setError(message);
      setBuildStatus('error');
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
