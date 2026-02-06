import React, { useState } from 'react';
import { ChevronRight, ChevronDown, FileText } from 'lucide-react';
import { LayerNode } from '@/hooks/useLayersPanel';
import { cn } from '@/lib/utils';

export interface LayersPanelProps {
  layers: LayerNode[];
  selectedLayerId: string | null;
  expandedLayerIds: Set<string>;
  onSelectLayer: (layerId: string, filePath: string) => void;
  onToggleExpanded: (layerId: string) => void;
}

/**
 * Single layer item in the tree
 */
const LayerItem: React.FC<{
  node: LayerNode;
  level: number;
  isExpanded: boolean;
  isSelected: boolean;
  expandedLayerIds: Set<string>;
  onSelect: (layerId: string, filePath: string) => void;
  onToggleExpanded: (layerId: string) => void;
}> = ({
  node,
  level,
  isExpanded,
  isSelected,
  expandedLayerIds,
  onSelect,
  onToggleExpanded,
}) => {
  const hasChildren = node.children && node.children.length > 0;
  const indent = level * 16;

  return (
    <div key={node.id} className="select-none">
      <div
        className={cn(
          'flex items-center gap-1 px-2 py-1.5 text-sm cursor-pointer group',
          'hover:bg-slate-700 transition-colors',
          isSelected && 'bg-blue-600 text-white'
        )}
        style={{ paddingLeft: `${8 + indent}px` }}
        onClick={() => onSelect(node.id, node.filePath)}
      >
        {/* Expand/Collapse Toggle */}
        {hasChildren ? (
          <button
            className="flex-shrink-0 p-0.5 hover:bg-slate-600 rounded"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpanded(node.id);
            }}
          >
            {isExpanded ? (
              <ChevronDown size={14} className="text-slate-400" />
            ) : (
              <ChevronRight size={14} className="text-slate-400" />
            )}
          </button>
        ) : (
          <div className="w-5" />
        )}

        {/* Icon */}
        <FileText size={14} className="flex-shrink-0 text-slate-400" />

        {/* Label */}
        <span
          className={cn(
            'flex-1 font-medium truncate',
            isSelected ? 'text-white' : 'text-slate-200'
          )}
          title={`${node.componentName}`}
        >
          {node.componentName}
        </span>

        {/* Tag hint (subtle) */}
        {node.tagName && (
          <span className={cn('text-xs flex-shrink-0', isSelected ? 'text-blue-100' : 'text-slate-500')}>
            {node.tagName}
          </span>
        )}
      </div>

      {/* Children */}
      {hasChildren && isExpanded && (
        <div>
          {node.children.map((child) => (
            <LayerItem
              key={child.id}
              node={child}
              level={level + 1}
              isExpanded={expandedLayerIds.has(child.id)}
              isSelected={child.isSelected}
              expandedLayerIds={expandedLayerIds}
              onSelect={onSelect}
              onToggleExpanded={onToggleExpanded}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Layers panel showing the rendered component hierarchy
 */
export const LayersPanel: React.FC<LayersPanelProps> = ({
  layers,
  selectedLayerId,
  expandedLayerIds,
  onSelectLayer,
  onToggleExpanded,
}) => {
  return (
    <div className="flex-1 flex flex-col bg-slate-900 border-r border-slate-700 min-w-0">
      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {layers.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-slate-400 text-xs">
            <p>No layers available</p>
          </div>
        ) : (
          <div className="py-1">
            {layers.map((layer) => (
              <LayerItem
                key={layer.id}
                node={layer}
                level={0}
                isExpanded={expandedLayerIds.has(layer.id)}
                isSelected={layer.isSelected}
                expandedLayerIds={expandedLayerIds}
                onSelect={onSelectLayer}
                onToggleExpanded={onToggleExpanded}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
