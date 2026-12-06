import {
  AlertCircle,
  Box,
  Crosshair,
  Layers,
  Move,
  RotateCw,
  ShieldCheck,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { COOLANT_LABELS } from '../data/defaults';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';

/**
 * Clean, streamlined left sidebar for the `Slice` environment:
 * Shows active Part + Stock summary (with 1-click links back to Import / Stock),
 * WorkBee Bed Placement + Free Move gizmo, and detected 2.5D Z-levels.
 */
export function SidebarLeft() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);

  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const updateStock = useCncStore((s) => s.updateStock);
  const errorMessage = useCncStore((s) => s.errorMessage);
  const openMaterialEditor = useCncStore((s) => s.openMaterialEditor);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const stockFreeMoveMode = useCncStore((s) => s.stockFreeMoveMode);
  const setStockFreeMoveMode = useCncStore((s) => s.setStockFreeMoveMode);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const activeMaterial =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const stockDims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : null;

  const partTopWcsZ =
    stock.zOrigin === 'stock-top'
      ? -stockDims.topOffsetZ
      : stockDims.thickness - stockDims.topOffsetZ;

  return (
    <aside className="w-[305px] shrink-0 border-r border-zinc-800/90 bg-zinc-950 flex flex-col h-full">
      <div className="px-3.5 py-2.5 border-b border-zinc-800/90 bg-zinc-900/50 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Step 3 · Bed & Setup
        </span>
        <span className="text-[10px] font-mono text-zinc-500">
          {machine.workAreaX}×{machine.workAreaY}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {errorMessage && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-2.5 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Active Model & Stock Summary */}
        <Section title="Model & Stock Summary">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2.5 text-xs">
            {part && partSize ? (
              <>
                <div className="font-semibold text-zinc-100 truncate" title={part.name}>
                  {part.name}
                </div>
                <div className="space-y-1 text-[11px] font-mono">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Part:</span>
                    <span className="text-zinc-200">
                      {partSize[0]} × {partSize[1]} × {partSize[2]} mm
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Stock ({stock.mode}):</span>
                    <span className="text-amber-300">
                      {stockDims.width} × {stockDims.depth} × {stockDims.thickness} mm
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Top Facing:</span>
                    <span className="text-sky-300">
                      {stockDims.topOffsetZ.toFixed(2)} mm
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Work Zero:</span>
                    <span className="text-zinc-200">
                      {stock.xyOrigin} · {stock.zOrigin === 'stock-top' ? 'Top' : 'Bed'}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-zinc-500 text-xs">No model loaded.</div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                onClick={() => setActiveWorkspace('import')}
                className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                <Upload className="w-3 h-3 text-sky-400" />
                Re-Orient
              </button>
              <button
                onClick={() => setActiveWorkspace('stock')}
                className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 py-1.5 text-[11px] font-semibold text-amber-300 cursor-pointer"
              >
                <Box className="w-3 h-3" />
                Edit Stock
              </button>
            </div>
          </div>
        </Section>

        {/* Quick Material Switcher */}
        <Section title="Stock Material">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 p-1.5">
              <MaterialSwatchIcon material={activeMaterial} size={30} />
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
                  {COOLANT_LABELS[activeMaterial.coolant]}
                </div>
              </div>
              <button
                onClick={() => openMaterialEditor(activeMaterial.id)}
                title="Edit material settings"
                className="p-1.5 text-zinc-500 hover:text-amber-300 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </Section>

        {/* CNC Bed Placement & Work-0 Override Clarity */}
        <Section title="Placement on CNC Bed">
          <div className="space-y-2.5">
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
                ? 'Free Move Active (Drag in 3D)'
                : 'Free Move & Rotate on Bed'}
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
                label="Rot Z"
                unit="°"
                value={stock.rotationZ || 0}
                step={15}
                onChange={(v) =>
                  updateStock({ rotationZ: ((v % 360) + 360) % 360 })
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() =>
                  updateStock({
                    rotationZ: ((stock.rotationZ || 0) + 90) % 360,
                  })
                }
                className="flex items-center justify-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-[11px] text-zinc-300 cursor-pointer"
              >
                <RotateCw className="w-3 h-3 text-sky-400" />
                Rotate +90°
              </button>
              <button
                onClick={() =>
                  updateStock({
                    bedPositionX: Math.round((machine.workAreaX - stockDims.width) / 2),
                    bedPositionY: Math.round((machine.workAreaY - stockDims.depth) / 2),
                    rotationZ: 0,
                  })
                }
                className="flex items-center justify-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-[11px] text-zinc-300 cursor-pointer"
              >
                <Crosshair className="w-3 h-3 text-emerald-400" />
                Center Bed
              </button>
            </div>

            {/* Explicit Manual Work-0 Safety Reassurance */}
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-[10px] text-sky-300 flex items-start gap-2 leading-snug">
              <ShieldCheck className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
              <span>
                <strong>Approximate placement is fine:</strong> G-code is always local to your Stock Work Zero. Jogging &amp; setting Work 0 on your CNC automatically overrides bed X/Y.
              </span>
            </div>
          </div>
        </Section>

        {/* Auto-Detected 2.5D Z Levels */}
        {part && partSize && (
          <Section
            title="Detected 2.5D Z-Levels"
            icon={<Layers className="w-3.5 h-3.5 text-cyan-400" />}
          >
            <div className="space-y-1.5">
              {part.detectedLevels.map((lvl, i) => {
                const depthFromPartTop = Math.round((partSize[2] - lvl.z) * 100) / 100;
                const wcsZ = partTopWcsZ - depthFromPartTop;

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
          </Section>
        )}
      </div>
    </aside>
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
  step = 1,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  step?: number;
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
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-full rounded-md border border-zinc-800 bg-zinc-900 pl-2 pr-7 py-1.5 text-xs font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-1.5 text-[9px] text-zinc-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
