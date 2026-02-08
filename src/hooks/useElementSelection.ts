import { useState, useCallback, useEffect, useRef } from 'react';

/**
 * Represents a selected element from the preview iframe
 */
export interface SelectedElement {
  /** Unique identifier for the element */
  id: string;
  /** Source file path (e.g., /src/components/Hero.tsx) - maps to data-filePath */
  filePath: string | null;
  /** React component name (e.g., Hero, Header) - maps to data-componentName */
  componentName: string | null;
  /** HTML tag name (e.g., div, button) */
  tagName: string;
  /** Computed styles of the element */
  computedStyles: Record<string, string>;
  /** Bounding rect for overlay positioning */
  rect: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  /** Class names on the element */
  className: string;
  /** Inline styles */
  inlineStyles: Record<string, string>;
  /** Text content (truncated) */
  textContent: string;
}

export interface ElementSelectionState {
  selectedElement: SelectedElement | null;
  hoveredElement: SelectedElement | null;
  isSelectionMode: boolean;
}

export interface UseElementSelectionReturn extends ElementSelectionState {
  selectElement: (element: SelectedElement) => void;
  hoverElement: (element: SelectedElement | null) => void;
  clearSelection: () => void;
  toggleSelectionMode: () => void;
  setSelectionMode: (enabled: boolean) => void;
}

/**
 * Selection overlay script injected into the preview iframe.
 * This script handles:
 * - Injecting data-componentName and data-filePath attributes on all elements
 * - Mouse hover highlighting
 * - Click selection
 * - React fiber traversal to find component info
 * - postMessage communication with parent
 */
export const SELECTION_OVERLAY_SCRIPT = `
(function() {
  // Prevent multiple injections
  if (window.__VISUAL_EDITOR_SELECTION_ACTIVE__) return;
  window.__VISUAL_EDITOR_SELECTION_ACTIVE__ = true;

  // ============================================
  // PART 1: Inject data attributes on all elements
  // ============================================

  // Counter for generating unique IDs
  let elementIdCounter = 0;
  
  // Generate a unique ID for an element
  function generateUniqueId(el) {
    const tagName = el.tagName.toLowerCase();
    return 've-' + tagName + '-' + (++elementIdCounter) + '-' + Date.now().toString(36);
  }

  // Try to get React fiber info from element
  function getReactInfoForElement(el) {
    let component = null;
    let file = null;

    // Try to find React fiber
    const fiberKey = Object.keys(el).find(key => 
      key.startsWith('__reactFiber$') || 
      key.startsWith('__reactInternalInstance$')
    );

    if (fiberKey) {
      let fiber = el[fiberKey];
      let visited = new Set();
      
      // Traverse up to find the component
      while (fiber && !visited.has(fiber)) {
        visited.add(fiber);
        
        // Try to get source info first
        if (!file) {
          // Check _debugSource on current fiber
          if (fiber._debugSource) {
            file = fiber._debugSource.fileName;
          }
          // Also check in fiber.elementType or fiber.type._debugSource
          else if (fiber.elementType && fiber.elementType._debugSource) {
            file = fiber.elementType._debugSource.fileName;
          }
          else if (fiber.type && fiber.type._debugSource) {
            file = fiber.type._debugSource.fileName;
          }
        }
        
        // Get component name
        if (!component) {
          if (fiber.type && typeof fiber.type === 'function') {
            component = fiber.type.displayName || fiber.type.name || null;
          }
          else if (fiber.elementType && typeof fiber.elementType === 'function') {
            component = fiber.elementType.displayName || fiber.elementType.name || null;
          }
        }
        
        // Check for memo/forwardRef wrappers
        if (fiber.type && fiber.type.$$typeof) {
          const inner = fiber.type.render || fiber.type.type;
          if (inner && typeof inner === 'function' && !component) {
            component = inner.displayName || inner.name || null;
          }
          if (inner && inner._debugSource && !file) {
            file = inner._debugSource.fileName;
          }
        }
        
        // If we found both, stop traversing
        if (component && file) break;
        
        fiber = fiber.return;
      }
    }

    return { component, file };
  }

  // Get info from parent element if not found on current element
  function getInfoFromParent(el, field) {
    let parent = el.parentElement;
    while (parent && parent !== document.body) {
      if (field === 'component' && parent.dataset.componentname) {
        return parent.dataset.componentname;
      }
      if (field === 'file' && parent.dataset.filepath) {
        return parent.dataset.filepath;
      }
      parent = parent.parentElement;
    }
    return null;
  }

  // Add data attributes to a single element
  function injectDataAttributes(el) {
    // Skip non-element nodes, script, style, and our overlays
    if (el.nodeType !== 1) return;
    if (['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'HTML', 'BODY'].includes(el.tagName)) return;
    if (el.id && el.id.startsWith('__visual-editor')) return;

    // Always ensure data-id exists and is unique
    if (!el.dataset.id) {
      el.setAttribute('data-id', generateUniqueId(el));
    }

    // Skip if already has both component and filepath attributes
    const hasComponentName = el.dataset.componentname || el.getAttribute('data-componentName');
    const hasFilePath = el.dataset.filepath || el.getAttribute('data-filePath');
    
    if (hasComponentName && hasFilePath) return;

    const { component, file } = getReactInfoForElement(el);
    const tagName = el.tagName.toLowerCase();

    // Set component name (from fiber or inherit from parent)
    if (!hasComponentName) {
      const compName = component || getInfoFromParent(el, 'component') || tagName;
      // Format: componentName-tagName (e.g., Header-div, Button-button)
      const formattedCompName = compName.includes('-') ? compName : compName + '-' + tagName;
      el.setAttribute('data-componentName', formattedCompName);
    }

    // Set file path (from fiber or inherit from parent or use a default)
    if (!hasFilePath) {
      let filePath = file || getInfoFromParent(el, 'file');
      
      if (filePath) {
        // Normalize file path
        if (filePath.includes('/src/')) {
          filePath = '/src/' + filePath.split('/src/').pop();
        } else if (!filePath.startsWith('/')) {
          filePath = '/' + filePath;
        }
      } else {
        // If no file path found, try to infer from component name or use a default
        let componentName = component || getInfoFromParent(el, 'component') || null;
        
        // Create a reasonable default file path
        if (componentName && componentName !== tagName) {
          // Extract just the component name from formatted name (e.g., "Header-div" -> "Header")
          const baseName = componentName.includes('-') ? componentName.split('-')[0] : componentName;
          filePath = '/src/components/' + baseName + '.tsx';
        } else {
          filePath = '/src/App.tsx';
        }
      }
      
      if (filePath) {
        el.setAttribute('data-filePath', filePath);
      }
    }
  }

  // Process all existing elements
  function processAllElements() {
    const allElements = document.body.querySelectorAll('*');
    allElements.forEach(el => {
      injectDataAttributes(el);
    });
  }

  // Set up MutationObserver to handle dynamically added elements
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      // Handle added nodes
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) {
          injectDataAttributes(node);
          // Also process children
          if (node.querySelectorAll) {
            node.querySelectorAll('*').forEach(child => {
              injectDataAttributes(child);
            });
          }
        }
      });
    });
  });

  // Start observing after React has mounted
  function startObserver() {
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
    // Initial processing
    processAllElements();
    console.log('[Visual Editor] Data attributes injected');
  }

  // Wait for React to mount, then inject attributes
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      // Give React time to render
      setTimeout(startObserver, 100);
    });
  } else {
    setTimeout(startObserver, 100);
  }

  // Re-process periodically to catch any missed elements (e.g., after state changes)
  setInterval(processAllElements, 2000);

  // ============================================
  // PART 1.5: Extract and send DOM hierarchy to parent
  // ============================================

  function extractDOMHierarchy() {
    const elements = [];
    const elementMap = new Map(); // id -> element data

    // Walk the DOM tree
    function walkDOM(node, parentId = null) {
      if (node.nodeType !== 1) return;
      if (['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'HTML', 'BODY'].includes(node.tagName)) {
        return;
      }

      const id = node.dataset.id;
      const componentName = node.dataset.componentname || node.getAttribute('data-componentName');
      const filePath = node.dataset.filepath || node.getAttribute('data-filePath');
      const tagName = node.tagName.toLowerCase();

      if (!id) return; // Skip elements without data-id

      const elementData = {
        id,
        parentId,
        componentName: componentName || tagName,
        filePath: filePath || '/src/App.tsx',
        tagName,
      };

      elements.push(elementData);
      elementMap.set(id, elementData);

      // Process children
      for (let child of node.children) {
        walkDOM(child, id);
      }
    }

    // Start from body's direct children (skip body itself)
    for (let child of document.body.children) {
      walkDOM(child);
    }

    return elements;
  }

  function sendHierarchyToParent() {
    try {
      const elements = extractDOMHierarchy();
      window.parent.postMessage(
        {
          type: 'LAYERS_HIERARCHY_UPDATE',
          data: {
            elements,
            timestamp: Date.now(),
          },
        },
        '*'
      );
    } catch (error) {
      console.error('[Visual Editor] Error sending hierarchy:', error);
    }
  }

  // Send hierarchy on initial load and periodically
  function scheduleHierarchyUpdate() {
    sendHierarchyToParent();
    // Resend every 1.5 seconds to catch dynamic updates
    setInterval(sendHierarchyToParent, 1500);
  }

  // Start sending hierarchy after React mounts
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(scheduleHierarchyUpdate, 200);
    });
  } else {
    setTimeout(scheduleHierarchyUpdate, 200);
  }

  // ============================================
  // PART 2: Selection and highlighting UI
  // ============================================

  // Create highlight overlay
  const overlay = document.createElement('div');
  overlay.id = '__visual-editor-overlay__';
  overlay.style.cssText = \`
    position: fixed;
    pointer-events: none;
    z-index: 2147483647;
    border: 2px solid #3b82f6;
    background: rgba(59, 130, 246, 0.1);
    transition: all 0.1s ease-out;
    display: none;
  \`;
  document.body.appendChild(overlay);

  // Create selection overlay (different color)
  const selectionOverlay = document.createElement('div');
  selectionOverlay.id = '__visual-editor-selection__';
  selectionOverlay.style.cssText = \`
    position: fixed;
    pointer-events: none;
    z-index: 2147483646;
    border: 2px solid #10b981;
    background: rgba(16, 185, 129, 0.1);
    display: none;
  \`;
  document.body.appendChild(selectionOverlay);

  // Create label for hovered element
  const label = document.createElement('div');
  label.id = '__visual-editor-label__';
  label.style.cssText = \`
    position: fixed;
    pointer-events: none;
    z-index: 2147483647;
    background: #3b82f6;
    color: white;
    font-size: 11px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    padding: 2px 6px;
    border-radius: 2px;
    white-space: nowrap;
    display: none;
  \`;
  document.body.appendChild(label);

  let currentSelected = null;
  let isEnabled = true;

  // Generate unique ID for elements without one
  let idCounter = 0;
  function getElementId(el) {
    if (el.dataset.id) return el.dataset.id;
    if (!el.__visualEditorId__) {
      el.__visualEditorId__ = '__ve_' + (++idCounter) + '_' + Date.now();
    }
    return el.__visualEditorId__;
  }

  // Try to get React fiber info from element
  function getReactInfo(el) {
    let component = null;
    let file = null;

    // First check for our injected data attributes (from Babel plugin)
    if (el.dataset.componentname) {
      component = el.dataset.componentname;
    }
    if (el.dataset.filepath) {
      file = el.dataset.filepath;
    }

    // If we have both from data attributes, return early
    if (component && file) {
      return { component, file };
    }

    // Try to find React fiber for additional info
    const fiberKey = Object.keys(el).find(key => 
      key.startsWith('__reactFiber$') || 
      key.startsWith('__reactInternalInstance$')
    );

    if (fiberKey) {
      let fiber = el[fiberKey];
      
      // Traverse up to find the component
      while (fiber) {
        if (fiber.type && typeof fiber.type === 'function') {
          if (!component) {
            component = fiber.type.displayName || fiber.type.name || null;
          }
          
          // Try to get source from _source (development mode)
          if (!file && fiber._debugSource) {
            file = fiber._debugSource.fileName;
          }
          
          if (component && file) break;
        }
        
        // Also check for memo/forwardRef wrappers
        if (fiber.type && fiber.type.$$typeof) {
          const inner = fiber.type.render || fiber.type.type;
          if (inner && typeof inner === 'function' && !component) {
            component = inner.displayName || inner.name || null;
          }
        }
        
        fiber = fiber.return;
      }
    }

    // Fallback: check legacy data attributes
    if (!component && el.dataset.component) {
      component = el.dataset.component;
    }
    if (!file && el.dataset.file) {
      file = el.dataset.file;
    }

    // Try to infer from closest element with data attributes
    if (!component || !file) {
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        if (!component && (parent.dataset.componentname || parent.dataset.component)) {
          component = parent.dataset.componentname || parent.dataset.component;
        }
        if (!file && (parent.dataset.filepath || parent.dataset.file)) {
          file = parent.dataset.filepath || parent.dataset.file;
        }
        if (component && file) break;
        parent = parent.parentElement;
      }
    }

    return { component, file };
  }

  // Get computed styles as object
  function getComputedStylesObject(el) {
    const computed = window.getComputedStyle(el);
    const styles = {};
    
    // Get commonly edited properties
    const properties = [
      'display', 'flexDirection', 'justifyContent', 'alignItems', 'gap',
      'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
      'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
      'border', 'borderRadius', 'borderWidth', 'borderColor', 'borderStyle',
      'backgroundColor', 'color', 'opacity',
      'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'textAlign',
      'position', 'top', 'right', 'bottom', 'left', 'zIndex',
      'overflow', 'overflowX', 'overflowY',
      'boxShadow', 'transform', 'transition'
    ];

    properties.forEach(prop => {
      styles[prop] = computed.getPropertyValue(
        prop.replace(/([A-Z])/g, '-$1').toLowerCase()
      );
    });

    return styles;
  }

  // Get inline styles as object
  function getInlineStyles(el) {
    const styles = {};
    for (let i = 0; i < el.style.length; i++) {
      const prop = el.style[i];
      styles[prop] = el.style.getPropertyValue(prop);
    }
    return styles;
  }

  // Build element info object
  function buildElementInfo(el) {
    const rect = el.getBoundingClientRect();
    const { component, file } = getReactInfo(el);

    return {
      id: getElementId(el),
      filePath: file,
      componentName: component,
      tagName: el.tagName.toLowerCase(),
      computedStyles: getComputedStylesObject(el),
      rect: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height
      },
      className: el.className || '',
      inlineStyles: getInlineStyles(el),
      textContent: (el.textContent || '').slice(0, 100).trim()
    };
  }

  // Position overlay on element
  function positionOverlay(targetOverlay, el) {
    const rect = el.getBoundingClientRect();
    targetOverlay.style.top = rect.top + 'px';
    targetOverlay.style.left = rect.left + 'px';
    targetOverlay.style.width = rect.width + 'px';
    targetOverlay.style.height = rect.height + 'px';
    targetOverlay.style.display = 'block';
  }

  // Should ignore this element?
  function shouldIgnore(el) {
    if (!el || el === document.body || el === document.documentElement) return true;
    if (el.id && el.id.startsWith('__visual-editor')) return true;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') return true;
    if (el.tagName === 'HEAD' || el.tagName === 'HTML') return true;
    return false;
  }

  // Mouse move handler
  function handleMouseMove(e) {
    if (!isEnabled) return;
    
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (shouldIgnore(el)) {
      overlay.style.display = 'none';
      label.style.display = 'none';
      return;
    }

    positionOverlay(overlay, el);

    // Update label
    const { component } = getReactInfo(el);
    const displayName = component || el.tagName.toLowerCase();
    const className = el.className ? '.' + el.className.split(' ')[0] : '';
    label.textContent = displayName + className;
    
    const rect = el.getBoundingClientRect();
    label.style.top = Math.max(0, rect.top - 20) + 'px';
    label.style.left = rect.left + 'px';
    label.style.display = 'block';

    // Send hover info to parent
    window.parent.postMessage({
      type: 'VISUAL_EDITOR_HOVER',
      payload: buildElementInfo(el)
    }, '*');
  }

  // Click handler
  function handleClick(e) {
    if (!isEnabled) return;
    
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (shouldIgnore(el)) return;

    e.preventDefault();
    e.stopPropagation();

    currentSelected = el;
    positionOverlay(selectionOverlay, el);

    const info = buildElementInfo(el);

    // Send selection to parent
    window.parent.postMessage({
      type: 'VISUAL_EDITOR_SELECT',
      payload: info
    }, '*');
  }

  // Listen for messages from parent
  window.addEventListener('message', (e) => {
    if (e.data.type === 'VISUAL_EDITOR_SET_ENABLED') {
      isEnabled = e.data.payload;
      if (!isEnabled) {
        overlay.style.display = 'none';
        label.style.display = 'none';
        selectionOverlay.style.display = 'none';
      }
    }
    
    if (e.data.type === 'VISUAL_EDITOR_CLEAR_SELECTION') {
      currentSelected = null;
      selectionOverlay.style.display = 'none';
    }

    if (e.data.type === 'VISUAL_EDITOR_SELECT_BY_ID') {
      const el = document.querySelector('[data-id="' + e.data.payload + '"]') ||
                 document.querySelector('[__visualEditorId__="' + e.data.payload + '"]');
      if (el) {
        currentSelected = el;
        positionOverlay(selectionOverlay, el);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    // Handle style updates from parent editor
    if (e.data.type === 'VISUAL_EDITOR_UPDATE_STYLES') {
      const { elementId, styles } = e.data.payload || {};
      if (!elementId || !styles) {
        console.warn('[VisualEditor] UPDATE_STYLES missing elementId or styles');
        return;
      }

      const el = document.querySelector('[data-id="' + elementId + '"]');
      if (!el) {
        console.warn('[VisualEditor] Element not found for style update:', elementId);
        // Send error back to parent
        window.parent.postMessage({
          type: 'VISUAL_EDITOR_STYLE_UPDATE_RESULT',
          payload: { success: false, error: 'Element not found', elementId }
        }, '*');
        return;
      }

      let appliedCount = 0;
      Object.keys(styles).forEach(function(key) {
        const value = styles[key];
        if (!value && value !== 0) return;

        if (key === 'textContent') {
          el.textContent = value;
          appliedCount++;
        } else {
          // Convert camelCase to kebab-case
          const cssKey = key.replace(/([A-Z])/g, '-$1').toLowerCase();
          try {
            el.style.setProperty(cssKey, value, 'important');
            appliedCount++;
          } catch (err) {
            console.warn('[VisualEditor] Failed to set style:', cssKey, err);
          }
        }
      });

      console.log('[VisualEditor] Applied', appliedCount, 'styles to element:', elementId);

      // Send success back to parent
      window.parent.postMessage({
        type: 'VISUAL_EDITOR_STYLE_UPDATE_RESULT',
        payload: { 
          success: true, 
          elementId, 
          appliedCount,
          computedStyles: window.getComputedStyle(el)
        }
      }, '*');
    }

    // Handle text updates from parent editor
    if (e.data.type === 'VISUAL_EDITOR_UPDATE_TEXT') {
      const { elementId, text } = e.data.payload || {};
      if (!elementId || text === undefined) {
        console.warn('[VisualEditor] UPDATE_TEXT missing elementId or text');
        return;
      }

      const el = document.querySelector('[data-id="' + elementId + '"]');
      if (!el) {
        console.warn('[VisualEditor] Element not found for text update:', elementId);
        return;
      }

      el.textContent = text;
      console.log('[VisualEditor] Updated text content for element:', elementId);

      // Send success back to parent
      window.parent.postMessage({
        type: 'VISUAL_EDITOR_TEXT_UPDATE_RESULT',
        payload: { 
          success: true, 
          elementId,
          newText: text
        }
      }, '*');
    }
  });

  // Update overlays on scroll/resize
  function updateOverlays() {
    if (currentSelected && !shouldIgnore(currentSelected)) {
      positionOverlay(selectionOverlay, currentSelected);
    }
  }

  window.addEventListener('scroll', updateOverlays, true);
  window.addEventListener('resize', updateOverlays);

  // Attach event listeners
  document.addEventListener('mousemove', handleMouseMove, true);
  document.addEventListener('click', handleClick, true);

  // Mouse leave - hide hover overlay
  document.addEventListener('mouseleave', () => {
    overlay.style.display = 'none';
    label.style.display = 'none';
  });

  // Notify parent that selection is ready
  window.parent.postMessage({ type: 'VISUAL_EDITOR_READY' }, '*');

  console.log('[VisualEditor] Selection overlay initialized');
})();
`;

/**
 * Hook for managing element selection in the visual editor
 */
export function useElementSelection(): UseElementSelectionReturn {
  const [selectedElement, setSelectedElement] = useState<SelectedElement | null>(null);
  const [hoveredElement, setHoveredElement] = useState<SelectedElement | null>(null);
  const [isSelectionMode, setIsSelectionMode] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const selectElement = useCallback((element: SelectedElement) => {
    setSelectedElement(element);
  }, []);

  const hoverElement = useCallback((element: SelectedElement | null) => {
    setHoveredElement(element);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedElement(null);
    // Notify iframe to clear selection
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'VISUAL_EDITOR_CLEAR_SELECTION'
      }, '*');
    }
  }, []);

  const toggleSelectionMode = useCallback(() => {
    setIsSelectionMode(prev => {
      const newValue = !prev;
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({
          type: 'VISUAL_EDITOR_SET_ENABLED',
          payload: newValue
        }, '*');
      }
      return newValue;
    });
  }, []);

  const setSelectionModeValue = useCallback((enabled: boolean) => {
    setIsSelectionMode(enabled);
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'VISUAL_EDITOR_SET_ENABLED',
        payload: enabled
      }, '*');
    }
  }, []);

  return {
    selectedElement,
    hoveredElement,
    isSelectionMode,
    selectElement,
    hoverElement,
    clearSelection,
    toggleSelectionMode,
    setSelectionMode: setSelectionModeValue,
  };
}
