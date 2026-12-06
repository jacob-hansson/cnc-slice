import { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { useCncStore } from '../store/useCncStore';

export function GcodeModal() {
  const [copied, setCopied] = useState(false);
  const open = useCncStore((s) => s.showGcodeModal);
  const setOpen = useCncStore((s) => s.setShowGcodeModal);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const part = useCncStore((s) => s.part);

  if (!open || !sliceResult) return null;

  const lines = sliceResult.gcode.split('\n');
  const previewText =
    lines.length > 1200
      ? [
          ...lines.slice(0, 600),
          `\n... (${(lines.length - 700).toLocaleString()} middle lines omitted in preview — full file included on Copy/Download) ...\n`,
          ...lines.slice(-100),
        ].join('\n')
      : sliceResult.gcode;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(sliceResult.gcode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const baseName = (part?.name ?? 'cnc_slice')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    const blob = new Blob([sliceResult.gcode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_workbee.nc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-6"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-3xl h-[80vh] rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              WorkBee G-Code Preview
            </h3>
            <p className="text-[11px] text-zinc-400 font-mono">
              {lines.length.toLocaleString()} lines ·{' '}
              {(sliceResult.gcode.length / 1024).toFixed(1)} KB
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Copy All'}
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .nc
            </button>
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <pre className="flex-1 overflow-auto p-4 text-[11px] leading-relaxed font-mono text-emerald-300/90 bg-zinc-950 select-text">
          {previewText}
        </pre>
      </div>
    </div>
  );
}
