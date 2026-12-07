import { useRef } from 'react';
import * as THREE from 'three';
import {
  CheckCircle2,
  Cuboid,
  Download,
  FlipVertical2,
  Play,
  RefreshCw,
  RotateCw,
  Send,
  Sparkles,
  Upload,
  Wand2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  approvalKey,
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
  type ExportModalIntent,
} from '../store/useCncStore';
import { loadCadFile } from '../geometry/loaders';
import { getToolMaterialStatus } from '../cam/autoSlice';
import { analyzeToolUsage } from '../cam/exportPlanner';
import { OP_VISUAL_STYLE } from '../cam/simTimeline';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';
import { Viewport3D } from './Viewport3D';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem.toString().padStart(2, '0')}s`;
}

export function EasyModeView() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const materials = useCncStore((s) => s.materials);
  const tools = useCncStore((s) => s.tools);
  const presets = useCncStore((s) => s.presets);
  const approvedDefaults = useCncStore((s) => s.approvedDefaults);
  const operations = useCncStore((s) => s.operations);
  const primaryToolId = useCncStore((s) => s.primaryToolId);
  const detailToolId = useCncStore((s) => s.detailToolId);
  const chamferToolId = useCncStore((s) => s.chamferToolId);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const showStockSim = useCncStore((s) => s.showStockSim);
  const piStatus = useCncStore((s) => s.piStatus);
  const piUrl = useCncStore((s) => s.piConfig.controllerUrl);

  const setPart = useCncStore((s) => s.setPart);
  const loadSamplePart = useCncStore((s) => s.loadSamplePart);
  const setLoading = useCncStore((s) => s.setLoading);
  const setError = useCncStore((s) => s.setError);
  const applyPartOrientationQuat = useCncStore((s) => s.applyPartOrientationQuat);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const updateStock = useCncStore((s) => s.updateStock);
  const setPrimaryToolId = useCncStore((s) => s.setPrimaryToolId);
  const setDetailToolId = useCncStore((s) => s.setDetailToolId);
  const setChamferToolId = useCncStore((s) => s.setChamferToolId);
  const runAutoSlice = useCncStore((s) => s.runAutoSlice);
  const toggleDisplay = useCncStore((s) => s.toggleDisplay);
  const setSimProgress = useCncStore((s) => s.setSimProgress);
  const setSimPlaying = useCncStore((s) => s.setSimPlaying);
  const setShowGcodeModal = useCncStore((s) => s.setShowGcodeModal);
  const setMissingProfilePrompt = useCncStore((s) => s.setMissingProfilePrompt);
  const checkPiConnection = useCncStore((s) => s.checkPiConnection);

  const activeMat =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : null;
  const toolAnalysis = analyzeToolUsage(sliceResult?.toolpaths ?? []);

  // Sensible auto-picks for beginner toggles
  const bestSmallTool =
    tools.find(
      (t) =>
        (t.type === 'flat-endmill' || t.type === 'bull-endmill') &&
        t.diameter <= 3.5 &&
        t.id !== primaryToolId
    ) ?? null;
  const bestChamferTool =
    tools.find((t) => t.type === 'chamfer' || t.type === 'roundover') ?? null;

  const flatCuttingTools = tools.filter(
    (t) =>
      t.type === 'flat-endmill' ||
      t.type === 'bull-endmill' ||
      t.type === 'ball-endmill'
  );
  const primaryChoices = flatCuttingTools.length > 0 ? flatCuttingTools : tools;

  const handleUpload = async (file: File) => {
    try {
      setError(null);
      setLoading(`Importing ${file.name}…`);
      const loaded = await loadCadFile(file);
      setPart(loaded);
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Failed to load CAD file.');
    }
  };

  const rotatePart = (axis: 'x' | 'z', deg: number) => {
    const q = new THREE.Quaternion().setFromAxisAngle(
      axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1),
      (deg * Math.PI) / 180
    );
    applyPartOrientationQuat(q);
  };

  const applyEasyMargin = (mm: number) => {
    if (mm <= 0) {
      updateStock({ mode: 'snug', marginX: 0, marginY: 0, marginXY: 0, topOffsetZ: 0 });
    } else {
      updateStock({ mode: 'relative', marginX: mm, marginY: mm, marginXY: mm });
    }
    setTimeout(() => runAutoSlice(true), 0);
  };

  const currentMargin =
    stock.mode === 'snug' ? 0 : Math.round(stock.marginX || stock.marginXY || 15);

  const handleWatchCutPreview = () => {
    if (!showStockSim) {
      toggleDisplay('showStockSim');
    }
    setSimProgress(0);
    setSimPlaying(true);
  };

  const handleOpenExport = (intent: ExportModalIntent) => {
    if (!sliceResult) return;
    const unconfirmed = Array.from(
      new Set(
        operations
          .filter((o) => o.enabled)
          .map((o) => o.toolId)
          .filter(
            (tid) =>
              !getToolMaterialStatus(presets, tid, stock.materialId).hasMaterialProfile &&
              !approvedDefaults[approvalKey(tid, stock.materialId)]
          )
      )
    );
    if (unconfirmed.length > 0) {
      setMissingProfilePrompt({
        reason: 'export',
        materialId: stock.materialId,
        missingToolIds: unconfirmed,
        triggerExportAfter: true,
        exportIntent: intent,
      });
      return;
    }
    setShowGcodeModal(true, intent);
  };

  return (
    <main className="flex flex-1 min-h-0 overflow-hidden">
      {/* Guided Beginner Left Sidebar (Auto-Slice Only) */}
      <aside className="w-[360px] shrink-0 border-r border-zinc-800/90 bg-zinc-950 flex flex-col h-full">
        {/* Friendly Mode Banner */}
        <div className="px-4 py-3 border-b border-zinc-800/90 bg-emerald-950/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <div>
              <div className="text-xs font-bold text-zinc-100">
                Easy Auto-Slicer
              </div>
              <div className="text-[10px] text-zinc-400">
                Simple 3-step setup — all CAM settings handled automatically
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable 3-Step Wizard */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* STEP 1: Model */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                  1
                </span>
                Your 3D Model
              </span>
              <button
                onClick={loadSamplePart}
                className="text-[10px] text-sky-400 hover:underline cursor-pointer"
              >
                Sample Plate
              </button>
            </div>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-sky-500/50 bg-sky-500/10 hover:bg-sky-500/20 py-2.5 px-3 text-xs font-semibold text-sky-300 transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Open .STEP or .STL File
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".step,.stp,.stl"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
                e.target.value = '';
              }}
            />

            {part && partSize && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/75 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-zinc-200 truncate">
                  {part.name}
                </span>
                <span className="font-mono text-zinc-400 shrink-0">
                  {Math.round(partSize[0])}×{Math.round(partSize[1])}×{Math.round(partSize[2])}mm
                </span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <button
                onClick={() => rotatePart('z', 90)}
                className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 font-medium text-zinc-300 cursor-pointer"
              >
                <RotateCw className="w-3 h-3 text-sky-400" />
                Rotate 90°
              </button>
              <button
                onClick={() => rotatePart('x', 180)}
                className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 font-medium text-zinc-300 cursor-pointer"
              >
                <FlipVertical2 className="w-3 h-3 text-amber-400" />
                Flip Over
              </button>
              <button
                onClick={() => setActiveWorkspace('import')}
                className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 font-medium text-sky-300 cursor-pointer"
                title="Click any flat face on the model to lay it flat on the CNC table"
              >
                Lay Flat…
              </button>
            </div>
          </section>

          {/* STEP 2: Material & Simple Stock Size */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                  2
                </span>
                Pick Material
              </span>
              <span className="text-[10px] font-mono text-zinc-400">
                Stock {Math.round(dims.width)}×{Math.round(dims.depth)}×{dims.thickness}mm
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
              {materials.map((mat) => {
                const active = mat.id === stock.materialId;
                return (
                  <button
                    key={mat.id}
                    onClick={() => {
                      updateStock({ materialId: mat.id });
                      setTimeout(() => runAutoSlice(false), 0);
                    }}
                    className={`flex items-center gap-2 rounded-lg border p-2 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-500/30'
                        : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                    }`}
                  >
                    <MaterialSwatchIcon material={mat} size={24} />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-zinc-100 truncate">
                        {mat.name}
                      </div>
                      <div className="text-[9px] text-zinc-500 capitalize">
                        {mat.category}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Simple Clamp Margin + Optional Top Skim */}
            <div className="space-y-2 pt-1 border-t border-zinc-800/80">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-400">Extra Clamp Margin:</span>
                <div className="flex gap-1">
                  {[
                    { label: 'Snug', mm: 0 },
                    { label: '+15mm', mm: 15 },
                    { label: '+30mm', mm: 30 },
                  ].map((opt) => (
                    <button
                      key={opt.mm}
                      onClick={() => applyEasyMargin(opt.mm)}
                      className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
                        currentMargin === opt.mm
                          ? 'border-sky-500/50 bg-sky-500/20 text-sky-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between text-[11px] text-zinc-300 cursor-pointer">
                <span>Skim top flat first (0.5 mm facing pass)</span>
                <input
                  type="checkbox"
                  checked={stock.mode !== 'snug' && stock.topOffsetZ > 0}
                  onChange={(e) => {
                    updateStock({
                      mode: stock.mode === 'snug' && e.target.checked ? 'relative' : stock.mode,
                      topOffsetZ: e.target.checked ? 0.5 : 0,
                    });
                    setTimeout(() => runAutoSlice(true), 0);
                  }}
                  className="accent-emerald-400"
                />
              </label>
            </div>
          </section>

          {/* STEP 3: Bit Choice & Auto-Slice */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
            <span className="flex items-center gap-2 text-xs font-bold text-zinc-100">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                3
              </span>
              Choose Endmill &amp; Slice
            </span>

            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Main Cutting Bit (for {activeMat.name})
              </label>
              <select
                value={primaryToolId}
                onChange={(e) => {
                  setPrimaryToolId(e.target.value);
                  setTimeout(() => runAutoSlice(false), 0);
                }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 focus:border-emerald-400 focus:outline-none"
              >
                {primaryChoices.map((t) => {
                  const ok = getToolMaterialStatus(presets, t.id, stock.materialId).hasMaterialProfile;
                  return (
                    <option key={t.id} value={t.id}>
                      {ok ? '✓' : '◆'} Ø{t.diameter}mm — {t.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5 pt-0.5 text-[11px]">
              {bestSmallTool && (
                <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(detailToolId)}
                    onChange={(e) => {
                      setDetailToolId(e.target.checked ? bestSmallTool.id : null);
                      setTimeout(() => runAutoSlice(false), 0);
                    }}
                    className="accent-emerald-400"
                  />
                  <span>
                    Use small bit for bolt holes{' '}
                    <span className="text-zinc-500 font-mono text-[10px]">
                      (Ø{bestSmallTool.diameter}mm)
                    </span>
                  </span>
                </label>
              )}

              {bestChamferTool && (
                <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(chamferToolId)}
                    onChange={(e) => {
                      setChamferToolId(e.target.checked ? bestChamferTool.id : null);
                      setTimeout(() => runAutoSlice(false), 0);
                    }}
                    className="accent-emerald-400"
                  />
                  <span>
                    Add smooth 45° edge chamfers{' '}
                    <span className="text-zinc-500 font-mono text-[10px]">
                      (Ø{bestChamferTool.diameter}mm)
                    </span>
                  </span>
                </label>
              )}
            </div>

            <button
              onClick={() => runAutoSlice(false)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold text-xs py-2.5 px-3 transition-colors cursor-pointer shadow-sm"
            >
              <Wand2 className="w-4 h-4" />
              Auto-Slice Model
            </button>
          </section>

          {/* Auto-Generated Cut Plan Summary (Read-Only, Beginner Friendly) */}
          {sliceResult && sliceResult.toolpaths.length > 0 && (
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Auto Cut Plan Ready
                </span>
                <span className="font-mono font-bold text-zinc-100">
                  Est. {formatTime(sliceResult.totalTimeSec)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {sliceResult.toolpaths.map((tp, idx) => (
                  <span
                    key={tp.operationId}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/80 px-2 py-0.5 text-[10px] text-zinc-300"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: OP_VISUAL_STYLE[tp.operationType].hex,
                      }}
                    />
                    {idx + 1}. {tp.operationName}
                  </span>
                ))}
              </div>

              <button
                onClick={handleWatchCutPreview}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-semibold text-[11px] py-1.5 cursor-pointer transition-colors"
              >
                {showStockSim ? (
                  <Play className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Cuboid className="w-3.5 h-3.5" />
                )}
                Watch 3D Cut Simulation
              </button>
            </section>
          )}
        </div>

        {/* Sticky Bottom Footer: Export & Send to Machine */}
        <div className="p-3.5 border-t border-zinc-800/90 bg-zinc-900/55 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-zinc-400">Bits Used</span>
            <span
              className={
                toolAnalysis.hasMultipleTools
                  ? 'text-amber-300 font-semibold'
                  : 'text-emerald-400 font-semibold'
              }
            >
              {toolAnalysis.distinctTools.length} bit
              {toolAnalysis.distinctTools.length === 1 ? '' : 's'}
              {toolAnalysis.hasMultipleTools ? ' (auto-split safely)' : ''}
            </span>
          </div>

          <button
            onClick={() => handleOpenExport('export')}
            disabled={!sliceResult || sliceResult.totalMoves === 0}
            className={`w-full flex items-center justify-center gap-2 rounded-lg text-xs font-bold py-2 px-3 transition-colors cursor-pointer disabled:opacity-40 ${
              piStatus.state === 'online'
                ? 'border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-100'
                : 'bg-sky-500 hover:bg-sky-400 text-zinc-950 shadow-sm'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            Export G-Code (.nc)…
          </button>

          <div className="flex items-stretch gap-1.5">
            <button
              onClick={() => handleOpenExport('send-to-machine')}
              disabled={!sliceResult || sliceResult.totalMoves === 0}
              title={
                piStatus.state === 'online'
                  ? `Machine ONLINE (${piStatus.controllerName ?? 'Pi Bridge'})`
                  : `Machine offline (${piUrl})`
              }
              className={`flex-1 flex items-center justify-between gap-2 rounded-lg text-xs font-bold py-2 px-3 transition-all cursor-pointer disabled:opacity-40 ${
                piStatus.state === 'online'
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-sm ring-1 ring-emerald-400/50'
                  : 'border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5" />
                Send to Machine
              </span>
              {piStatus.state === 'online' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-zinc-950/20 px-1.5 py-0.5 text-[10px] font-semibold">
                  <Wifi className="w-2.5 h-2.5" />
                  Online
                </span>
              ) : piStatus.state === 'checking' ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-400">
                  <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                  Checking
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                  <WifiOff className="w-2.5 h-2.5" />
                  Offline
                </span>
              )}
            </button>
            <button
              onClick={() => void checkPiConnection(false)}
              disabled={piStatus.state === 'checking'}
              title={`Check if machine is online (${piUrl})`}
              className={`flex items-center justify-center rounded-lg border px-2 transition-colors cursor-pointer disabled:opacity-50 ${
                piStatus.state === 'online'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  piStatus.state === 'checking' ? 'animate-spin text-sky-400' : ''
                }`}
              />
            </button>
          </div>
        </div>
      </aside>

      {/* Clean Full-Height 3D Viewport + Stock Simulation */}
      <Viewport3D />
    </main>
  );
}
