import { Cuboid, Palette, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { useCncStore } from '../store/useCncStore';

function formatTime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

const SPEEDS = [1, 5, 15, 40];

export function SimulatorBar() {
  const sliceResult = useCncStore((s) => s.sliceResult);
  const showToolpaths = useCncStore((s) => s.showToolpaths);
  const showStockSim = useCncStore((s) => s.showStockSim);
  const simColorByOp = useCncStore((s) => s.simColorByOp);
  const simHighRes = useCncStore((s) => s.simHighRes);
  const simProgress = useCncStore((s) => s.simProgress);
  const simPlaying = useCncStore((s) => s.simPlaying);
  const simSpeed = useCncStore((s) => s.simSpeed);
  const setSimProgress = useCncStore((s) => s.setSimProgress);
  const setSimPlaying = useCncStore((s) => s.setSimPlaying);
  const setSimSpeed = useCncStore((s) => s.setSimSpeed);
  const toggleDisplay = useCncStore((s) => s.toggleDisplay);

  if (!sliceResult || (!showToolpaths && !showStockSim) || sliceResult.totalMoves === 0) {
    return null;
  }

  const elapsed = Math.round(sliceResult.totalTimeSec * simProgress);

  return (
    <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 w-[min(680px,calc(100%-24px))] rounded-xl border border-zinc-800 bg-zinc-950/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md space-y-2">
      <div className="flex items-center gap-2.5">
        {/* Play / Pause */}
        <button
          onClick={() => {
            if (!simPlaying && simProgress >= 0.999) {
              setSimProgress(0);
            }
            setSimPlaying(!simPlaying);
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 transition-colors cursor-pointer"
          title={simPlaying ? 'Pause simulation' : 'Play simulation'}
        >
          {simPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {/* Reset */}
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

        {/* Scrubber */}
        <div className="flex-1 flex flex-col gap-1">
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={simProgress}
            onChange={(e) => {
              setSimPlaying(false);
              setSimProgress(parseFloat(e.target.value));
            }}
            className="w-full accent-sky-400 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
          />
          <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
            <span>
              {formatTime(elapsed)} / {formatTime(sliceResult.totalTimeSec)}
            </span>
            <div className="hidden sm:flex items-center gap-2.5">
              <LegendDot color="bg-emerald-400" label="Cut" />
              <LegendDot color="bg-orange-500" label="Ramp" />
              <LegendDot color="bg-sky-400" label="Finish" />
              <LegendDot color="bg-amber-400" label="Chamfer" />
              <LegendDot color="bg-fuchsia-400" label="Tab" />
            </div>
          </div>
        </div>

        {/* Speed selector */}
        <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              onClick={() => setSimSpeed(sp)}
              className={`rounded px-1.5 py-1 text-[10px] font-mono font-medium cursor-pointer transition-colors ${
                simSpeed === sp
                  ? 'bg-zinc-800 text-sky-300'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {sp}×
            </button>
          ))}
        </div>
      </div>

      {/* Fusion-style Stock Material Removal Bar */}
      <div className="flex items-center justify-between border-t border-zinc-800/80 pt-1.5 text-[11px]">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => toggleDisplay('showStockSim')}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium cursor-pointer transition-colors ${
              showStockSim
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cuboid className="w-3.5 h-3.5" />
            {showStockSim ? 'Material Removal: ON' : 'Simulate Material Removal'}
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
                title="Color machined surfaces by operation (Fusion style)"
              >
                <Palette className="w-3 h-3" />
                Color by Op
              </button>
              <button
                onClick={() => toggleDisplay('simHighRes')}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer transition-colors ${
                  simHighRes
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
                title="Higher mesh resolution for sharp bevels & small chamfers"
              >
                <Sparkles className="w-3 h-3" />
                {simHighRes ? 'HD Mesh' : 'Std Mesh'}
              </button>
            </>
          )}
        </div>

        <span className="text-[10px] text-zinc-500 hidden sm:inline">
          {showStockSim
            ? 'Showing real cutter-carved stock (bevels, pockets & tabs)'
            : 'Click Simulate Material Removal to preview carved aluminum'}
        </span>
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${color}`} />
      <span>{label}</span>
    </span>
  );
}
