import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Clock,
  Cpu,
  Eye,
  Lock,
  Radio,
  Wifi,
} from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { computeWcsTransform } from '../cam/toolpathEngine';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';

type ViewerCameraLayout = 'dual' | 'overview' | 'toolhead';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem.toString().padStart(2, '0')}s`;
}

/**
 * Clean, pretty, strictly READ-ONLY machine viewing screen.
 * Designed for anyone (visitors, friends, shop display) to watch the CNC work
 * on dual cameras with live job progress & position — zero control buttons!
 */
export function MachineViewerView() {
  const [layout, setLayout] = useState<ViewerCameraLayout>('dual');
  const [demoPhase, setDemoPhase] = useState(0);
  const [livePos, setLivePos] = useState<[number, number, number] | null>(null);
  const [liveStateText, setLiveStateText] = useState<string | null>(null);

  const theme = useCncStore((s) => s.theme);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const piConfig = useCncStore((s) => s.piConfig);
  const piStatus = useCncStore((s) => s.piStatus);
  const sentMachineQueue = useCncStore((s) => s.sentMachineQueue);

  const machine =
    machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const material =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : [0, 0, 0];
  const isOnline = piStatus.state === 'online';
  const isLight = theme === 'light';

  const wcs = useMemo(
    () => computeWcsTransform(machine, stock, dims, partSize[2], placement),
    [machine, stock, dims, partSize, placement]
  );

  // Sample real toolpath points from sliceResult so the Demo showcase gently traces the actual part!
  const samplePoints = useMemo(() => {
    if (!sliceResult) return [] as Array<[number, number, number, string, number]>;
    const pts: Array<[number, number, number, string, number]> = [];
    for (const tp of sliceResult.toolpaths) {
      const step = Math.max(1, Math.floor(tp.moves.length / 80));
      for (let i = 0; i < tp.moves.length; i += step) {
        const m = tp.moves[i];
        pts.push([
          m.to[0] + wcs.wcsOriginBedX,
          m.to[1] + wcs.wcsOriginBedY,
          m.to[2],
          tp.operationName,
          tp.rpm,
        ]);
      }
    }
    return pts;
  }, [sliceResult, wcs]);

  // Smooth gentle animation for demo preview mode when Pi is offline
  useEffect(() => {
    if (isOnline) return;
    const id = window.setInterval(() => {
      setDemoPhase((p) => (p + 1) % Math.max(1, samplePoints.length));
    }, 90);
    return () => window.clearInterval(id);
  }, [isOnline, samplePoints.length]);

  // Light read-only telemetry polling when Pi is online
  useEffect(() => {
    if (!isOnline) {
      setLivePos(null);
      setLiveStateText(null);
      return;
    }
    let cancelled = false;
    const base = piConfig.controllerUrl.trim().replace(/\/+$/, '');
    const poll = async () => {
      try {
        const url =
          piStatus.protocol === 'duet-rrf'
            ? `${base}/rr_status?type=2`
            : `${base}/api/status`;
        const res = await fetch(url, { signal: AbortSignal.timeout(1800) });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as Record<string, unknown>;
        if (Array.isArray(data.mcs) && data.mcs.length >= 3) {
          setLivePos([
            Number(data.mcs[0]) || 0,
            Number(data.mcs[1]) || 0,
            Number(data.mcs[2]) || 0,
          ]);
        } else if (
          data.coords &&
          typeof data.coords === 'object' &&
          Array.isArray((data.coords as Record<string, unknown>).xyz)
        ) {
          const xyz = (data.coords as { xyz: number[] }).xyz;
          setLivePos([xyz[0] ?? 0, xyz[1] ?? 0, xyz[2] ?? 0]);
        }
        if (typeof data.state === 'string') {
          setLiveStateText(data.state.toUpperCase());
        }
      } catch {
        // Ignore transient poll errors in view-only mode
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 1200);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isOnline, piConfig.controllerUrl, piStatus.protocol]);

  const activeSample = samplePoints[demoPhase];
  const headX = livePos
    ? livePos[0]
    : activeSample
    ? activeSample[0]
    : stock.bedPositionX + dims.width / 2;
  const headY = livePos
    ? livePos[1]
    : activeSample
    ? activeSample[1]
    : stock.bedPositionY + dims.depth / 2;
  const headZ = livePos ? livePos[2] : activeSample ? activeSample[2] : 10;

  const progressPct = isOnline
    ? liveStateText === 'RUNNING'
      ? 50
      : 0
    : samplePoints.length > 0
    ? Math.round((demoPhase / samplePoints.length) * 100)
    : 0;

  const currentJobTitle =
    sentMachineQueue[0]?.filename ?? part?.name ?? 'WorkBee CNC';
  const currentOpLabel = activeSample ? activeSample[3] : 'Standby';
  const currentRpm = activeSample ? activeSample[4] : 18000;
  const totalSec = sliceResult?.totalTimeSec ?? 0;
  const remainingSec = Math.round(totalSec * (1 - progressPct / 100));

  const statusLabel = isOnline
    ? liveStateText ?? piStatus.machineState ?? 'ONLINE'
    : 'PREVIEW SHOWCASE';

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden p-4 sm:p-5 gap-4">
      {/* Subtle Flowing Blurred Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
        style={
          isLight
            ? {
                background:
                  'linear-gradient(135deg, #dbeafe 0%, #e7eff8 45%, #dcfce7 100%)',
              }
            : undefined
        }
      >
        <div
          className={`cnc-orb-a absolute -top-24 -left-16 h-[480px] w-[500px] rounded-full ${
            isLight ? 'blur-[85px] mix-blend-multiply' : 'blur-[120px]'
          }`}
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(52,211,153,0.45) 0%, rgba(16,185,129,0.16) 60%, transparent 100%)'
              : 'radial-gradient(circle, rgba(16,185,129,0.2) 0%, transparent 70%)',
          }}
        />
        <div
          className={`cnc-orb-b absolute -bottom-24 right-0 h-[500px] w-[540px] rounded-full ${
            isLight ? 'blur-[85px] mix-blend-multiply' : 'blur-[120px]'
          }`}
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(56,189,248,0.48) 0%, rgba(129,140,248,0.20) 60%, transparent 100%)'
              : 'radial-gradient(circle, rgba(14,165,233,0.22) 0%, transparent 70%)',
          }}
        />
        {isLight && (
          <div
            className="cnc-orb-c absolute top-1/3 left-1/3 h-[380px] w-[460px] rounded-full blur-[90px] mix-blend-multiply"
            style={{
              background:
                'radial-gradient(circle, rgba(251,191,36,0.34) 0%, transparent 70%)',
            }}
          />
        )}
      </div>

      {/* Top Clean Viewer Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/70 backdrop-blur-xl px-4 py-3 shadow-lg shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
            <Eye className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm font-bold text-zinc-100 truncate">
                {machine.name}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
                  isOnline
                    ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                    : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-sky-400 animate-pulse'
                  }`}
                />
                {statusLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5 truncate">
              <MaterialSwatchIcon material={material} size={16} />
              <span className="truncate">{currentJobTitle}</span>
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-300 truncate">{material.name}</span>
            </div>
          </div>
        </div>

        {/* Visual-Only Camera Layout Selector */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/80 p-1 text-xs">
            {(
              [
                ['dual', 'Dual Cameras'],
                ['overview', 'Bed View'],
                ['toolhead', 'Spindle Close-Up'],
              ] as Array<[ViewerCameraLayout, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setLayout(id)}
                className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  layout === id
                    ? 'bg-sky-500 text-zinc-950 shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Hero Dual-Camera Gallery Stage */}
      <div
        className={`relative z-10 flex-1 min-h-0 grid gap-4 ${
          layout === 'dual' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(layout === 'dual' || layout === 'overview') && (
          <ViewerCameraFrame
            title="Machine Bed Overview"
            subtitle={`${machine.workAreaX} × ${machine.workAreaY} mm Work Area`}
            streamUrl={piConfig.overviewCamUrl}
            liveBadge={piConfig.overviewCamUrl ? 'LIVE' : 'DEMO'}
          >
            <PrettyBedShowcaseSvg
              workX={machine.workAreaX}
              workY={machine.workAreaY}
              headX={headX}
              headY={headY}
              stockX={stock.bedPositionX}
              stockY={stock.bedPositionY}
              stockW={dims.width}
              stockD={dims.depth}
              trail={samplePoints.slice(0, demoPhase + 1)}
            />
          </ViewerCameraFrame>
        )}

        {(layout === 'dual' || layout === 'toolhead') && (
          <ViewerCameraFrame
            title="Spindle & Cut Close-Up"
            subtitle={currentOpLabel}
            streamUrl={piConfig.toolheadCamUrl}
            flip180={piConfig.flipToolheadCam}
            liveBadge={piConfig.toolheadCamUrl ? 'LIVE' : 'DEMO'}
          >
            <PrettySpindleShowcase
              x={headX}
              y={headY}
              z={headZ}
              rpm={currentRpm}
              opLabel={currentOpLabel}
              active={!isOnline || liveStateText === 'RUNNING'}
            />
          </ViewerCameraFrame>
        )}
      </div>

      {/* Minimal, Calm Read-Only Telemetry Bar */}
      <div className="relative z-10 rounded-2xl border border-zinc-800/80 bg-zinc-900/70 backdrop-blur-xl px-5 py-3 shadow-lg shrink-0 flex flex-wrap items-center justify-between gap-4">
        {/* Progress & Time */}
        <div className="flex-1 min-w-[240px] space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-semibold text-zinc-100 truncate">
              <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{currentOpLabel}</span>
            </span>
            <span className="flex items-center gap-2 font-mono text-[11px] text-zinc-300 shrink-0">
              <span className="text-emerald-400 font-bold">{progressPct}%</span>
              {totalSec > 0 && (
                <span className="inline-flex items-center gap-1 text-zinc-400">
                  <Clock className="w-3 h-3" />~{formatTime(remainingSec)} left
                </span>
              )}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-300 transition-all duration-300"
              style={{ width: `${Math.max(2, progressPct)}%` }}
            />
          </div>
        </div>

        {/* Read-Only Coordinates + Spindle Pill */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-1.5">
            <span>
              <span className="text-red-400 font-bold">X</span>{' '}
              <span className="text-zinc-100">{headX.toFixed(1)}</span>
            </span>
            <span>
              <span className="text-emerald-400 font-bold">Y</span>{' '}
              <span className="text-zinc-100">{headY.toFixed(1)}</span>
            </span>
            <span>
              <span className="text-sky-400 font-bold">Z</span>{' '}
              <span className="text-zinc-100">{headZ.toFixed(1)}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-1.5 text-zinc-200">
            <Cpu className="w-3.5 h-3.5 text-amber-400" />
            <span>{currentRpm.toLocaleString()} RPM</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-300 font-sans font-semibold">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>View Only</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ViewerCameraFrame({
  title,
  subtitle,
  streamUrl,
  flip180 = false,
  liveBadge,
  children,
}: {
  title: string;
  subtitle: string;
  streamUrl: string;
  flip180?: boolean;
  liveBadge: string;
  children: React.ReactNode;
}) {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [streamUrl]);

  const showStream = Boolean(streamUrl.trim()) && !imgErr;

  return (
    <div className="relative rounded-2xl border border-zinc-800/90 bg-zinc-950/90 overflow-hidden shadow-2xl flex flex-col min-h-[260px]">
      {/* Subtle floating glass header over video */}
      <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2 rounded-full bg-black/55 backdrop-blur-md border border-white/10 px-3 py-1 text-white">
          <Camera className="w-3.5 h-3.5 text-sky-400" />
          <span className="text-xs font-semibold">{title}</span>
          <span className="hidden sm:inline text-[10px] text-zinc-300/80">
            · {subtitle}
          </span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/10 px-2.5 py-1 text-[10px] font-mono font-semibold text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {liveBadge}
        </span>
      </div>

      {/* Stream or Pretty Demo Feed */}
      <div
        className={`flex-1 flex items-center justify-center bg-[#080a0f] overflow-hidden ${
          flip180 ? 'rotate-180' : ''
        }`}
      >
        {showStream ? (
          <img
            src={streamUrl}
            alt={title}
            onError={() => setImgErr(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          children
        )}
      </div>
    </div>
  );
}

function PrettyBedShowcaseSvg({
  workX,
  workY,
  headX,
  headY,
  stockX,
  stockY,
  stockW,
  stockD,
  trail,
}: {
  workX: number;
  workY: number;
  headX: number;
  headY: number;
  stockX: number;
  stockY: number;
  stockW: number;
  stockD: number;
  trail: Array<[number, number, number, string, number]>;
}) {
  const pad = 48;
  const vbW = workX + pad * 2;
  const vbH = workY + pad * 2;
  const mapY = (y: number) => pad + (workY - y);

  const trailPoints = trail
    .map((p) => `${(pad + p[0]).toFixed(1)},${mapY(p[1]).toFixed(1)}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${vbW} ${vbH}`} className="w-full h-full p-5 select-none">
      <defs>
        <radialGradient id="viewer-spindle-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* MDF Spoilboard */}
      <rect
        x={pad}
        y={pad}
        width={workX}
        height={workY}
        rx={16}
        fill="#181615"
        stroke="#3f3b37"
        strokeWidth="5"
      />
      {[0.2, 0.4, 0.6, 0.8].map((f, i) => (
        <line
          key={i}
          x1={pad + 14}
          y1={pad + workY * f}
          x2={pad + workX - 14}
          y2={pad + workY * f}
          stroke="#262220"
          strokeWidth="10"
        />
      ))}

      {/* Clamped Stock Plate */}
      <rect
        x={pad + stockX}
        y={mapY(stockY + stockD)}
        width={stockW}
        height={stockD}
        rx={4}
        fill="#475569"
        fillOpacity="0.45"
        stroke="#38bdf8"
        strokeOpacity="0.8"
        strokeWidth="4"
      />

      {/* Glowing machined path trail */}
      {trail.length > 1 && (
        <polyline
          points={trailPoints}
          fill="none"
          stroke="#34d399"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.75"
        />
      )}

      {/* Gantry Beam */}
      <rect
        x={pad - 20}
        y={mapY(headY) - 18}
        width={workX + 40}
        height={36}
        rx={6}
        fill="#1e293b"
        fillOpacity="0.82"
        stroke="#475569"
        strokeWidth="3"
      />

      {/* Glowing Spindle Carriage */}
      <g transform={`translate(${pad + headX}, ${mapY(headY)})`}>
        <circle cx={0} cy={0} r={52} fill="url(#viewer-spindle-glow)" />
        <rect
          x={-30}
          y={-30}
          width={60}
          height={60}
          rx={12}
          fill="#0f172a"
          stroke="#38bdf8"
          strokeWidth="4"
        />
        <circle cx={0} cy={0} r={10} fill="#34d399" />
      </g>
    </svg>
  );
}

function PrettySpindleShowcase({
  x,
  y,
  z,
  rpm,
  opLabel,
  active,
}: {
  x: number;
  y: number;
  z: number;
  rpm: number;
  opLabel: string;
  active: boolean;
}) {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,#172554_0%,#090b10_72%)] select-none p-6">
      <div
        className="relative w-48 h-48 rounded-full border border-sky-400/30 bg-zinc-900/40 flex items-center justify-center"
        style={{
          boxShadow: active
            ? '0 0 60px rgba(56, 189, 248, 0.25), inset 0 0 30px rgba(16, 185, 129, 0.15)'
            : 'inset 0 0 30px rgba(0,0,0,0.6)',
        }}
      >
        {/* Outer rotating flute halo */}
        <div
          className={`w-32 h-32 rounded-full border-2 border-dashed flex items-center justify-center ${
            active
              ? 'border-emerald-400/70 animate-spin'
              : 'border-zinc-700'
          }`}
          style={{ animationDuration: '2.4s' }}
        >
          {/* Inner carbide cutter spinning */}
          <div
            className={`w-16 h-16 rounded-full border-2 flex items-center justify-center ${
              active
                ? 'border-sky-300 bg-sky-500/20 animate-spin'
                : 'border-zinc-600 bg-zinc-800/80'
            }`}
            style={{ animationDuration: '0.45s' }}
          >
            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-zinc-100 to-zinc-400 shadow-inner" />
          </div>
        </div>
      </div>

      <div className="mt-5 text-center space-y-1">
        <div className="text-xs font-semibold text-zinc-200">{opLabel}</div>
        <div className="font-mono text-[11px] text-zinc-400">
          X {x.toFixed(1)} · Y {y.toFixed(1)} · Z {z.toFixed(1)} mm ·{' '}
          <span className="text-emerald-300">{rpm.toLocaleString()} RPM</span>
        </div>
      </div>
    </div>
  );
}
