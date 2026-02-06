/**
 * Visual Editor Selection Bridge
 * 
 * This module provides utilities for injecting data attributes into React components
 * at build time via Babel, enabling WYSIWYG-style element selection in the visual editor.
 * 
 * For projects loaded into the visual editor, this Babel plugin can be added to their
 * build configuration to automatically inject:
 * - data-componentName: React component name
 * - data-filePath: Source file path
 */

/**
 * Babel plugin configuration for injecting visual editor data attributes
 * Add this to the preview project's babel.config.js:
 * 
 * ```js
 * module.exports = {
 *   plugins: [
 *     ['@visual-editor/babel-plugin', { projectRoot: 'src' }]
 *   ]
 * };
 * ```
 */
export const BABEL_PLUGIN_SOURCE = `
/**
 * Babel plugin that injects data-componentName and data-filePath attributes
 * into JSX elements for visual editor element selection.
 */
module.exports = function visualEditorBabelPlugin({ types: t }) {
  let componentStack = [];
  let fileIdCounter = 0;
  
  return {
    name: 'visual-editor-jsx-attributes',
    visitor: {
      Program: {
        enter(path, state) {
          // Reset counter per file
          fileIdCounter = 0;
          componentStack = [];
        }
      },
      
      // Track function/class component declarations
      FunctionDeclaration(path) {
        const name = path.node.id?.name;
        if (name && /^[A-Z]/.test(name)) {
          componentStack.push(name);
        }
      },
      
      'FunctionDeclaration:exit'(path) {
        const name = path.node.id?.name;
        if (name && /^[A-Z]/.test(name)) {
          componentStack.pop();
        }
      },
      
      // Track arrow function components
      VariableDeclarator(path) {
        const name = path.node.id?.name;
        if (name && /^[A-Z]/.test(name) && 
            (t.isArrowFunctionExpression(path.node.init) || 
             t.isFunctionExpression(path.node.init))) {
          componentStack.push(name);
        }
      },
      
      'VariableDeclarator:exit'(path) {
        const name = path.node.id?.name;
        if (name && /^[A-Z]/.test(name) && 
            (t.isArrowFunctionExpression(path.node.init) || 
             t.isFunctionExpression(path.node.init))) {
          componentStack.pop();
        }
      },
      
      JSXOpeningElement(path, state) {
        const filename = state.filename || state.file?.opts?.filename || 'unknown';
        const relativePath = filename.replace(process.cwd() + '/', '');
        
        // Skip if already has data-id
        const hasDataId = path.node.attributes.some(
          attr => t.isJSXAttribute(attr) && attr.name?.name === 'data-id'
        );
        if (hasDataId) return;
        
        // Generate unique ID
        const elementId = \`ve_\${relativePath.replace(/[^a-zA-Z0-9]/g, '_')}_\${++fileIdCounter}\`;
        
        // Get current component name
        const componentName = componentStack[componentStack.length - 1] || null;
        
        // Add data-id attribute
        path.node.attributes.push(
          t.jsxAttribute(
            t.jsxIdentifier('data-id'),
            t.stringLiteral(elementId)
          )
        );
        
        // Add data-file attribute
        path.node.attributes.push(
          t.jsxAttribute(
            t.jsxIdentifier('data-file'),
            t.stringLiteral(relativePath)
          )
        );
        
        // Add data-component attribute if available
        if (componentName) {
          path.node.attributes.push(
            t.jsxAttribute(
              t.jsxIdentifier('data-component'),
              t.stringLiteral(componentName)
            )
          );
        }
      }
    }
  };
};
`;

/**
 * Runtime script to be injected into projects that can't use Babel plugins.
 * This uses React DevTools fiber traversal to extract component info.
 * 
 * Include this in the preview project's entry point:
 * ```js
 * import '@visual-editor/runtime';
 * ```
 */
export const RUNTIME_SCRIPT = `
(function() {
  if (window.__VISUAL_EDITOR_RUNTIME__) return;
  window.__VISUAL_EDITOR_RUNTIME__ = true;

  // Wait for React to be available
  const waitForReact = setInterval(() => {
    if (!window.__REACT_DEVTOOLS_GLOBAL_HOOK__) return;
    clearInterval(waitForReact);
    initialize();
  }, 100);

  function initialize() {
    console.log('[VisualEditor] Runtime initialized');

    // Patch React to inject attributes on render
    const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!hook) return;

    // Store original inject
    const originalInject = hook.inject;
    hook.inject = function(renderer) {
      const result = originalInject.apply(this, arguments);
      patchRenderer(renderer);
      return result;
    };

    // Also patch any already-injected renderers
    if (hook.renderers) {
      hook.renderers.forEach(renderer => patchRenderer(renderer));
    }
  }

  function patchRenderer(renderer) {
    // This is a simplified approach - in production, you'd want
    // to hook into the commit phase to add attributes
    console.log('[VisualEditor] Renderer patched');
  }
})();
`;

/**
 * Vite plugin for injecting visual editor attributes.
 * Add to vite.config.ts:
 * 
 * ```ts
 * import { visualEditorPlugin } from '@visual-editor/vite-plugin';
 * 
 * export default defineConfig({
 *   plugins: [visualEditorPlugin()]
 * });
 * ```
 */
export const VITE_PLUGIN_SOURCE = `
import { createFilter } from '@rollup/pluginutils';
import MagicString from 'magic-string';

export function visualEditorPlugin(options = {}) {
  const filter = createFilter(
    options.include || ['**/*.tsx', '**/*.jsx'],
    options.exclude || ['**/node_modules/**']
  );

  let idCounter = 0;

  return {
    name: 'visual-editor',
    
    transform(code, id) {
      if (!filter(id)) return null;
      
      const s = new MagicString(code);
      const relativePath = id.replace(process.cwd() + '/', '');
      
      // Simple regex-based JSX attribute injection
      // In production, use a proper parser like @babel/parser
      
      // Match JSX opening tags
      const jsxRegex = /<([A-Za-z][A-Za-z0-9.]*)(\\s|>|\\/>)/g;
      let match;
      
      while ((match = jsxRegex.exec(code)) !== null) {
        const tagName = match[1];
        const insertPos = match.index + match[0].length - match[2].length;
        
        // Generate unique ID
        const elementId = \`ve_\${relativePath.replace(/[^a-zA-Z0-9]/g, '_')}_\${++idCounter}\`;
        
        // Skip if tag already has data-id
        const afterTag = code.slice(insertPos, insertPos + 100);
        if (afterTag.includes('data-id')) continue;
        
        // Insert attributes
        const attrs = \` data-id="\${elementId}" data-file="\${relativePath}"\`;
        s.appendLeft(insertPos, attrs);
      }
      
      if (s.hasChanged()) {
        return {
          code: s.toString(),
          map: s.generateMap({ hires: true })
        };
      }
      
      return null;
    }
  };
}
`;

/**
 * Injects the selection overlay script into the WebContainer.
 * This should be called after the dev server starts.
 */
export async function injectSelectionOverlay(
  container: any, 
  overlayScript: string
): Promise<void> {
  // Create a script file in the public directory
  const scriptPath = 'public/__visual-editor-overlay.js';
  
  try {
    await container.fs.writeFile(scriptPath, overlayScript);
    console.log('[VisualEditor] Selection overlay script written to', scriptPath);
  } catch (error) {
    console.error('[VisualEditor] Failed to inject selection overlay:', error);
  }
}

/**
 * Generates a unique element ID based on file path and position
 */
export function generateElementId(filePath: string, lineNumber: number, columnNumber: number): string {
  const sanitizedPath = filePath.replace(/[^a-zA-Z0-9]/g, '_');
  return `ve_${sanitizedPath}_${lineNumber}_${columnNumber}`;
}

/**
 * Parses a React fiber to extract component information
 */
export function extractComponentInfo(fiber: any): { 
  component: string | null; 
  file: string | null; 
} {
  let component: string | null = null;
  let file: string | null = null;
  
  while (fiber) {
    if (fiber.type && typeof fiber.type === 'function') {
      component = fiber.type.displayName || fiber.type.name || null;
      
      if (fiber._debugSource) {
        file = fiber._debugSource.fileName;
      }
      
      if (component) break;
    }
    
    fiber = fiber.return;
  }
  
  return { component, file };
}
