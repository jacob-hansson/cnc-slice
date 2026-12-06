import { useMemo, useState } from 'react';
import {
  Crosshair,
  Cuboid,
  Eye,
  EyeOff,
  Gauge,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import {
  buildSimTimeline,
  findActiveAtProgress,
  OP_VISUAL_STYLE,
} from '../cam/simTimeline';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem.toString().padStart(2, '0')}s`;
}

function formatSpeed(sp: number): string {
  if (sp < 1) return `${sp.toFixed(2).replace(/0$/, '')}×`;
  if (sp < 10) return `${Math.round(sp * 10) / 10}×`;
  return `${Math.round(sp)}×`;
}

const SPEED_PRESETS = [0.25, 0.5, 1, 5, 15, 40];
const MIN_LOG = Math.log10(0.1); // 0.1×
const MAX_LOG = Math.log10(50); // 50×

function speedToSlider(speed: number): number {
  const clamped = Math.max(0.1, Math.min(50, speed));
  return (Math.log10(clamped) - MIN_LOG) / (MAX_LOG - MIN_LOG);
}

function sliderToSpeed(val: number): number {
  const raw = Math.pow(10, MIN_LOG + val * (MAX_LOG - MIN_LOG));
  if (raw < 1) return Math.round(raw * 20) / 20; // 0.05 steps below 1×
  if (raw < 5) return Math.round(raw * 4) / 4; // 0.25 steps 1×..5×
  return Math.round(raw);
}

export function SimulatorBar() {
  const [hoverFrac, setHoverFrac] = useState<number | null>(null);

  const sliceResult = useCncStore((s) => s.sliceResult);
  const tools = useCncStore((s) => s.tools);
  const showToolpaths = useCncStore((s) => s.showToolpaths);
  const showStockSim = useCncStore((s) => s.showStockSim);
  const simColorByOp = useCncStore((s) => s.simColorByOp);
  const simHighRes = useCncStore((s) => s.simHighRes);
  const simProgress = useCncStore((s) => s.simProgress);
  const simPlaying = useCncStore((s) => s.simPlaying);
  const simSpeed = useCncStore((s) => s.simSpeed);
  const hiddenOpIds = useCncStore((s) => s.hiddenOpIds);

  const setSimProgress = useCncStore((s) => s.setSimProgress);
  const setSimPlaying = useCncStore((s) => s.setSimPlaying);
  const setSimSpeed = useCncStore((s) => s.setSimSpeed);
  const toggleDisplay = useCncStore((s) => s.toggleDisplay);
  const toggleOpVisibility = useCncStore((s) => s.toggleOpVisibility);
  const soloOpVisibility = useCncStore((s) => s.soloOpVisibility);
  const showAllOps = useCncStore((s) => s.showAllOps);

  const timeline = useMemo(
    () => buildSimTimeline(sliceResult, tools, hiddenOpIds),
    [sliceResult, tools, hiddenOpIds]
  );

  const activeHit = useMemo(
    () => findActiveAtProgress(timeline, simProgress),
    [timeline, simProgress]
  );

  const hoveredSegment = useMemo(() => {
    if (hoverFrac === null || timeline.segments.length === 0) return null;
    return (
      timeline.segments.find(
        (seg) => hoverFrac >= seg.startFrac && hoverFrac <= seg.endFrac + 1e-6
      ) ?? timeline.segments[timeline.segments.length - 1]
    );
  }, [hoverFrac, timeline.segments]);

  if (!sliceResult || (!showToolpaths && !showStockSim) || sliceResult.totalMoves === 0) {
    return null;
  }

  const allOps = sliceResult.toolpaths.filter((tp) => tp.moves.length > 0);
  const hiddenCount = allOps.filter((tp) => Boolean(hiddenOpIds[tp.operationId])).length;
  const visibleTotalSec = timeline.items.length > 0 ? timeline.totalDuration : 0;
  const elapsed = visibleTotalSec * simProgress;
  const activeSeg = activeHit.segment;
  const activeStyle = activeSeg ? OP_VISUAL_STYLE[activeSeg.opType] : null;

  const jumpToOp = (opId: string) => {
    setSimPlaying(false);
    if (hiddenOpIds[opId]) {
      toggleOpVisibility(opId);
      const nextHidden = { ...hiddenOpIds };
      delete nextHidden[opId];
      const nextTl = buildSimTimeline(sliceResult, tools, nextHidden);
      const nextSeg = nextTl.segments.find((s) => s.opId === opId);
      if (nextSeg) {
        setSimProgress(Math.min(1, nextSeg.startFrac + 0.0005));
      }
      return;
    }
    const seg = timeline.segments.find((s) => s.opId === opId);
    if (!seg) return;
    setSimProgress(Math.min(1, seg.startFrac + 0.0005));
  };

  return (
    <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 w-[min(820px,calc(100%-24px))] rounded-xl border border-zinc-800 bg-zinc-950/94 px-3.5 py-2.5 shadow-2xl backdrop-blur-md space-y-2">
      {/* Row 0: Active Operation Status + Per-Op Visibility Toggle Chips */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-zinc-800/80 pb-2">
        {/* Current Active Op Indicator */}
        <div className="flex items-center gap-2 min-w-0 text-[11px]">
          {activeSeg && activeStyle ? (
            <>
              <span
                className="inline-block h-2.5 w-2.5 rounded-full shrink-0 ring-2 ring-white/20"
                style={{ backgroundColor: activeStyle.hex }}
              />
              <span className="font-semibold text-zinc-100 truncate max-w-[200px]">
                {activeSeg.opOrderIndex}. {activeSeg.opName}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 shrink-0">
                Ø{activeSeg.toolDiameter}mm · {activeSeg.toolName}
              </span>
            </>
          ) : (
            <span className="text-amber-300 text-[11px] font-medium">
              All operations hidden in sim
            </span>
          )}
        </div>

        {/* Quick Visibility Chips for Every Operation (hide surface/facing to study pockets!) */}
        <div className="flex flex-wrap items-center gap-1">
          {allOps.map((tp, idx) => {
            const isHidden = Boolean(hiddenOpIds[tp.operationId]);
            const isCurrent = !isHidden && activeSeg?.opId === tp.operationId;
            const style = OP_VISUAL_STYLE[tp.operationType];
            const isSolo =
              !isHidden && allOps.length > 1 && hiddenCount === allOps.length - 1;

            return (
              <div
                key={tp.operationId}
                className={`inline-flex items-center rounded-md border text-[10px] transition-all ${
                  isHidden
                    ? 'border-zinc-800/80 bg-zinc-900/40 text-zinc-500 opacity-60'
                    : isCurrent
                    ? `${style.chipActive} ring-1 ring-white/30 shadow-xs`
                    : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <button
                  onClick={() => toggleOpVisibility(tp.operationId)}
                  className="px-1.5 py-0.5 hover:text-zinc-100 cursor-pointer"
                  title={
                    isHidden
                      ? `Show "${tp.operationName}" in Stock Sim & Toolpaths`
                      : `Hide "${tp.operationName}" in Stock Sim & Toolpaths (still exported)`
                  }
                >
                  {isHidden ? (
                    <EyeOff className="w-3 h-3 text-zinc-500" />
                  ) : (
                    <Eye
                      className="w-3 h-3"
                      style={{ color: style.hex }}
                    />
                  )}
                </button>
                <button
                  onClick={() => jumpToOp(tp.operationId)}
                  className={`pr-1.5 py-0.5 font-medium truncate max-w-[105px] cursor-pointer ${
                    isHidden ? 'line-through' : ''
                  }`}
                  title={`Jump timeline to ${idx + 1}. ${tp.operationName} (${tp.toolName})`}
                >
                  {idx + 1}. {tp.operationName}
                </button>
                {allOps.length > 1 && (
                  <button
                    onClick={() => soloOpVisibility(tp.operationId)}
                    className={`pr-1.5 pl-0.5 py-0.5 border-l border-zinc-800/80 cursor-pointer transition-colors ${
                      isSolo
                        ? 'text-sky-300'
                        : 'text-zinc-500 hover:text-sky-300'
                    }`}
                    title={
                      isSolo
                        ? 'Restore all operations'
                        : `Isolate ONLY "${tp.operationName}" to inspect it`
                    }
                  >
                    <Crosshair className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          {hiddenCount > 0 && (
            <button
              onClick={showAllOps}
              className="rounded-md border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-2 py-0.5 text-[10px] font-semibold text-sky-300 cursor-pointer"
            >
              Show All ({allOps.length})
            </button>
          )}
        </div>
      </div>

      {/* Row 1: Play / Reset / Color-Coded Operation Timeline Scrubber */}
      <div className="flex items-center gap-2.5">
        <button
          onClick={() => {
            if (timeline.items.length === 0) return;
            if (!simPlaying && simProgress >= 0.999) {
              setSimProgress(0);
            }
            setSimPlaying(!simPlaying);
          }}
          disabled={timeline.items.length === 0}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-zinc-950 transition-colors cursor-pointer"
          title={simPlaying ? 'Pause simulation' : 'Play simulation'}
        >
          {simPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <button
          onClick={() => {
            setSimPlaying(false);
            setSimProgress(0);
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 transition-colors cursor-pointer"
          title="Restart from raw uncut stock"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 flex flex-col gap-1">
          {/* Segmented Operation Timeline Track + Range Scrubber */}
          <div
            className="relative h-5 flex items-center select-none"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const f = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverFrac(f);
            }}
            onMouseLeave={() => setHoverFrac(null)}
          >
            {/* Hover tooltip pill above the track */}
            {hoveredSegment && hoverFrac !== null && (
              <div
                className="pointer-events-none absolute -top-7 -translate-x-1/2 z-30 whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-900/95 px-2 py-0.5 text-[10px] font-medium text-zinc-100 shadow-lg flex items-center gap-1.5"
                style={{
                  left: `${Math.max(10, Math.min(90, hoverFrac * 100))}%`,
                }}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: OP_VISUAL_STYLE[hoveredSegment.opType].hex,
                  }}
                />
                <span>
                  {hoveredSegment.opOrderIndex}. {hoveredSegment.opName}
                </span>
                <span className="text-zinc-400 font-mono">
                  ({formatTime(hoverFrac * visibleTotalSec)})
                </span>
              </div>
            )}

            {/* Colored Operation Segment Track */}
            <div className="relative w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden">
              {timeline.segments.map((seg) => {
                const style = OP_VISUAL_STYLE[seg.opType];
                const leftPct = seg.startFrac * 100;
                const widthPct = Math.max(0.4, (seg.endFrac - seg.startFrac) * 100);
                // Fraction of THIS segment already completed by playhead
                const completedInSeg =
                  simProgress <= seg.startFrac
                    ? 0
                    : simProgress >= seg.endFrac
                    ? 1
                    : (simProgress - seg.startFrac) /
                      Math.max(1e-6, seg.endFrac - seg.startFrac);

                return (
                  <div
                    key={seg.opId}
                    className="absolute top-0 bottom-0"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                    }}
                  >
                    {/* Unplayed track tint in op color */}
                    <div
                      className="absolute inset-0"
                      style={{ backgroundColor: style.hex, opacity: 0.25 }}
                    />
                    {/* Played fill in vivid op color */}
                    <div
                      className="absolute top-0 bottom-0 left-0"
                      style={{
                        width: `${completedInSeg * 100}%`,
                        backgroundColor: style.hex,
                        opacity: 0.95,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* Vertical Divider Lines & Tool-Change Markers between operations */}
            {timeline.segments.map((seg, idx) => {
              if (idx === 0) return null;
              return (
                <div
                  key={`div-${seg.opId}`}
                  className="pointer-events-none absolute top-0.5 bottom-0.5 flex flex-col items-center -translate-x-1/2"
                  style={{ left: `${seg.startFrac * 100}%` }}
                >
                  <div
                    className={`w-[2px] h-full rounded-full ${
                      seg.isToolChangeBefore
                        ? 'bg-amber-300 shadow-[0_0_6px_rgba(251,191,36,0.9)]'
                        : 'bg-zinc-950/95 ring-1 ring-white/40'
                    }`}
                  />
                  {seg.isToolChangeBefore && (
                    <Wrench className="w-2.5 h-2.5 text-amber-300 -mt-0.5 drop-shadow" />
                  )}
                </div>
              );
            })}

            {/* Playhead Thumb */}
            <div
              className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-2 rounded-sm bg-white border border-zinc-950 shadow-md"
              style={{ left: `${simProgress * 100}%` }}
            />

            {/* Transparent native range overlay for smooth dragging & keyboard scrubbing */}
            <input
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={simProgress}
              disabled={timeline.items.length === 0}
              onChange={(e) => {
                setSimPlaying(false);
                setSimProgress(parseFloat(e.target.value));
              }}
              aria-label="Simulation timeline scrubber"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
            <div className="flex items-center gap-2">
              <span>
                {formatTime(elapsed)} / {formatTime(visibleTotalSec)}
              </span>
              {hiddenCount > 0 && (
                <span className="text-amber-300/90 font-sans">
                  ({allOps.length - hiddenCount}/{allOps.length} ops shown)
                </span>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-2.5 font-sans">
              <LegendDot hex="#34d399" label="Facing" />
              <LegendDot hex="#22d3ee" label="Pocket" />
              <LegendDot hex="#38bdf8" label="Bore" />
              <LegendDot hex="#c084fc" label="Contour" />
              <LegendDot hex="#fbbf24" label="Chamfer" />
              {timeline.segments.some((s) => s.isToolChangeBefore) && (
                <span className="flex items-center gap-1 text-amber-300">
                  <Wrench className="w-2.5 h-2.5" />
                  Tool Swap
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Speed Slider (0.1x -> 50x) + Sub-1x & Fast Preset Buttons + Stock Sim Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-1.5 text-[11px]">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <span className="flex items-center gap-1 text-[10px] font-medium text-zinc-400 shrink-0">
            <Gauge className="w-3 h-3 text-sky-400" />
            Speed
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.005}
            value={speedToSlider(simSpeed)}
            onChange={(e) => setSimSpeed(sliderToSpeed(parseFloat(e.target.value)))}
            className="flex-1 max-w-[140px] accent-sky-400 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
            title="Playback speed (0.1× slow-motion up to 50×)"
          />
          <span className="font-mono text-[11px] font-semibold text-sky-300 w-10">
            {formatSpeed(simSpeed)}
          </span>

          <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
            {SPEED_PRESETS.map((sp) => (
              <button
                key={sp}
                onClick={() => setSimSpeed(sp)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-medium cursor-pointer transition-colors ${
                  Math.abs(simSpeed - sp) < 0.01
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>

        {/* Material Removal Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => toggleDisplay('showStockSim')}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer transition-colors ${
              showStockSim
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cuboid className="w-3 h-3" />
            {showStockSim ? 'Stock Sim: ON' : 'Stock Sim'}
          </button>

          {showStockSim && (
            <>
              <button
                onClick={() => toggleDisplay('simColorByOp')}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
                  simColorByOp
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
                title="Color machined surfaces by operation"
              >
                <Palette className="w-3 h-3" />
                Op Colors
              </button>
              <button
                onClick={() => toggleDisplay('simHighRes')}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
                  simHighRes
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
                title="Toggle 0.39mm HD capsule mesh"
              >
                <Sparkles className="w-3 h-3" />
                {simHighRes ? 'HD' : 'Std'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function LegendDot({ hex, label }: { hex: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: hex }}
      />
      <span>{label}</span>
    </span>
  );
}
