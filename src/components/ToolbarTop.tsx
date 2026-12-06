import {
  Activity,
  Box,
  Cpu,
  Cuboid,
  Eye,
  Focus,
  Layers,
  Moon,
  Package,
  Radio,
  Route,
  Sun,
  Wrench,
} from 'lucide-react';
import { useCncStore, type CameraPreset } from '../store/useCncStore';

const CAMERA_BUTTONS: Array<{ preset: CameraPreset; label: string }> = [
  { preset: 'stock', label: 'Focus' },
  { preset: 'iso', label: 'Bed' },
  { preset: 'top', label: 'Top' },
  { preset: 'front', label: 'Front' },
];

export function ToolbarTop() {
  const theme = useCncStore((s) => s.theme);
  const toggleTheme = useCncStore((s) => s.toggleTheme);
  const activeWorkspace = useCncStore((s) => s.activeWorkspace);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const toolsCount = useCncStore((s) => s.tools.length);
  const materialsCount = useCncStore((s) => s.materials.length);

  const showBed = useCncStore((s) => s.showBed);
  const showStock = useCncStore((s) => s.showStock);
  const showPartModel = useCncStore((s) => s.showPartModel);
  const showStockSim = useCncStore((s) => s.showStockSim);
  const showToolpaths = useCncStore((s) => s.showToolpaths);
  const showRapids = useCncStore((s) => s.showRapids);
  const toggleDisplay = useCncStore((s) => s.toggleDisplay);
  const triggerCamera = useCncStore((s) => s.triggerCamera);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);

  const activeMachine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];

  return (
    <header className="h-12 shrink-0 border-b border-zinc-800/90 bg-zinc-950/95 px-3.5 flex items-center justify-between gap-2">
      {/* Brand + Top-level Workspace Tabs */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-400">
            <Cpu className="w-4 h-4" />
          </div>
          <div className="leading-tight hidden 2xl:block">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm tracking-tight text-zinc-100">
                CNC Slice
              </span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                v0.5
              </span>
            </div>
            <p className="text-[10px] text-zinc-500 truncate max-w-[180px]">
              {activeMachine.name}
            </p>
          </div>
        </div>

        {/* Workspace Navigation Bar */}
        <nav className="flex items-center gap-1 rounded-lg bg-zinc-900 border border-zinc-800 p-1">
          <button
            onClick={() => setActiveWorkspace('slicer')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'slicer'
                ? 'bg-sky-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Slice
          </button>
          <button
            onClick={() => setActiveWorkspace('tools')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'tools'
                ? 'bg-sky-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            Tools
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                activeWorkspace === 'tools'
                  ? 'bg-zinc-950/20 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {toolsCount}
            </span>
          </button>
          <button
            onClick={() => setActiveWorkspace('materials')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'materials'
                ? 'bg-amber-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Materials
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                activeWorkspace === 'materials'
                  ? 'bg-zinc-950/20 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {materialsCount}
            </span>
          </button>
          <button
            onClick={() => setActiveWorkspace('control')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'control'
                ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            CNC Control
          </button>
        </nav>
      </div>

      {/* Right Side: Slicer Camera/Viewport Controls + Light/Dark Theme Toggle */}
      <div className="flex items-center gap-2">
        {activeWorkspace === 'slicer' && (
          <>
            <div className="hidden xl:flex items-center gap-0.5 rounded-lg bg-zinc-900 border border-zinc-800 p-0.5">
              <Focus className="w-3.5 h-3.5 text-zinc-500 mx-1" />
              {CAMERA_BUTTONS.map((btn) => (
                <button
                  key={btn.preset}
                  onClick={() => triggerCamera(btn.preset)}
                  className="rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <TogglePill
                active={showStockSim}
                accent="amber"
                onClick={() => toggleDisplay('showStockSim')}
                icon={<Cuboid className="w-3.5 h-3.5" />}
                label="Stock Sim"
              />
              <TogglePill
                active={showPartModel}
                onClick={() => toggleDisplay('showPartModel')}
                icon={<Box className="w-3.5 h-3.5" />}
                label={showStockSim ? 'Ghost' : 'Part'}
              />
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
                active={showStock}
                onClick={() => toggleDisplay('showStock')}
                icon={<Eye className="w-3.5 h-3.5" />}
                label="Box"
              />
              <TogglePill
                active={showBed}
                onClick={() => toggleDisplay('showBed')}
                icon={<Eye className="w-3.5 h-3.5" />}
                label="Bed"
              />
            </div>
          </>
        )}

        {/* Light / Dark Mode Switch */}
        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-sky-400" />
          )}
          <span className="hidden lg:inline">
            {theme === 'dark' ? 'Light' : 'Dark'}
          </span>
        </button>
      </div>
    </header>
  );
}

function TogglePill({
  active,
  accent = 'sky',
  onClick,
  icon,
  label,
}: {
  active: boolean;
  accent?: 'sky' | 'amber';
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  const activeStyle =
    accent === 'amber'
      ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
      : 'border-sky-500/40 bg-sky-500/15 text-sky-300';

  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
        active
          ? activeStyle
          : 'border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-zinc-300'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
