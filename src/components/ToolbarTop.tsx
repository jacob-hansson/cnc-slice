import {
  Activity,
  Box,
  Cpu,
  Eye,
  Focus,
  Grid3x3,
  Layers,
  Route,
} from 'lucide-react';
import { useCncStore, type CameraPreset } from '../store/useCncStore';

function WireIcon() {
  return <Grid3x3 className="w-3.5 h-3.5" />;
}

const CAMERA_BUTTONS: Array<{ preset: CameraPreset; label: string }> = [
  { preset: 'stock', label: 'Focus Part' },
  { preset: 'iso', label: 'Full Bed' },
  { preset: 'top', label: 'Top' },
  { preset: 'front', label: 'Front' },
  { preset: 'right', label: 'Right' },
];

export function ToolbarTop() {
  const showBed = useCncStore((s) => s.showBed);
  const showStock = useCncStore((s) => s.showStock);
  const showWireframe = useCncStore((s) => s.showWireframe);
  const showZLevels = useCncStore((s) => s.showZLevels);
  const showToolpaths = useCncStore((s) => s.showToolpaths);
  const showRapids = useCncStore((s) => s.showRapids);
  const toggleDisplay = useCncStore((s) => s.toggleDisplay);
  const triggerCamera = useCncStore((s) => s.triggerCamera);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);

  const activeMachine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];

  return (
    <header className="h-12 shrink-0 border-b border-zinc-800/90 bg-zinc-950/95 px-4 flex items-center justify-between gap-4">
      {/* Brand */}
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-400">
          <Cpu className="w-4 h-4" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm tracking-tight text-zinc-100">
              CNC Slice
            </span>
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
              v0.2 Auto-Slicer
            </span>
          </div>
          <p className="text-[11px] text-zinc-500">
            {activeMachine.name} ·{' '}
            {activeMachine.spindleMode === 'vfd-pwm'
              ? 'VFD PWM (M3/M5)'
              : 'Manual Router'}
          </p>
        </div>
      </div>

      {/* Camera Views */}
      <div className="flex items-center gap-1 rounded-lg bg-zinc-900 border border-zinc-800 p-1">
        <Focus className="w-3.5 h-3.5 text-zinc-500 mx-1.5" />
        {CAMERA_BUTTONS.map((btn) => (
          <button
            key={btn.preset}
            onClick={() => triggerCamera(btn.preset)}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
          >
            {btn.label}
          </button>
        ))}
      </div>

      {/* Viewport Display Toggles */}
      <div className="flex items-center gap-1.5">
        <TogglePill
          active={showToolpaths}
          onClick={() => toggleDisplay('showToolpaths')}
          icon={<Route className="w-3.5 h-3.5" />}
          label="Paths"
        />
        <TogglePill
          active={showRapids}
          onClick={() => toggleDisplay('showRapids')}
          icon={<Activity className="w-3.5 h-3.5" />}
          label="Rapids"
        />
        <TogglePill
          active={showBed}
          onClick={() => toggleDisplay('showBed')}
          icon={<Eye className="w-3.5 h-3.5" />}
          label="Bed"
        />
        <TogglePill
          active={showStock}
          onClick={() => toggleDisplay('showStock')}
          icon={<Box className="w-3.5 h-3.5" />}
          label="Stock"
        />
        <TogglePill
          active={showZLevels}
          onClick={() => toggleDisplay('showZLevels')}
          icon={<Layers className="w-3.5 h-3.5" />}
          label="Z-Levels"
        />
        <TogglePill
          active={showWireframe}
          onClick={() => toggleDisplay('showWireframe')}
          icon={<WireIcon />}
          label="Wire"
        />
      </div>
    </header>
  );
}

function TogglePill({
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
      className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
        active
          ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
          : 'border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-zinc-300'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
