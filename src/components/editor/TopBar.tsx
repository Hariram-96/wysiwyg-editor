import { useCallback } from 'react';
import { FolderOpen, Download, Upload, Package, GitBranch, Play, Square } from 'lucide-react';
import type { BootStep } from '@/hooks/useWebContainer';
import { RefreshCw, Maximize2, ZoomIn, ZoomOut, Monitor, MousePointer2, MousePointer, Tablet, Smartphone, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';

export type DeviceMode = 'web' | 'tablet' | 'mobile';

interface TopBarProps {
  projectName: string;
  bootStep: BootStep;
  isRunning: boolean;
  onStop: () => void;
  onRestart: () => Promise<void>;
  iframeRef?: React.RefObject<HTMLIFrameElement>;
  isSelectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
  deviceMode?: DeviceMode;
  onDeviceModeChange?: (mode: DeviceMode) => void;
  isAnalysisMode?: boolean;
  onAnalysisModeToggle?: () => void;
}

export function TopBar({ 
  projectName, 
  bootStep, 
  isRunning, 
  onStop, 
  onRestart, 
  iframeRef, 
  isSelectionMode = true, 
  onToggleSelectionMode,
  zoom = 100,
  onZoomChange,
  deviceMode = 'web',
  onDeviceModeChange,
  isAnalysisMode = false,
  onAnalysisModeToggle,
}: TopBarProps) {
  const getStatusText = () => {
    switch (bootStep) {
      case 'idle': return 'Idle';
      case 'booting': return 'Booting...';
      case 'mounting': return 'Mounting...';
      case 'installing': return 'Installing...';
      case 'starting': return 'Starting...';
      case 'ready': return isRunning ? 'Running' : 'Stopped';
      case 'error': return 'Error';
      default: return 'Unknown';
    }
  };

  const getStatusDotClass = () => {
    if (bootStep === 'error') return 'status-dot stopped';
    if (bootStep === 'ready' && isRunning) return 'status-dot running';
    if (['booting', 'mounting', 'installing', 'starting'].includes(bootStep)) {
      return 'status-dot loading';
    }
    return 'status-dot stopped';
  };

  const handleRefresh = useCallback(() => {
    if (iframeRef?.current) {
      iframeRef.current.src = iframeRef.current.src;
    }
  }, [iframeRef]);

  const ZOOM_STEP = 10;
  const MIN_ZOOM = 50;
  const MAX_ZOOM = 200;

  const DEVICE_MODES = [
    { id: 'web', label: 'Desktop', icon: Monitor, width: '100%' },
    { id: 'tablet', label: 'Tablet', icon: Tablet, width: '768px' },
    { id: 'mobile', label: 'Mobile', icon: Smartphone, width: '375px' },
  ] as const;

  const handleZoomIn = useCallback(() => {
    onZoomChange?.(Math.min(zoom + ZOOM_STEP, MAX_ZOOM));
  }, [zoom, onZoomChange]);

  const handleZoomOut = useCallback(() => {
    onZoomChange?.(Math.max(zoom - ZOOM_STEP, MIN_ZOOM));
  }, [zoom, onZoomChange]);

  const handleZoomReset = useCallback(() => {
    onZoomChange?.(100);
  }, [onZoomChange]);

  return (
    <header className="h-12 flex items-center justify-between px-4 bg-panel-header border-b border-panel-border">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-foreground">Visual Code Editor</span>
        </div>
        
        <div className="h-4 w-px bg-border" />
        
        <span className="text-sm text-muted-foreground">{projectName}</span>
      </div>
      <div className="h-10 flex items-center justify-between px-3 bg-panel-header border-b border-panel-border">
        {/* Device Mode Toggles */}
        <div className="flex items-center gap-2">
          {DEVICE_MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => onDeviceModeChange?.(id as DeviceMode)}
              className={cn(
                'p-2 rounded transition-colors',
                deviceMode === id
                  ? 'bg-slate-600 text-blue-400'
                  : 'text-slate-400 hover:text-slate-300 hover:bg-slate-700'
              )}
              title={label}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-3 bg-slate-700 rounded px-3 py-1.5 mx-3">
          <button
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM}
            className="p-1 text-slate-400 hover:text-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="Zoom Out"
          >
            <ZoomOut size={16} />
          </button>

          <div className="w-12 text-center">
            <span className="text-sm font-medium text-slate-300">{zoom}%</span>
          </div>

          <button
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM}
            className="p-1 text-slate-400 hover:text-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title="Zoom In"
          >
            <ZoomIn size={16} />
          </button>

          <div className="w-px h-4 bg-slate-600 mx-1" />

          <button
            onClick={handleZoomReset}
            className="px-2 py-0.5 text-xs text-slate-400 hover:text-slate-300 hover:bg-slate-600 rounded transition-colors"
            title="Reset Zoom"
          >
            Reset
          </button>
        </div>

        {/* Analysis Mode Toggle */}
        <button
          onClick={onAnalysisModeToggle}
          className={cn(
            'p-2 rounded transition-colors',
            isAnalysisMode
              ? 'bg-slate-600 text-blue-400'
              : 'text-slate-400 hover:text-slate-300 hover:bg-slate-700'
          )}
          title={isAnalysisMode ? 'Analysis mode enabled' : 'Analysis mode disabled'}
        >
          <Eye size={18} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 text-sm">
          <div className={getStatusDotClass()} />
          <span className="text-muted-foreground">{getStatusText()}</span>
        </div>
        
        <div className="h-4 w-px bg-border mx-2" />
        
        {isRunning ? (
          <button 
            onClick={onStop}
            className="action-button action-button-primary flex items-center gap-1.5"
          >
            <Square className="w-3.5 h-3.5" />
            Stop
          </button>
        ) : (
          <button 
            onClick={onRestart}
            disabled={['booting', 'mounting', 'installing', 'starting'].includes(bootStep)}
            className="action-button action-button-primary flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Play className="w-3.5 h-3.5" />
            Start
          </button>
        )}
      </div>
    </header>
  );
}
