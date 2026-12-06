import { useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Crosshair,
  FolderOpen,
  Layers,
  RotateCw,
  Settings2,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { loadCadFile } from '../geometry/loaders';
import type { XYOriginMode } from '../types/cam';

type SidebarTab = 'setup' | 'machine' | 'tools';

export function SidebarLeft() {
  const [tab, setTab] = useState<SidebarTab>('setup');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const setActiveMachine = useCncStore((s) => s.setActiveMachine);
  const updateActiveMachine = useCncStore((s) => s.updateActiveMachine);

  const materials = useCncStore((s) => s.materials);
  const tools = useCncStore((s) => s.tools);
  const presets = useCncStore((s) => s.presets);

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
    <aside className="w-[340px] shrink-0 border-r border-zinc-800/90 bg-zinc-950 flex flex-col h-full">
      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-zinc-800/90 p-1.5 gap-1 bg-zinc-900/50">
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
        <TabButton
          active={tab === 'tools'}
          onClick={() => setTab('tools')}
          icon={<Wrench className="w-3.5 h-3.5" />}
          label="Tools"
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
              <div className="flex gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs py-2 px-3 transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Import STEP / STL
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
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Material</label>
                  <select
                    value={stock.materialId}
                    onChange={(e) => updateStock({ materialId: e.target.value })}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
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
            <Section title="Placement & Orientation">
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <NumField
                    label="Bed Stock X"
                    unit="mm"
                    value={stock.bedPositionX}
                    min={0}
                    step={10}
                    onChange={(v) => updateStock({ bedPositionX: Math.max(0, v) })}
                  />
                  <NumField
                    label="Bed Stock Y"
                    unit="mm"
                    value={stock.bedPositionY}
                    min={0}
                    step={10}
                    onChange={(v) => updateStock({ bedPositionY: Math.max(0, v) })}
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
                  Next milestone: Auto-Slice turns these Z-levels into Facing, Bearing Pockets, and Tabbed Contour G-code.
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

        {tab === 'tools' && (
          <div className="space-y-4">
            <Section title="Tool Library (Starter)">
              <div className="space-y-2">
                {tools.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-100">{t.name}</span>
                      <span className="font-mono text-sky-400">Ø{t.diameter}mm</span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {t.flutes}F · Flute {t.fluteLength}mm · Shank Ø{t.shankDiameter}mm
                    </div>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="Aluminum 6061 Cut Recipes">
              <div className="space-y-2">
                {presets.map((p) => {
                  const tool = tools.find((t) => t.id === p.toolId);
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold uppercase tracking-wide text-amber-300">
                          {p.operation}
                        </span>
                        <span className="text-zinc-400">{tool?.name}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 font-mono text-zinc-300 pt-1">
                        <span>{p.rpm} RPM</span>
                        <span>F{p.feedRate}</span>
                        <span>DoC {p.stepdown}mm</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          </div>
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
