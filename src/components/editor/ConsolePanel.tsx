import { useEffect, useRef } from 'react';
import { Terminal, Trash2 } from 'lucide-react';

interface ConsolePanelProps {
  logs: string[];
  onClear: () => void;
}

export function ConsolePanel({ logs, onClear }: ConsolePanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="h-full flex flex-col bg-background border-t border-panel-border scrollbar-thin scrollbar-thumb-slate-700">      
      <div ref={scrollRef} className="flex-1 overflow-auto p-2 font-mono text-xs">
        {logs.length === 0 ? (
          <div className="text-muted-foreground italic">No logs yet...</div>
        ) : (
          logs.map((log, index) => (
            <div 
              key={index} 
              className="py-0.5 text-muted-foreground hover:bg-muted/30 px-1 rounded whitespace-pre-wrap break-all"
            >
              {log}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
