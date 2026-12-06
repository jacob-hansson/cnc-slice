import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Droplets,
  Layers,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import {
  COOLANT_LABELS,
  MATERIAL_TEXTURE_LABELS,
  TOOL_TYPE_LABELS,
} from '../data/defaults';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';
import type { CoolantMode, MaterialDef, MaterialTexture } from '../types/cam';

const CATEGORIES: Array<{ id: MaterialDef['category']; label: string }> = [
  { id: 'metal', label: 'Metal (Aluminum, Brass…)' },
  { id: 'wood', label: 'Hardwood / Timber (Oak Benchtop…)' },
  { id: 'plastic', label: 'Plastic (POM, HDPE, Acrylic…)' },
  { id: 'composite', label: 'Composite (Carbon Fiber, G10…)' },
];

const TEXTURE_OPTIONS: MaterialTexture[] = [
  'brushed-metal',
  'wood-grain',
  'plywood',
  'mdf',
  'plastic-satin',
  'carbon-weave',
];

const COLOR_PRESETS: Array<{ label: string; color: string; secondary: string }> = [
  { label: 'Aluminum', color: '#b8c4d0', secondary: '#7c8b9b' },
  { label: 'Brass', color: '#d9b54a', secondary: '#9c7c22' },
  { label: 'Oak / Timber', color: '#b5804c', secondary: '#754c24' },
  { label: 'Walnut', color: '#6b4423', secondary: '#3e2410' },
  { label: 'Birch Ply', color: '#d4b082', secondary: '#8d663c' },
  { label: 'MDF', color: '#a38259', secondary: '#755a3b' },
  { label: 'White POM', color: '#e4e4e7', secondary: '#a1a1aa' },
  { label: 'Carbon', color: '#3f3f46', secondary: '#18181b' },
];

export function MaterialLibraryView() {
  const [showNewMenu, setShowNewMenu] = useState(false);

  const materials = useCncStore((s) => s.materials);
  const tools = useCncStore((s) => s.tools);
  const presets = useCncStore((s) => s.presets);
  const activeStockMatId = useCncStore((s) => s.stock.materialId);
  const selectedMatId = useCncStore((s) => s.materialEditorId);

  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const openMaterialEditor = useCncStore((s) => s.openMaterialEditor);
  const openToolMaterialConfig = useCncStore((s) => s.openToolMaterialConfig);
  const createMaterial = useCncStore((s) => s.createMaterial);
  const duplicateMaterial = useCncStore((s) => s.duplicateMaterial);
  const updateMaterial = useCncStore((s) => s.updateMaterial);
  const deleteMaterial = useCncStore((s) => s.deleteMaterial);
  const updateStock = useCncStore((s) => s.updateStock);
  const resetLibraryDefaults = useCncStore((s) => s.resetLibraryDefaults);

  const selectedMat =
    materials.find((m) => m.id === selectedMatId) ?? materials[0];

  const isActiveInSlicer = selectedMat.id === activeStockMatId;

  return (
    <div className="flex flex-1 min-h-0 bg-zinc-950 text-zinc-100">
      {/* Left Column: Material Inventory with Fusion-Style 3D Swatch Blocks */}
      <aside className="w-[330px] shrink-0 border-r border-zinc-800/90 flex flex-col bg-zinc-950">
        <div className="p-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              Materials ({materials.length})
            </span>
          </div>

          <div className="flex items-center gap-1.5 relative">
            <button
              onClick={() => setShowNewMenu((v) => !v)}
              className="flex items-center gap-1 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs px-2.5 py-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Material
            </button>
            <button
              onClick={resetLibraryDefaults}
              title="Reset default library"
              className="rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {showNewMenu && (
              <div className="absolute right-0 top-10 z-40 w-64 rounded-xl border border-zinc-700 bg-zinc-900 p-1.5 shadow-2xl">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Start From Category
                </div>
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      createMaterial(c.id);
                      setShowNewMenu(false);
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-amber-500/20 hover:text-amber-200 transition-colors cursor-pointer"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Material Cards */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {materials.map((m) => {
            const isSelected = m.id === selectedMat.id;
            const isStock = m.id === activeStockMatId;
            const toolProfileCount = new Set(
              presets.filter((p) => p.materialId === m.id).map((p) => p.toolId)
            ).size;

            return (
              <div
                key={m.id}
                onClick={() => openMaterialEditor(m.id)}
                className={`rounded-xl border p-2.5 cursor-pointer transition-all flex items-center gap-3 ${
                  isSelected
                    ? 'border-amber-500/70 bg-amber-500/10 shadow-sm'
                    : 'border-zinc-800/90 bg-zinc-900/50 hover:border-zinc-700 hover:bg-zinc-900'
                }`}
              >
                <MaterialSwatchIcon material={m} size={38} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-zinc-100 truncate">
                      {m.name}
                    </span>
                    {isStock && (
                      <span className="shrink-0 rounded bg-sky-500/20 border border-sky-500/30 px-1 py-0.2 text-[9px] font-semibold text-sky-300">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-400">
                    <span className="capitalize">{m.category}</span>
                    <span>·</span>
                    <span className="font-mono">
                      F{m.defaults.feedRate} / DoC {m.defaults.stepdown}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-zinc-500">
                    {toolProfileCount} / {tools.length} tools calibrated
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

      {/* Main Material Editor */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Hero Banner with Large 3D Fusion-style Material Block */}
        <div className="border-b border-zinc-800/90 bg-zinc-900/40 px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-5 min-w-0 flex-1">
            <div className="w-24 h-24 shrink-0 rounded-2xl border border-zinc-800 bg-zinc-950 flex items-center justify-center shadow-inner">
              <MaterialSwatchIcon material={selectedMat} size={74} />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <input
                type="text"
                value={selectedMat.name}
                placeholder="e.g. Oak Old Benchtop"
                onChange={(e) =>
                  updateMaterial(selectedMat.id, { name: e.target.value })
                }
                className="bg-transparent text-xl font-bold text-zinc-100 border-b border-transparent hover:border-zinc-700 focus:border-amber-500 focus:outline-none px-0.5 w-full max-w-lg"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={selectedMat.category}
                  onChange={(e) =>
                    updateMaterial(selectedMat.id, {
                      category: e.target.value as MaterialDef['category'],
                    })
                  }
                  className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-amber-300 capitalize focus:border-amber-500 focus:outline-none"
                >
                  <option value="metal">Metal</option>
                  <option value="wood">Wood / Hardwood</option>
                  <option value="plastic">Plastic</option>
                  <option value="composite">Composite</option>
                </select>
                <span className="text-zinc-400 font-mono text-[11px]">
                  Default: {selectedMat.defaults.rpm} RPM · F{selectedMat.defaults.feedRate} · DoC{' '}
                  {selectedMat.defaults.stepdown}mm
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                updateStock({
                  materialId: selectedMat.id,
                  ...(selectedMat.defaultThickness
                    ? { thickness: selectedMat.defaultThickness }
                    : {}),
                });
                setActiveWorkspace('slicer');
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isActiveInSlicer
                  ? 'border border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'bg-sky-500 hover:bg-sky-400 text-zinc-950'
              }`}
            >
              {isActiveInSlicer ? 'Active in Slicer' : 'Use as Stock Material'}
            </button>
            <button
              onClick={() => duplicateMaterial(selectedMat.id)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
            {materials.length > 1 && (
              <button
                onClick={() => deleteMaterial(selectedMat.id)}
                className="flex items-center gap-1.5 rounded-lg border border-red-900/60 bg-red-950/30 hover:bg-red-950/70 px-3 py-1.5 text-xs text-red-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>

        {/* Editor Body */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Appearance, Info & Notes */}
            <div className="lg:col-span-5 space-y-5">
              <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Block Appearance & Info
                </h3>

                {/* Texture Style Picker */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1.5">
                    3D Swatch & Surface Texture
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TEXTURE_OPTIONS.map((tex) => (
                      <button
                        key={tex}
                        onClick={() =>
                          updateMaterial(selectedMat.id, {
                            texture: tex,
                            metalness:
                              tex === 'brushed-metal'
                                ? 0.8
                                : tex === 'carbon-weave'
                                ? 0.25
                                : 0.04,
                            roughness:
                              tex === 'brushed-metal'
                                ? 0.3
                                : tex === 'plastic-satin'
                                ? 0.35
                                : tex === 'mdf'
                                ? 0.92
                                : 0.82,
                          })
                        }
                        className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] cursor-pointer transition-colors ${
                          selectedMat.texture === tex
                            ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <MaterialSwatchIcon
                          material={{
                            name: tex,
                            color: selectedMat.color,
                            secondaryColor: selectedMat.secondaryColor,
                            texture: tex,
                          }}
                          size={22}
                        />
                        <span className="truncate">
                          {MATERIAL_TEXTURE_LABELS[tex]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Pickers + Quick Swatches */}
                <div className="space-y-2">
                  <label className="block text-[11px] text-zinc-400">
                    Base & Grain / Accent Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selectedMat.color}
                      onChange={(e) =>
                        updateMaterial(selectedMat.id, { color: e.target.value })
                      }
                      className="h-8 w-12 rounded border border-zinc-700 bg-zinc-950 cursor-pointer"
                      title="Primary material color"
                    />
                    <input
                      type="color"
                      value={selectedMat.secondaryColor ?? '#6b7280'}
                      onChange={(e) =>
                        updateMaterial(selectedMat.id, {
                          secondaryColor: e.target.value,
                        })
                      }
                      className="h-8 w-12 rounded border border-zinc-700 bg-zinc-950 cursor-pointer"
                      title="Grain / ply / weave accent color"
                    />
                    <div className="flex flex-wrap gap-1 flex-1 justify-end">
                      {COLOR_PRESETS.map((cp) => (
                        <button
                          key={cp.label}
                          title={cp.label}
                          onClick={() =>
                            updateMaterial(selectedMat.id, {
                              color: cp.color,
                              secondaryColor: cp.secondary,
                            })
                          }
                          className="h-5 w-5 rounded-full border border-white/25 cursor-pointer hover:scale-110 transition-transform"
                          style={{ backgroundColor: cp.color }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Coolant & Typical Stock Thickness */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="flex items-center gap-1 text-[10px] text-zinc-400 mb-1">
                      <Droplets className="w-3 h-3 text-sky-400" />
                      Cooling / Extraction
                    </label>
                    <select
                      value={selectedMat.coolant}
                      onChange={(e) =>
                        updateMaterial(selectedMat.id, {
                          coolant: e.target.value as CoolantMode,
                        })
                      }
                      className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-100 focus:border-amber-500 focus:outline-none"
                    >
                      {(Object.keys(COOLANT_LABELS) as CoolantMode[]).map((k) => (
                        <option key={k} value={k}>
                          {COOLANT_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <MatNumField
                    label="Typical Thickness"
                    unit="mm"
                    value={selectedMat.defaultThickness ?? 10}
                    step={1}
                    min={0.5}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, { defaultThickness: v })
                    }
                  />
                </div>

                {/* Notes about the material (e.g. reclaimed oak benchtop!) */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Material Notes & Shop Info
                  </label>
                  <textarea
                    rows={4}
                    value={selectedMat.notes ?? ''}
                    placeholder="e.g. Reclaimed 40mm solid oak kitchen benchtop from the garage — dense grain, watch for knots & burning, use dust shoe."
                    onChange={(e) =>
                      updateMaterial(selectedMat.id, { notes: e.target.value })
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none resize-none leading-relaxed"
                  />
                </div>
              </section>
            </div>

            {/* Right: General Default Cutting Settings + Tool Coverage */}
            <div className="lg:col-span-7 space-y-5">
              <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                      <Sliders className="w-3.5 h-3.5" />
                      General Material Default Cutting Settings
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      When you choose an endmill that doesn&apos;t have a dedicated{' '}
                      <strong className="text-zinc-200">{selectedMat.name}</strong> profile yet, the slicer will warn you and ask if you want to use these defaults.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <MatNumField
                    label="Default RPM"
                    unit="RPM"
                    value={selectedMat.defaults.rpm}
                    step={500}
                    min={1000}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: { ...selectedMat.defaults, rpm: v },
                      })
                    }
                  />
                  <MatNumField
                    label="Default Feed"
                    unit="mm/m"
                    value={selectedMat.defaults.feedRate}
                    step={50}
                    min={50}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: { ...selectedMat.defaults, feedRate: v },
                      })
                    }
                  />
                  <MatNumField
                    label="Default Plunge"
                    unit="mm/m"
                    value={selectedMat.defaults.plungeRate}
                    step={25}
                    min={20}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: { ...selectedMat.defaults, plungeRate: v },
                      })
                    }
                  />
                  <MatNumField
                    label="Stepdown (DoC)"
                    unit="mm"
                    value={selectedMat.defaults.stepdown}
                    step={0.1}
                    min={0.05}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: { ...selectedMat.defaults, stepdown: v },
                      })
                    }
                  />
                  <MatNumField
                    label="Stepover (WoC)"
                    unit="%"
                    value={selectedMat.defaults.stepoverPct}
                    step={5}
                    min={5}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: {
                          ...selectedMat.defaults,
                          stepoverPct: Math.min(95, v),
                        },
                      })
                    }
                  />
                  <MatNumField
                    label="Ramp Angle"
                    unit="°"
                    value={selectedMat.defaults.rampAngleDeg}
                    step={0.5}
                    min={0.5}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: { ...selectedMat.defaults, rampAngleDeg: v },
                      })
                    }
                  />
                  <MatNumField
                    label="Finish Pass Stock"
                    unit="mm"
                    value={selectedMat.defaults.finishingAllowance}
                    step={0.05}
                    min={0}
                    onChange={(v) =>
                      updateMaterial(selectedMat.id, {
                        defaults: {
                          ...selectedMat.defaults,
                          finishingAllowance: Math.max(0, v),
                        },
                      })
                    }
                  />
                  <div className="flex items-end pb-1.5">
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedMat.defaults.climbMilling}
                        onChange={(e) =>
                          updateMaterial(selectedMat.id, {
                            defaults: {
                              ...selectedMat.defaults,
                              climbMilling: e.target.checked,
                            },
                          })
                        }
                        className="accent-amber-400"
                      />
                      Climb Milling
                    </label>
                  </div>
                </div>
              </section>

              {/* Tools configured for this material */}
              <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    <Wrench className="w-3.5 h-3.5 text-sky-400" />
                    Tool Profiles for {selectedMat.name}
                  </h3>
                  <span className="text-[11px] text-zinc-500">
                    Click any tool to customize its specific speeds
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {tools.map((t) => {
                    const hasCustom = presets.some(
                      (p) => p.toolId === t.id && p.materialId === selectedMat.id
                    );
                    return (
                      <button
                        key={t.id}
                        onClick={() => openToolMaterialConfig(t.id, selectedMat.id)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 hover:border-sky-500/50 px-3 py-2 text-left transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-100 truncate">
                            {t.name}
                          </div>
                          <div className="text-[10px] text-zinc-500">
                            {TOOL_TYPE_LABELS[t.type]} · Ø{t.diameter}mm
                          </div>
                        </div>
                        {hasCustom ? (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            Custom
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                            Uses Default
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MatNumField({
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
          className="w-full rounded-md border border-zinc-800 bg-zinc-950 pl-2.5 pr-11 py-1.5 text-xs font-mono text-zinc-100 focus:border-amber-500 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2 text-[10px] text-zinc-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
