import { useState } from 'react';
import { ChevronRight, ChevronDown, File, Folder, FolderOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FileNode {
  type: 'file' | 'directory';
  content?: string;
  children?: Record<string, FileNode>;
}

interface FileExplorerProps {
  files: Record<string, FileNode>;
  activeFile: string | null;
  onFileSelect: (path: string, content: string) => void;
}

interface FileTreeItemProps {
  name: string;
  node: FileNode;
  path: string;
  depth: number;
  activeFile: string | null;
  onFileSelect: (path: string, content: string) => void;
}

function FileTreeItem({ name, node, path, depth, activeFile, onFileSelect }: FileTreeItemProps) {
  const [isOpen, setIsOpen] = useState(depth < 2);
  const isDirectory = node.type === 'directory';
  const isActive = path === activeFile;

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'tsx':
      case 'ts':
        return <span className="text-primary text-xs font-mono">TS</span>;
      case 'jsx':
      case 'js':
        return <span className="text-warning text-xs font-mono">JS</span>;
      case 'css':
        return <span className="text-accent-foreground text-xs font-mono">CS</span>;
      case 'json':
        return <span className="text-success text-xs font-mono">{'{}'}</span>;
      case 'html':
        return <span className="text-destructive text-xs font-mono">{'<>'}</span>;
      default:
        return <File className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const handleClick = () => {
    if (isDirectory) {
      setIsOpen(!isOpen);
    } else {
      onFileSelect(path, node.content || '');
    }
  };

  return (
    <div>
      <div
        className={cn('file-item', isActive && 'active')}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={handleClick}
      >
        {isDirectory ? (
          <>
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
            )}
            {isOpen ? (
              <FolderOpen className="w-4 h-4 text-primary flex-shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-primary flex-shrink-0" />
            )}
          </>
        ) : (
          <>
            <span className="w-3.5" />
            {getFileIcon(name)}
          </>
        )}
        <span className="truncate text-foreground">{name}</span>
      </div>
      
      {isDirectory && isOpen && node.children && (
        <div>
          {Object.entries(node.children)
            .sort(([, a], [, b]) => {
              if (a.type === 'directory' && b.type !== 'directory') return -1;
              if (a.type !== 'directory' && b.type === 'directory') return 1;
              return 0;
            })
            .map(([childName, childNode]) => (
              <FileTreeItem
                key={`${path}/${childName}`}
                name={childName}
                node={childNode}
                path={`${path}/${childName}`}
                depth={depth + 1}
                activeFile={activeFile}
                onFileSelect={onFileSelect}
              />
            ))}
        </div>
      )}
    </div>
  );
}

export function FileExplorer({ files, activeFile, onFileSelect }: FileExplorerProps) {
  return (
    <div className="h-full flex flex-col bg-sidebar">
      {/* <div className="panel-header">
        <span>Explorer</span>
      </div> */}
      <div className="flex-1 overflow-auto py-2">
        {Object.entries(files)
          .sort(([, a], [, b]) => {
            if (a.type === 'directory' && b.type !== 'directory') return -1;
            if (a.type !== 'directory' && b.type === 'directory') return 1;
            return 0;
          })
          .map(([name, node]) => (
            <FileTreeItem
              key={name}
              name={name}
              node={node}
              path={name}
              depth={0}
              activeFile={activeFile}
              onFileSelect={onFileSelect}
            />
          ))}
      </div>
    </div>
  );
}
