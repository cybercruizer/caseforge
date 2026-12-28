import { History, RotateCcw, Trash2, X } from 'lucide-react';
import type { WorkspaceSnapshot } from '../utils/api';

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  snapshot: WorkspaceSnapshot;
}

interface HistoryPopoverProps {
  open: boolean;
  onClose: () => void;
  entries: HistoryEntry[];
  currentIndex: number;
  onJumpTo: (index: number) => void;
  onClear: () => void;
}

function formatStepTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function HistoryPopover({
  open,
  onClose,
  entries,
  currentIndex,
  onJumpTo,
  onClear,
}: HistoryPopoverProps) {
  if (!open) return null;

  // Render newest first so latest actions appear immediately at the top
  const reversed = entries
    .map((entry, idx) => ({ entry, idx }))
    .reverse();

  return (
    <div
      className="fixed top-[60px] right-5 z-40 w-[308px] max-h-[min(420px,calc(100vh-140px))] flex flex-col bg-white border border-[#D4D8DF] rounded-xl shadow-[0_12px_32px_rgba(15,23,42,0.14)] overflow-hidden"
      role="dialog"
      aria-label="Step log and undo history"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#F8F9FB] border-b border-[#E5E7EB]">
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-3.5 h-3.5 text-[#D95B16] shrink-0" />
          <span className="text-xs font-semibold text-[#111827] truncate">Step Log</span>
          <span className="text-[10px] font-mono text-[#64748B] tabular-nums shrink-0">
            {currentIndex + 1}/{entries.length}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {entries.length > 1 && (
            <button
              type="button"
              onClick={onClear}
              className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
              title="Clear history steps"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#64748B] hover:text-[#111827] hover:bg-[#E5E7EB]/60 rounded cursor-pointer"
            aria-label="Close step log"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Steps List */}
      <div className="overflow-y-auto cad-scroll p-2 space-y-1 flex-1">
        {reversed.map(({ entry, idx }) => {
          const isCurrent = idx === currentIndex;
          const isFuture = idx > currentIndex;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => onJumpTo(idx)}
              className={`w-full flex items-start justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-[#D95B16]/10 border border-[#D95B16]/40 text-[#111827]'
                  : isFuture
                    ? 'border border-transparent text-[#94A3B8] hover:bg-[#F8F9FB] hover:text-[#526071] opacity-65'
                    : 'border border-transparent text-[#374151] hover:bg-[#F3F4F6]'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <span
                  className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                    isCurrent
                      ? 'bg-[#D95B16]'
                      : isFuture
                        ? 'bg-[#CBD5E1]'
                        : 'bg-[#64748B]'
                  }`}
                />
                <div className="min-w-0">
                  <div className={`text-[11px] leading-snug truncate ${isCurrent ? 'font-semibold' : 'font-medium'}`}>
                    {entry.label}
                  </div>
                  <div className="text-[10px] font-mono text-[#94A3B8] tabular-nums mt-0.5">
                    #{idx + 1} · {formatStepTime(entry.timestamp)}
                  </div>
                </div>
              </div>
              {isFuture && (
                <RotateCcw className="w-3 h-3 shrink-0 mt-1 text-[#94A3B8]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Footer Hint */}
      <div className="px-3.5 py-2 bg-[#F8F9FB] border-t border-[#E5E7EB] text-[10px] text-[#64748B] flex items-center justify-between">
        <span>Click any step to jump</span>
        <span className="font-mono">Ctrl+Z / Ctrl+Y</span>
      </div>
    </div>
  );
}
