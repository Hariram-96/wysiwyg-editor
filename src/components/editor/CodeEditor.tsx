import { useEffect } from 'react';
import { X } from 'lucide-react';
import Editor, { loader } from '@monaco-editor/react';
import { cn } from '@/lib/utils';

/* -------------------------------------------------------
   MONACO LOADER (COOP / COEP SAFE)
------------------------------------------------------- */

loader.config({
  paths: {
    vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs',
  },
});

/* -------------------------------------------------------
   HARD DISABLE ALL TYPESCRIPT CHECKING
------------------------------------------------------- */

let initialized = false;

async function disableAllDiagnostics() {
  if (initialized) return;
  initialized = true;

  const monaco = await loader.init();
  const ts = monaco.languages.typescript;

  // ❌ Disable everything related to TS checking
  ts.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: true,
    noSuggestionDiagnostics: true,
  });

  // ❌ Disable automatic type acquisition
  ts.typescriptDefaults.setCompilerOptions({
    allowJs: true,
    noEmit: true,
  });

  // ❌ Disable JS diagnostics as well
  ts.javascriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: true,
    noSuggestionDiagnostics: true,
  });
}

/* -------------------------------------------------------
   TYPES
------------------------------------------------------- */

interface OpenFile {
  path: string;
  content: string;
}

interface CodeEditorProps {
  openFiles: OpenFile[];
  activeFile: string | null;
  onFileChange: (path: string, content: string) => void;
  onFileClose: (path: string) => void;
  onFileSelect: (path: string) => void;
}

/* -------------------------------------------------------
   LANGUAGE DETECTION (UI ONLY)
------------------------------------------------------- */

const getLanguage = (path: string): string => {
  const ext = path.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'jsx':
      return 'javascript';
    case 'css':
      return 'css';
    case 'html':
      return 'html';
    case 'json':
      return 'json';
    case 'md':
      return 'markdown';
    default:
      return 'plaintext';
  }
};

/* -------------------------------------------------------
   COMPONENT
------------------------------------------------------- */

export function CodeEditor({
  openFiles,
  activeFile,
  onFileChange,
  onFileClose,
  onFileSelect,
}: CodeEditorProps) {
  const activeFileData = openFiles.find((f) => f.path === activeFile);

  useEffect(() => {
    disableAllDiagnostics();
  }, []);

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Tabs */}
      <div className="flex bg-panel-header border-b border-panel-border overflow-x-auto">
        {openFiles.map((file) => (
          <div
            key={file.path}
            className={cn('editor-tab', file.path === activeFile && 'active')}
            onClick={() => onFileSelect(file.path)}
          >
            <span className="truncate max-w-32">
              {file.path.split('/').pop()}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onFileClose(file.path);
              }}
              className="p-0.5 rounded hover:bg-accent transition-colors"
            >
              <X className="w-3 h-3 text-muted-foreground" />
            </button>
          </div>
        ))}
      </div>

      {/* Editor */}
      <div className="flex-1 overflow-hidden">
        {activeFileData ? (
          <Editor
            height="100%"
            value={activeFileData.content}
            language={getLanguage(activeFileData.path)}
            path={activeFileData.path}
            onChange={(value) =>
              onFileChange(activeFileData.path, value ?? '')
            }
            theme="vs-dark"
            options={{
              fontSize: 14,
              minimap: { enabled: true },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              wordWrap: 'on',
              renderLineHighlight: 'none',
              cursorBlinking: 'smooth',
              smoothScrolling: true,
              padding: { top: 16, bottom: 16 },

              // ❌ Disable error UI
              glyphMargin: false,
              quickSuggestions: false,
              suggestOnTriggerCharacters: false,
            }}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-muted-foreground">
            <div className="text-center">
              <p className="text-sm">No file open</p>
              <p className="text-xs mt-1">
                Select a file from the explorer to start editing
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
