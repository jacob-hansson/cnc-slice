import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Box,
  ChevronDown,
  Cpu,
  Cuboid,
  Eye,
  Focus,
  Layers,
  Moon,
  Move,
  Package,
  Radio,
  Route,
  Settings2,
  Sun,
  Upload,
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
  const [libraryOpen, setLibraryOpen] = useState(false);
  const libMenuRef = useRef<HTMLDivElement | null>(null);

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
  const stockFreeMoveMode = useCncStore((s) => s.stockFreeMoveMode);
  const toggleDisplay = useCncStore((s) => s.toggleDisplay);
  const setStockFreeMoveMode = useCncStore((s) => s.setStockFreeMoveMode);
  const triggerCamera = useCncStore((s) => s.triggerCamera);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const piOnline = useCncStore((s) => s.piStatus.state === 'online');

  const activeMachine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (libMenuRef.current && !libMenuRef.current.contains(e.target as Node)) {
        setLibraryOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const isLibraryTab =
    activeWorkspace === 'tools' ||
    activeWorkspace === 'materials' ||
    activeWorkspace === 'machine';

  const libraryLabel =
    activeWorkspace === 'tools'
      ? 'Tools'
      : activeWorkspace === 'materials'
      ? 'Materials'
      : activeWorkspace === 'machine'
      ? 'Machine'
      : 'Setup & Library';

  return (
    <header className="h-12 shrink-0 border-b border-zinc-800/90 bg-zinc-950/95 px-3.5 flex items-center justify-between gap-2">
      {/* Left: Brand + TWO Distinct Menus (Environments + Setup/Library hidden in Control!) */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setActiveWorkspace('import')}
          className="flex items-center gap-2 cursor-pointer"
          title="CNC Slice — Import & Welcome"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-400">
            <Cpu className="w-4 h-4" />
          </div>
          <div className="leading-tight hidden 2xl:block text-left">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm tracking-tight text-zinc-100">
                CNC Slice
              </span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                v0.7
              </span>
            </div>
            <p className="text-[10px] text-zinc-500 truncate max-w-[170px]">
              {activeMachine.name}
            </p>
          </div>
        </button>

        {/* Menu 1: Environments (1. Import -> 2. Stock -> 3. Slice -> 4. Control) */}
        <nav
          aria-label="Environments"
          className="flex items-center gap-1 rounded-lg bg-zinc-900 border border-zinc-800 p-1"
        >
          <button
            onClick={() => setActiveWorkspace('import')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'import'
                ? 'bg-sky-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            onClick={() => setActiveWorkspace('stock')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'stock'
                ? 'bg-amber-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            Stock
          </button>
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
            onClick={() => setActiveWorkspace('control')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeWorkspace === 'control'
                ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
            title={
              piOnline
                ? 'CNC Control & Live Cameras (Machine Online)'
                : 'CNC Control & Live Cameras (Offline / Virtual Demo)'
            }
          >
            <Radio className="w-3.5 h-3.5" />
            Control
            {piOnline && (
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  activeWorkspace === 'control'
                    ? 'bg-zinc-950'
                    : 'bg-emerald-400 animate-pulse'
                }`}
              />
            )}
          </button>
        </nav>

        {/* Menu 2: Tools, Materials & Machine (HIDDEN in Control environment!) */}
        {activeWorkspace !== 'control' && (
          <div ref={libMenuRef} className="relative">
            <button
              onClick={() => setLibraryOpen((o) => !o)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isLibraryTab
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{libraryLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>

            {libraryOpen && (
              <div className="absolute left-0 top-10 z-50 w-56 rounded-xl border border-zinc-700 bg-zinc-900 p-1.5 shadow-2xl space-y-0.5">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  CAM Setup & Libraries
                </div>
                <button
                  onClick={() => {
                    setActiveWorkspace('tools');
                    setLibraryOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                    activeWorkspace === 'tools'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Wrench className="w-3.5 h-3.5 text-sky-400" />
                    Tools & Endmills
                  </span>
                  <span className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                    {toolsCount}
                  </span>
                </button>
                <button
                  onClick={() => {
                    setActiveWorkspace('materials');
                    setLibraryOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                    activeWorkspace === 'materials'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-amber-400" />
                    Materials Library
                  </span>
                  <span className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                    {materialsCount}
                  </span>
                </button>
                <button
                  onClick={() => {
                    setActiveWorkspace('machine');
                    setLibraryOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                    activeWorkspace === 'machine'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                    Machine Profile
                  </span>
                  <span className="text-[10px] text-zinc-500">WorkBee</span>
                </button>
              </div>
            )}
          </div>
        )}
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
                active={stockFreeMoveMode}
                accent="amber"
                onClick={() => setStockFreeMoveMode(!stockFreeMoveMode)}
                icon={<Move className="w-3.5 h-3.5" />}
                label="Move Stock"
              />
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
