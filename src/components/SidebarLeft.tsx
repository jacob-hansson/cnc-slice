import { useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Crosshair,
  FolderOpen,
  Layers,
  Move,
  RotateCw,
  Settings2,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { loadCadFile } from '../geometry/loaders';
import { COOLANT_LABELS } from '../data/defaults';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';
import type { XYOriginMode } from '../types/cam';

type SidebarTab = 'setup' | 'machine';

export function SidebarLeft() {
  const [tab, setTab] = useState<SidebarTab>('setup');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const setActiveMachine = useCncStore((s) => s.setActiveMachine);
  const updateActiveMachine = useCncStore((s) => s.updateActiveMachine);

  const materials = useCncStore((s) => s.materials);

  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const updateStock = useCncStore((s) => s.updateStock);
  const updatePlacement = useCncStore((s) => s.updatePlacement);
  const centerPartInStock = useCncStore((s) => s.centerPartInStock);
  const setPart = useCncStore((s) => s.setPart);
  const loadSamplePart = useCncStore((s) => s.loadSamplePart);
  const setLoading = useCncStore((s) => s.setLoading);
  const setError = useCncStore((s) => s.setError);
  const errorMessage = useCncStore((s) => s.errorMessage);
  const openMaterialEditor = useCncStore((s) => s.openMaterialEditor);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const stockFreeMoveMode = useCncStore((s) => s.stockFreeMoveMode);
  const setStockFreeMoveMode = useCncStore((s) => s.setStockFreeMoveMode);

  const activeMaterial =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const stockDims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setError(null);
      setLoading(`Importing ${file.name}…`);
      const loaded = await loadCadFile(file);
      setPart(loaded);
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Failed to load CAD file.');
    } finally {
      e.target.value = '';
    }
  };

  // Z coordinates relative to WCS Z0
  const partTopWcsZ =
    stock.zOrigin === 'stock-top'
      ? -stock.topOffsetZ
      : stockDims.thickness - stock.topOffsetZ;
  const partBottomWcsZ = partSize ? partTopWcsZ - partSize[2] : 0;
  const bottomMargin = partSize
    ? Math.round((stockDims.thickness - stock.topOffsetZ - partSize[2]) * 100) / 100
    : 0;

  return (
    <aside className="w-[310px] shrink-0 border-r border-zinc-800/90 bg-zinc-950 flex flex-col h-full">
      {/* Tabs */}
      <div className="grid grid-cols-2 border-b border-zinc-800/90 p-1.5 gap-1 bg-zinc-900/50">
        <TabButton
          active={tab === 'setup'}
          onClick={() => setTab('setup')}
          icon={<Box className="w-3.5 h-3.5" />}
          label="Part & Stock"
        />
        <TabButton
          active={tab === 'machine'}
          onClick={() => setTab('machine')}
          icon={<Settings2 className="w-3.5 h-3.5" />}
          label="Machine"
        />
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {errorMessage && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-2.5 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {tab === 'setup' && (
          <>
            {/* Model Import */}
            <Section title="3D Model (STEP / STL)">
              <input
                ref={fileInputRef}
                type="file"
                accept=".step,.stp,.stl"
                className="hidden"
                onChange={handleFileChange}
              />
              <div className="flex gap-1.5">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs py-2 px-2.5 transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Import STEP / STL
                </button>
                <button
                  onClick={() => setActiveWorkspace('import')}
                  title="Open Import & Lay-Flat Orientation Screen"
                  className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-sky-400 text-xs px-2.5 py-2 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={loadSamplePart}
                  title="Load sample Mobula bearing bulkhead plate"
                  className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs px-2.5 py-2 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              </div>

              {part && partSize && (
                <div className="mt-2.5 rounded-lg bg-zinc-900/90 border border-zinc-800 p-2.5 text-xs space-y-1.5">
                  <div className="font-medium text-zinc-200 truncate" title={part.name}>
                    {part.name}
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Part Size</span>
                    <span className="font-mono text-zinc-200">
                      {partSize[0]} × {partSize[1]} × {partSize[2]} mm
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Geometry</span>
                    <span className="font-mono text-zinc-400">
                      {part.format.toUpperCase()} · {part.triangleCount.toLocaleString()} tris
                    </span>
                  </div>
                </div>
              )}
            </Section>

            {/* Stock & Z0 Setup */}
            <Section title="Stock & Probe Z0">
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-zinc-400">Stock Material</label>
                    <button
                      onClick={() => openMaterialEditor(activeMaterial.id)}
                      className="inline-flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      <Wrench className="w-2.5 h-2.5" />
                      Edit / Add Material →
                    </button>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 p-1.5">
                    <MaterialSwatchIcon material={activeMaterial} size={32} />
                    <div className="flex-1 min-w-0">
                      <select
                        value={stock.materialId}
                        onChange={(e) => updateStock({ materialId: e.target.value })}
                        className="w-full bg-transparent text-xs font-medium text-zinc-100 focus:outline-none cursor-pointer"
                      >
                        {materials.map((m) => (
                          <option key={m.id} value={m.id} className="bg-zinc-900">
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <div className="text-[10px] text-zinc-500 truncate px-0.5">
                        {COOLANT_LABELS[activeMaterial.coolant]} · Default F
                        {activeMaterial.defaults.feedRate}
                      </div>
                    </div>
                  </div>
                  {activeMaterial.notes && (
                    <p className="text-[10px] text-zinc-500 leading-snug line-clamp-2 px-0.5">
                      {activeMaterial.notes}
                    </p>
                  )}
                </div>

                {/* Stock sizing mode */}
                <div className="grid grid-cols-2 gap-1 rounded-md bg-zinc-900 p-1 border border-zinc-800">
                  <button
                    onClick={() => updateStock({ mode: 'fit-part' })}
                    className={`rounded py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      stock.mode === 'fit-part'
                        ? 'bg-zinc-800 text-sky-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Fit Part + Margin
                  </button>
                  <button
                    onClick={() =>
                      updateStock({
                        mode: 'fixed',
                        width: stockDims.width,
                        depth: stockDims.depth,
                        thickness: stockDims.thickness,
                      })
                    }
                    className={`rounded py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      stock.mode === 'fixed'
                        ? 'bg-zinc-800 text-sky-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Fixed Sheet Size
                  </button>
                </div>

                {stock.mode === 'fit-part' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <NumField
                      label="XY Margin"
                      unit="mm"
                      value={stock.marginXY}
                      min={0}
                      step={5}
                      onChange={(v) => updateStock({ marginXY: Math.max(0, v) })}
                    />
                    <NumField
                      label="Stock Thickness"
                      unit="mm"
                      value={stock.thickness}
                      min={1}
                      step={0.5}
                      onChange={(v) => updateStock({ thickness: Math.max(0.5, v) })}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <NumField
                      label="Width X"
                      unit="mm"
                      value={stock.width}
                      min={10}
                      step={5}
                      onChange={(v) => updateStock({ width: Math.max(10, v) })}
                    />
                    <NumField
                      label="Depth Y"
                      unit="mm"
                      value={stock.depth}
                      min={10}
                      step={5}
                      onChange={(v) => updateStock({ depth: Math.max(10, v) })}
                    />
                    <NumField
                      label="Thick Z"
                      unit="mm"
                      value={stock.thickness}
                      min={1}
                      step={0.5}
                      onChange={(v) => updateStock({ thickness: Math.max(0.5, v) })}
                    />
                  </div>
                )}

                <NumField
                  label="Top Facing Allowance (Stock Top → Part Top)"
                  unit="mm"
                  value={stock.topOffsetZ}
                  min={0}
                  step={0.1}
                  onChange={(v) => updateStock({ topOffsetZ: Math.max(0, v) })}
                />

                {/* Probe Z0 mode */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Z-Zero Reference (Probe)
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-md bg-zinc-900 p-1 border border-zinc-800">
                    <button
                      onClick={() => updateStock({ zOrigin: 'stock-top' })}
                      className={`rounded py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                        stock.zOrigin === 'stock-top'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Stock Top (Z0)
                    </button>
                    <button
                      onClick={() => updateStock({ zOrigin: 'spoilboard' })}
                      className={`rounded py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                        stock.zOrigin === 'spoilboard'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Spoilboard (Z0)
                    </button>
                  </div>
                </div>

                {/* Probe XY Origin selector */}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    XY Origin (Probe Corner)
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['back-left', 'Back-L'],
                        ['center', 'Center'],
                        ['back-right', 'Back-R'],
                        ['front-left', 'Front-L'],
                        ['front-right', 'Front-R'],
                      ] as Array<[XYOriginMode, string]>
                    ).map(([mode, lbl]) => (
                      <button
                        key={mode}
                        onClick={() => updateStock({ xyOrigin: mode })}
                        className={`rounded border py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                          stock.xyOrigin === mode
                            ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Z-Height readout */}
                {partSize && (
                  <div className="rounded-lg bg-zinc-900/80 border border-zinc-800 p-2 text-[11px] space-y-1 font-mono">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Part Top Z:</span>
                      <span className="text-sky-300">{partTopWcsZ.toFixed(2)} mm</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Part Bottom Z:</span>
                      <span className="text-amber-300">{partBottomWcsZ.toFixed(2)} mm</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Bottom Stock Left:</span>
                      <span
                        className={
                          bottomMargin < -0.01 ? 'text-red-400' : 'text-emerald-400'
                        }
                      >
                        {bottomMargin.toFixed(2)} mm
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </Section>

            {/* Placement & Bed Position */}
            <Section title="Stock Placement on Bed">
              <div className="space-y-2.5">
                {/* Fusion-style Free Move Stock on CNC Bed Toggle */}
                <button
                  onClick={() => setStockFreeMoveMode(!stockFreeMoveMode)}
                  className={`w-full flex items-center justify-center gap-2 rounded-lg border py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    stockFreeMoveMode
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  {stockFreeMoveMode
                    ? 'Free Move Active (Drag Arrows / Ring in 3D)'
                    : 'Free Move & Rotate Stock on Bed'}
                </button>

                <div className="grid grid-cols-3 gap-1.5">
                  <NumField
                    label="Bed X"
                    unit="mm"
                    value={stock.bedPositionX}
                    step={10}
                    onChange={(v) => updateStock({ bedPositionX: v })}
                  />
                  <NumField
                    label="Bed Y"
                    unit="mm"
                    value={stock.bedPositionY}
                    step={10}
                    onChange={(v) => updateStock({ bedPositionY: v })}
                  />
                  <NumField
                    label="Bed Rot Z"
                    unit="°"
                    value={stock.rotationZ || 0}
                    step={15}
                    onChange={(v) =>
                      updateStock({ rotationZ: ((v % 360) + 360) % 360 })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <NumField
                    label="Part Offset X"
                    unit="mm"
                    value={placement.offsetX}
                    step={1}
                    onChange={(v) => updatePlacement({ offsetX: v })}
                  />
                  <NumField
                    label="Part Offset Y"
                    unit="mm"
                    value={placement.offsetY}
                    step={1}
                    onChange={(v) => updatePlacement({ offsetY: v })}
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() =>
                      updatePlacement({ rotationZ: (placement.rotationZ + 90) % 360 })
                    }
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-xs text-zinc-200 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Rotate 90° ({placement.rotationZ}°)
                  </button>
                  <button
                    onClick={centerPartInStock}
                    className="flex items-center justify-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 cursor-pointer"
                    title="Center part in stock"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    Center
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-400">Up Axis:</span>
                  <div className="flex gap-1">
                    {(['z', 'y', 'x'] as const).map((ax) => (
                      <button
                        key={ax}
                        onClick={() => updatePlacement({ orientAxis: ax })}
                        className={`px-2.5 py-1 rounded border uppercase font-mono cursor-pointer ${
                          placement.orientAxis === ax
                            ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        {ax}
                      </button>
                    ))}
                    <button
                      onClick={() => updatePlacement({ flipX: !placement.flipX })}
                      className={`px-2 py-1 rounded border cursor-pointer ${
                        placement.flipX
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      Flip
                    </button>
                  </div>
                </div>
              </div>
            </Section>

            {/* Auto-Detected 2.5D Z Levels (Preview for Milestone 3 Auto-Slice!) */}
            {part && partSize && (
              <Section
                title="Detected 2.5D Z-Levels"
                icon={<Layers className="w-3.5 h-3.5 text-cyan-400" />}
              >
                <div className="space-y-1.5">
                  {part.detectedLevels.map((lvl, i) => {
                    const depthFromPartTop = Math.round((partSize[2] - lvl.z) * 100) / 100;
                    const wcsZ =
                      stock.zOrigin === 'stock-top'
                        ? -(stock.topOffsetZ + depthFromPartTop)
                        : stockDims.thickness - stock.topOffsetZ - depthFromPartTop;

                    return (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-md border border-zinc-800/80 bg-zinc-900/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              lvl.kind === 'top'
                                ? 'bg-emerald-400'
                                : lvl.kind === 'bottom'
                                ? 'bg-amber-400'
                                : 'bg-cyan-400'
                            }`}
                          />
                          <span className="text-zinc-200 capitalize">
                            {lvl.kind.replace('-', ' ')}
                          </span>
                        </div>
                        <span className="font-mono text-zinc-300">
                          Z {wcsZ.toFixed(2)} mm
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] text-zinc-500 mt-2">
                  Used by Auto-Slice to generate Facing, Pocket, Bore, and Tabbed Contour passes.
                </p>
              </Section>
            )}
          </>
        )}

        {tab === 'machine' && (
          <Section title="WorkBee CNC Profile">
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Active Machine Preset
                </label>
                <select
                  value={activeMachineId}
                  onChange={(e) => setActiveMachine(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                >
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <NumField
                  label="Usable X"
                  unit="mm"
                  value={machine.workAreaX}
                  min={100}
                  step={10}
                  onChange={(v) => updateActiveMachine({ workAreaX: v })}
                />
                <NumField
                  label="Usable Y"
                  unit="mm"
                  value={machine.workAreaY}
                  min={100}
                  step={10}
                  onChange={(v) => updateActiveMachine({ workAreaY: v })}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <NumField
                  label="Usable Z"
                  unit="mm"
                  value={machine.workAreaZ}
                  min={20}
                  step={5}
                  onChange={(v) => updateActiveMachine({ workAreaZ: v })}
                />
                <NumField
                  label="Safe Retract Z"
                  unit="mm"
                  value={machine.safeZ}
                  min={2}
                  step={1}
                  onChange={(v) => updateActiveMachine({ safeZ: v })}
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Spindle Control
                </label>
                <div className="grid grid-cols-2 gap-1 rounded-md bg-zinc-900 p-1 border border-zinc-800">
                  <button
                    onClick={() => updateActiveMachine({ spindleMode: 'manual-router' })}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer ${
                      machine.spindleMode === 'manual-router'
                        ? 'bg-zinc-800 text-sky-300'
                        : 'text-zinc-400'
                    }`}
                  >
                    Manual Router
                  </button>
                  <button
                    onClick={() => updateActiveMachine({ spindleMode: 'vfd-pwm' })}
                    className={`rounded py-1.5 text-[11px] font-medium cursor-pointer ${
                      machine.spindleMode === 'vfd-pwm'
                        ? 'bg-zinc-800 text-sky-300'
                        : 'text-zinc-400'
                    }`}
                  >
                    VFD PWM (M3/M5)
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  {machine.spindleMode === 'manual-router'
                    ? 'Matches your pocket6mm.nc (no M3/M5 — Makita manual dial).'
                    : 'Emits M3 S<rpm>, spin-up dwell, and M5 for your G-Penny 2.2kW VFD.'}
                </p>
              </div>

              <NumField
                label="Probe Block Thickness"
                unit="mm"
                value={machine.probeThickness}
                min={1}
                step={0.5}
                onChange={(v) => updateActiveMachine({ probeThickness: v })}
              />
            </div>
          </Section>
        )}
      </div>
    </aside>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
        active
          ? 'bg-zinc-800 text-zinc-100 shadow-xs'
          : 'text-zinc-400 hover:text-zinc-200'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-1.5">
        {icon}
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function NumField({
  label,
  unit,
  value,
  min,
  step = 1,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min?: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="block text-[11px] text-zinc-400 mb-1 truncate">{label}</label>
      <div className="relative flex items-center">
        <input
          type="number"
          value={value}
          min={min}
          step={step}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-full rounded-md border border-zinc-800 bg-zinc-900 pl-2 pr-8 py-1.5 text-xs font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2 text-[10px] text-zinc-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
