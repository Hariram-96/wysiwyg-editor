import { useState, useCallback, useRef, useEffect } from 'react';

/**
 * Represents a layer (element/component) in the rendered tree
 */
export interface LayerNode {
  id: string; // data-id from element
  componentName: string; // data-componentName
  filePath: string; // data-filePath
  tagName: string; // HTML tag name
  children: LayerNode[];
  isExpanded: boolean;
  isSelected: boolean;
}

export interface UseLayersPanelReturn {
  layers: LayerNode[];
  selectedLayerId: string | null;
  expandedLayerIds: Set<string>;
  selectLayer: (layerId: string) => void;
  toggleLayerExpanded: (layerId: string) => void;
  updateLayersFromDOM: (domData: any) => void;
  clearLayers: () => void;
}

/**
 * Convert a flat list of elements with parent-child relationships
 * into a nested tree structure based on data-id
 */
function buildLayerTreeFromDOM(elements: any[]): LayerNode[] {
  if (!elements || elements.length === 0) return [];

  const nodeMap = new Map<string, LayerNode>();

  // Create all nodes first
  elements.forEach((el) => {
    if (!nodeMap.has(el.id)) {
      nodeMap.set(el.id, {
        id: el.id,
        componentName: el.componentName || 'Unknown',
        filePath: el.filePath || '/src/App.tsx',
        tagName: el.tagName || 'div',
        children: [],
        isExpanded: false,
        isSelected: false,
      });
    }
  });

  const roots: LayerNode[] = [];

  // Build parent-child relationships
  elements.forEach((el) => {
    const node = nodeMap.get(el.id);
    if (!node) return;

    if (el.parentId && nodeMap.has(el.parentId)) {
      const parent = nodeMap.get(el.parentId)!;
      parent.children.push(node);
    } else {
      // No parent or parent not found, add as root
      roots.push(node);
    }
  });

  return roots;
}

/**
 * Find a node in the tree by ID
 */
function findNodeById(nodes: LayerNode[], id: string): LayerNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNodeById(node.children, id);
    if (found) return found;
  }
  return null;
}

/**
 * Update selection state in tree
 */
function updateSelectionInTree(nodes: LayerNode[], selectedId: string | null): LayerNode[] {
  return nodes.map((node) => ({
    ...node,
    isSelected: node.id === selectedId,
    children: updateSelectionInTree(node.children, selectedId),
  }));
}

export function useLayersPanel(): UseLayersPanelReturn {
  const [layers, setLayers] = useState<LayerNode[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [expandedLayerIds, setExpandedLayerIds] = useState<Set<string>>(new Set());
  const layersRef = useRef<LayerNode[]>([]);

  const selectLayer = useCallback((layerId: string) => {
    setSelectedLayerId(layerId);
    setLayers((prev) => updateSelectionInTree(prev, layerId));
  }, []);

  const toggleLayerExpanded = useCallback((layerId: string) => {
    setExpandedLayerIds((prev) => {
      const next = new Set(prev);
      if (next.has(layerId)) {
        next.delete(layerId);
      } else {
        next.add(layerId);
      }
      return next;
    });
  }, []);

  const updateLayersFromDOM = useCallback((domData: any) => {
    try {
      if (!domData || !Array.isArray(domData.elements)) return;

      const tree = buildLayerTreeFromDOM(domData.elements);
      layersRef.current = tree;

      // Update with selection state
      const updatedTree = updateSelectionInTree(tree, selectedLayerId);
      setLayers(updatedTree);
    } catch (error) {
      console.error('[useLayersPanel] Error building tree:', error);
    }
  }, [selectedLayerId]);

  const clearLayers = useCallback(() => {
    setLayers([]);
    setSelectedLayerId(null);
    setExpandedLayerIds(new Set());
    layersRef.current = [];
  }, []);

  return {
    layers,
    selectedLayerId,
    expandedLayerIds,
    selectLayer,
    toggleLayerExpanded,
    updateLayersFromDOM,
    clearLayers,
  };
}
