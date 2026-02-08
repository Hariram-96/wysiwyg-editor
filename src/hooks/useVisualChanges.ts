import { useState, useCallback, useRef } from 'react';

/**
 * Represents a tracked change from the visual editor.
 * All changes are keyed by the element's data-id attribute.
 */
export interface VisualChange {
  /** The unique data-id from the DOM element */
  elementId: string;
  /** Source file path from data-filepath attribute */
  filePath: string;
  /** Component name from data-componentname attribute */
  componentName: string;
  /** HTML tag name */
  tagName: string;
  /** Type of change */
  type: 'style' | 'text' | 'attribute';
  /** The property that changed (e.g., 'color', 'textContent', 'className') */
  property: string;
  /** Original value before change */
  originalValue: string;
  /** New value after change */
  newValue: string;
  /** Timestamp of the change */
  timestamp: number;
}

/**
 * Represents an element's tracking info derived from DOM data attributes
 */
export interface ElementTrackingInfo {
  elementId: string;
  filePath: string;
  componentName: string;
  tagName: string;
}

export interface UseVisualChangesReturn {
  /** Map of all pending changes, keyed by elementId */
  pendingChanges: Map<string, VisualChange[]>;
  /** Number of unsaved changes */
  changeCount: number;
  /** Whether there are unsaved changes */
  hasUnsavedChanges: boolean;
  /** Track a style change */
  trackStyleChange: (
    trackingInfo: ElementTrackingInfo,
    property: string,
    originalValue: string,
    newValue: string
  ) => void;
  /** Track a text content change */
  trackTextChange: (
    trackingInfo: ElementTrackingInfo,
    originalText: string,
    newText: string
  ) => void;
  /** Get all changes for a specific file path */
  getChangesForFile: (filePath: string) => VisualChange[];
  /** Get all unique file paths with changes */
  getChangedFilePaths: () => string[];
  /** Clear all pending changes */
  clearChanges: () => void;
  /** Clear changes for a specific element */
  clearElementChanges: (elementId: string) => void;
  /** Get consolidated changes (latest value for each property) */
  getConsolidatedChanges: () => Map<string, Map<string, VisualChange>>;
  /** Export all changes as a flat array */
  exportChanges: () => VisualChange[];
}

/**
 * Hook to track all visual changes made in the WYSIWYG editor.
 * Changes are stored keyed by element data-id for efficient lookup and updates.
 */
export function useVisualChanges(): UseVisualChangesReturn {
  // Map: elementId -> array of changes for that element
  const [pendingChanges, setPendingChanges] = useState<Map<string, VisualChange[]>>(new Map());
  
  // Keep a ref for fast access in callbacks without triggering re-renders
  const changesRef = useRef<Map<string, VisualChange[]>>(new Map());

  /**
   * Track a style change for an element
   */
  const trackStyleChange = useCallback((
    trackingInfo: ElementTrackingInfo,
    property: string,
    originalValue: string,
    newValue: string
  ) => {
    const { elementId, filePath, componentName, tagName } = trackingInfo;
    
    if (!elementId || !filePath) {
      console.warn('[useVisualChanges] Missing required tracking info', trackingInfo);
      return;
    }

    // Skip if value hasn't actually changed
    if (originalValue === newValue) {
      return;
    }

    const change: VisualChange = {
      elementId,
      filePath,
      componentName,
      tagName,
      type: 'style',
      property,
      originalValue,
      newValue,
      timestamp: Date.now(),
    };

    setPendingChanges(prev => {
      const next = new Map(prev);
      const elementChanges = next.get(elementId) || [];
      
      // Check if we already have a change for this property
      const existingIndex = elementChanges.findIndex(
        c => c.type === 'style' && c.property === property
      );
      
      if (existingIndex >= 0) {
        // Update existing change with new value, keep original
        const updated = [...elementChanges];
        updated[existingIndex] = {
          ...updated[existingIndex],
          newValue,
          timestamp: Date.now(),
        };
        next.set(elementId, updated);
      } else {
        // Add new change
        next.set(elementId, [...elementChanges, change]);
      }
      
      changesRef.current = next;
      return next;
    });

    console.log('[useVisualChanges] Tracked style change:', {
      elementId,
      property,
      newValue,
    });
  }, []);

  /**
   * Track a text content change for an element
   */
  const trackTextChange = useCallback((
    trackingInfo: ElementTrackingInfo,
    originalText: string,
    newText: string
  ) => {
    const { elementId, filePath, componentName, tagName } = trackingInfo;
    
    if (!elementId || !filePath) {
      console.warn('[useVisualChanges] Missing required tracking info', trackingInfo);
      return;
    }

    // Skip if text hasn't actually changed
    if (originalText === newText) {
      return;
    }

    const change: VisualChange = {
      elementId,
      filePath,
      componentName,
      tagName,
      type: 'text',
      property: 'textContent',
      originalValue: originalText,
      newValue: newText,
      timestamp: Date.now(),
    };

    setPendingChanges(prev => {
      const next = new Map(prev);
      const elementChanges = next.get(elementId) || [];
      
      // Check if we already have a text change for this element
      const existingIndex = elementChanges.findIndex(c => c.type === 'text');
      
      if (existingIndex >= 0) {
        // Update existing text change
        const updated = [...elementChanges];
        updated[existingIndex] = {
          ...updated[existingIndex],
          newValue: newText,
          timestamp: Date.now(),
        };
        next.set(elementId, updated);
      } else {
        // Add new text change
        next.set(elementId, [...elementChanges, change]);
      }
      
      changesRef.current = next;
      return next;
    });

    console.log('[useVisualChanges] Tracked text change:', {
      elementId,
      newText: newText.slice(0, 50) + (newText.length > 50 ? '...' : ''),
    });
  }, []);

  /**
   * Get all changes for a specific file path
   */
  const getChangesForFile = useCallback((filePath: string): VisualChange[] => {
    const allChanges: VisualChange[] = [];
    
    changesRef.current.forEach((changes) => {
      changes.forEach(change => {
        // Normalize paths for comparison
        const normalizedChangePath = change.filePath.startsWith('/') 
          ? change.filePath.slice(1) 
          : change.filePath;
        const normalizedTargetPath = filePath.startsWith('/') 
          ? filePath.slice(1) 
          : filePath;
        
        if (normalizedChangePath === normalizedTargetPath) {
          allChanges.push(change);
        }
      });
    });
    
    return allChanges;
  }, []);

  /**
   * Get all unique file paths that have pending changes
   */
  const getChangedFilePaths = useCallback((): string[] => {
    const filePaths = new Set<string>();
    
    changesRef.current.forEach((changes) => {
      changes.forEach(change => {
        filePaths.add(change.filePath);
      });
    });
    
    return Array.from(filePaths);
  }, []);

  /**
   * Clear all pending changes
   */
  const clearChanges = useCallback(() => {
    setPendingChanges(new Map());
    changesRef.current = new Map();
    console.log('[useVisualChanges] Cleared all changes');
  }, []);

  /**
   * Clear changes for a specific element
   */
  const clearElementChanges = useCallback((elementId: string) => {
    setPendingChanges(prev => {
      const next = new Map(prev);
      next.delete(elementId);
      changesRef.current = next;
      return next;
    });
  }, []);

  /**
   * Get consolidated changes - returns the latest value for each property per element
   * Map: elementId -> Map: property -> VisualChange
   */
  const getConsolidatedChanges = useCallback((): Map<string, Map<string, VisualChange>> => {
    const consolidated = new Map<string, Map<string, VisualChange>>();
    
    changesRef.current.forEach((changes, elementId) => {
      const elementMap = new Map<string, VisualChange>();
      
      // Sort by timestamp so latest values win
      const sortedChanges = [...changes].sort((a, b) => a.timestamp - b.timestamp);
      
      sortedChanges.forEach(change => {
        const key = change.type === 'text' ? 'textContent' : change.property;
        elementMap.set(key, change);
      });
      
      consolidated.set(elementId, elementMap);
    });
    
    return consolidated;
  }, []);

  /**
   * Export all changes as a flat array for saving
   */
  const exportChanges = useCallback((): VisualChange[] => {
    const allChanges: VisualChange[] = [];
    
    changesRef.current.forEach((changes) => {
      allChanges.push(...changes);
    });
    
    return allChanges;
  }, []);

  // Calculate change count
  let changeCount = 0;
  pendingChanges.forEach((changes) => {
    changeCount += changes.length;
  });

  return {
    pendingChanges,
    changeCount,
    hasUnsavedChanges: changeCount > 0,
    trackStyleChange,
    trackTextChange,
    getChangesForFile,
    getChangedFilePaths,
    clearChanges,
    clearElementChanges,
    getConsolidatedChanges,
    exportChanges,
  };
}
