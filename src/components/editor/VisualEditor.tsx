import { useState, useCallback, useRef } from 'react';
import { Files, Layers as LayersIcon, X } from 'lucide-react';
import { useWebContainer } from '@/hooks/useWebContainer';
import { useElementSelection, type SelectedElement } from '@/hooks/useElementSelection';
import { useLayersPanel } from '@/hooks/useLayersPanel';
import { TopBar } from './TopBar';
import { FileExplorer } from './FileExplorer';
import { LayersPanel } from './LayersPanel';
import { PreviewPanel, type DeviceMode } from './PreviewPanel';
import { CodeEditor } from './CodeEditor';
import { DesignPanel } from './DesignPanel';
import { ConsolePanel } from './ConsolePanel';

interface OpenFile {
  path: string;
  content: string;
}

type SidebarPanel = 'explorer' | 'layers' | null;
type FooterPanel = 'console' | 'code' | null;

export function VisualEditor() {
  const {
    bootStep,
    previewUrl,
    error,
    logs,
    isRunning,
    restart,
    stop,
    updateFile,
    projectCode,
  } = useWebContainer();

  // Element selection state for WYSIWYG editing
  const {
    selectedElement,
    isSelectionMode,
    selectElement,
    hoverElement,
    clearSelection,
    toggleSelectionMode,
  } = useElementSelection();

  // Layers panel state
  const {
    layers,
    selectedLayerId,
    expandedLayerIds,
    selectLayer,
    toggleLayerExpanded,
    updateLayersFromDOM,
    clearLayers,
  } = useLayersPanel();

  // Sidebar panel state - can be null (no panel open), 'explorer', or 'layers'
  const [openPanel, setOpenPanel] = useState<SidebarPanel>('explorer');

  // Ref for preview iframe (for refresh functionality)
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Preview toolbar state - zoom, device mode, analysis mode
  const [zoom, setZoom] = useState(100);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('web');
  const [isAnalysisMode, setIsAnalysisMode] = useState(false);

  // Toggle handler for sidebar panels
  const toggleSidebarPanel = useCallback((panel: 'explorer' | 'layers') => {
    setOpenPanel(prev => (prev === panel ? null : panel));
  }, []);

  // Footer panel state - can be null (no panel open), 'console', or 'code'
  const [footerPanel, setFooterPanel] = useState<FooterPanel>('console');

  // Toggle handler for footer panels
  const toggleFooterPanel = useCallback((panel: 'console' | 'code') => {
    setFooterPanel(prev => (prev === panel ? null : panel));
  }, []);

  // Close footer panel entirely
  const closeFooterPanel = useCallback(() => {
    setFooterPanel(null);
  }, []);

  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<string[]>(logs);

  // Sync logs from WebContainer
  useState(() => {
    setConsoleLogs(logs);
  });

  const handleFileSelect = useCallback((path: string, content: string) => {
    setOpenFiles(prev => {
      const exists = prev.find(f => f.path === path);
      if (exists) {
        return prev;
      }
      return [...prev, { path, content }];
    });
    setActiveFile(path);
  }, []);

  const handleFileChange = useCallback(async (path: string, content: string) => {
    setOpenFiles(prev => prev.map(f => 
      f.path === path ? { ...f, content } : f
    ));
    
    try {
      await updateFile(path, content);
    } catch (err) {
      console.error('Failed to update file:', err);
    }
  }, [updateFile]);

  const handleFileClose = useCallback((path: string) => {
    setOpenFiles(prev => {
      const newFiles = prev.filter(f => f.path !== path);
      if (activeFile === path && newFiles.length > 0) {
        setActiveFile(newFiles[newFiles.length - 1].path);
      } else if (newFiles.length === 0) {
        setActiveFile(null);
      }
      return newFiles;
    });
  }, [activeFile]);

  const handleFileTabSelect = useCallback((path: string) => {
    setActiveFile(path);
  }, []);

  // Handle element selection from preview
  const handleElementSelect = useCallback((element: SelectedElement) => {
    selectElement(element);
    
    // If the element has a file path, try to open it
    if (element.filePath && projectCode) {
      // Normalize the file path (remove leading slash if present)
      const normalizedPath = element.filePath.startsWith('/') 
        ? element.filePath.slice(1) 
        : element.filePath;
      
      // Find the file in the project structure
      const findFileContent = (
        files: Record<string, any>,
        targetPath: string,
        currentPath: string = ''
      ): string | null => {
        for (const [name, node] of Object.entries(files)) {
          const fullPath = currentPath ? `${currentPath}/${name}` : name;
          
          if (node.type === 'file' && fullPath === targetPath) {
            return node.content || '';
          }
          
          if (node.type === 'directory' && node.children) {
            const found = findFileContent(node.children, targetPath, fullPath);
            if (found !== null) return found;
          }
        }
        return null;
      };
      
      const content = findFileContent(projectCode.files, normalizedPath);
      if (content !== null) {
        handleFileSelect(normalizedPath, content);
      }
    }
  }, [selectElement, projectCode, handleFileSelect]);

  // Handle opening file from design panel
  const handleOpenFileFromDesign = useCallback((filePath: string) => {
    if (projectCode) {
      const findFileContent = (
        files: Record<string, any>,
        targetPath: string,
        currentPath: string = ''
      ): string | null => {
        for (const [name, node] of Object.entries(files)) {
          const fullPath = currentPath ? `${currentPath}/${name}` : name;
          
          if (node.type === 'file' && fullPath === targetPath) {
            return node.content || '';
          }
          
          if (node.type === 'directory' && node.children) {
            const found = findFileContent(node.children, targetPath, fullPath);
            if (found !== null) return found;
          }
        }
        return null;
      };
      
      const content = findFileContent(projectCode.files, filePath);
      if (content !== null) {
        handleFileSelect(filePath, content);
      }
    }
  }, [projectCode, handleFileSelect]);

  // Handle style updates from the Design Panel - uses postMessage for cross-origin iframe
  const handleStyleUpdate = useCallback(
    (elementId: string, styles: Record<string, string>) => {
      // Validate inputs
      if (!elementId || !styles || Object.keys(styles).length === 0) {
        console.warn('[VisualEditor] handleStyleUpdate: Invalid inputs', { elementId, styles });
        return;
      }

      if (!iframeRef.current) {
        console.warn('[VisualEditor] handleStyleUpdate: No iframe ref');
        return;
      }

      const iframeWindow = iframeRef.current.contentWindow;
      if (!iframeWindow) {
        console.warn('[VisualEditor] handleStyleUpdate: No iframe contentWindow');
        return;
      }

      console.log('[VisualEditor] Sending style update via postMessage:', {
        elementId,
        styles
      });

      // Send style update to iframe via postMessage (cross-origin safe)
      iframeWindow.postMessage({
        type: 'VISUAL_EDITOR_UPDATE_STYLES',
        payload: {
          elementId,
          styles
        }
      }, '*');
    },
    [iframeRef]
  );

  const handleClearConsole = useCallback(() => {
    setConsoleLogs([]);
  }, []);

  // Handle hierarchy updates from preview
  const handleHierarchyUpdate = useCallback((data: any) => {
    updateLayersFromDOM(data);
  }, [updateLayersFromDOM]);

  // Handle layer selection
  const handleSelectLayer = useCallback((layerId: string, filePath: string) => {
    selectLayer(layerId);
    
    // Open the file in editor if it has a path
    if (filePath && projectCode) {
      const normalizedPath = filePath.startsWith('/') ? filePath.slice(1) : filePath;
      const findFileContent = (
        files: Record<string, any>,
        targetPath: string,
        currentPath: string = ''
      ): string | null => {
        for (const [name, node] of Object.entries(files)) {
          const fullPath = currentPath ? `${currentPath}/${name}` : name;
          if (node.type === 'file' && fullPath === targetPath) {
            return node.content || '';
          }
          if (node.type === 'directory' && node.children) {
            const found = findFileContent(node.children, targetPath, fullPath);
            if (found !== null) return found;
          }
        }
        return null;
      };
      
      const content = findFileContent(projectCode.files, normalizedPath);
      if (content !== null) {
        handleFileSelect(normalizedPath, content);
      }
    }
  }, [selectLayer, projectCode, handleFileSelect]);

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <TopBar
        projectName={projectCode?.name || 'boilerplate'}
        bootStep={bootStep}
        isRunning={isRunning}
        onStop={stop}
        onRestart={restart}
        iframeRef={iframeRef}
        isSelectionMode={isSelectionMode}
        onToggleSelectionMode={toggleSelectionMode}
        zoom={zoom}
        onZoomChange={setZoom}
        deviceMode={deviceMode}
        onDeviceModeChange={setDeviceMode}
        isAnalysisMode={isAnalysisMode}
        onAnalysisModeToggle={() => setIsAnalysisMode(!isAnalysisMode)}
      />
      
      <div className="flex-1 flex overflow-hidden">
        {/* VS Code-style Icon Bar */}
        <div className="w-12 flex-shrink-0 bg-slate-800 border-r border-slate-700 flex flex-col items-center gap-1">
          {/* Explorer Icon */}
          <button
            onClick={() => toggleSidebarPanel('explorer')}
            className={`p-3 rounded transition-colors ${
              openPanel === 'explorer'
                ? 'bg-slate-700 text-blue-400'
                : 'text-slate-400 hover:text-slate-300 hover:bg-slate-700'
            }`}
            title="Explorer"
          >
            <Files size={20} />
          </button>

          {/* Layers Icon */}
          <button
            onClick={() => toggleSidebarPanel('layers')}
            className={`p-3 rounded transition-colors ${
              openPanel === 'layers'
                ? 'bg-slate-700 text-blue-400'
                : 'text-slate-400 hover:text-slate-300 hover:bg-slate-700'
            }`}
            title="Layers"
          >
            <LayersIcon size={20} />
          </button>
        </div>

        {/* Main Sidebar Panel */}
        {openPanel && (
          <div className="w-64 flex-shrink-0 border-r border-panel-border flex flex-col bg-slate-900">
            {/* Panel Content */}
            <div className="flex-1 overflow-hidden">
              {/* File Explorer Panel */}
              {openPanel === 'explorer' && (
                <div className="h-full overflow-hidden">
                  {projectCode ? (
                    <FileExplorer
                      files={projectCode.files}
                      activeFile={activeFile}
                      onFileSelect={handleFileSelect}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                      Loading files...
                    </div>
                  )}
                </div>
              )}

              {/* Layers Panel */}
              {openPanel === 'layers' && (
                <div className="h-full overflow-hidden">
                  <LayersPanel
                    layers={layers}
                    selectedLayerId={selectedLayerId}
                    expandedLayerIds={expandedLayerIds}
                    onSelectLayer={handleSelectLayer}
                    onToggleExpanded={toggleLayerExpanded}
                  />
                </div>
              )}
            </div>
          </div>
        )}
        
        {/* Center - Preview and Footer */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Preview Panel - Always Full Screen Above Footer */}
          <div className={`${footerPanel ? 'flex-1' : 'h-full'} border-b border-panel-border overflow-hidden`}>
            <PreviewPanel
              previewUrl={previewUrl}
              bootStep={bootStep}
              error={error}
              onRetry={restart}
              onElementSelect={handleElementSelect}
              onElementHover={hoverElement}
              onHierarchyUpdate={handleHierarchyUpdate}
              isSelectionMode={isSelectionMode}
              onToggleSelectionMode={toggleSelectionMode}
              iframeRef={iframeRef}
              zoom={zoom}
              deviceMode={deviceMode}
              isAnalysisMode={isAnalysisMode}
            />
          </div>
          
          {/* VS Code-style Footer Panel - Only Shows When Activated */}
          <div className="flex flex-col bg-slate-900">
            {/* Footer Tab Headers - Always Visible */}
            <div className="flex items-center bg-slate-800 border-t border-slate-700">
              {/* Console Tab */}
              <button
                onClick={() => toggleFooterPanel('console')}
                className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 ${
                  footerPanel === 'console'
                    ? 'border-blue-500 text-blue-400 bg-slate-700'
                    : 'border-transparent text-slate-400 hover:text-slate-300'
                }`}
              >
                Console
              </button>

              {/* Code Tab */}
              <button
                onClick={() => toggleFooterPanel('code')}
                className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 ${
                  footerPanel === 'code'
                    ? 'border-blue-500 text-blue-400 bg-slate-700'
                    : 'border-transparent text-slate-400 hover:text-slate-300'
                }`}
              >
                Code Editor
              </button>

              {/* Close Button - Only Show When Panel Open */}
              {footerPanel && (
                <div className="ml-auto pr-2">
                  <button
                    onClick={closeFooterPanel}
                    className="p-1 text-slate-400 hover:text-slate-300 hover:bg-slate-700 rounded transition-colors"
                    title="Close panel"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
            </div>

            {/* Footer Content - Only Show When Panel Active */}
            {footerPanel && (
              <div className="h-64 overflow-hidden border-t border-slate-700">
                {/* Console Panel */}
                {footerPanel === 'console' && (
                  <div className="h-full overflow-hidden">
                    <ConsolePanel 
                      logs={logs}
                      onClear={handleClearConsole}
                    />
                  </div>
                )}

                {/* Code Editor Panel */}
                {footerPanel === 'code' && (
                  <div className="h-full overflow-hidden">
                    <CodeEditor
                      openFiles={openFiles}
                      activeFile={activeFile}
                      onFileChange={handleFileChange}
                      onFileClose={handleFileClose}
                      onFileSelect={handleFileTabSelect}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        
        {/* Right Sidebar - Design Panel */}
        <div className="w-[23vw] flex-shrink-0 border-l border-panel-border">
          <DesignPanel 
            selectedElement={selectedElement}
            onClearSelection={clearSelection}
            onOpenFile={handleOpenFileFromDesign}
            onStyleUpdate={handleStyleUpdate}
          />
        </div>
      </div>
    </div>
  );
}
