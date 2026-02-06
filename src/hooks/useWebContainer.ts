import { useState, useEffect, useRef, useCallback } from 'react';
import { WebContainer } from '@webcontainer/api';
import { SELECTION_OVERLAY_SCRIPT } from './useElementSelection';
import { IMAGE_PROXY_SCRIPT } from '@/lib/imageProxy';

export type BootStep = 'idle' | 'booting' | 'mounting' | 'installing' | 'starting' | 'ready' | 'error';

// New flat array format from project-code.json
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

// Nested format for internal use (file tree display)
interface FileNode {
  type: 'file' | 'directory';
  content?: string;
  children?: Record<string, FileNode>;
}

interface ProjectCode {
  name: string;
  files: Record<string, FileNode>;
}

interface UseWebContainerReturn {
  bootStep: BootStep;
  previewUrl: string | null;
  error: string | null;
  logs: string[];
  isRunning: boolean;
  restart: () => Promise<void>;
  stop: () => void;
  updateFile: (path: string, content: string) => Promise<void>;
  projectCode: ProjectCode | null;
}

// ============ SINGLETON PATTERN ============
// WebContainer can only have ONE instance per page/origin
// Store it at module level to persist across React remounts
let webcontainerInstance: WebContainer | null = null;
let bootPromise: Promise<WebContainer> | null = null;
let hasBooted = false;

const getWebContainer = async (): Promise<WebContainer> => {
  // Return existing instance if available
  if (webcontainerInstance) {
    return webcontainerInstance;
  }
  
  // Return pending boot promise if already booting
  if (bootPromise) {
    return bootPromise;
  }
  
  // Boot new instance
  bootPromise = WebContainer.boot();
  webcontainerInstance = await bootPromise;
  hasBooted = true;
  
  return webcontainerInstance;
};
// ============================================

// Convert flat array to nested file tree for UI display
const convertToNestedStructure = (files: ProjectFileEntry[]): Record<string, FileNode> => {
  const root: Record<string, FileNode> = {};
  
  for (const file of files) {
    // Skip binary files and package-lock.json (too large)
    if (file.is_binary || file.file_path === 'package-lock.json') continue;
    
    const parts = file.file_path.split('/');
    let current = root;
    
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      
      if (isLast) {
        current[part] = {
          type: 'file',
          content: file.content,
        };
      } else {
        if (!current[part]) {
          current[part] = {
            type: 'directory',
            children: {},
          };
        }
        current = current[part].children!;
      }
    }
  }
  
  return root;
};

// Convert flat array to WebContainer file system format
const convertToWebContainerFiles = (files: ProjectFileEntry[]): Record<string, any> => {
  const result: Record<string, any> = {};
  
  for (const file of files) {
    // Skip binary files
    if (file.is_binary) continue;
    
    const parts = file.file_path.split('/');
    let current = result;
    
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      
      if (isLast) {
        current[part] = {
          file: {
            contents: file.content,
          },
        };
      } else {
        if (!current[part]) {
          current[part] = {
            directory: {},
          };
        }
        current = current[part].directory;
      }
    }
  }
  
  return result;
};

// Extract project name from package.json if available
const getProjectName = (files: ProjectFileEntry[]): string => {
  const packageJson = files.find(f => f.file_path === 'package.json');
  if (packageJson) {
    try {
      const pkg = JSON.parse(packageJson.content);
      return pkg.name || 'boilerplate';
    } catch {
      return 'boilerplate';
    }
  }
  return 'boilerplate';
};

/**
 * Injects the visual editor selection overlay into the project.
 * The selection overlay uses React fiber traversal at runtime to get component info.
 */
const injectVisualEditorInstrumentation = async (
  container: WebContainer, 
  files: ProjectFileEntry[]
): Promise<void> => {
  try {
    // 1. Write the selection overlay script
    const overlayScriptContent = `
// Visual Editor Selection Overlay - Auto-injected
${SELECTION_OVERLAY_SCRIPT}
`;

    // 2. Write the image proxy script
    const imageProxyContent = `
// Image Proxy - Auto-injected for COEP compatibility
${IMAGE_PROXY_SCRIPT}
`;

    try {
      await container.fs.mkdir('public', { recursive: true });
    } catch {
      // Directory might exist
    }
    
    await container.fs.writeFile('public/__ve-selection.js', overlayScriptContent);
    await container.fs.writeFile('public/__ve-image-proxy.js', imageProxyContent);
    console.log('[WebContainer] Visual editor scripts written');

    // 3. Inject script tags into index.html
    const indexHtml = files.find(f => f.file_path === 'index.html');
    if (indexHtml) {
      let htmlContent = indexHtml.content;
      let modified = false;
      
      // Add selection overlay script
      if (!htmlContent.includes('__ve-selection.js')) {
        const scriptTag = '<script src="/__ve-selection.js" defer></script>';
        if (htmlContent.includes('</body>')) {
          htmlContent = htmlContent.replace('</body>', `${scriptTag}\n</body>`);
        } else if (htmlContent.includes('</html>')) {
          htmlContent = htmlContent.replace('</html>', `${scriptTag}\n</html>`);
        } else {
          htmlContent += `\n${scriptTag}`;
        }
        modified = true;
      }

      // Add image proxy script
      if (!htmlContent.includes('__ve-image-proxy.js')) {
        const proxyScriptTag = '<script src="/__ve-image-proxy.js" defer></script>';
        if (htmlContent.includes('</body>')) {
          htmlContent = htmlContent.replace('</body>', `${proxyScriptTag}\n</body>`);
        } else if (htmlContent.includes('</html>')) {
          htmlContent = htmlContent.replace('</html>', `${proxyScriptTag}\n</html>`);
        } else {
          htmlContent += `\n${proxyScriptTag}`;
        }
        modified = true;
      }

      if (modified) {
        await container.fs.writeFile('index.html', htmlContent);
        console.log('[WebContainer] Visual editor scripts injected into index.html');
      }
    }

    console.log('[WebContainer] Visual editor instrumentation complete');
  } catch (error) {
    console.error('[WebContainer] Failed to inject instrumentation:', error);
  }
};

export function useWebContainer(): UseWebContainerReturn {
  const [bootStep, setBootStep] = useState<BootStep>('idle');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [projectCode, setProjectCode] = useState<ProjectCode | null>(null);
  
  const containerRef = useRef<WebContainer | null>(null);
  const devProcessRef = useRef<any>(null);
  const isBootingRef = useRef(false);
  const hasInitializedRef = useRef(false);

  const addLog = useCallback((message: string) => {
    setLogs(prev => [...prev.slice(-100), `[${new Date().toLocaleTimeString()}] ${message}`]);
  }, []);

  const loadProjectCode = async (): Promise<ProjectFileEntry[]> => {
    const response = await fetch('/project-code.json');
    if (!response.ok) {
      throw new Error('Failed to load project-code.json');
    }
    return response.json();
  };

  const boot = useCallback(async () => {
    // Prevent multiple boot attempts
    if (isBootingRef.current || hasInitializedRef.current) {
      console.log('[WebContainer] Boot already in progress or completed, skipping...');
      return;
    }
    
    isBootingRef.current = true;
    hasInitializedRef.current = true;
    
    setError(null);
    setPreviewUrl(null);
    setLogs([]);
    
    try {
      // Step 1: Boot
      setBootStep('booting');
      addLog('Booting WebContainer...');
      
      const container = await getWebContainer();
      containerRef.current = container;
      addLog('WebContainer booted successfully');
      
      // Step 2: Load and mount files
      setBootStep('mounting');
      addLog('Loading project files from project-code.json...');
      
      const files = await loadProjectCode();
      const projectName = getProjectName(files);
      const nestedFiles = convertToNestedStructure(files);
      
      setProjectCode({
        name: projectName,
        files: nestedFiles,
      });
      
      const webContainerFiles = convertToWebContainerFiles(files);
      await container.mount(webContainerFiles);
      addLog(`Mounted ${files.length} files`);
      
      // Inject visual editor instrumentation (Babel plugin + selection overlay)
      await injectVisualEditorInstrumentation(container, files);
      addLog('Visual editor instrumentation injected');
      
      // Step 3: Install dependencies with retry logic
      setBootStep('installing');
      addLog('Installing dependencies (npm install)...');
      
      const maxRetries = 2;
      let installExitCode = 1;
      let lastError = '';
      
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        if (attempt > 1) {
          addLog(`Retrying npm install (attempt ${attempt}/${maxRetries})...`);
        }
        
        // Use --prefer-offline to use cached packages when available
        // Use --no-audit to speed up install
        const installProcess = await container.spawn('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund']);
        
        lastError = '';
        await installProcess.output.pipeTo(new WritableStream({
          write(data) {
            addLog(data);
            // Capture error messages
            if (data.toLowerCase().includes('error') || data.toLowerCase().includes('err!')) {
              lastError += data + '\n';
            }
          }
        }));
        
        installExitCode = await installProcess.exit;
        
        if (installExitCode === 0) {
          break;
        }
        
        // Wait before retry
        if (attempt < maxRetries) {
          addLog('npm install failed, waiting before retry...');
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
      
      if (installExitCode !== 0) {
        const errorMsg = lastError || 'Unknown error';
        throw new Error(`npm install failed with exit code ${installExitCode}. ${errorMsg}`);
      }
      
      addLog('Dependencies installed successfully');
      
      // Step 4: Start dev server
      setBootStep('starting');
      addLog('Starting development server...');
      
      devProcessRef.current = await container.spawn('npm', ['run', 'dev']);
      
      devProcessRef.current.output.pipeTo(new WritableStream({
        write(data) {
          addLog(data);
        }
      }));
      
      // Listen for server ready
      container.on('server-ready', (port, url) => {
        addLog(`Dev server ready on port ${port}`);
        setPreviewUrl(url);
        setBootStep('ready');
        setIsRunning(true);
      });
      
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error occurred';
      setError(message);
      setBootStep('error');
      addLog(`Error: ${message}`);
      hasInitializedRef.current = false; // Allow retry on error
    } finally {
      isBootingRef.current = false;
    }
  }, [addLog]);

  const stop = useCallback(() => {
    if (devProcessRef.current) {
      devProcessRef.current.kill();
      devProcessRef.current = null;
    }
    setIsRunning(false);
    setPreviewUrl(null);
    setBootStep('idle');
    addLog('Development server stopped');
  }, [addLog]);

  const restart = useCallback(async () => {
    stop();
    hasInitializedRef.current = false; // Allow re-initialization
    await new Promise(resolve => setTimeout(resolve, 500));
    await boot();
  }, [boot, stop]);

  const updateFile = useCallback(async (path: string, content: string) => {
    if (!containerRef.current) {
      throw new Error('WebContainer not initialized');
    }
    
    await containerRef.current.fs.writeFile(path, content);
    addLog(`Updated file: ${path}`);
  }, [addLog]);

  useEffect(() => {
    // Only boot once per component lifecycle
    if (!hasInitializedRef.current) {
      boot();
    }
    
    return () => {
      // Don't kill the process on unmount - let it persist
      // This prevents issues with React StrictMode double-mounting
    };
  }, [boot]);

  return {
    bootStep,
    previewUrl,
    error,
    logs,
    isRunning,
    restart,
    stop,
    updateFile,
    projectCode,
  };
}
