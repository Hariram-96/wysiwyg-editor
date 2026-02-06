import { useRef, useEffect, useCallback } from 'react';

import type { BootStep } from '@/hooks/useWebContainer';
import type { SelectedElement } from '@/hooks/useElementSelection';
import { SELECTION_OVERLAY_SCRIPT } from '@/hooks/useElementSelection';
import { fetchImageAsDataUrl } from '@/lib/imageProxy';


export type DeviceMode = 'web' | 'tablet' | 'mobile';

interface PreviewPanelProps {
  previewUrl: string | null;
  bootStep: BootStep;
  error: string | null;
  onRetry: () => Promise<void>;
  /** Called when an element is selected in the preview */
  onElementSelect?: (element: SelectedElement) => void;
  /** Called when hovering over an element */
  onElementHover?: (element: SelectedElement | null) => void;
  /** Called when the DOM hierarchy is updated */
  onHierarchyUpdate?: (data: any) => void;
  /** Whether selection mode is enabled */
  isSelectionMode?: boolean;
  /** Toggle selection mode */
  onToggleSelectionMode?: () => void;
  /** Ref to the iframe element for refresh functionality */
  iframeRef?: React.RefObject<HTMLIFrameElement>;
  /** Current zoom level (50-200) */
  zoom?: number;
  /** Current device mode */
  deviceMode?: DeviceMode;
  /** Whether analysis mode is enabled */
  isAnalysisMode?: boolean;
}

const bootStepLabels: Record<BootStep, string> = {
  idle: 'Waiting to start...',
  booting: 'Booting WebContainer',
  mounting: 'Mounting file system',
  installing: 'Installing dependencies',
  starting: 'Starting dev server',
  ready: 'Ready',
  error: 'Error occurred',
};

export function PreviewPanel({ 
  previewUrl, 
  bootStep, 
  error, 
  onRetry,
  onElementSelect,
  onElementHover,
  onHierarchyUpdate,
  isSelectionMode = true,
  onToggleSelectionMode,
  iframeRef: externalIframeRef,
  zoom = 100,
  deviceMode = 'web',
  isAnalysisMode = false,
}: PreviewPanelProps) {
  const internalIframeRef = useRef<HTMLIFrameElement>(null);
  const hasInjectedRef = useRef(false);
  // Use external ref if provided, otherwise use internal
  const iframeRef = externalIframeRef || internalIframeRef;
  const steps: BootStep[] = ['booting', 'mounting', 'installing', 'starting', 'ready'];
  
  const getStepClass = (step: BootStep) => {
    const currentIndex = steps.indexOf(bootStep);
    const stepIndex = steps.indexOf(step);
    
    if (bootStep === 'error') return 'boot-step pending';
    if (stepIndex < currentIndex) return 'boot-step completed';
    if (stepIndex === currentIndex) return 'boot-step active';
    return 'boot-step pending';
  };

  // Inject selection overlay script when iframe loads
  const handleIframeLoad = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe || hasInjectedRef.current) return;

    // Wait a bit for the app to hydrate
    setTimeout(() => {
      try {
        const iframeWindow = iframe.contentWindow;
        if (iframeWindow) {
          // Try to inject the selection overlay script directly
          // Note: This may fail for cross-origin iframes (WebContainer)
          // In that case, the script is injected via useWebContainer instead
          const script = iframeWindow.document.createElement('script');
          script.textContent = SELECTION_OVERLAY_SCRIPT;
          iframeWindow.document.body.appendChild(script);
          
          hasInjectedRef.current = true;
          console.log('[PreviewPanel] Selection overlay injected directly');
        }
      } catch (err) {
        // Cross-origin restriction - expected for WebContainer iframes
        // The scripts are already injected via useWebContainer into the project files
        console.log('[PreviewPanel] Using injected scripts (cross-origin iframe)');
        hasInjectedRef.current = true;
      }
    }, 1000);
  }, []);

  // Listen for messages from the preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data.type !== 'string') return;
      
      // Handle both VISUAL_EDITOR and LAYERS messages
      if (event.data.type.startsWith('VISUAL_EDITOR_')) {
        switch (event.data.type) {
          case 'VISUAL_EDITOR_SELECT':
            if (onElementSelect && event.data.payload) {
              onElementSelect(event.data.payload as SelectedElement);
            }
            break;
          
          case 'VISUAL_EDITOR_HOVER':
            if (onElementHover) {
              onElementHover(event.data.payload as SelectedElement | null);
            }
            break;
          
          case 'VISUAL_EDITOR_READY':
            console.log('[PreviewPanel] Selection overlay ready in preview');
            if (iframeRef.current?.contentWindow) {
              iframeRef.current.contentWindow.postMessage({
                type: 'VISUAL_EDITOR_SET_ENABLED',
                payload: isSelectionMode
              }, '*');
            }
            break;

          case 'VISUAL_EDITOR_STYLE_UPDATE_RESULT':
            // Log style update results for debugging
            const result = event.data.payload;
            if (result?.success) {
              console.log('[PreviewPanel] Style update SUCCESS:', {
                elementId: result.elementId,
                appliedCount: result.appliedCount
              });
            } else {
              console.warn('[PreviewPanel] Style update FAILED:', result?.error, result?.elementId);
            }
            break;
        }
      } else if (event.data.type === 'LAYERS_HIERARCHY_UPDATE') {
        if (onHierarchyUpdate) {
          onHierarchyUpdate(event.data.data);
        }
      } else if (event.data.type === 'IMAGE_PROXY_REQUEST') {
        // Handle image proxy requests from the preview iframe
        // This fetches external images through our server-side proxy and returns as data URL
        const { id, url } = event.data.payload || {};
        if (id && url && iframeRef.current?.contentWindow) {
          console.log('[PreviewPanel] Proxying image:', url);
          
          fetchImageAsDataUrl(url)
            .then((dataUrl) => {
              iframeRef.current?.contentWindow?.postMessage({
                type: 'IMAGE_PROXY_RESPONSE',
                payload: { id, success: true, dataUrl }
              }, '*');
              console.log('[PreviewPanel] Image proxied successfully');
            })
            .catch((err) => {
              console.warn('[PreviewPanel] Failed to proxy image:', url, err);
              iframeRef.current?.contentWindow?.postMessage({
                type: 'IMAGE_PROXY_RESPONSE',
                payload: { id, success: false, error: err.message }
              }, '*');
            });
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onElementSelect, onElementHover, onHierarchyUpdate, isSelectionMode]);

  // Update selection mode in iframe when it changes
  useEffect(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'VISUAL_EDITOR_SET_ENABLED',
        payload: isSelectionMode
      }, '*');
    }
  }, [isSelectionMode]);

  // Reset injection flag when URL changes
  useEffect(() => {
    hasInjectedRef.current = false;
  }, [previewUrl]);

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex-1 relative overflow-auto flex items-start justify-center bg-slate-900">
        {previewUrl ? (
          <div
            className="relative transition-transform duration-200"
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'top center',
              width: deviceMode === 'web' ? '100%' : (deviceMode === 'tablet' ? '768px' : '375px'),
            }}
          >
            <iframe
              ref={iframeRef}
              src={previewUrl}
              className="w-full h-screen border-0 bg-white"
              title="Preview"
              onLoad={handleIframeLoad}
              // WebContainer preview runs on a separate origin (*.webcontainer.io)
              // allow-same-origin: Required for the iframe content to access its own origin
              // allow-scripts: Required to run JavaScript
              // allow-popups-to-escape-sandbox: Allows popups to break out of sandbox (for OAuth, etc.)
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads"
              // Allow specific features the preview might need
              allow="cross-origin-isolated"
              style={{
                pointerEvents: isAnalysisMode ? 'none' : 'auto',
              }}
            />
            
            {/* Analysis Mode Overlay */}
            {isAnalysisMode && (
              <div
                className="absolute inset-0 pointer-events-auto"
                style={{
                  pointerEvents: 'auto',
                  backgroundColor: 'transparent',
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              />
            )}
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center space-y-6 max-w-md">
              {error ? (
                <>
                  <div className="w-16 h-16 mx-auto rounded-full bg-destructive/20 flex items-center justify-center">
                    <span className="text-2xl">⚠️</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-foreground mb-2">Failed to Start</h3>
                    <p className="text-sm text-muted-foreground mb-4">{error}</p>
                    <button
                      onClick={onRetry}
                      className="action-button action-button-primary"
                    >
                      Retry
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 mx-auto rounded-full bg-primary/20 flex items-center justify-center animate-pulse">
                    <span className="text-2xl">⚡</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-foreground mb-4">
                      {bootStepLabels[bootStep]}
                    </h3>
                    <div className="space-y-2 text-left">
                      {steps.map((step) => (
                        <div key={step} className={getStepClass(step)}>
                          <div className={`w-2 h-2 rounded-full ${
                            getStepClass(step).includes('completed') ? 'bg-success' :
                            getStepClass(step).includes('active') ? 'bg-primary animate-pulse' :
                            'bg-muted'
                          }`} />
                          <span>{bootStepLabels[step]}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
