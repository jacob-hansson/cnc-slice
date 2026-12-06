import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Link2,
  MousePointerClick,
  Plus,
  RefreshCw,
  Send,
  Sliders,
  Trash2,
  Wand2,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  approvalKey,
  useCncStore,
  type ExportModalIntent,
} from '../store/useCncStore';
import { getToolMaterialStatus } from '../cam/autoSlice';
import { analyzeToolUsage } from '../cam/exportPlanner';
import { stitchSelectedEdges } from '../cam/edgeExtractor';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';
import { NumericInput } from './NumericInput';
import type { CamOperation, ContourSide, OperationType } from '../types/cam';

function formatTime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

const OP_BADGE: Record<OperationType, string> = {
  facing: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  pocket: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  bore: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  chamfer: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  contour: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
};

const MANUAL_OP_CARDS: Array<{
  type: OperationType;
  label: string;
  hint: string;
}> = [
  { type: 'facing', label: 'Facing', hint: 'Flatten stock top' },
  { type: 'pocket', label: '2D Pocket', hint: 'Clear cavity / step' },
  { type: 'bore', label: 'Bore / Hole', hint: 'Helical bearing bore' },
  { type: 'contour', label: '2D Contour', hint: 'Chain or 1+ edges' },
  { type: 'chamfer', label: 'Chamfer', hint: 'Bevel edge or chain' },
];

export function SidebarRight() {
  const [expandedOpId, setExpandedOpId] = useState<string | null>(null);

  const camMode = useCncStore((s) => s.camMode);
  const setCamMode = useCncStore((s) => s.setCamMode);
  const tools = useCncStore((s) => s.tools);
  const materials = useCncStore((s) => s.materials);
  const presets = useCncStore((s) => s.presets);
  const approvedDefaults = useCncStore((s) => s.approvedDefaults);
  const stockMaterialId = useCncStore((s) => s.stock.materialId);
  const features = useCncStore((s) => s.features);
  const selectableEdges = useCncStore((s) => s.selectableEdges);
  const operations = useCncStore((s) => s.operations);
  const primaryToolId = useCncStore((s) => s.primaryToolId);
  const detailToolId = useCncStore((s) => s.detailToolId);
  const chamferToolId = useCncStore((s) => s.chamferToolId);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const selectedOpId = useCncStore((s) => s.selectedOpId);
  const hiddenOpIds = useCncStore((s) => s.hiddenOpIds);
  const piStatus = useCncStore((s) => s.piStatus);
  const piUrl = useCncStore((s) => s.piConfig.controllerUrl);
  const pickingOpId = useCncStore((s) => s.pickingOpId);
  const pickChainMode = useCncStore((s) => s.pickChainMode);

  const setPrimaryToolId = useCncStore((s) => s.setPrimaryToolId);
  const setDetailToolId = useCncStore((s) => s.setDetailToolId);
  const setChamferToolId = useCncStore((s) => s.setChamferToolId);
  const runAutoSlice = useCncStore((s) => s.runAutoSlice);
  const addOperation = useCncStore((s) => s.addOperation);
  const updateOperation = useCncStore((s) => s.updateOperation);
  const applyPresetToOperation = useCncStore((s) => s.applyPresetToOperation);
  const deleteOperation = useCncStore((s) => s.deleteOperation);
  const moveOperation = useCncStore((s) => s.moveOperation);
  const clearAllOperations = useCncStore((s) => s.clearAllOperations);
  const setSelectedOpId = useCncStore((s) => s.setSelectedOpId);
  const toggleOpVisibility = useCncStore((s) => s.toggleOpVisibility);
  const setShowGcodeModal = useCncStore((s) => s.setShowGcodeModal);
  const checkPiConnection = useCncStore((s) => s.checkPiConnection);
  const openToolMaterialConfig = useCncStore((s) => s.openToolMaterialConfig);
  const setMissingProfilePrompt = useCncStore((s) => s.setMissingProfilePrompt);
  const approveMaterialDefaultsForTools = useCncStore(
    (s) => s.approveMaterialDefaultsForTools
  );
  const startEdgePicking = useCncStore((s) => s.startEdgePicking);
  const stopEdgePicking = useCncStore((s) => s.stopEdgePicking);
  const setPickChainMode = useCncStore((s) => s.setPickChainMode);
  const clearPickedEdges = useCncStore((s) => s.clearPickedEdges);

  const activeMat =
    materials.find((m) => m.id === stockMaterialId) ?? materials[0];

  const unconfirmedMissingToolIds = Array.from(
    new Set(
      [
        ...(camMode === 'auto'
          ? [primaryToolId, detailToolId, chamferToolId]
          : []),
        ...operations.filter((o) => o.enabled).map((o) => o.toolId),
      ]
        .filter((id): id is string => Boolean(id))
        .filter(
          (id) =>
            !getToolMaterialStatus(presets, id, stockMaterialId).hasMaterialProfile &&
            !approvedDefaults[approvalKey(id, stockMaterialId)]
        )
    )
  );

  const toolLabelWithStatus = (t: (typeof tools)[number]) => {
    const ok = getToolMaterialStatus(presets, t.id, stockMaterialId).hasMaterialProfile;
    const approved = Boolean(approvedDefaults[approvalKey(t.id, stockMaterialId)]);
    const icon = ok ? '✓' : approved ? '◆' : '⚠';
    return `${icon} Ø${t.diameter} ${t.name}`;
  };

  const toolAnalysis = analyzeToolUsage(sliceResult?.toolpaths ?? []);

  const handleOpenExportPage = (intent: ExportModalIntent) => {
    if (!sliceResult) return;
    const unconfirmedOpTools = Array.from(
      new Set(
        operations
          .filter((o) => o.enabled)
          .map((o) => o.toolId)
          .filter(
            (tid) =>
              !getToolMaterialStatus(presets, tid, stockMaterialId).hasMaterialProfile &&
              !approvedDefaults[approvalKey(tid, stockMaterialId)]
          )
      )
    );
    if (unconfirmedOpTools.length > 0) {
      setMissingProfilePrompt({
        reason: 'export',
        materialId: stockMaterialId,
        missingToolIds: unconfirmedOpTools,
        triggerExportAfter: true,
        exportIntent: intent,
      });
      return;
    }

    setShowGcodeModal(true, intent);
  };

  return (
    <aside className="w-[345px] shrink-0 border-l border-zinc-800/90 bg-zinc-950 flex flex-col h-full">
      {/* Mode Switch Tabs: Auto-Slice vs Manual CAM */}
      <div className="grid grid-cols-2 border-b border-zinc-800/90 p-1.5 gap-1 bg-zinc-900/50">
        <button
          onClick={() => setCamMode('auto')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            camMode === 'auto'
              ? 'bg-sky-500 text-zinc-950 shadow-xs'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" />
          Auto-Slice
        </button>
        <button
          onClick={() => setCamMode('manual')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            camMode === 'manual'
              ? 'bg-sky-500 text-zinc-950 shadow-xs'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          Manual CAM
        </button>
      </div>

      {/* Mode-specific Header Section */}
      {camMode === 'auto' ? (
        <div className="p-3.5 border-b border-zinc-800/90 bg-zinc-900/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MaterialSwatchIcon material={activeMat} size={24} />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
                <span className="text-sky-300 normal-case">{activeMat.name}</span>
              </span>
            </div>
            <span className="text-[10px] font-mono text-zinc-500 shrink-0">
              {features.length} features
            </span>
          </div>

          <div className="space-y-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-0.5">
                Primary Endmill (Pockets, Bores, Contour)
              </label>
              <select
                value={primaryToolId}
                onChange={(e) => setPrimaryToolId(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
              >
                {tools.map((t) => (
                  <option key={t.id} value={t.id}>
                    {toolLabelWithStatus(t)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">
                  Small Holes Tool
                </label>
                <select
                  value={detailToolId ?? ''}
                  onChange={(e) => setDetailToolId(e.target.value || null)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="">None (Single)</option>
                  {tools.map((t) => (
                    <option key={t.id} value={t.id}>
                      {toolLabelWithStatus(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">
                  Chamfer / Edge Tool
                </label>
                <select
                  value={chamferToolId ?? ''}
                  onChange={(e) => setChamferToolId(e.target.value || null)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="">None</option>
                  {tools.map((t) => (
                    <option key={t.id} value={t.id}>
                      {toolLabelWithStatus(t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <button
            onClick={() => runAutoSlice(false)}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs py-2 px-3 transition-colors cursor-pointer shadow-sm"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Auto-Slice Plate
          </button>
        </div>
      ) : (
        /* Manual CAM Mode Header: Add operations with Auto or 3D Edge Picking! */
        <div className="p-3.5 border-b border-zinc-800/90 bg-zinc-900/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MaterialSwatchIcon material={activeMat} size={22} />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
                Manual Toolpaths
              </span>
            </div>
            {operations.length > 0 && (
              <button
                onClick={clearAllOperations}
                className="text-[10px] text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>

          <p className="text-[11px] text-zinc-400 leading-snug">
            Add an operation below, then pick <strong className="text-zinc-200">Auto</strong> or{' '}
            <strong className="text-sky-300">Select in 3D</strong> to click individual edges or chains.
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            {MANUAL_OP_CARDS.map((card) => (
              <div
                key={card.type}
                className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-100">
                    {card.label}
                  </span>
                </div>
                <div className="text-[9px] text-zinc-500">{card.hint}</div>
                <div className="flex gap-1">
                  {card.type !== 'facing' && (
                    <button
                      onClick={() => {
                        const id = addOperation(card.type, 'manual');
                        setExpandedOpId(id);
                      }}
                      className="flex-1 flex items-center justify-center gap-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 py-1 text-[10px] font-semibold text-sky-300 cursor-pointer"
                      title="Create and immediately pick edges/chain on the 3D model"
                    >
                      <MousePointerClick className="w-3 h-3" />
                      Select
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const id = addOperation(card.type, 'auto');
                      setExpandedOpId(id);
                    }}
                    className="flex-1 flex items-center justify-center gap-0.5 rounded bg-zinc-800 hover:bg-zinc-700 py-1 text-[10px] font-medium text-zinc-200 cursor-pointer"
                    title="Auto-select all matching features"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    Auto
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Missing Material Profile Warning Banner (shared across both tabs) */}
      {unconfirmedMissingToolIds.length > 0 && (
        <div className="mx-3 mt-2.5 rounded-lg border border-amber-500/50 bg-amber-950/40 p-2.5 text-[11px] text-amber-200 space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Missing {activeMat.name} Profile!
            </div>
            <button
              onClick={() =>
                approveMaterialDefaultsForTools(
                  unconfirmedMissingToolIds,
                  stockMaterialId
                )
              }
              className="shrink-0 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-[10px] px-2 py-0.5 cursor-pointer"
            >
              Use Defaults
            </button>
          </div>
          {unconfirmedMissingToolIds.map((tid) => {
            const t = tools.find((x) => x.id === tid);
            if (!t) return null;
            return (
              <div
                key={tid}
                className="flex items-center justify-between gap-2 bg-amber-950/50 rounded px-2 py-1"
              >
                <span className="truncate text-amber-100/90">{t.name}</span>
                <button
                  onClick={() => openToolMaterialConfig(tid, stockMaterialId)}
                  className="shrink-0 flex items-center gap-1 rounded border border-amber-500/40 bg-zinc-900 hover:bg-zinc-800 text-amber-200 text-[10px] px-2 py-0.5 cursor-pointer"
                >
                  <Wrench className="w-2.5 h-2.5" />
                  Configure
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Ops Count Header */}
      <div className="px-3.5 py-2 border-b border-zinc-800/80 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Operations ({operations.length})
        </span>
        {camMode === 'auto' && (
          <div className="flex items-center gap-1">
            {(['pocket', 'contour', 'chamfer'] as OperationType[]).map((t) => (
              <button
                key={t}
                onClick={() => {
                  const id = addOperation(t, 'auto');
                  setExpandedOpId(id);
                }}
                className="flex items-center gap-0.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 capitalize cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Operation Stack */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {operations.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
            No operations yet. Use <span className="text-sky-400">Auto-Slice</span> or add manual operations above.
          </div>
        ) : (
          operations.map((op, idx) => {
            const tp = sliceResult?.toolpaths.find((t) => t.operationId === op.id);
            const tool = tools.find((t) => t.id === op.toolId);
            const matStatus = tool
              ? getToolMaterialStatus(presets, tool.id, stockMaterialId, op.type)
              : { hasMaterialProfile: false, hasExactOpProfile: false };
            const isApprovedDefault = Boolean(
              tool && approvedDefaults[approvalKey(tool.id, stockMaterialId)]
            );
            const isExpanded = expandedOpId === op.id;
            const isSelected = selectedOpId === op.id;
            const isPickingThis = pickingOpId === op.id;
            const isHiddenInSim = Boolean(hiddenOpIds[op.id]);

            return (
              <div
                key={op.id}
                className={`rounded-lg border transition-colors ${
                  isPickingThis
                    ? 'border-sky-400 bg-sky-500/10 shadow-sm'
                    : !matStatus.hasMaterialProfile && !isApprovedDefault && op.enabled
                    ? 'border-amber-500/50 bg-amber-950/15'
                    : isSelected
                    ? 'border-sky-500/60 bg-zinc-900/95'
                    : 'border-zinc-800/90 bg-zinc-900/55'
                } ${isHiddenInSim ? 'opacity-65' : ''}`}
              >
                <div
                  className="flex items-center gap-2 p-2.5 cursor-pointer"
                  onClick={() => {
                    const nextExp = isExpanded ? null : op.id;
                    setExpandedOpId(nextExp);
                    setSelectedOpId(nextExp);
                  }}
                >
                  <input
                    type="checkbox"
                    checked={op.enabled}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateOperation(op.id, { enabled: e.target.checked })
                    }
                    className="accent-sky-400 cursor-pointer"
                    title="Enable/disable operation for slicing & G-code export"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${OP_BADGE[op.type]}`}
                      >
                        {op.type}
                      </span>
                      <span className="text-xs font-medium text-zinc-100 truncate">
                        {op.name}
                      </span>
                      {op.geometryMode === 'manual' && (
                        <span className="rounded bg-sky-500/20 px-1 py-0.2 text-[9px] text-sky-300 shrink-0">
                          3D Pick
                        </span>
                      )}
                      {isHiddenInSim && op.enabled && (
                        <span className="rounded bg-zinc-800 px-1 py-0.2 text-[9px] text-zinc-400 shrink-0">
                          Hidden
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-400 font-mono">
                      <span>Ø{tool?.diameter ?? '?'}</span>
                      <span>·</span>
                      <span>DoC {op.stepdown}</span>
                      <span>·</span>
                      <span>F{op.feedRate}</span>
                      {tp && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-400">
                            {formatTime(tp.estimatedTimeSec)}
                          </span>
                        </>
                      )}
                    </div>
                    {!matStatus.hasMaterialProfile && tool && (
                      isApprovedDefault ? (
                        <div className="mt-1 text-[10px] text-sky-400/90">
                          ◆ Using {activeMat.name} general defaults
                        </div>
                      ) : (
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-amber-300">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            No {activeMat.name} profile for this tool
                          </span>
                        </div>
                      )
                    )}
                    {tp &&
                      tp.warnings.filter((w) => !w.includes('profile')).length > 0 && (
                        <div className="mt-1 text-[10px] text-red-300 leading-tight">
                          {tp.warnings
                            .filter((w) => !w.includes('profile'))
                            .map((w, wi) => (
                              <div key={wi}>• {w}</div>
                            ))}
                        </div>
                      )}
                  </div>

                  {/* Visibility, Reorder & Delete */}
                  <div
                    className="flex items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {op.enabled && (
                      <button
                        onClick={() => toggleOpVisibility(op.id)}
                        className={`p-1 cursor-pointer transition-colors ${
                          isHiddenInSim
                            ? 'text-amber-400 hover:text-amber-300'
                            : 'text-zinc-400 hover:text-sky-300'
                        }`}
                        title={
                          isHiddenInSim
                            ? 'Show in Stock Sim & 3D Toolpaths'
                            : 'Hide in Stock Sim & 3D Toolpaths (still exported)'
                        }
                      >
                        {isHiddenInSim ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      onClick={() => moveOperation(op.id, -1)}
                      disabled={idx === 0}
                      className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => moveOperation(op.id, 1)}
                      disabled={idx === operations.length - 1}
                      className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteOperation(op.id)}
                      className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                      title="Delete operation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <OperationEditor
                    op={op}
                    tools={tools}
                    features={features}
                    selectableEdges={selectableEdges}
                    presets={presets}
                    stockMaterialId={stockMaterialId}
                    activeMaterialName={activeMat.name}
                    isPickingThis={isPickingThis}
                    pickChainMode={pickChainMode}
                    onSetPickChainMode={setPickChainMode}
                    onStartPick={() => startEdgePicking(op.id)}
                    onStopPick={stopEdgePicking}
                    onClearPicked={() => clearPickedEdges(op.id)}
                    onChange={(patch) => updateOperation(op.id, patch)}
                    onSelectTool={(toolId) => applyPresetToOperation(op.id, toolId)}
                    onConfigureToolProfile={(tid) =>
                      openToolMaterialConfig(tid, stockMaterialId)
                    }
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* G-code Export Footer */}
      <div className="p-3.5 border-t border-zinc-800/90 bg-zinc-900/50 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-zinc-400">Est. Cut Time</span>
          <span className="text-zinc-100 font-semibold">
            {sliceResult ? formatTime(sliceResult.totalTimeSec) : '—'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-zinc-400">Toolpath Moves</span>
          <span className="text-zinc-300">
            {sliceResult ? sliceResult.totalMoves.toLocaleString() : 0}
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-zinc-400">Tools Required</span>
          <span
            className={
              toolAnalysis.hasMultipleTools
                ? 'text-amber-300 font-semibold'
                : 'text-emerald-400 font-semibold'
            }
          >
            {toolAnalysis.distinctTools.length} tool
            {toolAnalysis.distinctTools.length === 1 ? '' : 's'}
            {toolAnalysis.toolChangeCount > 0
              ? ` (${toolAnalysis.toolChangeCount} swap${
                  toolAnalysis.toolChangeCount === 1 ? '' : 's'
                })`
              : ''}
          </span>
        </div>

        {/* Bambu-style Dual Action Stack: Export G-Code + Send to Machine (Green when Pi/CNC Online!) */}
        <div className="space-y-1.5 pt-0.5">
          <button
            onClick={() => handleOpenExportPage('export')}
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
              onClick={() => handleOpenExportPage('send-to-machine')}
              disabled={!sliceResult || sliceResult.totalMoves === 0}
              title={
                piStatus.state === 'online'
                  ? `Machine ONLINE (${piStatus.controllerName ?? 'Pi Bridge'} · ${piStatus.latencyMs ?? 1}ms) — click to send files to Pi / CNC storage`
                  : `Machine offline (${piUrl}) — click to configure Pi or stage in Control queue`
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
              title={`Check if CNC / Raspberry Pi is online (${piUrl})`}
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
      </div>
    </aside>
  );
}

function OperationEditor({
  op,
  tools,
  features,
  selectableEdges,
  presets,
  stockMaterialId,
  activeMaterialName,
  isPickingThis,
  pickChainMode,
  onSetPickChainMode,
  onStartPick,
  onStopPick,
  onClearPicked,
  onChange,
  onSelectTool,
  onConfigureToolProfile,
}: {
  op: CamOperation;
  tools: ReturnType<typeof useCncStore.getState>['tools'];
  features: ReturnType<typeof useCncStore.getState>['features'];
  selectableEdges: ReturnType<typeof useCncStore.getState>['selectableEdges'];
  presets: ReturnType<typeof useCncStore.getState>['presets'];
  stockMaterialId: string;
  activeMaterialName: string;
  isPickingThis: boolean;
  pickChainMode: boolean;
  onSetPickChainMode: (v: boolean) => void;
  onStartPick: () => void;
  onStopPick: () => void;
  onClearPicked: () => void;
  onChange: (patch: Partial<CamOperation>) => void;
  onSelectTool: (toolId: string) => void;
  onConfigureToolProfile: (toolId: string) => void;
}) {
  const matStatus = getToolMaterialStatus(presets, op.toolId, stockMaterialId, op.type);

  const compatibleFeatures = features.filter((f) => {
    if (op.type === 'contour') return f.kind === 'outer-contour';
    if (op.type === 'bore') return f.kind === 'bore';
    if (op.type === 'pocket') return f.kind === 'pocket' || f.kind === 'bore';
    if (op.type === 'chamfer') return true;
    return false;
  });

  const toggleFeature = (fid: string) => {
    const exists = op.featureIds.includes(fid);
    const next = exists
      ? op.featureIds.filter((id) => id !== fid)
      : [...op.featureIds, fid];
    onChange({ featureIds: next });
  };

  const stitched = stitchSelectedEdges(selectableEdges, op.selectedEdgeIds);

  return (
    <div className="border-t border-zinc-800/80 px-2.5 py-2.5 space-y-2.5 text-[11px]">
      {/* Geometry Selection Mode: Auto vs Manual 3D Edge Picking */}
      {op.type !== 'facing' && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Geometry
            </span>
            <div className="flex rounded bg-zinc-900 border border-zinc-800 p-0.5 text-[10px]">
              <button
                onClick={() => {
                  onStopPick();
                  onChange({ geometryMode: 'auto' });
                }}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  op.geometryMode === 'auto'
                    ? 'bg-zinc-800 text-zinc-100 font-semibold'
                    : 'text-zinc-500'
                }`}
              >
                Auto
              </button>
              <button
                onClick={() => onStartPick()}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  op.geometryMode === 'manual'
                    ? 'bg-sky-500/25 text-sky-300 font-semibold'
                    : 'text-zinc-500'
                }`}
              >
                Select in 3D
              </button>
            </div>
          </div>

          {op.geometryMode === 'manual' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => (isPickingThis ? onStopPick() : onStartPick())}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                    isPickingThis
                      ? 'bg-sky-500 text-zinc-950'
                      : 'border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                  }`}
                >
                  <MousePointerClick className="w-3.5 h-3.5" />
                  {isPickingThis ? 'Picking Active (Click 3D Edges)' : 'Pick Edges on 3D Model'}
                </button>
                {op.selectedEdgeIds.length > 0 && (
                  <button
                    onClick={onClearPicked}
                    className="rounded-md border border-zinc-800 bg-zinc-900 hover:text-red-400 px-2 py-1.5 text-zinc-400 cursor-pointer"
                    title="Clear picked edges"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between text-[10px]">
                <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pickChainMode}
                    onChange={(e) => onSetPickChainMode(e.target.checked)}
                    className="accent-sky-400"
                  />
                  <Link2 className="w-3 h-3 text-sky-400" />
                  Chain Select (whole loop)
                </label>
                <span className="font-mono text-zinc-400">
                  {op.selectedEdgeIds.length} edge{op.selectedEdgeIds.length === 1 ? '' : 's'}
                </span>
              </div>

              {op.type === 'contour' && (
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400">Tool Offset Side:</span>
                  <div className="flex gap-1">
                    {(['outside', 'inside', 'center'] as ContourSide[]).map((s) => (
                      <button
                        key={s}
                        onClick={() => onChange({ contourSide: s })}
                        className={`rounded border px-1.5 py-0.5 capitalize cursor-pointer ${
                          op.contourSide === s
                            ? 'border-sky-500/50 bg-sky-500/20 text-sky-300'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {stitched.length > 0 && (
                <div className="text-[10px] text-sky-300/90 font-mono">
                  {stitched
                    .map(
                      (sp, i) =>
                        `${i + 1}. ${sp.closed ? 'Closed Chain' : 'Open Path'} (Z ${sp.topZ}→${sp.bottomZ}mm)`
                    )
                    .join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tool Selector */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[10px] text-zinc-400">
            Tool (pulls {activeMaterialName} profile)
          </label>
          {matStatus.hasMaterialProfile ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
              <CheckCircle2 className="w-3 h-3" />
              Profile OK
            </span>
          ) : (
            <button
              onClick={() => onConfigureToolProfile(op.toolId)}
              className="text-[10px] text-amber-300 underline hover:text-amber-200 cursor-pointer"
            >
              Add {activeMaterialName} profile →
            </button>
          )}
        </div>
        <select
          value={op.toolId}
          onChange={(e) => onSelectTool(e.target.value)}
          className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
        >
          {tools.map((t) => {
            const ok = getToolMaterialStatus(presets, t.id, stockMaterialId).hasMaterialProfile;
            return (
              <option key={t.id} value={t.id}>
                {ok ? '✓' : '⚠'} Ø{t.diameter}mm — {t.name}
              </option>
            );
          })}
        </select>
      </div>

      {/* Chamfer-specific settings */}
      {op.type === 'chamfer' && (
        <div className="rounded border border-amber-500/30 bg-amber-950/20 p-2 space-y-1.5">
          <div className="text-[10px] font-semibold text-amber-300">
            Chamfer / Edge Settings
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <MiniNum
              label="Chamfer Width (mm)"
              value={op.chamferWidth}
              step={0.1}
              onChange={(v) => onChange({ chamferWidth: Math.max(0.1, v) })}
            />
            <MiniNum
              label="Tip Offset (mm)"
              value={op.chamferTipOffset}
              step={0.1}
              onChange={(v) => onChange({ chamferTipOffset: Math.max(0.05, v) })}
            />
          </div>
        </div>
      )}

      {/* Cut parameters */}
      <div className="grid grid-cols-3 gap-1.5">
        <MiniNum label="RPM" value={op.rpm} step={500} onChange={(v) => onChange({ rpm: v })} />
        <MiniNum
          label="Feed mm/m"
          value={op.feedRate}
          step={50}
          onChange={(v) => onChange({ feedRate: v })}
        />
        <MiniNum
          label="Plunge"
          value={op.plungeRate}
          step={25}
          onChange={(v) => onChange({ plungeRate: v })}
        />
        <MiniNum
          label="Stepdown"
          value={op.stepdown}
          step={0.1}
          onChange={(v) => onChange({ stepdown: Math.max(0.05, v) })}
        />
        <MiniNum
          label="Stepover %"
          value={op.stepoverPct}
          step={5}
          onChange={(v) => onChange({ stepoverPct: Math.min(95, Math.max(5, v)) })}
        />
        <MiniNum
          label="Ramp °"
          value={op.rampAngleDeg}
          step={0.5}
          onChange={(v) => onChange({ rampAngleDeg: Math.max(0.5, v) })}
        />
      </div>

      {op.type !== 'chamfer' && (
        <div className="grid grid-cols-2 gap-1.5">
          <MiniNum
            label="Finish Pass (mm)"
            value={op.finishingAllowance}
            step={0.05}
            onChange={(v) => onChange({ finishingAllowance: Math.max(0, v) })}
          />
          <MiniNum
            label="Thru-Cut Extra (mm)"
            value={op.throughCutExtra}
            step={0.1}
            onChange={(v) => onChange({ throughCutExtra: Math.max(0, v) })}
          />
        </div>
      )}

      {/* Tabs section for contour */}
      {op.type === 'contour' && (
        <div className="rounded border border-zinc-800 bg-zinc-950/70 p-2 space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-medium text-fuchsia-300">Holding Tabs</span>
            <input
              type="checkbox"
              checked={op.tabsEnabled}
              onChange={(e) => onChange({ tabsEnabled: e.target.checked })}
              className="accent-fuchsia-400"
            />
          </label>
          {op.tabsEnabled && (
            <div className="grid grid-cols-3 gap-1.5">
              <MiniNum
                label="Count"
                value={op.tabCount}
                step={1}
                onChange={(v) => onChange({ tabCount: Math.max(1, Math.round(v)) })}
              />
              <MiniNum
                label="Width mm"
                value={op.tabWidth}
                step={1}
                onChange={(v) => onChange({ tabWidth: Math.max(2, v) })}
              />
              <MiniNum
                label="Height mm"
                value={op.tabHeight}
                step={0.5}
                onChange={(v) => onChange({ tabHeight: Math.max(0.5, v) })}
              />
            </div>
          )}
        </div>
      )}

      {/* Auto-mode Feature Checkboxes */}
      {op.type !== 'facing' &&
        op.geometryMode === 'auto' &&
        compatibleFeatures.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] text-zinc-400">Auto-Detected Features</div>
            <div className="max-h-28 overflow-y-auto space-y-1 rounded border border-zinc-800/80 bg-zinc-950/60 p-1.5">
              {compatibleFeatures.map((f) => (
                <label
                  key={f.id}
                  className="flex items-center gap-1.5 text-[10px] text-zinc-300 cursor-pointer hover:text-white"
                >
                  <input
                    type="checkbox"
                    checked={op.featureIds.includes(f.id)}
                    onChange={() => toggleFeature(f.id)}
                    className="accent-sky-400"
                  />
                  <span className="truncate">{f.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
    </div>
  );
}

function MiniNum({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="block text-[9px] text-zinc-500 mb-0.5 truncate">{label}</label>
      <NumericInput
        value={value}
        step={step}
        onChange={onChange}
        className="w-full rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px] font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
      />
    </div>
  );
}
