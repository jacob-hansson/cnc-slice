import { Pause, Play, RotateCcw } from 'lucide-react';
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
  const simProgress = useCncStore((s) => s.simProgress);
  const simPlaying = useCncStore((s) => s.simPlaying);
  const simSpeed = useCncStore((s) => s.simSpeed);
  const setSimProgress = useCncStore((s) => s.setSimProgress);
  const setSimPlaying = useCncStore((s) => s.setSimPlaying);
  const setSimSpeed = useCncStore((s) => s.setSimSpeed);

  if (!sliceResult || !showToolpaths || sliceResult.totalMoves === 0) return null;

  const elapsed = Math.round(sliceResult.totalTimeSec * simProgress);

  return (
    <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 w-[min(640px,calc(100%-32px))] rounded-xl border border-zinc-800 bg-zinc-950/90 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-3">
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
          title="Restart simulation"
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
            <div className="flex items-center gap-2.5">
              <LegendDot color="bg-emerald-400" label="Cut" />
              <LegendDot color="bg-orange-500" label="Ramp" />
              <LegendDot color="bg-sky-400" label="Finish" />
              <LegendDot color="bg-fuchsia-400" label="Tab" />
              <LegendDot color="bg-yellow-400/70" label="Rapid" />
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
