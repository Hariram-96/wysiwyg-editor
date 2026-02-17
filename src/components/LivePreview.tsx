import { useEsbuildBundle, type BuildStatus } from '@/hooks/useEsbuildBundle';
import { useEffect, useState } from 'react';

const buildStatusLabels: Record<BuildStatus, string> = {
  idle: 'Initializing...',
  initializing: 'Loading esbuild WASM',
  loading: 'Loading project files',
  building: 'Building with esbuild',
  ready: 'Ready',
  error: 'Error occurred',
};

function LivePreview() {
  const { buildStatus, previewHtml, error, isReady, rebuild } = useEsbuildBundle();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastModified, setLastModified] = useState<string | null>(null);

  // Handle manual refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await rebuild();
    } catch (err) {
      console.error('Refresh failed:', err);
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  // Keyboard shortcut for refresh (Cmd+R / Ctrl+R)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'r') {
        e.preventDefault();
        handleRefresh();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rebuild]);

  // Auto-reload: poll for changes every 2 seconds
  useEffect(() => {
    if (!isReady) return;

    const interval = setInterval(async () => {
      try {
        // Check if project-code.json has been modified
        const response = await fetch('/project-code.json', { 
          method: 'HEAD',
          cache: 'no-cache'
        });
        
        if (response.ok) {
          const modified = response.headers.get('Last-Modified') || response.headers.get('etag');
          
          // Only rebuild if the file has changed
          if (modified && modified !== lastModified) {
            console.log('[Preview] Detected changes, auto-reloading...');
            setLastModified(modified);
            await rebuild();
          }
        }
      } catch (err) {
        // Ignore errors during polling
        console.debug('[Preview] Auto-reload check failed:', err);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [isReady, rebuild, lastModified]);

  useEffect(() => {
    if (previewHtml) {
      // Create a blob URL from the HTML
      const blob = new Blob([previewHtml], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      setBlobUrl(url);

      // Cleanup: revoke the blob URL when component unmounts or previewHtml changes
      return () => {
        URL.revokeObjectURL(url);
      };
    }
  }, [previewHtml]);

  return (
    <div className="h-screen flex flex-col bg-slate-900 relative">
      {/* Refresh Button - Always visible */}
      {isReady && (
        <button
          onClick={handleRefresh}
          disabled={isRefreshing || buildStatus === 'building'}
          className="absolute top-4 right-4 z-50 p-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 rounded-full shadow-lg transition-all duration-200 hover:scale-110"
          title="Refresh Preview (Cmd/Ctrl + R)"
        >
          <svg 
            className={`w-5 h-5 text-white ${isRefreshing || buildStatus === 'building' ? 'animate-spin' : ''}`} 
            fill="none" 
            stroke="currentColor" 
            viewBox="0 0 24 24"
          >
            <path 
              strokeLinecap="round" 
              strokeLinejoin="round" 
              strokeWidth={2} 
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" 
            />
          </svg>
        </button>
      )}

      {isReady && blobUrl ? (
        <iframe
          src={blobUrl}
          className="w-full h-full border-0"
          title="Preview"
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
          key={blobUrl} // Force reload when URL changes
        />
      ) : (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-6 max-w-md">
            {error ? (
              <>
                <div className="w-16 h-16 mx-auto rounded-full bg-red-500/20 flex items-center justify-center">
                  <span className="text-2xl">⚠️</span>
                </div>
                <div>
                  <h3 className="text-lg font-medium text-white mb-2">Build Failed</h3>
                  <p className="text-sm text-slate-400 mb-4 whitespace-pre-wrap">{error}</p>
                </div>
              </>
            ) : (
              <>
                <div className="w-16 h-16 mx-auto rounded-full bg-blue-500/20 flex items-center justify-center animate-pulse">
                  <span className="text-2xl">⚡</span>
                </div>
                <div>
                  <h3 className="text-lg font-medium text-white mb-4">
                    {buildStatusLabels[buildStatus]}
                  </h3>
                  <div className="space-y-2 text-left">
                    <div className={`flex items-center gap-2 text-sm ${buildStatus === 'initializing' || buildStatus === 'loading' || buildStatus === 'building' || buildStatus === 'ready' ? 'text-blue-400' : 'text-slate-500'}`}>
                      <div className={`w-2 h-2 rounded-full ${['initializing', 'loading', 'building', 'ready'].includes(buildStatus) ? 'bg-blue-500' : 'bg-slate-600'} ${buildStatus === 'initializing' ? 'animate-pulse' : ''}`} />
                      <span>Initialize esbuild</span>
                    </div>
                    <div className={`flex items-center gap-2 text-sm ${buildStatus === 'loading' || buildStatus === 'building' || buildStatus === 'ready' ? 'text-blue-400' : 'text-slate-500'}`}>
                      <div className={`w-2 h-2 rounded-full ${['loading', 'building', 'ready'].includes(buildStatus) ? 'bg-blue-500' : 'bg-slate-600'} ${buildStatus === 'loading' ? 'animate-pulse' : ''}`} />
                      <span>Load project files</span>
                    </div>
                    <div className={`flex items-center gap-2 text-sm ${buildStatus === 'building' || buildStatus === 'ready' ? 'text-blue-400' : 'text-slate-500'}`}>
                      <div className={`w-2 h-2 rounded-full ${['building', 'ready'].includes(buildStatus) ? 'bg-blue-500' : 'bg-slate-600'} ${buildStatus === 'building' ? 'animate-pulse' : ''}`} />
                      <span>Build with esbuild</span>
                    </div>
                    <div className={`flex items-center gap-2 text-sm ${buildStatus === 'ready' ? 'text-green-400' : 'text-slate-500'}`}>
                      <div className={`w-2 h-2 rounded-full ${buildStatus === 'ready' ? 'bg-green-500' : 'bg-slate-600'}`} />
                      <span>Ready</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export default LivePreview;

