import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Crosshair,
  RotateCcw,
  Sliders,
  Wrench,
  X,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import {
  buildProbeXYZMacro,
  buildProbeZMacro,
  PROBE_CORNER_META,
  PROBE_PRESETS,
  type ProbeCorner,
} from '../cam/probeMacro';
import { NumericInput } from './NumericInput';

interface ProbeSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onRunProbeZ: () => void;
  onRunProbeXYZ: () => void;
}

const CORNER_ORDER: ProbeCorner[] = [
  'rear-left',
  'rear-right',
  'front-left',
  'front-right',
];

export function ProbeSettingsModal({
  open,
  onClose,
  onRunProbeZ,
  onRunProbeXYZ,
}: ProbeSettingsModalProps) {
  const [macroTab, setMacroTab] = useState<'xyz' | 'z'>('xyz');

  const probeConfig = useCncStore((s) => s.probeConfig);
  const updateProbeConfig = useCncStore((s) => s.updateProbeConfig);
  const resetProbeConfig = useCncStore((s) => s.resetProbeConfig);
  const tools = useCncStore((s) => s.tools);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);

  const machine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const previewLines = useMemo(
    () =>
      macroTab === 'xyz'
        ? buildProbeXYZMacro(probeConfig, machine.dialect)
        : buildProbeZMacro(probeConfig, machine.dialect),
    [macroTab, probeConfig, machine.dialect]
  );

  if (!open) return null;

  const cornerMeta = PROBE_CORNER_META[probeConfig.corner];
  const bitRadius = Math.round((probeConfig.bitDiameter / 2) * 1000) / 1000;
  const xComp =
    cornerMeta.xOffsetSign *
    Math.round((probeConfig.xOffset + bitRadius) * 1000) /
    1000;
  const yComp =
    cornerMeta.yOffsetSign *
    Math.round((probeConfig.yOffset + bitRadius) * 1000) /
    1000;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-[min(920px,96vw)] max-h-[90vh] rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/70 px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Touch Probe Settings (Z &amp; XYZ Corner)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Configure your probe plate thickness, corner lip offsets, bit diameter, and probe corner
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={resetProbeConfig}
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
              title="Reset to Ooznest WorkBee defaults"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Hardware Presets */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Quick Touch Plate Presets
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PROBE_PRESETS.map((preset) => {
                const isMatch =
                  Math.abs(probeConfig.zThickness - (preset.patch.zThickness ?? -1)) < 0.01 &&
                  Math.abs(probeConfig.xOffset - (preset.patch.xOffset ?? -1)) < 0.01 &&
                  Math.abs(probeConfig.yOffset - (preset.patch.yOffset ?? -1)) < 0.01;
                return (
                  <button
                    key={preset.id}
                    onClick={() => updateProbeConfig(preset.patch)}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                      isMatch
                        ? 'border-amber-500/60 bg-amber-500/15'
                        : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-zinc-100 truncate">
                      {preset.label}
                    </div>
                    <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                      {preset.note}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main 2-Column Layout: Left = 4-Corner Visual Picker | Right = Dimensions & Motion */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Left Column: Interactive 4-Corner Selector + Visual Diagram */}
            <div className="md:col-span-5 space-y-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                1. Corner to Probe
              </div>

              {/* 2x2 Corner Grid (Rear on top, Front on bottom — matching CNC bed top-down view!) */}
              <div className="grid grid-cols-2 gap-1.5">
                {CORNER_ORDER.map((cornerId) => {
                  const meta = PROBE_CORNER_META[cornerId];
                  const active = probeConfig.corner === cornerId;
                  return (
                    <button
                      key={cornerId}
                      onClick={() => updateProbeConfig({ corner: cornerId })}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      <span>{meta.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-mono ${
                          active
                            ? 'bg-amber-400/25 text-amber-200'
                            : 'bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {meta.short}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Top-Down Stock & L-Block Probe Diagram */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <ProbeCornerDiagram
                  corner={probeConfig.corner}
                  zThickness={probeConfig.zThickness}
                  xOffset={probeConfig.xOffset}
                  yOffset={probeConfig.yOffset}
                  bitDiameter={probeConfig.bitDiameter}
                  onSelectCorner={(c) => updateProbeConfig({ corner: c })}
                />
                <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-zinc-400 border-t border-zinc-800/80 pt-2">
                  <span>
                    G10 X:{' '}
                    <strong className="text-red-300">{xComp}mm</strong>
                  </span>
                  <span>
                    G10 Y:{' '}
                    <strong className="text-emerald-300">{yComp}mm</strong>
                  </span>
                  <span>
                    G10 Z:{' '}
                    <strong className="text-sky-300">{probeConfig.zThickness}mm</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: Block Dimensions, Bit Diameter & Probing Speeds */}
            <div className="md:col-span-7 space-y-4">
              <div className="space-y-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  2. Probe Block Dimensions (Measure with Calipers!)
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-2.5">
                    <label className="block text-[10px] font-semibold text-sky-300 mb-1">
                      Block Thickness Z (mm)
                    </label>
                    <NumericInput
                      value={probeConfig.zThickness}
                      min={0}
                      max={100}
                      step={0.1}
                      onChange={(v) => updateProbeConfig({ zThickness: v })}
                      className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm font-mono font-bold text-zinc-100 focus:border-sky-400 focus:outline-none"
                    />
                    <span className="block text-[9px] text-zinc-400 mt-1">
                      Height from stock top to plate top
                    </span>
                  </div>

                  <div className="rounded-xl border border-red-500/35 bg-red-950/15 p-2.5">
                    <label className="block text-[10px] font-semibold text-red-300 mb-1">
                      Corner X Offset (mm)
                    </label>
                    <NumericInput
                      value={probeConfig.xOffset}
                      min={0}
                      max={60}
                      step={0.1}
                      onChange={(v) => updateProbeConfig({ xOffset: v })}
                      className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm font-mono font-bold text-zinc-100 focus:border-red-400 focus:outline-none"
                    />
                    <span className="block text-[9px] text-zinc-400 mt-1">
                      Overhanging lip wall along X
                    </span>
                  </div>

                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-2.5">
                    <label className="block text-[10px] font-semibold text-emerald-300 mb-1">
                      Corner Y Offset (mm)
                    </label>
                    <NumericInput
                      value={probeConfig.yOffset}
                      min={0}
                      max={60}
                      step={0.1}
                      onChange={(v) => updateProbeConfig({ yOffset: v })}
                      className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm font-mono font-bold text-zinc-100 focus:border-emerald-400 focus:outline-none"
                    />
                    <span className="block text-[9px] text-zinc-400 mt-1">
                      Overhanging lip wall along Y
                    </span>
                  </div>
                </div>
              </div>

              {/* Probing Bit Diameter (for accurate XY corner radius compensation) */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                    <Wrench className="w-3.5 h-3.5 text-amber-400" />
                    Probing Bit / Dowel Diameter (mm)
                  </label>
                  <span className="text-[10px] font-mono text-zinc-400">
                    Radius comp: ±{bitRadius} mm
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4">
                    <NumericInput
                      value={probeConfig.bitDiameter}
                      min={0}
                      max={25}
                      step={0.1}
                      onChange={(v) => updateProbeConfig({ bitDiameter: v })}
                      className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-mono font-semibold text-zinc-100 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-8">
                    <select
                      value=""
                      onChange={(e) => {
                        const dia = parseFloat(e.target.value);
                        if (!Number.isNaN(dia)) {
                          updateProbeConfig({ bitDiameter: dia });
                        }
                      }}
                      className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 focus:border-sky-400 focus:outline-none"
                    >
                      <option value="">Pick diameter from Tool Library…</option>
                      {tools.map((t) => (
                        <option key={t.id} value={t.diameter}>
                          Ø{t.diameter}mm — {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="text-[10px] text-zinc-500">
                  Tip: For highest XY accuracy, probe with a smooth cylindrical dowel pin or rotate flute edges square to the touch face.
                </p>
              </div>

              {/* Probing Motion Parameters */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    3. Probe Feed, Safety &amp; Clearance
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium cursor-pointer"
                      title="Prompts a live continuity test tap window before probing so you never snap an endmill"
                    >
                      <input
                        type="checkbox"
                        checked={probeConfig.requireTapTest}
                        onChange={(e) =>
                          updateProbeConfig({ requireTapTest: e.target.checked })
                        }
                        className="accent-emerald-400"
                      />
                      Require Safety Tap-Test
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={probeConfig.doubleTap}
                        onChange={(e) =>
                          updateProbeConfig({ doubleTap: e.target.checked })
                        }
                        className="accent-amber-400"
                      />
                      Double-Tap Latch
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                  <div>
                    <label className="block text-[9px] text-zinc-400 mb-0.5">
                      Fast Feed
                    </label>
                    <NumericInput
                      value={probeConfig.fastFeed}
                      min={10}
                      max={500}
                      step={10}
                      onChange={(v) => updateProbeConfig({ fastFeed: v })}
                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-zinc-400 mb-0.5">
                      Slow Feed
                    </label>
                    <NumericInput
                      value={probeConfig.slowFeed}
                      min={5}
                      max={150}
                      step={5}
                      onChange={(v) => updateProbeConfig({ slowFeed: v })}
                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-zinc-400 mb-0.5">
                      Max Travel
                    </label>
                    <NumericInput
                      value={probeConfig.maxTravel}
                      min={5}
                      max={100}
                      step={5}
                      onChange={(v) => updateProbeConfig({ maxTravel: v })}
                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-zinc-400 mb-0.5">
                      Retract Z
                    </label>
                    <NumericInput
                      value={probeConfig.retractZ}
                      min={2}
                      max={60}
                      step={1}
                      onChange={(v) => updateProbeConfig({ retractZ: v })}
                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] text-zinc-400 mb-0.5">
                      Side Drop Z
                    </label>
                    <NumericInput
                      value={probeConfig.sideDropZ}
                      min={1}
                      max={40}
                      step={0.5}
                      onChange={(v) => updateProbeConfig({ sideDropZ: v })}
                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-mono text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Generated Probe Macro Preview */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
                <Code2 className="w-3.5 h-3.5 text-sky-400" />
                Live G-Code Macro Preview ({machine.dialect})
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
                <button
                  onClick={() => setMacroTab('xyz')}
                  className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                    macroTab === 'xyz'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  Probe XYZ ({cornerMeta.label})
                </button>
                <button
                  onClick={() => setMacroTab('z')}
                  className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                    macroTab === 'z'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  Probe Z Only
                </button>
              </div>
            </div>
            <pre className="max-h-36 overflow-auto p-3 font-mono text-[10px] leading-relaxed text-emerald-300/90 bg-zinc-950 select-text">
              {previewLines.join('\n')}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/75 px-5 py-3 shrink-0">
          <span className="text-[11px] text-zinc-400">
            Settings save automatically · Attach alligator clip &amp; test probe trigger before running!
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onClose();
                onRunProbeZ();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold text-sky-300 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Run Probe Z
            </button>
            <button
              onClick={() => {
                onClose();
                onRunProbeXYZ();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Run Probe XYZ ({cornerMeta.short})
            </button>
            <button
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-1.5 text-xs font-bold text-zinc-950 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive top-down SVG showing the stock billet, the selected corner's L-shaped XYZ touch plate,
 * probe approach arrows, and clickable corner targets.
 */
function ProbeCornerDiagram({
  corner,
  zThickness,
  xOffset,
  yOffset,
  bitDiameter,
  onSelectCorner,
}: {
  corner: ProbeCorner;
  zThickness: number;
  xOffset: number;
  yOffset: number;
  bitDiameter: number;
  onSelectCorner: (c: ProbeCorner) => void;
}) {
  // Stock rectangle in SVG coordinates (Y increases downward in SVG, so Rear = top, Front = bottom!)
  const sx = 64;
  const sy = 44;
  const sw = 152;
  const sh = 96;

  const isLeft = corner === 'front-left' || corner === 'rear-left';
  const isFront = corner === 'front-left' || corner === 'front-right';

  const cx = isLeft ? sx : sx + sw;
  const cy = isFront ? sy + sh : sy;

  // Probe block overhangs OUTSIDE the stock corner by 16px in X and Y, and extends 28px onto stock
  const lip = 15;
  const pad = 28;
  const bx = isLeft ? cx - lip : cx - pad;
  const by = isFront ? cy - pad : cy - lip;
  const bw = lip + pad;
  const bh = lip + pad;

  // Bit start position (centered on top of probe plate)
  const bitX = bx + bw / 2;
  const bitY = by + bh / 2;

  // Approach arrow start points outside the block lip
  const xArrowFrom = isLeft ? bx - 22 : bx + bw + 22;
  const xArrowTo = isLeft ? bx - 3 : bx + bw + 3;
  const xArrowY = isFront ? cy - 12 : cy + 12;

  const yArrowFrom = isFront ? by + bh + 22 : by - 22;
  const yArrowTo = isFront ? by + bh + 3 : by - 3;
  const yArrowX = isLeft ? cx + 14 : cx - 14;

  const corners: Array<{ id: ProbeCorner; x: number; y: number; label: string }> = [
    { id: 'rear-left', x: sx, y: sy, label: 'RL' },
    { id: 'rear-right', x: sx + sw, y: sy, label: 'RR' },
    { id: 'front-left', x: sx, y: sy + sh, label: 'FL' },
    { id: 'front-right', x: sx + sw, y: sy + sh, label: 'FR' },
  ];

  return (
    <svg
      viewBox="0 0 280 186"
      className="w-full h-44 select-none"
      role="img"
      aria-label="Stock corner probe block diagram"
    >
      <defs>
        <marker
          id="probe-arrow-x"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#f87171" />
        </marker>
        <marker
          id="probe-arrow-y"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
        </marker>
      </defs>

      {/* Rear / Front orientation hints */}
      <text
        x="140"
        y="14"
        textAnchor="middle"
        fill="#64748b"
        fontSize="9"
        fontFamily="monospace"
      >
        REAR (+Y)
      </text>
      <text
        x="140"
        y="179"
        textAnchor="middle"
        fill="#64748b"
        fontSize="9"
        fontFamily="monospace"
      >
        FRONT (OPERATOR SIDE)
      </text>

      {/* Stock Billet */}
      <rect
        x={sx}
        y={sy}
        width={sw}
        height={sh}
        rx="4"
        fill="#1e293b"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <text
        x={sx + sw / 2}
        y={sy + sh / 2 - 4}
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="11"
        fontWeight="600"
      >
        WORKPIECE STOCK
      </text>
      <text
        x={sx + sw / 2}
        y={sy + sh / 2 + 10}
        textAnchor="middle"
        fill="#64748b"
        fontSize="9"
        fontFamily="monospace"
      >
        Z {zThickness}mm · X {xOffset}mm · Y {yOffset}mm
      </text>

      {/* Aluminum XYZ Touch Probe Plate sitting over selected corner */}
      <rect
        x={bx}
        y={by}
        width={bw}
        height={bh}
        rx="3"
        fill="#f59e0b"
        fillOpacity="0.28"
        stroke="#fbbf24"
        strokeWidth="1.8"
      />

      {/* Recessed corner step showing exact stock corner alignment inside probe */}
      <line
        x1={cx}
        y1={by}
        x2={cx}
        y2={by + bh}
        stroke="#fbbf24"
        strokeWidth="1"
        strokeDasharray="2 2"
        opacity="0.7"
      />
      <line
        x1={bx}
        y1={cy}
        x2={bx + bw}
        y2={cy}
        stroke="#fbbf24"
        strokeWidth="1"
        strokeDasharray="2 2"
        opacity="0.7"
      />

      {/* Bit circle over probe plate */}
      <circle
        cx={bitX}
        cy={bitY}
        r="6"
        fill="#38bdf8"
        fillOpacity="0.3"
        stroke="#38bdf8"
        strokeWidth="1.5"
      />
      <circle cx={bitX} cy={bitY} r="1.5" fill="#e0f2fe" />
      <text
        x={bitX}
        y={bitY - 9}
        textAnchor="middle"
        fill="#7dd3fc"
        fontSize="8"
        fontFamily="monospace"
      >
        Ø{bitDiameter}
      </text>

      {/* X Probe Direction Arrow */}
      <line
        x1={xArrowFrom}
        y1={xArrowY}
        x2={xArrowTo}
        y2={xArrowY}
        stroke="#f87171"
        strokeWidth="2"
        markerEnd="url(#probe-arrow-x)"
      />
      <text
        x={isLeft ? xArrowFrom - 3 : xArrowFrom + 3}
        y={xArrowY + 3}
        textAnchor={isLeft ? 'end' : 'start'}
        fill="#f87171"
        fontSize="9"
        fontWeight="700"
        fontFamily="monospace"
      >
        X
      </text>

      {/* Y Probe Direction Arrow */}
      <line
        x1={yArrowX}
        y1={yArrowFrom}
        x2={yArrowX}
        y2={yArrowTo}
        stroke="#34d399"
        strokeWidth="2"
        markerEnd="url(#probe-arrow-y)"
      />
      <text
        x={yArrowX + 8}
        y={isFront ? yArrowFrom + 2 : yArrowFrom + 4}
        fill="#34d399"
        fontSize="9"
        fontWeight="700"
        fontFamily="monospace"
      >
        Y
      </text>

      {/* Clickable Corner Hotspots */}
      {corners.map((c) => {
        const active = c.id === corner;
        return (
          <g
            key={c.id}
            onClick={() => onSelectCorner(c.id)}
            className="cursor-pointer"
          >
            <circle
              cx={c.x}
              cy={c.y}
              r={active ? 7 : 6}
              fill={active ? '#fbbf24' : '#0f172a'}
              stroke={active ? '#ffffff' : '#64748b'}
              strokeWidth={active ? 2 : 1.5}
            />
            <title>Click to probe {PROBE_CORNER_META[c.id].label} corner</title>
          </g>
        );
      })}
    </svg>
  );
}
