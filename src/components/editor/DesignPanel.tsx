import { useState, useCallback, useRef, useEffect } from 'react';
import { 
  Paintbrush, Settings, MousePointer2, ChevronDown, ChevronRight, X, Code2, FileCode,
  Type, Palette, Box, Layout, Maximize2, Eye
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SelectedElement } from '@/hooks/useElementSelection';

type Tab = 'design' | 'props' | 'styles';

interface DesignPanelProps {
  selectedElement?: SelectedElement | null;
  onClearSelection?: () => void;
  onOpenFile?: (filePath: string) => void;
  onStyleUpdate?: (elementId: string, styles: Record<string, string>) => void;
  onTextChange?: (elementId: string, newText: string) => void;
}

interface StyleSectionProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  highlight?: boolean;
}

// Safe value getter with fallbacks
function safeGet(value: any, fallback: string = ''): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

// Safe string replacement
function safeReplace(value: string | undefined | null, search: string | RegExp, replace: string): string {
  const safe = safeGet(value, '');
  if (!safe) return '';
  try {
    return safe.replace(search, replace);
  } catch {
    return safe;
  }
}

// Parse numeric value from CSS string (handles "16px", "1.5rem", etc.)
function parseNumericValue(value: string | undefined | null): string {
  const safe = safeGet(value, '');
  if (!safe) return '';
  const match = safe.match(/^([\d.]+)/);
  return match ? match[1] : '';
}

// Helper to convert rgb/rgba to hex
function rgbToHex(rgb: string): string {
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return '#000000';
  const r = parseInt(match[1]).toString(16).padStart(2, '0');
  const g = parseInt(match[2]).toString(16).padStart(2, '0');
  const b = parseInt(match[3]).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

function StyleSection({ title, icon, children, defaultOpen = true, highlight = false }: StyleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  
  return (
    <div className={cn(
      "border-b border-panel-border/50",
      highlight && "bg-primary/5"
    )}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors",
          highlight 
            ? "text-primary hover:text-primary/80" 
            : "text-muted-foreground/80 hover:text-foreground"
        )}
      >
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5" />
        )}
        {icon && <span className="opacity-70">{icon}</span>}
        {title}
      </button>
      {isOpen && (
        <div className="px-4 pb-4 space-y-3">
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
  const safe = safeGet(value, '');
  if (!safe || safe === 'none' || safe === 'normal' || safe === 'auto' || safe === '0px') {
    return null;
  }
  
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs text-foreground font-mono bg-muted/50 px-2 py-0.5 rounded truncate max-w-32" title={safe}>
        {safe}
      </span>
    </div>
  );
}

interface EditablePropertyProps {
  label: string;
  value: string | undefined | null;
  onChange: (value: string) => void;
  type?: 'text' | 'number' | 'color' | 'select';
  options?: Array<{ label: string; value: string }>;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}

function EditableProperty({
  label,
  value,
  onChange,
  type = 'text',
  options,
  unit = '',
  min,
  max,
  step = 1,
  placeholder = '',
}: EditablePropertyProps) {
  const safeValue = safeGet(value, '');
  const [localValue, setLocalValue] = useState(safeValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalValue(safeGet(value, ''));
  }, [value]);

  const handleChange = useCallback((newValue: string) => {
    setLocalValue(newValue);
    onChange(newValue);
  }, [onChange]);

  const handleNumberChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setLocalValue(newValue);
    if (newValue !== '') {
      onChange(newValue);
    }
  }, [onChange]);

  if (type === 'color') {
    // Convert rgb/rgba to hex for color picker
    const hexValue = safeValue.startsWith('#') ? safeValue : 
                     safeValue.startsWith('rgb') ? rgbToHex(safeValue) : '#000000';
    
    return (
      <div className="flex items-center justify-between py-1">
        <label className="text-xs text-muted-foreground">{label}</label>
        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              type="color"
              value={hexValue}
              onChange={(e) => handleChange(e.target.value)}
              className="w-8 h-8 rounded cursor-pointer border border-panel-border/50 bg-transparent appearance-none"
              style={{ 
                WebkitAppearance: 'none',
                padding: 0,
              }}
            />
            <div 
              className="absolute inset-0.5 rounded pointer-events-none"
              style={{ backgroundColor: hexValue }}
            />
          </div>
          <input
            type="text"
            value={localValue}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="#000000"
            className="text-xs bg-muted/50 border border-panel-border/50 px-2 py-1.5 rounded w-20 text-foreground font-mono focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none transition-colors"
          />
        </div>
      </div>
    );
  }

  if (type === 'select' && options) {
    return (
      <div className="flex items-center justify-between py-1">
        <label className="text-xs text-muted-foreground">{label}</label>
        <select
          value={safeValue}
          onChange={(e) => handleChange(e.target.value)}
          className="text-xs bg-muted/50 text-foreground px-2 py-1.5 rounded border border-panel-border/50 focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none transition-colors min-w-24"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (type === 'number') {
    return (
      <div className="flex items-center justify-between py-1">
        <label className="text-xs text-muted-foreground">{label}</label>
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            value={localValue}
            onChange={handleNumberChange}
            min={min}
            max={max}
            step={step}
            placeholder={placeholder}
            className="text-xs bg-muted/50 text-foreground px-2 py-1.5 rounded border border-panel-border/50 w-16 text-right font-mono focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none transition-colors"
          />
          {unit && (
            <span className="text-xs text-muted-foreground w-6">{unit}</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between py-1">
      <label className="text-xs text-muted-foreground">{label}</label>
      <input
        type="text"
        value={localValue}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        className="text-xs bg-muted/50 text-foreground px-2 py-1.5 rounded border border-panel-border/50 w-24 focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none transition-colors"
      />
    </div>
  );
}

// Text editing component with live preview
interface TextEditorProps {
  value: string;
  onChange: (value: string) => void;
  elementType: string;
}

function TextEditor({ value, onChange, elementType }: TextEditorProps) {
  const [localValue, setLocalValue] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newValue = e.target.value;
    setLocalValue(newValue);
    onChange(newValue);
  }, [onChange]);

  // Auto-resize textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
    }
  }, [localValue]);

  const isHeading = /^H[1-6]$/i.test(elementType);
  const isButton = elementType.toUpperCase() === 'BUTTON';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground">Edit Text</span>
        <span className="text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">
          {elementType}
        </span>
      </div>
      <textarea
        ref={textareaRef}
        value={localValue}
        onChange={handleChange}
        placeholder="Enter text content..."
        rows={isButton ? 1 : isHeading ? 2 : 3}
        className={cn(
          "w-full text-sm bg-muted/30 text-foreground px-3 py-2 rounded-lg border-2 border-primary/30 resize-none outline-none transition-all",
          "focus:border-primary focus:bg-muted/50 focus:ring-2 focus:ring-primary/10",
          "placeholder:text-muted-foreground/50",
          isHeading && "font-semibold",
          isButton && "text-center"
        )}
        style={{
          minHeight: isButton ? '40px' : '60px',
          maxHeight: '200px',
        }}
      />
      <p className="text-[10px] text-muted-foreground">
        Changes apply instantly to the preview
      </p>
    </div>
  );
}

export function DesignPanel({ selectedElement, onClearSelection, onOpenFile, onStyleUpdate, onTextChange }: DesignPanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>('design');
  const updateTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleStyleChange = useCallback(
    (propertyName: string, value: string) => {
      if (!selectedElement?.id || !onStyleUpdate) {
        return;
      }

      // Skip truly empty values
      if (value === undefined || value === null) {
        return;
      }

      // Clear previous timeout
      if (updateTimeoutRef.current) {
        clearTimeout(updateTimeoutRef.current);
      }

      // Minimal debounce for responsive updates
      updateTimeoutRef.current = setTimeout(() => {
        onStyleUpdate(selectedElement.id, {
          [propertyName]: value,
        });
      }, 30);
    },
    [selectedElement?.id, onStyleUpdate]
  );

  // Handle text content changes - uses onTextChange for tracking
  const handleTextUpdate = useCallback(
    (value: string) => {
      if (!selectedElement?.id) {
        return;
      }
      
      // Track the change for saving
      if (onTextChange) {
        onTextChange(selectedElement.id, value);
      }
      
      // Also update via style update for immediate preview
      if (onStyleUpdate) {
        onStyleUpdate(selectedElement.id, { textContent: value });
      }
    },
    [selectedElement?.id, onTextChange, onStyleUpdate]
  );

  const handleOpenFile = () => {
    if (selectedElement?.filePath && onOpenFile) {
      onOpenFile(selectedElement.filePath);
    }
  };

  // Check if element supports text editing
  const textEditableElements = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'BUTTON', 'A', 'LABEL', 'LI', 'TD', 'TH', 'STRONG', 'EM', 'B', 'I'];
  const isTextElement = selectedElement?.tagName 
    ? textEditableElements.includes(selectedElement.tagName.toUpperCase())
    : false;

  const hasTextContent = selectedElement?.textContent && selectedElement.textContent.trim().length > 0;

  return (
    <div className="h-full flex flex-col bg-sidebar">
      {/* Tabs */}
      <div className="flex border-b border-panel-border bg-sidebar shrink-0">
        <button
          onClick={() => setActiveTab('design')}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-all',
            activeTab === 'design'
              ? 'text-primary border-b-2 border-primary bg-gradient-to-t from-primary/5 to-transparent'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
          )}
        >
          <Paintbrush className="w-4 h-4" />
          Design
        </button>
        <button
          onClick={() => setActiveTab('props')}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-all',
            activeTab === 'props'
              ? 'text-primary border-b-2 border-primary bg-gradient-to-t from-primary/5 to-transparent'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
          )}
        >
          <Settings className="w-4 h-4" />
          Props
        </button>
        <button
          onClick={() => setActiveTab('styles')}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-all',
            activeTab === 'styles'
              ? 'text-primary border-b-2 border-primary bg-gradient-to-t from-primary/5 to-transparent'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
          )}
        >
          <Code2 className="w-4 h-4" />
          Styles
        </button>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-auto">
        {selectedElement ? (
          <div className="flex flex-col">
            {/* Selected Element Header */}
            <div className="p-4 border-b border-panel-border bg-gradient-to-b from-sidebar-accent/50 to-transparent">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Code2 className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {selectedElement.componentName || `<${safeGet(selectedElement.tagName, 'div').toLowerCase()}>`}
                    </div>
                    {selectedElement.className && (
                      <div className="text-xs text-muted-foreground truncate max-w-36" title={selectedElement.className}>
                        .{selectedElement.className.split(' ')[0]}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  onClick={onClearSelection}
                  className="p-2 rounded-lg hover:bg-destructive/10 hover:text-destructive transition-colors"
                  title="Clear selection"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              
              {/* File Link */}
              {selectedElement.filePath && (
                <button
                  onClick={handleOpenFile}
                  className="flex items-center gap-2 text-xs text-primary/80 hover:text-primary transition-colors group"
                >
                  <FileCode className="w-3.5 h-3.5" />
                  <span className="truncate max-w-48 group-hover:underline">{selectedElement.filePath}</span>
                </button>
              )}
            </div>
            
            {/* Tab Content */}
            {activeTab === 'design' ? (
              <div className="flex-1">
                {/* Text Editing Section - Prominent placement */}
                {isTextElement && (
                  <StyleSection 
                    title="Text Content" 
                    icon={<Type className="w-3.5 h-3.5" />}
                    defaultOpen={true}
                    highlight={true}
                  >
                    <TextEditor
                      value={safeGet(selectedElement.textContent, '')}
                      onChange={handleTextUpdate}
                      elementType={safeGet(selectedElement.tagName, 'div')}
                    />
                  </StyleSection>
                )}

                {/* Typography Section */}
                <StyleSection 
                  title="Typography" 
                  icon={<Type className="w-3.5 h-3.5" />}
                  defaultOpen={true}
                >
                  <EditableProperty
                    label="Font Size"
                    value={parseNumericValue(selectedElement?.computedStyles?.fontSize)}
                    onChange={(val) => handleStyleChange('fontSize', `${val}px`)}
                    type="text"
                    min={8}
                    max={120}
                    step={1}
                    unit="px"
                    placeholder="16"
                  />
                  <EditableProperty
                    label="Font Weight"
                    value={safeGet(selectedElement?.computedStyles?.fontWeight, '400')}
                    onChange={(val) => handleStyleChange('fontWeight', val)}
                    type="select"
                    options={[
                      { label: 'Thin (100)', value: '100' },
                      { label: 'Light (300)', value: '300' },
                      { label: 'Normal (400)', value: '400' },
                      { label: 'Medium (500)', value: '500' },
                      { label: 'Semibold (600)', value: '600' },
                      { label: 'Bold (700)', value: '700' },
                      { label: 'Black (900)', value: '900' },
                    ]}
                  />
                  <EditableProperty
                    label="Line Height"
                    value={parseNumericValue(selectedElement?.computedStyles?.lineHeight)}
                    onChange={(val) => handleStyleChange('lineHeight', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                    placeholder="24"
                  />
                  <EditableProperty
                    label="Text Align"
                    value={safeGet(selectedElement?.computedStyles?.textAlign, 'left')}
                    onChange={(val) => handleStyleChange('textAlign', val)}
                    type="select"
                    options={[
                      { label: 'Left', value: 'left' },
                      { label: 'Center', value: 'center' },
                      { label: 'Right', value: 'right' },
                      { label: 'Justify', value: 'justify' },
                    ]}
                  />
                  <EditableProperty
                    label="Letter Spacing"
                    value={parseNumericValue(selectedElement?.computedStyles?.letterSpacing)}
                    onChange={(val) => handleStyleChange('letterSpacing', `${val}px`)}
                    type="text"
                    step={0.5}
                    unit="px"
                    placeholder="0"
                  />
                </StyleSection>

                {/* Colors Section */}
                <StyleSection 
                  title="Colors" 
                  icon={<Palette className="w-3.5 h-3.5" />}
                  defaultOpen={true}
                >
                  <EditableProperty
                    label="Text Color"
                    value={safeGet(selectedElement?.computedStyles?.color, '#000000')}
                    onChange={(val) => handleStyleChange('color', val)}
                    type="color"
                  />
                  <EditableProperty
                    label="Background"
                    value={safeGet(selectedElement?.computedStyles?.backgroundColor, 'transparent')}
                    onChange={(val) => handleStyleChange('backgroundColor', val)}
                    type="color"
                  />
                </StyleSection>

                {/* Spacing Section */}
                <StyleSection 
                  title="Spacing" 
                  icon={<Box className="w-3.5 h-3.5" />}
                  defaultOpen={true}
                >
                  <EditableProperty
                    label="Padding"
                    value={parseNumericValue(selectedElement?.computedStyles?.padding)}
                    onChange={(val) => handleStyleChange('padding', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                    placeholder="0"
                  />
                  <EditableProperty
                    label="Margin"
                    value={parseNumericValue(selectedElement?.computedStyles?.margin)}
                    onChange={(val) => handleStyleChange('margin', `${val}px`)}
                    type="text"
                    step={1}
                    unit="px"
                    placeholder="0"
                  />
                  <EditableProperty
                    label="Gap"
                    value={parseNumericValue(selectedElement?.computedStyles?.gap)}
                    onChange={(val) => handleStyleChange('gap', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                    placeholder="0"
                  />
                </StyleSection>

                {/* Layout Section */}
                <StyleSection 
                  title="Layout" 
                  icon={<Layout className="w-3.5 h-3.5" />}
                  defaultOpen={false}
                >
                  <StyleRow label="Display" value={safeGet(selectedElement?.computedStyles?.display, '')} />
                  <EditableProperty
                    label="Flex Direction"
                    value={safeGet(selectedElement?.computedStyles?.flexDirection, 'row')}
                    onChange={(val) => handleStyleChange('flexDirection', val)}
                    type="select"
                    options={[
                      { label: 'Row', value: 'row' },
                      { label: 'Row Reverse', value: 'row-reverse' },
                      { label: 'Column', value: 'column' },
                      { label: 'Column Reverse', value: 'column-reverse' },
                    ]}
                  />
                  <EditableProperty
                    label="Justify Content"
                    value={safeGet(selectedElement?.computedStyles?.justifyContent, 'flex-start')}
                    onChange={(val) => handleStyleChange('justifyContent', val)}
                    type="select"
                    options={[
                      { label: 'Start', value: 'flex-start' },
                      { label: 'Center', value: 'center' },
                      { label: 'End', value: 'flex-end' },
                      { label: 'Space Between', value: 'space-between' },
                      { label: 'Space Around', value: 'space-around' },
                      { label: 'Space Evenly', value: 'space-evenly' },
                    ]}
                  />
                  <EditableProperty
                    label="Align Items"
                    value={safeGet(selectedElement?.computedStyles?.alignItems, 'stretch')}
                    onChange={(val) => handleStyleChange('alignItems', val)}
                    type="select"
                    options={[
                      { label: 'Start', value: 'flex-start' },
                      { label: 'Center', value: 'center' },
                      { label: 'End', value: 'flex-end' },
                      { label: 'Stretch', value: 'stretch' },
                      { label: 'Baseline', value: 'baseline' },
                    ]}
                  />
                </StyleSection>

                {/* Size Section */}
                <StyleSection 
                  title="Size" 
                  icon={<Maximize2 className="w-3.5 h-3.5" />}
                  defaultOpen={false}
                >
                  <EditableProperty
                    label="Width"
                    value={parseNumericValue(selectedElement?.computedStyles?.width)}
                    onChange={(val) => handleStyleChange('width', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                    placeholder="auto"
                  />
                  <EditableProperty
                    label="Height"
                    value={parseNumericValue(selectedElement?.computedStyles?.height)}
                    onChange={(val) => handleStyleChange('height', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                    placeholder="auto"
                  />
                  <EditableProperty
                    label="Min Width"
                    value={parseNumericValue(selectedElement?.computedStyles?.minWidth)}
                    onChange={(val) => handleStyleChange('minWidth', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                  />
                  <EditableProperty
                    label="Max Width"
                    value={parseNumericValue(selectedElement?.computedStyles?.maxWidth)}
                    onChange={(val) => handleStyleChange('maxWidth', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                  />
                </StyleSection>

                {/* Appearance Section */}
                <StyleSection 
                  title="Appearance" 
                  icon={<Eye className="w-3.5 h-3.5" />}
                  defaultOpen={false}
                >
                  <EditableProperty
                    label="Border Radius"
                    value={parseNumericValue(selectedElement?.computedStyles?.borderRadius)}
                    onChange={(val) => handleStyleChange('borderRadius', `${val}px`)}
                    type="text"
                    min={0}
                    step={1}
                    unit="px"
                    placeholder="0"
                  />
                  <EditableProperty
                    label="Opacity"
                    value={safeGet(selectedElement?.computedStyles?.opacity, '1')}
                    onChange={(val) => handleStyleChange('opacity', val)}
                    type="text"
                    min={0}
                    max={1}
                    step={0.1}
                    placeholder="1"
                  />
                  <StyleRow label="Box Shadow" value={safeGet(selectedElement?.computedStyles?.boxShadow, '')} />
                </StyleSection>

                {/* Bounding Box Section */}
                <StyleSection title="Bounding Box" defaultOpen={false}>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="text-xs">
                      <span className="text-muted-foreground">X: </span>
                      <span className="font-mono">{selectedElement?.rect ? Math.round(selectedElement.rect.left) : 0}px</span>
                    </div>
                    <div className="text-xs">
                      <span className="text-muted-foreground">Y: </span>
                      <span className="font-mono">{selectedElement?.rect ? Math.round(selectedElement.rect.top) : 0}px</span>
                    </div>
                    <div className="text-xs">
                      <span className="text-muted-foreground">W: </span>
                      <span className="font-mono">{selectedElement?.rect ? Math.round(selectedElement.rect.width) : 0}px</span>
                    </div>
                    <div className="text-xs">
                      <span className="text-muted-foreground">H: </span>
                      <span className="font-mono">{selectedElement?.rect ? Math.round(selectedElement.rect.height) : 0}px</span>
                    </div>
                  </div>
                </StyleSection>
              </div>
            ) : activeTab === 'props' ? (
              <div className="p-4 space-y-4">
                {/* Element Info */}
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Element ID</label>
                    <code className="mt-1 text-xs bg-muted/50 px-3 py-2 rounded-lg block truncate font-mono border border-panel-border/30">
                      {safeGet(selectedElement?.id, 'unknown')}
                    </code>
                  </div>
                  
                  <div>
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Tag Name</label>
                    <code className="mt-1 text-xs bg-muted/50 px-3 py-2 rounded-lg block font-mono border border-panel-border/30">
                      &lt;{safeGet(selectedElement?.tagName, 'div').toLowerCase()}&gt;
                    </code>
                  </div>
                  
                  {selectedElement?.className && (
                    <div>
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Classes</label>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {selectedElement.className.split(' ').filter(Boolean).slice(0, 8).map((cls, i) => (
                          <span key={i} className="text-xs bg-primary/10 text-primary px-2 py-1 rounded font-mono">
                            .{cls}
                          </span>
                        ))}
                        {selectedElement.className.split(' ').filter(Boolean).length > 8 && (
                          <span className="text-xs text-muted-foreground px-2 py-1">
                            +{selectedElement.className.split(' ').filter(Boolean).length - 8} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  
                  {hasTextContent && (
                    <div>
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Text Content</label>
                      <p className="mt-1 text-xs text-foreground bg-muted/50 px-3 py-2 rounded-lg border border-panel-border/30">
                        {safeGet(selectedElement.textContent, '').slice(0, 150)}
                        {safeGet(selectedElement.textContent, '').length > 150 && '...'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 space-y-4">
                {/* Computed Styles */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-panel-border/30">
                    <Code2 className="w-4 h-4 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Computed Styles</span>
                  </div>
                  
                  <div className="space-y-1 text-xs font-mono">
                    {selectedElement?.computedStyles && Object.entries(selectedElement.computedStyles)
                      .filter(([_, v]) => v && v !== 'none' && v !== 'normal' && v !== 'auto' && v !== '0px')
                      .slice(0, 20)
                      .map(([key, value]) => (
                        <div key={key} className="flex justify-between py-1 px-2 rounded hover:bg-muted/30">
                          <span className="text-muted-foreground">{key}:</span>
                          <span className="text-foreground truncate max-w-32" title={String(value)}>{String(value)}</span>
                        </div>
                      ))
                    }
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="text-center space-y-4">
              <div className="w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-muted/50 to-muted/30 flex items-center justify-center border border-panel-border/30">
                <MousePointer2 className="w-10 h-10 text-muted-foreground/50" />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">No element selected</p>
                <p className="text-xs text-muted-foreground leading-relaxed max-w-52 mx-auto">
                  Click on any element in the preview or select from the Layers panel to start editing.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
