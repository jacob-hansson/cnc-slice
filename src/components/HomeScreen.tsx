import { useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Cpu,
  Eye,
  Layers,
  Radio,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
  Wand2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import { loadCadFile } from '../geometry/loaders';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';

export function HomeScreen() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dropTarget, setDropTarget] = useState<'easy' | 'full'>('easy');

  const theme = useCncStore((s) => s.theme);
  const part = useCncStore((s) => s.part);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);
  const stockMaterialId = useCncStore((s) => s.stock.materialId);
  const piStatus = useCncStore((s) => s.piStatus);
  const loadingMessage = useCncStore((s) => s.loadingMessage);
  const errorMessage = useCncStore((s) => s.errorMessage);

  const enterEasyMode = useCncStore((s) => s.enterEasyMode);
  const enterFullMode = useCncStore((s) => s.enterFullMode);
  const openWatchMachine = useCncStore((s) => s.openWatchMachine);
  const setPart = useCncStore((s) => s.setPart);
  const setLoading = useCncStore((s) => s.setLoading);
  const setError = useCncStore((s) => s.setError);

  const machine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const material =
    materials.find((m) => m.id === stockMaterialId) ?? materials[0];
  const isOnline = piStatus.state === 'online';
  const isLight = theme === 'light';

  const handleCadFile = async (file: File) => {
    try {
      setError(null);
      setLoading(`Importing ${file.name}…`);
      const loaded = await loadCadFile(file);
      setPart(loaded);
      if (dropTarget === 'easy') {
        enterEasyMode();
      } else {
        enterFullMode('import');
      }
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Failed to load CAD file.');
    }
  };

  return (
    <div
      className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center px-4 py-8 sm:px-8"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void handleCadFile(f);
      }}
    >
      {/* Subtle Ambient Flowing Blurred Graphics Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
        style={
          isLight
            ? {
                background:
                  'linear-gradient(135deg, #dbeafe 0%, #e6eef7 38%, #dcfce7 72%, #fef3c7 100%)',
              }
            : undefined
        }
      >
        {/* Flowing Sky / Cyan Ribbon */}
        <div
          className={`cnc-orb-a absolute -top-24 -left-16 h-[520px] w-[560px] rounded-full ${
            isLight ? 'blur-[80px] mix-blend-multiply' : 'blur-[110px]'
          }`}
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(56,189,248,0.52) 0%, rgba(14,165,233,0.22) 55%, transparent 100%)'
              : 'radial-gradient(circle, rgba(14,165,233,0.28) 0%, rgba(56,189,248,0.06) 65%, transparent 100%)',
          }}
        />
        {/* Flowing Emerald / Teal Ribbon */}
        <div
          className={`cnc-orb-b absolute top-1/5 -right-16 h-[560px] w-[580px] rounded-full ${
            isLight ? 'blur-[85px] mix-blend-multiply' : 'blur-[120px]'
          }`}
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(52,211,153,0.48) 0%, rgba(16,185,129,0.20) 55%, transparent 100%)'
              : 'radial-gradient(circle, rgba(16,185,129,0.24) 0%, rgba(16,185,129,0.05) 65%, transparent 100%)',
          }}
        />
        {/* Flowing Warm Amber & Indigo Accent Ribbon */}
        <div
          className={`cnc-orb-c absolute -bottom-28 left-1/4 h-[480px] w-[620px] rounded-full ${
            isLight ? 'blur-[85px] mix-blend-multiply' : 'blur-[115px]'
          }`}
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(251,191,36,0.46) 0%, rgba(167,139,250,0.28) 55%, transparent 100%)'
              : 'radial-gradient(circle, rgba(245,158,11,0.16) 0%, rgba(139,92,246,0.12) 65%, transparent 100%)',
          }}
        />
        {/* Extra Soft Violet / Blue Center Depth Blob in Light Mode */}
        {isLight && (
          <div
            className="cnc-orb-b absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[420px] w-[680px] rounded-full blur-[95px] mix-blend-multiply"
            style={{
              background:
                'radial-gradient(circle, rgba(129,140,248,0.28) 0%, rgba(56,189,248,0.12) 60%, transparent 100%)',
            }}
          />
        )}
        {/* Subtle CAD precision dot texture */}
        <div
          className={`absolute inset-0 ${isLight ? 'opacity-[0.11]' : 'opacity-[0.06]'}`}
          style={{
            backgroundImage: isLight
              ? 'radial-gradient(#334155 1px, transparent 1px)'
              : 'radial-gradient(#e2e8f0 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-5xl space-y-7 my-auto">
        {/* Hero Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800/80 bg-zinc-900/75 backdrop-blur-md px-3.5 py-1.5 text-[11px] text-zinc-300 shadow-sm">
            <span className="flex items-center gap-1.5 font-semibold text-zinc-100">
              <Cpu className="w-3.5 h-3.5 text-sky-400" />
              {machine.name}
            </span>
            <span className="text-zinc-600">·</span>
            {isOnline ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <Wifi className="w-3 h-3" />
                Online ({piStatus.latencyMs ?? 1}ms)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-zinc-400">
                <WifiOff className="w-3 h-3" />
                Offline (Demo Ready)
              </span>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-100">
            Welcome to{' '}
            <span className="bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-300 bg-clip-text text-transparent">
              CNC Slice
            </span>
          </h1>
          <p className="text-sm text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Choose how you want to work today — jump into guided beginner auto-slicing, open the full CAM studio, or simply watch the machine run cleanly.
          </p>
        </div>

        {/* 3 Mode Selection Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Easy Mode (Beginner / Fully Auto-Slice) */}
          <div className="group relative rounded-2xl border border-emerald-500/35 bg-zinc-900/70 backdrop-blur-xl p-5 shadow-xl hover:border-emerald-400/70 hover:-translate-y-0.5 transition-all flex flex-col justify-between">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                  <Sparkles className="w-5 h-5" />
                </div>
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Beginner · Auto-Slice
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-zinc-100">Easy Mode</h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Clean, simplified auto-slicer inspired by Bambu Studio &amp; PrusaSlicer. Load your model, pick material &amp; bit, preview the 3D cut, and export or send to the CNC.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-zinc-300 pt-1">
                <span className="rounded-md border border-zinc-800 bg-zinc-950/70 px-2 py-0.5">
                  1. Drop Model
                </span>
                <span className="text-zinc-600">→</span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950/70 px-2 py-0.5">
                  2. Material &amp; Bit
                </span>
                <span className="text-zinc-600">→</span>
                <span className="rounded-md border border-zinc-800 bg-zinc-950/70 px-2 py-0.5">
                  3. Auto-Slice
                </span>
              </div>
            </div>

            <button
              onClick={enterEasyMode}
              className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs py-2.5 px-4 transition-colors cursor-pointer shadow-md"
            >
              <Wand2 className="w-4 h-4" />
              Start Easy Mode
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Card 2: Full Control Mode (Complete CAM & Machine Studio) */}
          <div className="group relative rounded-2xl border border-sky-500/35 bg-zinc-900/70 backdrop-blur-xl p-5 shadow-xl hover:border-sky-400/70 hover:-translate-y-0.5 transition-all flex flex-col justify-between">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/15 text-sky-400">
                  <Sliders className="w-5 h-5" />
                </div>
                <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Pro · Full Studio
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-zinc-100">
                  Full Control Mode
                </h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Complete 4-stage CAM &amp; machine workstation: Lay Flat orientation, custom Stock Setup, Manual 3D edge picking, Tool &amp; Material libraries, and Touch Probe Control.
                </p>
              </div>

              {/* Quick jump pills for returning operators */}
              <div className="flex flex-wrap items-center gap-1 pt-1">
                {(
                  [
                    ['import', 'Import', Upload],
                    ['stock', 'Stock', Box],
                    ['slicer', 'Slice', Layers],
                    ['control', 'Control', Radio],
                  ] as const
                ).map(([tab, label, Icon]) => (
                  <button
                    key={tab}
                    onClick={() => enterFullMode(tab)}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/75 hover:border-sky-500/50 hover:text-sky-300 px-2 py-1 text-[10px] font-medium text-zinc-300 transition-colors cursor-pointer"
                  >
                    <Icon className="w-2.5 h-2.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => enterFullMode('import')}
              className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold text-xs py-2.5 px-4 transition-colors cursor-pointer shadow-md"
            >
              <Layers className="w-4 h-4" />
              Open Full Studio
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Card 3: Watch Machine (Clean View-Only Showcase) */}
          <div className="group relative rounded-2xl border border-amber-500/35 bg-zinc-900/70 backdrop-blur-xl p-5 shadow-xl hover:border-amber-400/70 hover:-translate-y-0.5 transition-all flex flex-col justify-between">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
                  <Eye className="w-5 h-5" />
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    isOnline
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  {isOnline ? 'Live · View Only' : 'View Only · Safe'}
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-zinc-100">
                  Watch Machine
                </h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Clean, distraction-free gallery screen to watch the CNC cut live on dual cameras with progress &amp; position — zero machine controls so anyone can watch safely.
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-[10px] text-emerald-300/90 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Read-only monitor — impossible to jog or trigger spindle</span>
              </div>
            </div>

            <button
              onClick={openWatchMachine}
              className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-bold text-xs py-2.5 px-4 transition-colors cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              Watch Machine
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bottom Quick Drop Zone + Active Model Status Strip */}
        <div
          className={`rounded-2xl border backdrop-blur-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 transition-all ${
            isDragging
              ? 'border-sky-400 bg-sky-500/15 ring-2 ring-sky-400/30'
              : 'border-zinc-800/90 bg-zinc-900/65'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <MaterialSwatchIcon material={material} size={32} />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100 truncate">
                Loaded Model:{' '}
                <span className="text-sky-300 font-mono">
                  {part?.name ?? 'None'}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400 truncate">
                {part
                  ? `${part.size[0].toFixed(1)} × ${part.size[1].toFixed(1)} × ${part.size[2].toFixed(1)} mm · ${material.name}`
                  : 'Drop a .STEP or .STL file anywhere to get started'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/80 p-0.5 text-[10px]">
              <span className="px-1.5 text-zinc-500">Drop opens:</span>
              <button
                onClick={() => setDropTarget('easy')}
                className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                  dropTarget === 'easy'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                Easy Mode
              </button>
              <button
                onClick={() => setDropTarget('full')}
                className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                  dropTarget === 'full'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                Full Studio
              </button>
            </div>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              Import .STEP / .STL
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".step,.stp,.stl"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleCadFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {(loadingMessage || errorMessage) && (
          <div
            className={`rounded-xl border px-4 py-2 text-xs text-center ${
              errorMessage
                ? 'border-red-500/40 bg-red-950/35 text-red-300'
                : 'border-sky-500/40 bg-sky-950/35 text-sky-300'
            }`}
          >
            {errorMessage ?? loadingMessage}
          </div>
        )}
      </div>
    </div>
  );
}
