import { useState } from 'react';
import { Paintbrush, Settings, MousePointer2, ChevronDown, ChevronRight, X, Code2, FileCode } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SelectedElement } from '@/hooks/useElementSelection';

type Tab = 'design' | 'props';

interface DesignPanelProps {
  selectedElement?: SelectedElement | null;
  onClearSelection?: () => void;
  onOpenFile?: (filePath: string) => void;
}

interface StyleSectionProps {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

function StyleSection({ title, children, defaultOpen = true }: StyleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  
  return (
    <div className="border-b border-panel-border">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        {isOpen ? (
          <ChevronDown className="w-3 h-3" />
        ) : (
          <ChevronRight className="w-3 h-3" />
        )}
        {title}
      </button>
      {isOpen && (
        <div className="px-3 pb-3 space-y-2">
          {children}
        </div>
      )}
    </div>
  );
}

interface StyleRowProps {
  label: string;
  value: string;
}

function StyleRow({ label, value }: StyleRowProps) {
  if (!value || value === 'none' || value === 'normal' || value === 'auto') {
    return null;
  }
  
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground font-mono truncate max-w-28" title={value}>
        {value}
      </span>
    </div>
  );
}

export function DesignPanel({ selectedElement, onClearSelection, onOpenFile }: DesignPanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>('design');

  const handleOpenFile = () => {
    if (selectedElement?.filePath && onOpenFile) {
      onOpenFile(selectedElement.filePath);
    }
  };

  return (
    <div className="h-full flex flex-col bg-sidebar">
      {/* Tabs */}
      <div className="flex border-b border-panel-border">
        <button
          onClick={() => setActiveTab('design')}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium transition-colors',
            activeTab === 'design'
              ? 'text-primary border-b-2 border-primary bg-sidebar-accent'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Paintbrush className="w-4 h-4" />
          Design
        </button>
        <button
          onClick={() => setActiveTab('props')}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium transition-colors',
            activeTab === 'props'
              ? 'text-primary border-b-2 border-primary bg-sidebar-accent'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Settings className="w-4 h-4" />
          Props
        </button>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-auto">
        {selectedElement ? (
          <div className="flex flex-col h-full">
            {/* Selected Element Header */}
            <div className="p-3 border-b border-panel-border bg-sidebar-accent/50">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded bg-primary/20 flex items-center justify-center">
                    <Code2 className="w-3.5 h-3.5 text-primary" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {selectedElement.componentName || `<${selectedElement.tagName}>`}
                    </div>
                    {selectedElement.className && (
                      <div className="text-xs text-muted-foreground truncate max-w-40" title={selectedElement.className}>
                        .{selectedElement.className.split(' ')[0]}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  onClick={onClearSelection}
                  className="p-1 rounded hover:bg-accent transition-colors"
                  title="Clear selection"
                >
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
              
              {/* File Link */}
              {selectedElement.filePath && (
                <button
                  onClick={handleOpenFile}
                  className="flex items-center gap-1.5 text-xs text-primary hover:underline"
                >
                  <FileCode className="w-3.5 h-3.5" />
                  <span className="truncate max-w-40">{selectedElement.filePath}</span>
                </button>
              )}
            </div>
            
            {activeTab === 'design' ? (
              <div className="flex-1 overflow-auto">
                {/* Layout Section */}
                <StyleSection title="LAYOUT">
                  <StyleRow label="Display" value={selectedElement.computedStyles.display} />
                  <StyleRow label="Flex Direction" value={selectedElement.computedStyles.flexDirection} />
                  <StyleRow label="Justify" value={selectedElement.computedStyles.justifyContent} />
                  <StyleRow label="Align" value={selectedElement.computedStyles.alignItems} />
                  <StyleRow label="Gap" value={selectedElement.computedStyles.gap} />
                  <StyleRow label="Position" value={selectedElement.computedStyles.position} />
                </StyleSection>
                
                {/* Size Section */}
                <StyleSection title="SIZE">
                  <StyleRow label="Width" value={selectedElement.computedStyles.width} />
                  <StyleRow label="Height" value={selectedElement.computedStyles.height} />
                  <StyleRow label="Min Width" value={selectedElement.computedStyles.minWidth} />
                  <StyleRow label="Min Height" value={selectedElement.computedStyles.minHeight} />
                  <StyleRow label="Max Width" value={selectedElement.computedStyles.maxWidth} />
                  <StyleRow label="Max Height" value={selectedElement.computedStyles.maxHeight} />
                </StyleSection>
                
                {/* Spacing Section */}
                <StyleSection title="SPACING">
                  <StyleRow label="Padding" value={selectedElement.computedStyles.padding} />
                  <StyleRow label="Margin" value={selectedElement.computedStyles.margin} />
                </StyleSection>
                
                {/* Typography Section */}
                <StyleSection title="TYPOGRAPHY" defaultOpen={false}>
                  <StyleRow label="Font Size" value={selectedElement.computedStyles.fontSize} />
                  <StyleRow label="Font Weight" value={selectedElement.computedStyles.fontWeight} />
                  <StyleRow label="Line Height" value={selectedElement.computedStyles.lineHeight} />
                  <StyleRow label="Text Align" value={selectedElement.computedStyles.textAlign} />
                  <StyleRow label="Color" value={selectedElement.computedStyles.color} />
                </StyleSection>
                
                {/* Background & Border Section */}
                <StyleSection title="APPEARANCE" defaultOpen={false}>
                  <StyleRow label="Background" value={selectedElement.computedStyles.backgroundColor} />
                  <StyleRow label="Border" value={selectedElement.computedStyles.border} />
                  <StyleRow label="Border Radius" value={selectedElement.computedStyles.borderRadius} />
                  <StyleRow label="Opacity" value={selectedElement.computedStyles.opacity} />
                  <StyleRow label="Box Shadow" value={selectedElement.computedStyles.boxShadow} />
                </StyleSection>
                
                {/* Position Details */}
                <StyleSection title="BOUNDING BOX" defaultOpen={false}>
                  <StyleRow label="Top" value={`${Math.round(selectedElement.rect.top)}px`} />
                  <StyleRow label="Left" value={`${Math.round(selectedElement.rect.left)}px`} />
                  <StyleRow label="Width" value={`${Math.round(selectedElement.rect.width)}px`} />
                  <StyleRow label="Height" value={`${Math.round(selectedElement.rect.height)}px`} />
                </StyleSection>
              </div>
            ) : (
              <div className="flex-1 overflow-auto p-3">
                {/* Props Tab Content */}
                <div className="space-y-3">
                  <div className="text-xs text-muted-foreground">
                    Element ID
                  </div>
                  <code className="text-xs bg-muted/50 px-2 py-1 rounded block truncate">
                    {selectedElement.id}
                  </code>
                  
                  <div className="text-xs text-muted-foreground mt-4">
                    Tag Name
                  </div>
                  <code className="text-xs bg-muted/50 px-2 py-1 rounded block">
                    &lt;{selectedElement.tagName}&gt;
                  </code>
                  
                  {selectedElement.className && (
                    <>
                      <div className="text-xs text-muted-foreground mt-4">
                        Class Names
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {selectedElement.className.split(' ').filter(Boolean).map((cls, i) => (
                          <span key={i} className="text-xs bg-muted/50 px-1.5 py-0.5 rounded">
                            .{cls}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                  
                  {selectedElement.textContent && (
                    <>
                      <div className="text-xs text-muted-foreground mt-4">
                        Text Content
                      </div>
                      <p className="text-xs text-foreground bg-muted/50 px-2 py-1 rounded">
                        {selectedElement.textContent.slice(0, 100)}
                        {selectedElement.textContent.length > 100 && '...'}
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-4">
            <div className="text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-muted/50 flex items-center justify-center">
                <MousePointer2 className="w-8 h-8 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-48">
                  Select an element in the preview or layers panel to edit its styles.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
