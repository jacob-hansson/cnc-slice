import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Files,
  FolderArchive,
  HardDriveUpload,
  Info,
  Layers,
  ListChecks,
  Loader2,
  PauseCircle,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { computeWcsTransform } from '../cam/toolpathEngine';
import {
  analyzeToolUsage,
  buildExportFiles,
  type ExportFileEntry,
  type ExportStrategy,
} from '../cam/exportPlanner';
import { OP_VISUAL_STYLE } from '../cam/simTimeline';
import type { ToolChangePolicy } from '../cam/gcodeGenerator';
import {
  uploadFileToMachine,
  type MachineQueuedFile,
  type TransferTarget,
} from '../cam/piBridgeClient';
import { createZipBlob } from '../utils/zipBuilder';
import { NumericInput } from './NumericInput';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem.toString().padStart(2, '0')}s`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadTextFile(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, filename);
}

interface TransferItemState {
  fileId: string;
  filename: string;
  state: 'pending' | 'uploading' | 'done' | 'error';
  message: string;
}

export function ExportModal() {
  const open = useCncStore((s) => s.showGcodeModal);
  const exportModalIntent = useCncStore((s) => s.exportModalIntent);
  const setOpen = useCncStore((s) => s.setShowGcodeModal);
  const setExportModalIntent = useCncStore((s) => s.setExportModalIntent);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const part = useCncStore((s) => s.part);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);
  const stock = useCncStore((s) => s.stock);
  const placement = useCncStore((s) => s.placement);

  const piConfig = useCncStore((s) => s.piConfig);
  const piStatus = useCncStore((s) => s.piStatus);
  const updatePiConfig = useCncStore((s) => s.updatePiConfig);
  const checkPiConnection = useCncStore((s) => s.checkPiConnection);
  const setSentMachineQueue = useCncStore((s) => s.setSentMachineQueue);

  const allToolpaths = useMemo(
    () => (sliceResult?.toolpaths ?? []).filter((tp) => tp.moves.length > 0),
    [sliceResult]
  );

  const fullAnalysis = useMemo(
    () => analyzeToolUsage(allToolpaths),
    [allToolpaths]
  );

  const [strategy, setStrategy] = useState<ExportStrategy>('by-tool');
  const [selectedOpIds, setSelectedOpIds] = useState<string[]>([]);
  const [toolChangePolicy, setToolChangePolicy] =
    useState<ToolChangePolicy>('none');
  const [toolChangeRetractZ, setToolChangeRetractZ] = useState(35);
  const [toolChangeParkXY, setToolChangeParkXY] = useState(true);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showMultiToolGuard, setShowMultiToolGuard] = useState(false);

  // Send-to-Machine transfer state
  const [transferTarget, setTransferTarget] = useState<TransferTarget>(
    piConfig.defaultTransferTarget
  );
  const [isSending, setIsSending] = useState(false);
  const [transferStates, setTransferStates] = useState<TransferItemState[]>([]);
  const [transferBanner, setTransferBanner] = useState<{
    tone: 'emerald' | 'amber' | 'red';
    title: string;
    detail: string;
    canOpenControl?: boolean;
  } | null>(null);

  // Reset sensible defaults whenever modal opens & refresh machine online status
  useEffect(() => {
    if (!open) {
      setShowMultiToolGuard(false);
      setIsSending(false);
      return;
    }
    const ids = allToolpaths.map((t) => t.operationId);
    setSelectedOpIds(ids);
    if (fullAnalysis.hasMultipleTools) {
      setStrategy('by-tool');
      setToolChangePolicy('none');
    } else {
      setStrategy('combined-one-go');
      setToolChangePolicy('none');
    }
    setActiveFileId(null);
    setShowMultiToolGuard(false);
    setTransferStates([]);
    setTransferBanner(null);
    setTransferTarget(piConfig.defaultTransferTarget);
    void checkPiConnection(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, allToolpaths, fullAnalysis.hasMultipleTools]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showMultiToolGuard) setShowMultiToolGuard(false);
        else setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, showMultiToolGuard, setOpen]);

  const machine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const material =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const stockDims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : [0, 0, 0];

  const wcs = useMemo(
    () => computeWcsTransform(machine, stock, stockDims, partSize[2], placement),
    [machine, stock, stockDims, partSize, placement]
  );

  const exportFiles = useMemo(
    () =>
      buildExportFiles({
        strategy,
        selectedOpIds,
        partName: part?.name ?? 'cnc_slice',
        machine,
        material,
        stock,
        stockDims,
        wcs,
        allToolpaths,
        toolChangePolicy,
        toolChangeRetractZ,
        toolChangeParkXY,
      }),
    [
      strategy,
      selectedOpIds,
      part?.name,
      machine,
      material,
      stock,
      stockDims,
      wcs,
      allToolpaths,
      toolChangePolicy,
      toolChangeRetractZ,
      toolChangeParkXY,
    ]
  );

  const activeFile: ExportFileEntry | null =
    exportFiles.find((f) => f.id === activeFileId) ?? exportFiles[0] ?? null;

  if (!open || !sliceResult) return null;

  const isSendMode = exportModalIntent === 'send-to-machine';
  const isMachineOnline = piStatus.state === 'online';

  // Check if the current selection produces a single file containing multiple different tools
  const activeBundleHasToolChanges = exportFiles.some((f) => f.hasToolChanges);
  const isUnsafeContinuousMultiTool =
    activeBundleHasToolChanges && toolChangePolicy === 'none';

  const activeBundleTools =
    strategy === 'selected-ops'
      ? analyzeToolUsage(
          allToolpaths.filter((tp) => selectedOpIds.includes(tp.operationId))
        )
      : fullAnalysis;

  const baseSlug = (part?.name ?? 'cnc_slice')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');

  const handleSelectStrategy = (next: ExportStrategy) => {
    setStrategy(next);
    setActiveFileId(null);
    setTransferStates([]);
    setTransferBanner(null);
    if (next === 'combined-one-go' && fullAnalysis.hasMultipleTools) {
      setToolChangePolicy('none');
      setShowMultiToolGuard(true);
    }
  };

  const handleCopyActive = async () => {
    if (!activeFile) return;
    if (isUnsafeContinuousMultiTool) {
      setShowMultiToolGuard(true);
      return;
    }
    await navigator.clipboard.writeText(activeFile.gcode);
    setCopiedId(activeFile.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownloadSingle = (file: ExportFileEntry) => {
    if (file.hasToolChanges && toolChangePolicy === 'none') {
      setShowMultiToolGuard(true);
      return;
    }
    downloadTextFile(file.gcode, file.filename);
  };

  const handleDownloadAllIndividual = () => {
    if (exportFiles.length === 0) return;
    if (isUnsafeContinuousMultiTool) {
      setShowMultiToolGuard(true);
      return;
    }
    exportFiles.forEach((f, idx) => {
      setTimeout(() => {
        downloadTextFile(f.gcode, f.filename);
      }, idx * 180);
    });
  };

  const handleDownloadZip = () => {
    if (exportFiles.length === 0) return;
    if (isUnsafeContinuousMultiTool) {
      setShowMultiToolGuard(true);
      return;
    }
    const zipBlob = createZipBlob(
      exportFiles.map((f) => ({ name: f.filename, content: f.gcode }))
    );
    const label = strategy === 'by-tool' ? 'by_tool' : 'per_operation';
    downloadBlob(zipBlob, `${baseSlug}_${label}_workbee.zip`);
  };

  const buildToolSummary = (f: ExportFileEntry) =>
    f.distinctTools
      .map((t) => `Ø${t.toolDiameter}mm ${t.toolName}`)
      .join(' → ');

  /** Send files to live Raspberry Pi / CNC storage (re-checks connection first if offline) */
  const handleSendToLiveMachine = async () => {
    if (exportFiles.length === 0) return;
    if (isUnsafeContinuousMultiTool) {
      setShowMultiToolGuard(true);
      return;
    }

    setIsSending(true);
    setTransferBanner(null);

    const status =
      piStatus.state === 'online' ? piStatus : await checkPiConnection(false);

    if (status.state !== 'online') {
      setIsSending(false);
      setTransferBanner({
        tone: 'red',
        title: `Could not reach machine at ${piConfig.controllerUrl}`,
        detail:
          'Check that your Raspberry Pi / WorkBee is powered on and on the same Wi-Fi/LAN, or click "Stage in Control Tab (Virtual Demo)" to test the multi-file job queue offline.',
      });
      return;
    }

    const initialProgress: TransferItemState[] = exportFiles.map((f) => ({
      fileId: f.id,
      filename: f.filename,
      state: 'pending',
      message: 'Waiting…',
    }));
    setTransferStates(initialProgress);

    const queued: MachineQueuedFile[] = [];
    let failedCount = 0;

    for (let i = 0; i < exportFiles.length; i++) {
      const f = exportFiles[i];
      setTransferStates((prev) =>
        prev.map((item) =>
          item.fileId === f.id
            ? {
                ...item,
                state: 'uploading',
                message:
                  transferTarget === 'controller-sd'
                    ? 'Transferring via Pi to CNC SD storage…'
                    : 'Uploading to Raspberry Pi job queue…',
              }
            : item
        )
      );

      try {
        const res = await uploadFileToMachine({
          controllerUrl: piConfig.controllerUrl,
          protocol: status.protocol,
          target: transferTarget,
          file: {
            filename: f.filename,
            gcode: f.gcode,
            title: f.title,
            subtitle: f.subtitle,
            toolSummary: buildToolSummary(f),
            estimatedTimeSec: f.estimatedTimeSec,
            lineCount: f.lineCount,
          },
        });

        setTransferStates((prev) =>
          prev.map((item) =>
            item.fileId === f.id
              ? { ...item, state: 'done', message: res.message }
              : item
          )
        );

        queued.push({
          id: `${Date.now()}-${i}-${f.id}`,
          filename: f.filename,
          title: f.title,
          subtitle: f.subtitle,
          toolSummary: buildToolSummary(f),
          estimatedTimeSec: f.estimatedTimeSec,
          lineCount: f.lineCount,
          gcode: f.gcode,
          target: transferTarget,
          destination: res.destination,
          sentAt: Date.now(),
          status: 'ready',
        });
      } catch (err) {
        failedCount += 1;
        const msg =
          err instanceof Error ? err.message : 'Upload failed (network error)';
        setTransferStates((prev) =>
          prev.map((item) =>
            item.fileId === f.id ? { ...item, state: 'error', message: msg } : item
          )
        );
      }
    }

    setIsSending(false);
    if (queued.length > 0) {
      setSentMachineQueue(queued);
    }

    if (failedCount === 0) {
      setTransferBanner({
        tone: 'emerald',
        title: `Sent ${queued.length} file${queued.length === 1 ? '' : 's'} to ${
          transferTarget === 'controller-sd'
            ? 'CNC Controller Storage (SD)'
            : 'Raspberry Pi Job Queue'
        }!`,
        detail:
          transferTarget === 'controller-sd'
            ? 'Files are stored on the CNC controller — verify your clamps & Work Zero (X0 Y0 Z0), then start from the machine panel or Control tab.'
            : 'Files are saved locally on the Raspberry Pi. Open the Control tab to verify cameras, probe Work Zero, and run each file safely.',
        canOpenControl: true,
      });
    } else {
      setTransferBanner({
        tone: 'amber',
        title: `${queued.length}/${exportFiles.length} files uploaded (${failedCount} failed)`,
        detail:
          'Check the Pi bridge logs or SD card free space and retry any failed files.',
        canOpenControl: queued.length > 0,
      });
    }
  };

  /** Stage all generated files into the Control workspace's Virtual Demo queue */
  const handleStageVirtualDemo = () => {
    if (exportFiles.length === 0) return;
    if (isUnsafeContinuousMultiTool) {
      setShowMultiToolGuard(true);
      return;
    }
    const now = Date.now();
    const queued: MachineQueuedFile[] = exportFiles.map((f, idx) => ({
      id: `demo-${now}-${idx}-${f.id}`,
      filename: f.filename,
      title: f.title,
      subtitle: f.subtitle,
      toolSummary: buildToolSummary(f),
      estimatedTimeSec: f.estimatedTimeSec,
      lineCount: f.lineCount,
      gcode: f.gcode,
      target: transferTarget,
      destination: 'virtual-demo',
      sentAt: now,
      status: 'ready',
    }));
    setSentMachineQueue(queued);
    setTransferStates(
      exportFiles.map((f) => ({
        fileId: f.id,
        filename: f.filename,
        state: 'done',
        message: 'Staged in Virtual WorkBee Queue',
      }))
    );
    setTransferBanner({
      tone: 'emerald',
      title: `Staged ${queued.length} file${queued.length === 1 ? '' : 's'} in Control Tab (Virtual Demo)`,
      detail:
        'Open the Control tab to step through your multi-file job queue, test probing Work Zero, and run a live virtual cut.',
      canOpenControl: true,
    });
  };

  const toggleSelectedOp = (opId: string) => {
    setSelectedOpIds((prev) =>
      prev.includes(opId) ? prev.filter((id) => id !== opId) : [...prev, opId]
    );
  };

  const previewLines = activeFile ? activeFile.gcode.split('\n') : [];
  const truncatedPreview = previewLines.length > 1400;
  const visiblePreviewLines = truncatedPreview
    ? [
        ...previewLines.slice(0, 750),
        `... (${(previewLines.length - 900).toLocaleString()} middle lines omitted in preview — full file included on Download/Send) ...`,
        ...previewLines.slice(-150),
      ]
    : previewLines;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-5"
      onClick={() => setOpen(false)}
    >
      <div
        className="relative w-[min(1220px,96vw)] h-[min(880px,92vh)] rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Export & Send Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/70 px-5 py-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                isSendMode
                  ? isMachineOnline
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                    : 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              }`}
            >
              {isSendMode ? (
                <Send className="w-4 h-4" />
              ) : (
                <FileCode2 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-zinc-100 truncate">
                  {isSendMode ? 'Send Job to Machine' : 'Export WorkBee G-Code (.nc)'}
                </h2>
                <span className="rounded-md bg-zinc-800 border border-zinc-700 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                  {part?.name ?? 'Untitled Part'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
                {machine.name} ({machine.spindleMode === 'vfd-pwm' ? 'VFD PWM' : 'Manual Router'}) ·{' '}
                {material.name} · {allToolpaths.length} op{allToolpaths.length === 1 ? '' : 's'} ·{' '}
                <span
                  className={
                    fullAnalysis.hasMultipleTools
                      ? 'text-amber-300 font-semibold'
                      : 'text-emerald-300 font-semibold'
                  }
                >
                  {fullAnalysis.distinctTools.length} unique tool
                  {fullAnalysis.distinctTools.length === 1 ? '' : 's'}
                </span>{' '}
                · Est. {formatTime(sliceResult.totalTimeSec)}
              </p>
            </div>
          </div>

          {/* Bambu-style Destination Switcher: Export to Computer vs Send to Machine */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              <button
                onClick={() => setExportModalIntent('export')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  !isSendMode
                    ? 'bg-sky-500 text-zinc-950 shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                Export to PC
              </button>
              <button
                onClick={() => setExportModalIntent('send-to-machine')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isSendMode
                    ? isMachineOnline
                      ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                      : 'bg-sky-500 text-zinc-950 shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                Send to Machine
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    isMachineOnline
                      ? isSendMode
                        ? 'bg-zinc-950'
                        : 'bg-emerald-400 animate-pulse'
                      : 'bg-zinc-500'
                  }`}
                />
              </button>
            </div>

            <button
              onClick={() => setOpen(false)}
              className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-2 text-zinc-400 hover:text-zinc-100 cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Two-Column Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT COLUMN: File Splitting Mode & Manual Tool Change Safety */}
          <div className="w-full lg:w-[440px] shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800 bg-zinc-950 overflow-y-auto p-4 space-y-4">
            {/* Export / Split Mode Cards */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                1. Choose File Split Mode
              </div>

              <ModeCard
                active={strategy === 'by-tool'}
                onClick={() => handleSelectStrategy('by-tool')}
                icon={<Wrench className="w-4 h-4 text-emerald-400" />}
                title="Separate Files by Tool"
                badge={
                  fullAnalysis.hasMultipleTools
                    ? `${fullAnalysis.consecutiveGroupCount} files · Recommended`
                    : '1 file'
                }
                badgeTone={fullAnalysis.hasMultipleTools ? 'emerald' : 'zinc'}
                description="Groups consecutive operations sharing the same bit into one .nc file per tool setup. Swap bits & re-zero Z0 cleanly between files."
              />

              <ModeCard
                active={strategy === 'per-operation'}
                onClick={() => handleSelectStrategy('per-operation')}
                icon={<Files className="w-4 h-4 text-sky-400" />}
                title="All Operations as Individual Files"
                badge={`${allToolpaths.length} .nc files`}
                badgeTone="sky"
                description="Exports every toolpath as its own numbered .nc file (01_Facing, 02_Pockets…). Great for testing & measuring step-by-step."
              />

              <ModeCard
                active={strategy === 'selected-ops'}
                onClick={() => handleSelectStrategy('selected-ops')}
                icon={<ListChecks className="w-4 h-4 text-fuchsia-400" />}
                title="Specific Toolpath(s) Only"
                badge={`${selectedOpIds.length}/${allToolpaths.length} selected`}
                badgeTone="fuchsia"
                description="Pick a single operation (e.g. just Bearing Seat or Chamfer) or check a custom subset of toolpaths."
              />

              <ModeCard
                active={strategy === 'combined-one-go'}
                onClick={() => handleSelectStrategy('combined-one-go')}
                icon={<Layers className="w-4 h-4 text-amber-400" />}
                title="Full Job in One File (One-Go)"
                badge={
                  fullAnalysis.hasMultipleTools
                    ? `⚠ ${fullAnalysis.distinctTools.length} Tools!`
                    : 'Single Tool · Safe'
                }
                badgeTone={fullAnalysis.hasMultipleTools ? 'amber' : 'emerald'}
                description={
                  fullAnalysis.hasMultipleTools
                    ? 'Combines all operations into 1 file. Requires tool-change pause (M0/M6) & Z re-probe support on manual routers.'
                    : 'All operations share the same tool — safe to run straight through in one .nc file!'
                }
              />
            </div>

            {/* Specific Operations Picker */}
            {strategy === 'selected-ops' && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    Select Toolpaths
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      onClick={() =>
                        setSelectedOpIds(allToolpaths.map((t) => t.operationId))
                      }
                      className="text-sky-400 hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-zinc-600">·</span>
                    <button
                      onClick={() => setSelectedOpIds([])}
                      className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {allToolpaths.map((tp, idx) => {
                    const checked = selectedOpIds.includes(tp.operationId);
                    const style = OP_VISUAL_STYLE[tp.operationType];
                    return (
                      <div
                        key={tp.operationId}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                          checked
                            ? 'border-sky-500/40 bg-sky-500/10'
                            : 'border-zinc-800/80 bg-zinc-950/60 opacity-70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectedOp(tp.operationId)}
                          className="accent-sky-400 cursor-pointer"
                        />
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: style.hex }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-zinc-100 truncate">
                            {idx + 1}. {tp.operationName}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-400 truncate">
                            Ø{tp.toolDiameter}mm {tp.toolName} ·{' '}
                            {formatTime(tp.estimatedTimeSec)}
                          </div>
                        </div>
                        <button
                          onClick={() => setSelectedOpIds([tp.operationId])}
                          className="rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 cursor-pointer shrink-0"
                          title="Select ONLY this operation"
                        >
                          Only
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Extra tool-swap optimization tip */}
            {strategy === 'by-tool' &&
              fullAnalysis.repeatedAfterSwapTools.length > 0 && (
                <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 p-3 text-[11px] text-sky-200 flex gap-2.5">
                  <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-sky-300">
                      Tip — Fewer Tool Swaps Possible:
                    </span>{' '}
                    <span className="text-sky-100/90">
                      {fullAnalysis.repeatedAfterSwapTools.join(', ')} appears both before and after another tool. Reordering operations in Slice so the same bit runs back-to-back reduces tool changes.
                    </span>
                  </div>
                </div>
              )}

            {/* MULTI-TOOL INLINE SAFETY WARNING & PAUSE CONFIG */}
            {activeBundleHasToolChanges && (
              <div
                className={`rounded-xl border p-3.5 space-y-3 ${
                  isUnsafeContinuousMultiTool
                    ? 'border-red-500/60 bg-red-950/35'
                    : 'border-amber-500/50 bg-amber-950/25'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {isUnsafeContinuousMultiTool ? (
                    <AlertOctagon className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <PauseCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <h3
                      className={`text-xs font-bold ${
                        isUnsafeContinuousMultiTool
                          ? 'text-red-300'
                          : 'text-amber-300'
                      }`}
                    >
                      {isUnsafeContinuousMultiTool
                        ? 'DANGER: Multiple Tools in Continuous One-Go File!'
                        : `Tool-Change Pause Active (${
                            toolChangePolicy === 'm0-pause' ? 'M0 Pause' : 'T# M6 Macro'
                          })`}
                    </h3>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      {isUnsafeContinuousMultiTool ? (
                        <>
                          This single file contains{' '}
                          <strong className="text-red-200">
                            {activeBundleTools.distinctTools.length} different tools
                          </strong>
                          . Running without a stop means your CNC will{' '}
                          <strong className="text-red-200">
                            keep milling with the wrong tool
                          </strong>
                          !
                        </>
                      ) : (
                        <>
                          Retracts to{' '}
                          <strong className="text-amber-200">Z{toolChangeRetractZ}mm</strong>, stops spindle,
                          {toolChangeParkXY ? ' parks at X0 Y0,' : ''} and emits{' '}
                          <code className="text-amber-200 font-mono">
                            {toolChangePolicy === 'm0-pause' ? 'M0' : 'T# M6'}
                          </code>{' '}
                          at each of the {activeBundleTools.toolChangeCount} tool change
                          {activeBundleTools.toolChangeCount === 1 ? '' : 's'}.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-[11px] text-zinc-300 space-y-1.5">
                  <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Manual Collet Z-Height Catch
                  </div>
                  <p className="text-zinc-400 leading-relaxed">
                    Swapping bits by hand changes Z stickout length. Standard GRBL / basic WorkBee jobs{' '}
                    <strong className="text-zinc-200">cannot re-probe Z0 while paused inside M0</strong> unless you have a Z-reprobe macro (Duet <code className="text-zinc-300">tfree.g/tpost.g</code>, FluidNC, CNCjs) or depth-stop collars.
                  </p>
                  <p className="text-emerald-300/95 font-medium">
                    Safest workflow: Separate Files by Tool → run File 1 → swap bit → re-zero Z0 (keep X0 Y0!) → run File 2.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <button
                    onClick={() => {
                      setStrategy('by-tool');
                      setToolChangePolicy('none');
                      setShowMultiToolGuard(false);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs py-2 px-3 cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Switch to Separate Files by Tool (Safest — {fullAnalysis.consecutiveGroupCount} files)
                  </button>

                  <button
                    onClick={() => {
                      setStrategy('per-operation');
                      setToolChangePolicy('none');
                      setShowMultiToolGuard(false);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-medium text-xs py-1.5 px-3 cursor-pointer transition-colors"
                  >
                    <Files className="w-3.5 h-3.5 text-sky-400" />
                    Switch to Individual File per Operation ({allToolpaths.length} files)
                  </button>

                  <div className="pt-1 border-t border-zinc-800/80 space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Or Insert Tool-Change Pause in Single File:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => setToolChangePolicy('m0-pause')}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                          toolChangePolicy === 'm0-pause'
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        M0 Pause + Park
                      </button>
                      <button
                        onClick={() => setToolChangePolicy('m6-pause')}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                          toolChangePolicy === 'm6-pause'
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        T# M6 Macro
                      </button>
                    </div>

                    {toolChangePolicy !== 'none' && (
                      <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Swap Retract Z (mm)
                          </label>
                          <NumericInput
                            value={toolChangeRetractZ}
                            min={machine.safeZ}
                            max={machine.workAreaZ}
                            step={5}
                            onChange={(v) => setToolChangeRetractZ(v)}
                            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-mono text-zinc-100"
                          />
                        </div>
                        <div className="flex items-end pb-1">
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={toolChangeParkXY}
                              onChange={(e) => setToolChangeParkXY(e.target.checked)}
                              className="accent-amber-400"
                            />
                            Park at X0 Y0
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Safe Single-Tool Confirmation */}
            {!activeBundleHasToolChanges && exportFiles.length > 0 && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 flex items-start gap-2.5 text-[11px] text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-emerald-300">
                    Safe for Manual Tool Changer
                  </div>
                  <p className="text-emerald-100/80 mt-0.5 leading-relaxed">
                    {exportFiles.length === 1
                      ? `Single tool (${exportFiles[0].distinctTools[0]?.toolName}) throughout the entire file — zero mid-job tool swaps needed.`
                      : `Every generated .nc file uses exactly 1 tool. Zero X/Y once, then re-probe Z0 on the stock top after each bit change!`}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Send-to-Machine Delivery Panel (when in Send mode) + Files List + Live G-Code Inspector */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-zinc-950">
            {/* SEND TO MACHINE PANEL (shown prominently at top of right side when in Send mode!) */}
            {isSendMode && (
              <div className="border-b border-zinc-800 bg-zinc-900/55 p-4 space-y-3 shrink-0 overflow-y-auto max-h-[48%]">
                {/* Machine Online Status & Quick Pi URL Check */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        isMachineOnline
                          ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-400'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {isMachineOnline ? (
                        <Wifi className="w-4 h-4" />
                      ) : (
                        <WifiOff className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold ${
                            isMachineOnline ? 'text-emerald-300' : 'text-zinc-200'
                          }`}
                        >
                          {isMachineOnline
                            ? `${piStatus.controllerName ?? 'Raspberry Pi CNC Bridge'} — ONLINE`
                            : piStatus.state === 'checking'
                            ? 'Checking Raspberry Pi / CNC…'
                            : 'Machine Currently Offline'}
                        </span>
                        {isMachineOnline && piStatus.latencyMs && (
                          <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                            {piStatus.latencyMs} ms · {piStatus.machineState ?? 'IDLE'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {isMachineOnline
                          ? `Ready via ${
                              piStatus.protocol === 'duet-rrf'
                                ? 'Direct Duet RRF HTTP'
                                : 'Raspberry Pi Bridge API'
                            } (${piConfig.controllerUrl})`
                          : 'Verify your Pi/WorkBee IP below or stage files into Control Tab Virtual Demo to test now.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 w-full sm:w-auto">
                    <input
                      type="text"
                      value={piConfig.controllerUrl}
                      onChange={(e) =>
                        updatePiConfig({ controllerUrl: e.target.value })
                      }
                      placeholder="http://workbee-pi.local:8080"
                      className="flex-1 sm:w-56 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      onClick={() => void checkPiConnection(false)}
                      disabled={piStatus.state === 'checking'}
                      className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          piStatus.state === 'checking' ? 'animate-spin text-sky-400' : ''
                        }`}
                      />
                      Check
                    </button>
                  </div>
                </div>

                {/* Delivery Method Choice: CNC SD Storage (via Pi) vs Pi Live Streaming */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    2. Choose How the Pi Runs the File(s) on Your CNC
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <button
                      onClick={() => {
                        setTransferTarget('controller-sd');
                        updatePiConfig({ defaultTransferTarget: 'controller-sd' });
                      }}
                      className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                        transferTarget === 'controller-sd'
                          ? 'border-emerald-500 bg-emerald-500/12 ring-1 ring-emerald-500/30'
                          : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                          <HardDriveUpload className="w-4 h-4 text-emerald-400" />
                          Offload to CNC Storage (SD Card)
                        </span>
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                          Most Reliable
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-zinc-400 leading-snug">
                        Pi transfers `.nc` file(s) onto the CNC controller&apos;s own SD card (<code className="text-zinc-300">/gcodes/</code> on Duet / FluidNC). Zero USB or Wi-Fi drop risk — start directly on the machine or from Control!
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        setTransferTarget('pi-stream');
                        updatePiConfig({ defaultTransferTarget: 'pi-stream' });
                      }}
                      className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                        transferTarget === 'pi-stream'
                          ? 'border-sky-500 bg-sky-500/12 ring-1 ring-sky-500/30'
                          : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                          <Cpu className="w-4 h-4 text-sky-400" />
                          Queue on Pi &amp; Run Live
                        </span>
                        <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                          Any USB CNC
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-zinc-400 leading-snug">
                        Saves `.nc` file(s) locally on the Raspberry Pi so the Pi streams them over short shielded USB (works with GRBL / BlackBox / Duet) while you monitor cameras in Control.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Live Transfer Result Banner */}
                {transferBanner && (
                  <div
                    className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
                      transferBanner.tone === 'emerald'
                        ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200'
                        : transferBanner.tone === 'amber'
                        ? 'border-amber-500/50 bg-amber-950/35 text-amber-200'
                        : 'border-red-500/50 bg-red-950/35 text-red-200'
                    }`}
                  >
                    <div className="space-y-0.5 flex-1 min-w-[200px]">
                      <div className="font-bold">{transferBanner.title}</div>
                      <div className="text-[11px] opacity-90">
                        {transferBanner.detail}
                      </div>
                    </div>
                    {transferBanner.canOpenControl && (
                      <button
                        onClick={() => {
                          setOpen(false);
                          setActiveWorkspace('control');
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs px-3 py-1.5 cursor-pointer shrink-0"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        Open Control Tab
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Generated Files Strip */}
            <div className="border-b border-zinc-800 bg-zinc-900/35 p-3.5 space-y-2 shrink-0 max-h-[220px] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {isSendMode
                    ? `3. Files Ready to Send (${exportFiles.length})`
                    : `2. Files to Export (${exportFiles.length})`}
                </span>
                {exportFiles.length > 1 && (
                  <span className="text-[10px] text-zinc-400">
                    Click any file to inspect its G-code
                  </span>
                )}
              </div>

              {exportFiles.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                  Select at least one operation on the left to generate G-code.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {exportFiles.map((file) => {
                    const isSelected = activeFile?.id === file.id;
                    const tx = transferStates.find((t) => t.fileId === file.id);
                    return (
                      <div
                        key={file.id}
                        onClick={() => setActiveFileId(file.id)}
                        className={`flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-sky-500/60 bg-sky-500/10'
                            : 'border-zinc-800/90 bg-zinc-900/70 hover:border-zinc-700'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-zinc-100 truncate">
                              {file.filename}
                            </span>
                            {file.hasToolChanges && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase shrink-0 ${
                                  toolChangePolicy === 'none'
                                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                }`}
                              >
                                {toolChangePolicy === 'none'
                                  ? '⚠ Unpaused Swap'
                                  : `${file.toolChangeCount}× ${
                                      toolChangePolicy === 'm0-pause' ? 'M0 Pause' : 'M6'
                                    }`}
                              </span>
                            )}
                            {tx && (
                              <span
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold shrink-0 ${
                                  tx.state === 'done'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : tx.state === 'uploading'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : tx.state === 'error'
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-zinc-800 text-zinc-400'
                                }`}
                              >
                                {tx.state === 'uploading' && (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                )}
                                {tx.state === 'done' && (
                                  <Check className="w-2.5 h-2.5" />
                                )}
                                {tx.message}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                            {file.title} · {file.subtitle}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="hidden sm:block text-right font-mono text-[10px] text-zinc-400">
                            <div className="text-emerald-400">
                              {formatTime(file.estimatedTimeSec)}
                            </div>
                            <div>
                              {file.lineCount.toLocaleString()} lines ·{' '}
                              {(file.sizeBytes / 1024).toFixed(1)} KB
                            </div>
                          </div>
                          {!isSendMode && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadSingle(file);
                              }}
                              className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-emerald-500 hover:text-zinc-950 hover:border-emerald-400 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 transition-colors cursor-pointer"
                              title={`Download ${file.filename}`}
                            >
                              <Download className="w-3.5 h-3.5" />
                              .nc
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active File G-Code Inspector */}
            <div className="flex-1 min-h-0 flex flex-col">
              {activeFile ? (
                <>
                  <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/25 px-4 py-2 shrink-0">
                    <div className="text-[11px] font-mono text-zinc-300 truncate">
                      Preview:{' '}
                      <span className="text-sky-300 font-semibold">
                        {activeFile.filename}
                      </span>{' '}
                      <span className="text-zinc-500">
                        ({activeFile.lineCount.toLocaleString()} lines)
                      </span>
                    </div>
                    <button
                      onClick={handleCopyActive}
                      className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      {copiedId === activeFile.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === activeFile.id ? 'Copied' : 'Copy File'}
                    </button>
                  </div>

                  <div className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed bg-zinc-950 select-text">
                    {visiblePreviewLines.map((line, i) => {
                      const isPause =
                        line.startsWith('M0') ||
                        line.includes('M6') ||
                        line.includes('TOOL CHANGE') ||
                        line.includes('WARNING:');
                      const isSpindle =
                        line.startsWith('M3') || line.startsWith('M5');
                      const isComment = line.startsWith('(');
                      const isRapid = line.startsWith('G0 ');
                      return (
                        <div
                          key={i}
                          className={
                            isPause
                              ? 'text-amber-300 font-semibold bg-amber-500/10 px-1 -mx-1 rounded'
                              : isSpindle
                              ? 'text-fuchsia-300 font-semibold'
                              : isComment
                              ? 'text-zinc-500'
                              : isRapid
                              ? 'text-sky-300/85'
                              : 'text-emerald-300/90'
                          }
                        >
                          {line || '\u00A0'}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                  No file selected to preview.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Primary Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-900/75 px-5 py-3 shrink-0">
          <div className="text-xs text-zinc-400">
            {exportFiles.length === 0 ? (
              'Select operations to continue'
            ) : isSendMode ? (
              <span>
                CNC Safety: Files are uploaded ready-to-run —{' '}
                <strong className="text-zinc-200">
                  verify clamps &amp; Work Zero before starting
                </strong>
              </span>
            ) : exportFiles.length === 1 ? (
              <span>
                Ready to export{' '}
                <strong className="text-zinc-100 font-mono">
                  {exportFiles[0].filename}
                </strong>
              </span>
            ) : (
              <span>
                Ready to export{' '}
                <strong className="text-zinc-100">
                  {exportFiles.length} separate .nc files
                </strong>{' '}
                (safe manual tool changes)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 cursor-pointer"
            >
              Close
            </button>

            {isUnsafeContinuousMultiTool ? (
              <button
                onClick={() => setShowMultiToolGuard(true)}
                className="flex items-center gap-1.5 rounded-lg bg-red-500 hover:bg-red-400 px-4 py-2 text-xs font-bold text-zinc-950 transition-colors cursor-pointer"
              >
                <AlertOctagon className="w-4 h-4" />
                Resolve Multi-Tool Warning…
              </button>
            ) : isSendMode ? (
              <>
                {!isMachineOnline && (
                  <button
                    onClick={handleStageVirtualDemo}
                    disabled={exportFiles.length === 0 || isSending}
                    className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-semibold text-sky-300 cursor-pointer transition-colors disabled:opacity-40"
                    title="Load all files into the Control workspace's Virtual Demo queue to preview running them"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Stage in Control Tab (Demo)
                  </button>
                )}

                <button
                  onClick={() => void handleSendToLiveMachine()}
                  disabled={exportFiles.length === 0 || isSending}
                  className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 ${
                    isMachineOnline
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-sm'
                      : 'border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                  }`}
                >
                  {isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : transferTarget === 'controller-sd' ? (
                    <HardDriveUpload className="w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {isSending
                    ? 'Sending to Machine…'
                    : isMachineOnline
                    ? transferTarget === 'controller-sd'
                      ? `Send ${exportFiles.length} File${
                          exportFiles.length === 1 ? '' : 's'
                        } to CNC Storage (SD)`
                      : `Send ${exportFiles.length} File${
                          exportFiles.length === 1 ? '' : 's'
                        } to Raspberry Pi`
                    : 'Retry Pi Connection & Send'}
                </button>
              </>
            ) : exportFiles.length <= 1 ? (
              <button
                onClick={() => activeFile && handleDownloadSingle(activeFile)}
                disabled={!activeFile}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-zinc-950 transition-colors cursor-pointer disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                Download .nc File
              </button>
            ) : (
              <>
                <button
                  onClick={handleDownloadAllIndividual}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-semibold text-emerald-300 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download All ({exportFiles.length} × .nc)
                </button>
                <button
                  onClick={handleDownloadZip}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-zinc-950 cursor-pointer transition-colors shadow-sm"
                >
                  <FolderArchive className="w-4 h-4" />
                  Download All as .zip
                </button>
              </>
            )}
          </div>
        </div>

        {/* MULTI-TOOL SAFETY GUARD POPUP DIALOG */}
        {showMultiToolGuard && activeBundleTools.hasMultipleTools && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
            onClick={() => setShowMultiToolGuard(false)}
          >
            <div
              className="w-full max-w-xl rounded-2xl border border-red-500/60 bg-zinc-950 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3 border-b border-red-500/30 bg-red-950/40 px-5 py-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/20 border border-red-500/50 text-red-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-red-200">
                    Hold On! You Have {activeBundleTools.distinctTools.length} Different Tools in This Job
                  </h3>
                  <p className="text-xs text-red-200/80 mt-0.5">
                    You shouldn&apos;t run this as one continuous file — your CNC could end up milling with the wrong tool!
                  </p>
                </div>
                <button
                  onClick={() => setShowMultiToolGuard(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Tools Detected in Export Order:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeBundleTools.distinctTools.map((t, i) => (
                      <span
                        key={t.toolId}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-100"
                      >
                        <span className="text-amber-400 font-bold">T{i + 1}</span>
                        <span>
                          Ø{t.toolDiameter}mm {t.toolName}
                        </span>
                        <span className="text-zinc-500">
                          ({t.opCount} op{t.opCount === 1 ? '' : 's'})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3.5 space-y-2 text-[11px] leading-relaxed text-zinc-300">
                  <div className="font-semibold text-amber-300">
                    Can you use a Tool-Change Pause (`M0`) in one file on a manual router?
                  </div>
                  <p>
                    <strong className="text-zinc-100">Yes, technically</strong> — CNC Slice can insert a retract + spindle stop (<code className="text-amber-200">M5</code>) + park at X0 Y0 + pause (<code className="text-amber-200">M0</code>) between tools.
                  </p>
                  <p>
                    <strong className="text-red-300">The Catch:</strong> On a manual collet router (Makita / ER20), every new bit sticks out a different Z length. Standard GRBL / basic WorkBee jobs <strong>don&apos;t let you re-probe Z0 while paused inside M0</strong> — so unless you have a Z-reprobe macro (Duet <code className="text-zinc-200">tfree.g/tpost.g</code>, FluidNC, CNCjs) or depth-stop collars, resuming after <code className="text-amber-200">M0</code> will cut at the wrong depth!
                  </p>
                  <p className="text-emerald-300 font-medium">
                    Recommendation: Separate Files by Tool — swap bits &amp; re-zero Z0 safely between files while keeping X0 Y0 untouched.
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    onClick={() => {
                      setStrategy('by-tool');
                      setToolChangePolicy('none');
                      setShowMultiToolGuard(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-4 py-2.5 cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Archive className="w-4 h-4" />
                      Switch to Separate Files by Tool (Recommended)
                    </span>
                    <span className="rounded bg-zinc-950/20 px-2 py-0.5 text-[10px]">
                      {fullAnalysis.consecutiveGroupCount} files
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setStrategy('per-operation');
                      setToolChangePolicy('none');
                      setShowMultiToolGuard(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 font-semibold px-4 py-2.5 cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Files className="w-4 h-4 text-sky-400" />
                      Switch to Every Operation as Separate File
                    </span>
                    <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px]">
                      {allToolpaths.length} files
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setToolChangePolicy('m0-pause');
                      setShowMultiToolGuard(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-semibold px-4 py-2.5 cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <PauseCircle className="w-4 h-4 text-amber-400" />
                      Add Tool-Change Pause (M0 + Park + Spindle Stop)
                    </span>
                    <span className="text-[10px] text-amber-300/80">
                      Needs Z re-probe
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ModeCard({
  active,
  onClick,
  icon,
  title,
  badge,
  badgeTone,
  description,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  badge: string;
  badgeTone: 'emerald' | 'sky' | 'fuchsia' | 'amber' | 'zinc';
  description: string;
}) {
  const toneClass: Record<typeof badgeTone, string> = {
    emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    sky: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    fuchsia: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40',
    amber: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    zinc: 'bg-zinc-800 text-zinc-300 border-zinc-700',
  };

  return (
    <button
      onClick={onClick}
      className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
        active
          ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/30'
          : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 hover:bg-zinc-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <span className="text-xs font-bold text-zinc-100 truncate">
            {title}
          </span>
        </div>
        <span
          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${toneClass[badgeTone]}`}
        >
          {badge}
        </span>
      </div>
      <p className="mt-1.5 text-[11px] text-zinc-400 leading-snug">
        {description}
      </p>
    </button>
  );
}
