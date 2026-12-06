import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Layers,
  Plus,
  RotateCcw,
  Ruler,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import { TOOL_TYPE_LABELS } from '../data/defaults';
import { ToolProfileSvg } from './ToolProfileSvg';
import type { MaterialDef, OperationType, ToolType } from '../types/cam';

const ALL_TOOL_TYPES: ToolType[] = [
  'flat-endmill',
  'ball-endmill',
  'bull-endmill',
  'chamfer',
  'tapered',
  'roundover',
  'slot-cutter',
  'drill',
];

const ALL_OPS: Array<{ type: OperationType; label: string }> = [
  { type: 'contour', label: 'Contour' },
  { type: 'pocket', label: 'Pocket' },
  { type: 'bore', label: 'Bore / Hole' },
  { type: 'facing', label: 'Facing' },
  { type: 'chamfer', label: 'Chamfer / Edge' },
];

export function ToolLibraryView() {
  const [showNewToolMenu, setShowNewToolMenu] = useState(false);
  const [showNewMatForm, setShowNewMatForm] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [newMatCategory, setNewMatCategory] =
    useState<MaterialDef['category']>('metal');
  const [newMatColor, setNewMatColor] = useState('#94a3b8');

  const tools = useCncStore((s) => s.tools);
  const materials = useCncStore((s) => s.materials);
  const presets = useCncStore((s) => s.presets);
  const activeStockMatId = useCncStore((s) => s.stock.materialId);

  const selectedToolId = useCncStore((s) => s.toolEditorToolId);
  const subTab = useCncStore((s) => s.toolEditorSubTab);
  const selectedMatId = useCncStore((s) => s.toolEditorMaterialId);

  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const setToolEditorState = useCncStore((s) => s.setToolEditorState);
  const createTool = useCncStore((s) => s.createTool);
  const duplicateTool = useCncStore((s) => s.duplicateTool);
  const updateTool = useCncStore((s) => s.updateTool);
  const deleteTool = useCncStore((s) => s.deleteTool);
  const addMaterial = useCncStore((s) => s.addMaterial);
  const upsertPreset = useCncStore((s) => s.upsertPreset);
  const deletePreset = useCncStore((s) => s.deletePreset);
  const enableMaterialProfileForTool = useCncStore(
    (s) => s.enableMaterialProfileForTool
  );
  const removeMaterialProfileForTool = useCncStore(
    (s) => s.removeMaterialProfileForTool
  );
  const resetLibraryDefaults = useCncStore((s) => s.resetLibraryDefaults);

  const selectedTool = tools.find((t) => t.id === selectedToolId) ?? tools[0];
  const selectedMat =
    materials.find((m) => m.id === selectedMatId) ?? materials[0];

  const toolMatPresets = presets.filter(
    (p) => p.toolId === selectedTool.id && p.materialId === selectedMat.id
  );
  const configuredMaterialIds = new Set(
    presets.filter((p) => p.toolId === selectedTool.id).map((p) => p.materialId)
  );

  const handleAddCustomMaterial = () => {
    const trimmed = newMatName.trim();
    if (!trimmed) return;
    addMaterial({
      name: trimmed,
      category: newMatCategory,
      color: newMatColor,
      roughness: newMatCategory === 'metal' ? 0.32 : newMatCategory === 'wood' ? 0.85 : 0.42,
      metalness: newMatCategory === 'metal' ? 0.8 : 0.05,
    });
    setNewMatName('');
    setShowNewMatForm(false);
  };

  const handleAddOpOverride = (opType: OperationType) => {
    const base = toolMatPresets[0];
    upsertPreset({
      id: `preset-${Date.now()}`,
      materialId: selectedMat.id,
      toolId: selectedTool.id,
      operation: opType,
      rpm: base?.rpm ?? 18000,
      feedRate: base?.feedRate ?? 900,
      plungeRate: base?.plungeRate ?? 250,
      rampAngleDeg: base?.rampAngleDeg ?? 2.0,
      stepdown: base?.stepdown ?? 0.5,
      stepoverPct: opType === 'facing' ? 60 : base?.stepoverPct ?? 35,
      finishingAllowance:
        opType === 'facing' || opType === 'chamfer' ? 0 : base?.finishingAllowance ?? 0.1,
      climbMilling: base?.climbMilling ?? true,
    });
  };

  return (
    <div className="flex flex-1 min-h-0 bg-zinc-950 text-zinc-100">
      {/* Left Column: Tool Inventory */}
      <aside className="w-[330px] shrink-0 border-r border-zinc-800/90 flex flex-col bg-zinc-950">
        <div className="p-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-sky-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Your Cutters ({tools.length})
            </span>
          </div>
          <div className="flex items-center gap-1.5 relative">
            <button
              onClick={() => setShowNewToolMenu((v) => !v)}
              className="flex items-center gap-1 rounded-md bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs px-2.5 py-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Tool
            </button>
            <button
              onClick={resetLibraryDefaults}
              title="Reset default tools & presets"
              className="rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {showNewToolMenu && (
              <div className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-zinc-700 bg-zinc-900 p-1.5 shadow-2xl">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Choose Cutter Type
                </div>
                {ALL_TOOL_TYPES.map((tt) => (
                  <button
                    key={tt}
                    onClick={() => {
                      createTool(tt);
                      setShowNewToolMenu(false);
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-sky-500/20 hover:text-sky-200 transition-colors cursor-pointer"
                  >
                    {TOOL_TYPE_LABELS[tt]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tool Cards List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {tools.map((t) => {
            const isActive = t.id === selectedTool.id;
            const matCount = new Set(
              presets.filter((p) => p.toolId === t.id).map((p) => p.materialId)
            ).size;
            const hasActiveStockMat = presets.some(
              (p) => p.toolId === t.id && p.materialId === activeStockMatId
            );

            return (
              <div
                key={t.id}
                onClick={() => setToolEditorState({ toolId: t.id })}
                className={`rounded-xl border p-3 cursor-pointer transition-all ${
                  isActive
                    ? 'border-sky-500/70 bg-sky-500/10 shadow-sm'
                    : 'border-zinc-800/90 bg-zinc-900/50 hover:border-zinc-700 hover:bg-zinc-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100 truncate">
                      {t.name}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-400">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-sky-300 font-medium">
                        {TOOL_TYPE_LABELS[t.type]}
                      </span>
                      <span className="font-mono">Ø{t.diameter}mm</span>
                      <span>·</span>
                      <span>{t.flutes}F</span>
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    <span className="text-[10px] font-mono text-zinc-400">
                      {matCount} mat{matCount === 1 ? '' : 's'}
                    </span>
                    {hasActiveStockMat ? (
                      <span
                        title="Ready for currently selected stock material"
                        className="inline-flex items-center gap-1 text-[10px] text-emerald-400"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                      </span>
                    ) : (
                      <span
                        title="No profile for current slicer stock material"
                        className="inline-flex items-center gap-1 text-[10px] text-amber-400"
                      >
                        <AlertTriangle className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-zinc-800/90 bg-zinc-900/40">
          <button
            onClick={() => setActiveWorkspace('slicer')}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 py-2 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to 3D Slicer
          </button>
        </div>
      </aside>

      {/* Main Editor Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Selected Tool Top Banner + Live SVG Preview */}
        <div className="border-b border-zinc-800/90 bg-zinc-900/40 px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-5 min-w-0 flex-1">
            {/* Compact Live Technical Drawing Card */}
            <div className="w-32 h-28 shrink-0 rounded-xl border border-zinc-800 bg-zinc-950 p-1.5 flex items-center justify-center">
              <ToolProfileSvg tool={selectedTool} />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={selectedTool.name}
                  onChange={(e) => updateTool(selectedTool.id, { name: e.target.value })}
                  className="bg-transparent text-lg font-bold text-zinc-100 border-b border-transparent hover:border-zinc-700 focus:border-sky-500 focus:outline-none px-0.5 w-full max-w-md"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={selectedTool.type}
                  onChange={(e) =>
                    updateTool(selectedTool.id, { type: e.target.value as ToolType })
                  }
                  className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-sky-300 focus:border-sky-500 focus:outline-none"
                >
                  {ALL_TOOL_TYPES.map((tt) => (
                    <option key={tt} value={tt}>
                      {TOOL_TYPE_LABELS[tt]}
                    </option>
                  ))}
                </select>
                <span className="text-zinc-500 font-mono">
                  Ø{selectedTool.diameter}mm · {selectedTool.flutes} Flutes · LOC{' '}
                  {selectedTool.fluteLength}mm · Shank Ø{selectedTool.shankDiameter}mm
                </span>
              </div>

              {/* Sub-tabs inside this Tool: Geometry vs Material Profiles */}
              <div className="flex items-center gap-1 pt-1">
                <button
                  onClick={() => setToolEditorState({ subTab: 'geometry' })}
                  className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    subTab === 'geometry'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  <Ruler className="w-3.5 h-3.5" />
                  1. Cutter Geometry
                </button>
                <button
                  onClick={() => setToolEditorState({ subTab: 'materials' })}
                  className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    subTab === 'materials'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  2. Material Profiles ({configuredMaterialIds.size})
                </button>
              </div>
            </div>
          </div>

          {/* Duplicate & Delete */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => duplicateTool(selectedTool.id)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
            {tools.length > 1 && (
              <button
                onClick={() => deleteTool(selectedTool.id)}
                className="flex items-center gap-1.5 rounded-lg border border-red-900/60 bg-red-950/30 hover:bg-red-950/70 px-3 py-1.5 text-xs text-red-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>

        {/* Sub-tab Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {subTab === 'geometry' ? (
            <div className="max-w-4xl grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Big CAD Profile Drawing */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 flex flex-col items-center justify-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Live Cutter Profile
                </div>
                <div className="w-full h-56 flex items-center justify-center">
                  <ToolProfileSvg tool={selectedTool} />
                </div>
                <p className="text-[11px] text-zinc-500 text-center mt-2">
                  Used directly in the 3D Stock Removal Simulator to carve exact bevels, ball fillets & holes.
                </p>
              </div>

              {/* Dimensions Form */}
              <div className="lg:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 space-y-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-3">
                    Core Dimensions
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                    <FieldNum
                      label="Cutting Diameter (D)"
                      unit="mm"
                      value={selectedTool.diameter}
                      step={0.125}
                      min={0.2}
                      onChange={(v) => updateTool(selectedTool.id, { diameter: v })}
                    />
                    <FieldNum
                      label="Shank Diameter"
                      unit="mm"
                      value={selectedTool.shankDiameter}
                      step={0.125}
                      min={1}
                      onChange={(v) => updateTool(selectedTool.id, { shankDiameter: v })}
                    />
                    <FieldNum
                      label="Flute Count"
                      unit="F"
                      value={selectedTool.flutes}
                      step={1}
                      min={1}
                      onChange={(v) =>
                        updateTool(selectedTool.id, { flutes: Math.max(1, Math.round(v)) })
                      }
                    />
                    <FieldNum
                      label="Flute Length (LOC)"
                      unit="mm"
                      value={selectedTool.fluteLength}
                      step={1}
                      min={1}
                      onChange={(v) => updateTool(selectedTool.id, { fluteLength: v })}
                    />
                    <FieldNum
                      label="Overall Length (OAL)"
                      unit="mm"
                      value={selectedTool.overallLength}
                      step={1}
                      min={15}
                      onChange={(v) => updateTool(selectedTool.id, { overallLength: v })}
                    />
                  </div>
                </div>

                {/* Type-specific geometry fields */}
                {selectedTool.type !== 'flat-endmill' && (
                  <div className="border-t border-zinc-800/80 pt-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-400 mb-3">
                      {TOOL_TYPE_LABELS[selectedTool.type]} Specific Geometry
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                      {(selectedTool.type === 'bull-endmill' ||
                        selectedTool.type === 'ball-endmill' ||
                        selectedTool.type === 'tapered' ||
                        selectedTool.type === 'roundover') && (
                        <FieldNum
                          label={
                            selectedTool.type === 'roundover'
                              ? 'Roundover Radius (R)'
                              : 'Corner / Tip Radius (R)'
                          }
                          unit="mm"
                          value={
                            selectedTool.cornerRadius ??
                            (selectedTool.type === 'ball-endmill'
                              ? selectedTool.diameter / 2
                              : 1.0)
                          }
                          step={0.1}
                          min={0}
                          onChange={(v) =>
                            updateTool(selectedTool.id, { cornerRadius: v })
                          }
                        />
                      )}

                      {(selectedTool.type === 'chamfer' ||
                        selectedTool.type === 'tapered' ||
                        selectedTool.type === 'roundover') && (
                        <FieldNum
                          label={
                            selectedTool.type === 'roundover'
                              ? 'Pilot Tip Diameter'
                              : 'Flat Tip Diameter'
                          }
                          unit="mm"
                          value={selectedTool.tipDiameter ?? 0}
                          step={0.1}
                          min={0}
                          onChange={(v) =>
                            updateTool(selectedTool.id, { tipDiameter: v })
                          }
                        />
                      )}

                      {(selectedTool.type === 'chamfer' ||
                        selectedTool.type === 'drill') && (
                        <FieldNum
                          label="Included Angle"
                          unit="°"
                          value={
                            selectedTool.includedAngle ??
                            (selectedTool.type === 'drill' ? 118 : 90)
                          }
                          step={5}
                          min={15}
                          onChange={(v) =>
                            updateTool(selectedTool.id, { includedAngle: v })
                          }
                        />
                      )}

                      {selectedTool.type === 'tapered' && (
                        <FieldNum
                          label="Taper Angle (per side)"
                          unit="°"
                          value={selectedTool.taperAngle ?? 5.4}
                          step={0.2}
                          min={0.5}
                          onChange={(v) =>
                            updateTool(selectedTool.id, { taperAngle: v })
                          }
                        />
                      )}

                      {selectedTool.type === 'slot-cutter' && (
                        <>
                          <FieldNum
                            label="Neck / Arbor Dia"
                            unit="mm"
                            value={selectedTool.neckDiameter ?? 5.0}
                            step={0.25}
                            min={1}
                            onChange={(v) =>
                              updateTool(selectedTool.id, { neckDiameter: v })
                            }
                          />
                          <FieldNum
                            label="Cutter Disc Height"
                            unit="mm"
                            value={selectedTool.cutterHeight ?? 3.0}
                            step={0.25}
                            min={0.5}
                            onChange={(v) =>
                              updateTool(selectedTool.id, { cutterHeight: v })
                            }
                          />
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div className="border-t border-zinc-800/80 pt-4">
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Notes (Coating, Brand, Collet Size)
                  </label>
                  <input
                    type="text"
                    value={selectedTool.notes ?? ''}
                    placeholder="e.g. Datron 1-flute DLC, ER11 6mm collet"
                    onChange={(e) => updateTool(selectedTool.id, { notes: e.target.value })}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          ) : (
            /* Sub-tab 2: Per-Tool Material Profiles */
            <div className="max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Material List for THIS Tool */}
              <div className="lg:col-span-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Materials for This Tool
                  </h3>
                  <button
                    onClick={() => setShowNewMatForm((v) => !v)}
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-0.5 text-[10px] text-sky-300 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    New Material
                  </button>
                </div>

                {showNewMatForm && (
                  <div className="rounded-xl border border-sky-500/40 bg-zinc-900 p-3 space-y-2">
                    <input
                      type="text"
                      placeholder="Material name (e.g. Carbon Fiber)"
                      value={newMatName}
                      onChange={(e) => setNewMatName(e.target.value)}
                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <select
                        value={newMatCategory}
                        onChange={(e) =>
                          setNewMatCategory(e.target.value as MaterialDef['category'])
                        }
                        className="flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                      >
                        <option value="metal">Metal</option>
                        <option value="plastic">Plastic</option>
                        <option value="wood">Wood</option>
                        <option value="composite">Composite</option>
                      </select>
                      <input
                        type="color"
                        value={newMatColor}
                        onChange={(e) => setNewMatColor(e.target.value)}
                        className="h-7 w-9 rounded border border-zinc-700 bg-zinc-950 cursor-pointer"
                      />
                      <button
                        onClick={handleAddCustomMaterial}
                        className="rounded bg-sky-500 hover:bg-sky-400 px-2.5 py-1 text-xs font-semibold text-zinc-950 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {materials.map((m) => {
                    const isConfigured = configuredMaterialIds.has(m.id);
                    const isSelected = m.id === selectedMat.id;
                    const isActiveInSlicer = m.id === activeStockMatId;
                    return (
                      <button
                        key={m.id}
                        onClick={() => setToolEditorState({ materialId: m.id })}
                        className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-amber-500/70 bg-amber-500/10'
                            : 'border-zinc-800/90 bg-zinc-900/50 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-3 w-3 rounded-full shrink-0 border border-white/20"
                            style={{ backgroundColor: m.color }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-100 truncate flex items-center gap-1.5">
                              {m.name}
                              {isActiveInSlicer && (
                                <span className="rounded bg-sky-500/20 px-1 py-0.2 text-[9px] text-sky-300">
                                  Active Stock
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-500 capitalize">
                              {m.category}
                            </div>
                          </div>
                        </div>

                        {isConfigured ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-300 shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            Ready
                          </span>
                        ) : (
                          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-500 shrink-0">
                            None
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Material Cut Parameters Editor */}
              <div className="lg:col-span-8 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-zinc-800/80 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      {selectedTool.name} →{' '}
                      <span className="text-amber-300">{selectedMat.name}</span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Automatically loaded whenever you pick this tool + material in the Slicer.
                    </p>
                  </div>

                  {toolMatPresets.length > 0 && (
                    <button
                      onClick={() =>
                        removeMaterialProfileForTool(selectedTool.id, selectedMat.id)
                      }
                      className="rounded-lg border border-red-900/50 bg-red-950/30 hover:bg-red-950/60 px-2.5 py-1.5 text-[11px] text-red-300 cursor-pointer shrink-0"
                    >
                      Remove Profile
                    </button>
                  )}
                </div>

                {toolMatPresets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-950/15 p-8 text-center space-y-3">
                    <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                    <div className="text-sm font-semibold text-amber-200">
                      No {selectedMat.name} profile configured for this tool
                    </div>
                    <p className="text-xs text-zinc-400 max-w-md mx-auto">
                      If you select <strong className="text-zinc-200">{selectedTool.name}</strong> while cutting{' '}
                      <strong className="text-zinc-200">{selectedMat.name}</strong>, the slicer will warn you and fall back to generic speeds.
                    </p>
                    <button
                      onClick={() =>
                        enableMaterialProfileForTool(selectedTool.id, selectedMat.id)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs px-4 py-2 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create {selectedMat.name} Profile for This Tool
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {toolMatPresets.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-300">
                              {p.operation}
                            </span>
                            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={p.climbMilling}
                                onChange={(e) =>
                                  upsertPreset({ ...p, climbMilling: e.target.checked })
                                }
                                className="accent-sky-400"
                              />
                              Climb Milling
                            </label>
                          </div>
                          <button
                            onClick={() => deletePreset(p.id)}
                            className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                            title="Delete operation recipe"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <FieldNum
                            label="Spindle RPM"
                            unit="RPM"
                            value={p.rpm}
                            step={500}
                            min={1000}
                            onChange={(v) => upsertPreset({ ...p, rpm: v })}
                          />
                          <FieldNum
                            label="Cut Feed"
                            unit="mm/m"
                            value={p.feedRate}
                            step={50}
                            min={20}
                            onChange={(v) => upsertPreset({ ...p, feedRate: v })}
                          />
                          <FieldNum
                            label="Plunge Feed"
                            unit="mm/m"
                            value={p.plungeRate}
                            step={25}
                            min={10}
                            onChange={(v) => upsertPreset({ ...p, plungeRate: v })}
                          />
                          <FieldNum
                            label="Ramp Angle"
                            unit="°"
                            value={p.rampAngleDeg}
                            step={0.5}
                            min={0.5}
                            onChange={(v) => upsertPreset({ ...p, rampAngleDeg: v })}
                          />
                          <FieldNum
                            label="Stepdown (DoC)"
                            unit="mm"
                            value={p.stepdown}
                            step={0.1}
                            min={0.05}
                            onChange={(v) => upsertPreset({ ...p, stepdown: v })}
                          />
                          <FieldNum
                            label="Stepover (WoC)"
                            unit="%"
                            value={p.stepoverPct}
                            step={5}
                            min={5}
                            onChange={(v) =>
                              upsertPreset({ ...p, stepoverPct: Math.min(95, v) })
                            }
                          />
                          <FieldNum
                            label="Finish Stock"
                            unit="mm"
                            value={p.finishingAllowance}
                            step={0.05}
                            min={0}
                            onChange={(v) =>
                              upsertPreset({ ...p, finishingAllowance: Math.max(0, v) })
                            }
                          />
                        </div>
                      </div>
                    ))}

                    {/* Add additional operation recipes for this material */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-zinc-500 mr-1">
                        Add operation recipe:
                      </span>
                      {ALL_OPS.filter(
                        (o) => !toolMatPresets.some((p) => p.operation === o.type)
                      ).map((o) => (
                        <button
                          key={o.type}
                          onClick={() => handleAddOpOverride(o.type)}
                          className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300 cursor-pointer"
                        >
                          <Plus className="w-3 h-3 text-sky-400" />
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldNum({
  label,
  unit,
  value,
  step = 1,
  min,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  step?: number;
  min?: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="block text-[10px] text-zinc-400 mb-1 truncate">{label}</label>
      <div className="relative flex items-center">
        <input
          type="number"
          value={value}
          step={step}
          min={min}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-full rounded-md border border-zinc-800 bg-zinc-950 pl-2.5 pr-10 py-1.5 text-xs font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2 text-[10px] text-zinc-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
