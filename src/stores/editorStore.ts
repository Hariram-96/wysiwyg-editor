/**
 * Centralized Editor Store (Zustand)
 * 
 * This is the SINGLE SOURCE OF TRUTH for all file content.
 * All edits MUST update this store first.
 * Preview renders from this store.
 * Save API reads from this store.
 */

import { create } from 'zustand';

export interface EditorFile {
  path: string;
  content: string;
  isDirty: boolean;
}

interface EditorStore {
  // File content map: filePath -> content
  files: Record<string, EditorFile>;
  
  // History tracking for undo/redo
  history: Record<string, EditorFile>[];
  historyIndex: number;
  
  // Project metadata
  projectId: string | null;
  pageId: string | null;
  
  // Initialize store with project files
  initializeFiles: (files: Array<{ file_path: string; content: string }>) => void;
  
  // Update a single file's content
  updateFile: (filePath: string, content: string) => void;
  
  // Apply change with history tracking (use this for undo/redo support)
  applyChange: (newFiles: Record<string, EditorFile>) => void;
  
  // Get file content by path
  getFileContent: (filePath: string) => string | null;
  
  // Check if any files have unsaved changes
  hasUnsavedChanges: () => boolean;
  
  // Set project metadata
  setProjectMeta: (projectId: string, pageId: string) => void;
  
  // Clear the store
  clear: () => void;
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  files: {},
  history: [],
  historyIndex: -1,
  projectId: null,
  pageId: null,

  initializeFiles: (files) => {
    const fileMap: Record<string, EditorFile> = {};
    files.forEach(file => {
      const normalizedPath = file.file_path.startsWith('/') 
        ? file.file_path.slice(1) 
        : file.file_path;
      fileMap[normalizedPath] = {
        path: normalizedPath,
        content: file.content,
        isDirty: false,
      };
    });
    // Initialize with first snapshot in history
    set({ 
      files: fileMap, 
      history: [fileMap],
      historyIndex: 0,
    });
    console.log('[EditorStore] Initialized with', Object.keys(fileMap).length, 'files');
  },

  updateFile: (filePath, content) => {
    const normalizedPath = filePath.startsWith('/') ? filePath.slice(1) : filePath;
    
    const state = get();
    const newFiles = {
      ...state.files,
      [normalizedPath]: {
        path: normalizedPath,
        content,
        isDirty: true,
      },
    };
    
    // Use applyChange for history tracking
    get().applyChange(newFiles);
    
    console.log('[EditorStore] Updated file:', normalizedPath, '- length:', content.length);
  },

  applyChange: (newFiles) => {
    const state = get();
    
    // Clear any future history (redo stack) when applying new change
    const newHistory = state.history.slice(0, state.historyIndex + 1);
    
    // Add new snapshot
    newHistory.push(newFiles);
    
    // Limit history size to prevent memory issues (keep last 50 changes)
    const maxHistorySize = 50;
    const trimmedHistory = newHistory.length > maxHistorySize 
      ? newHistory.slice(-maxHistorySize) 
      : newHistory;
    
    set({
      files: newFiles,
      history: trimmedHistory,
      historyIndex: trimmedHistory.length - 1,
    });
    
    console.log('[EditorStore] Applied change - history size:', trimmedHistory.length, 'index:', trimmedHistory.length - 1);
  },

  getFileContent: (filePath) => {
    const normalizedPath = filePath.startsWith('/') ? filePath.slice(1) : filePath;
    return get().files[normalizedPath]?.content ?? null;
  },

  hasUnsavedChanges: () => {
    return Object.values(get().files).some(file => file.isDirty);
  },

  setProjectMeta: (projectId, pageId) => {
    set({ projectId, pageId });
    // Also persist to localStorage for consistency
    localStorage.setItem('project_id', projectId);
    localStorage.setItem('current_page_id', pageId);
  },

  clear: () => {
    set({ files: {}, projectId: null, pageId: null });
    console.log('[EditorStore] Cleared store');
  },
}));

/**
 * Utility: Update text content in JSX file
 * Finds and replaces text content for an element with data-id
 */
export function updateTextInJSX(
  fileContent: string,
  elementId: string,
  newText: string
): string {
  // Strategy 1: Find element by data-id and update its text content
  // This handles patterns like: <h1 data-id="xxx">Old Text</h1>
  
  const dataIdPattern = new RegExp(
    `(data-id=["']${escapeRegExp(elementId)}["'][^>]*>)([^<]*)(<)`,
    'g'
  );
  
  let updated = fileContent.replace(dataIdPattern, `$1${escapeHtml(newText)}$3`);
  
  // If no change was made, try alternative patterns
  if (updated === fileContent) {
    // Strategy 2: Handle self-closing or nested elements
    const altPattern = new RegExp(
      `(data-id=["']${escapeRegExp(elementId)}["'][^>]*>)([\\s\\S]*?)(</\\w+>)`,
      'g'
    );
    updated = fileContent.replace(altPattern, (match, before, content, after) => {
      // Only replace if content looks like text (not nested JSX)
      if (!content.includes('<') || content.trim() === '') {
        return `${before}${escapeHtml(newText)}${after}`;
      }
      return match;
    });
  }
  
  return updated;
}

/**
 * Utility: Update inline styles in JSX file
 * Finds element by data-id and updates/adds style properties
 */
export function updateStylesInJSX(
  fileContent: string,
  elementId: string,
  styles: Record<string, string>
): string {
  // Convert CSS property names to React camelCase
  const reactStyles: Record<string, string> = {};
  for (const [prop, value] of Object.entries(styles)) {
    const camelProp = prop.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    reactStyles[camelProp] = value;
  }
  
  // Find element with data-id and its existing style attribute
  const stylePattern = new RegExp(
    `(data-id=["']${escapeRegExp(elementId)}["'][^>]*?)(style=\\{\\{([^}]*)\\}\\})([^>]*>)`,
    'g'
  );
  
  let updated = fileContent.replace(stylePattern, (match, before, styleAttr, existingStyles, after) => {
    // Parse existing styles and merge with new ones
    const mergedStyles = { ...parseStyleObject(existingStyles), ...reactStyles };
    const newStyleStr = formatStyleObject(mergedStyles);
    return `${before}style={{${newStyleStr}}}${after}`;
  });
  
  // If no existing style attribute, add one
  if (updated === fileContent) {
    const addStylePattern = new RegExp(
      `(data-id=["']${escapeRegExp(elementId)}["'])([^>]*)(>)`,
      'g'
    );
    updated = fileContent.replace(addStylePattern, (match, dataId, attrs, close) => {
      // Don't add if style already exists
      if (attrs.includes('style=')) return match;
      const newStyleStr = formatStyleObject(reactStyles);
      return `${dataId}${attrs} style={{${newStyleStr}}}${close}`;
    });
  }
  
  return updated;
}

// Helper functions
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseStyleObject(styleStr: string): Record<string, string> {
  const styles: Record<string, string> = {};
  // Parse: color: 'red', fontSize: '16px'
  const pairs = styleStr.split(',').map(s => s.trim()).filter(Boolean);
  for (const pair of pairs) {
    const colonIdx = pair.indexOf(':');
    if (colonIdx > 0) {
      const key = pair.slice(0, colonIdx).trim();
      let value = pair.slice(colonIdx + 1).trim();
      // Remove quotes
      value = value.replace(/^['"]|['"]$/g, '');
      styles[key] = value;
    }
  }
  return styles;
}

function formatStyleObject(styles: Record<string, string>): string {
  return Object.entries(styles)
    .map(([key, value]) => `${key}: '${value}'`)
    .join(', ');
}
