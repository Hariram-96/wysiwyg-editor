import { useCallback } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Monitor, Tablet, Smartphone, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';

export type DeviceMode = 'web' | 'tablet' | 'mobile';

interface PreviewToolbarProps {
  zoom: number;
  onZoomChange: (zoom: number) => void;
  deviceMode: DeviceMode;
  onDeviceModeChange: (mode: DeviceMode) => void;
  isAnalysisMode: boolean;
  onAnalysisModeToggle: () => void;
}

const ZOOM_STEP = 10;
const MIN_ZOOM = 50;
const MAX_ZOOM = 200;

const DEVICE_MODES = [
  { id: 'web', label: 'Desktop', icon: Monitor, width: '100%' },
  { id: 'tablet', label: 'Tablet', icon: Tablet, width: '768px' },
  { id: 'mobile', label: 'Mobile', icon: Smartphone, width: '375px' },
] as const;

export function PreviewToolbar({
  zoom,
  onZoomChange,
  deviceMode,
  onDeviceModeChange,
  isAnalysisMode,
  onAnalysisModeToggle,
}: PreviewToolbarProps) {
  const handleZoomIn = useCallback(() => {
    onZoomChange(Math.min(zoom + ZOOM_STEP, MAX_ZOOM));
  }, [zoom, onZoomChange]);

  const handleZoomOut = useCallback(() => {
    onZoomChange(Math.max(zoom - ZOOM_STEP, MIN_ZOOM));
  }, [zoom, onZoomChange]);

  const handleZoomReset = useCallback(() => {
    onZoomChange(100);
  }, [onZoomChange]);

  return (
    <div className="h-12 flex items-center justify-between px-4 bg-slate-800 border-b border-slate-700">
      {/* Left: Device Mode Toggles */}
      <div className="flex items-center gap-2">
        {DEVICE_MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onDeviceModeChange(id as DeviceMode)}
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

      {/* Center: Zoom Controls */}
      <div className="flex items-center gap-3 bg-slate-700 rounded px-3 py-1.5">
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

      {/* Right: Analysis Mode Toggle */}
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
  );
}
