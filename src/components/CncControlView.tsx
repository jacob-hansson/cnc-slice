import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  Crosshair,
  FileCode2,
  FlipHorizontal2,
  Gauge,
  HardDriveUpload,
  Home,
  LayoutGrid,
  Maximize2,
  OctagonAlert,
  Pause,
  Play,
  Power,
  Radio,
  RotateCcw,
  Send,
  Settings,
  Sliders,
  Square,
  Terminal,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { getEffectiveStockDims, useCncStore } from '../store/useCncStore';
import type { MachineQueuedFile } from '../cam/piBridgeClient';
import {
  buildProbeXYZMacro,
  buildProbeZMacro,
  PROBE_CORNER_META,
} from '../cam/probeMacro';
import { ProbeSettingsModal } from './ProbeSettingsModal';
import {
  ProbeTapTestModal,
  type PendingProbeKind,
} from './ProbeTapTestModal';

type MachineRunState = 'IDLE' | 'RUNNING' | 'HOLD' | 'HOMING' | 'ESTOP';
type CameraLayout = 'split' | 'overview' | 'toolhead' | 'pip';

interface LogEntry {
  id: number;
  time: string;
  dir: 'tx' | 'rx' | 'info' | 'warn';
  text: string;
}

function nowStamp(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function CncControlView() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const stock = useCncStore((s) => s.stock);

  // Shared Raspberry Pi config, live online status, probe config & multi-file job queue
  const piCfg = useCncStore((s) => s.piConfig);
  const piStatus = useCncStore((s) => s.piStatus);
  const probeConfig = useCncStore((s) => s.probeConfig);
  const updatePiConfig = useCncStore((s) => s.updatePiConfig);
  const checkPiConnection = useCncStore((s) => s.checkPiConnection);
  const sentMachineQueue = useCncStore((s) => s.sentMachineQueue);
  const activeQueuedJobId = useCncStore((s) => s.activeQueuedJobId);
  const setActiveQueuedJobId = useCncStore((s) => s.setActiveQueuedJobId);
  const updateQueuedFileStatus = useCncStore((s) => s.updateQueuedFileStatus);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const piConnected = piStatus.state === 'online';

  const [showPiSettings, setShowPiSettings] = useState(false);
  const [showProbeSettings, setShowProbeSettings] = useState(false);
  const [pendingProbeKind, setPendingProbeKind] =
    useState<PendingProbeKind | null>(null);
  const [camLayout, setCamLayout] = useState<CameraLayout>('split');

  // Machine DRO & Live State
  const [runState, setRunState] = useState<MachineRunState>('IDLE');
  const [mcs, setMcs] = useState<[number, number, number]>([180, 140, 45]);
  const [wcsOffset, setWcsOffset] = useState<[number, number, number]>([80, 80, 12]);
  const [jogStep, setJogStep] = useState<number>(10);
  const [jogFeed, setJogFeed] = useState<number>(2000);
  const [feedOverride, setFeedOverride] = useState<number>(100);
  const [rapidOverride, setRapidOverride] = useState<number>(100);
  const [spindleOn, setSpindleOn] = useState<boolean>(false);
  const [spindleRpm, setSpindleRpm] = useState<number>(18000);

  // Loaded job streaming state
  const [loadedJobName, setLoadedJobName] = useState<string | null>(null);
  const [loadedGcodeLines, setLoadedGcodeLines] = useState<string[]>([]);
  const [jobLineIdx, setJobLineIdx] = useState<number>(0);

  // MDI Console
  const [mdiInput, setMdiInput] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 1,
      time: nowStamp(),
      dir: 'info',
      text: `CNC Control ready (${machine.name}). Running in Virtual Demo mode — configure Raspberry Pi URL anytime.`,
    },
  ]);
  const logSeq = useRef(2);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const pushLog = (dir: LogEntry['dir'], text: string) => {
    setLogs((prev) => [
      ...prev.slice(-120),
      { id: logSeq.current++, time: nowStamp(), dir, text },
    ]);
  };

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const activeQueuedFile: MachineQueuedFile | null =
    sentMachineQueue.find((f) => f.id === activeQueuedJobId) ??
    sentMachineQueue[0] ??
    null;

  // Automatically load the active file sent from "Send to Machine" into the Job Runner!
  useEffect(() => {
    if (!activeQueuedFile) return;
    const cleanLines = activeQueuedFile.gcode
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('('));
    setLoadedJobName(activeQueuedFile.filename);
    setLoadedGcodeLines(cleanLines);
    setJobLineIdx(0);
    pushLog(
      'info',
      `Queued "${activeQueuedFile.filename}" (${activeQueuedFile.toolSummary}) — ${
        activeQueuedFile.destination === 'duet-sd'
          ? 'stored on CNC SD card'
          : activeQueuedFile.destination === 'pi-live'
          ? 'ready on Raspberry Pi'
          : 'staged in Virtual Demo'
      }.`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQueuedFile?.id]);

  const wcs: [number, number, number] = [
    Math.round((mcs[0] - wcsOffset[0]) * 1000) / 1000,
    Math.round((mcs[1] - wcsOffset[1]) * 1000) / 1000,
    Math.round((mcs[2] - wcsOffset[2]) * 1000) / 1000,
  ];

  // Send G-code command (works in Demo mode OR posts to Raspberry Pi bridge!)
  const sendGcode = async (cmd: string) => {
    const clean = cmd.trim();
    if (!clean) return;
    pushLog('tx', clean);

    if (piCfg.mode === 'pi-live') {
      try {
        const res = await fetch(`${piCfg.controllerUrl.replace(/\/$/, '')}/api/gcode`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: clean }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        pushLog('rx', text || 'ok');
      } catch (err) {
        pushLog(
          'warn',
          `Pi bridge unreachable (${
            err instanceof Error ? err.message : 'network error'
          }). Check Raspberry Pi URL.`
        );
      }
      return;
    }

    // Virtual Demo interpreter for immediate testing
    const upper = clean.toUpperCase();
    if (upper === 'M112') {
      setRunState('ESTOP');
      setSpindleOn(false);
      pushLog('warn', 'EMERGENCY STOP TRIGGERED — Press Reset to recover.');
      return;
    }
    if (runState === 'ESTOP') {
      pushLog('warn', 'Machine in E-STOP. Clear alarm/reset first.');
      return;
    }
    if (upper.startsWith('G28')) {
      setRunState('HOMING');
      setTimeout(() => {
        setMcs([0, 0, machine.workAreaZ]);
        setRunState('IDLE');
        pushLog('rx', 'ok — Homed X0 Y0 Zmax');
      }, 450);
      return;
    }
    if (upper.startsWith('M3')) {
      const m = upper.match(/S(\d+)/);
      if (m) setSpindleRpm(parseInt(m[1], 10));
      setSpindleOn(true);
      pushLog('rx', `ok — Spindle ON ${m ? m[1] : spindleRpm} RPM`);
      return;
    }
    if (upper.startsWith('M5')) {
      setSpindleOn(false);
      pushLog('rx', 'ok — Spindle OFF');
      return;
    }
    if (upper.startsWith('G0') || upper.startsWith('G1')) {
      const mx = upper.match(/X(-?\d+(\.\d+)?)/);
      const my = upper.match(/Y(-?\d+(\.\d+)?)/);
      const mz = upper.match(/Z(-?\d+(\.\d+)?)/);
      setMcs((prev) => [
        mx ? Math.max(0, Math.min(machine.workAreaX, wcsOffset[0] + parseFloat(mx[1]))) : prev[0],
        my ? Math.max(0, Math.min(machine.workAreaY, wcsOffset[1] + parseFloat(my[1]))) : prev[1],
        mz ? Math.max(0, Math.min(machine.workAreaZ, wcsOffset[2] + parseFloat(mz[1]))) : prev[2],
      ]);
      pushLog('rx', 'ok');
      return;
    }
    pushLog('rx', 'ok (virtual WorkBee)');
  };

  const handleJog = (dx: number, dy: number, dz: number) => {
    if (runState === 'ESTOP' || runState === 'RUNNING') return;
    const nx = Math.max(0, Math.min(machine.workAreaX, mcs[0] + dx));
    const ny = Math.max(0, Math.min(machine.workAreaY, mcs[1] + dy));
    const nz = Math.max(0, Math.min(machine.workAreaZ, mcs[2] + dz));
    setMcs([
      Math.round(nx * 1000) / 1000,
      Math.round(ny * 1000) / 1000,
      Math.round(nz * 1000) / 1000,
    ]);
    const cmd = `G91 G0 ${dx ? `X${dx}` : ''} ${dy ? `Y${dy}` : ''} ${
      dz ? `Z${dz}` : ''
    } F${jogFeed}`.replace(/\s+/g, ' ');
    if (piCfg.mode === 'pi-live') {
      void sendGcode(cmd);
    } else {
      pushLog('tx', cmd);
    }
  };

  const requestProbe = (kind: PendingProbeKind) => {
    if (runState === 'ESTOP' || runState === 'RUNNING') return;
    if (probeConfig.requireTapTest) {
      setPendingProbeKind(kind);
      return;
    }
    if (kind === 'z') void executeProbeZ();
    else void executeProbeXYZ();
  };

  const executeProbeZ = async () => {
    if (runState === 'ESTOP' || runState === 'RUNNING') return;
    const macro = buildProbeZMacro(probeConfig, machine.dialect);
    const execLines = macro.filter((l) => !l.startsWith('('));

    pushLog(
      'info',
      `Probing Z — Block Z=${probeConfig.zThickness}mm${
        probeConfig.doubleTap ? ' (double-tap)' : ''
      }…`
    );

    if (piCfg.mode === 'pi-live' && piConnected) {
      setRunState('HOMING');
      for (const line of execLines) {
        await sendGcode(line);
      }
      setRunState('IDLE');
      return;
    }

    setRunState('HOMING');
    pushLog('tx', execLines.join(' ; '));
    const stockDims = getEffectiveStockDims(stock, part, placement);
    setTimeout(() => {
      const stockTopZ = stockDims.thickness;
      setWcsOffset((prev) => [prev[0], prev[1], stockTopZ]);
      setMcs((prev) => [
        prev[0],
        prev[1],
        stockTopZ + probeConfig.zThickness + probeConfig.retractZ,
      ]);
      setRunState('IDLE');
      pushLog(
        'rx',
        `ok — Stock Top Z0 set (block ${probeConfig.zThickness}mm compensated), retracted +${probeConfig.retractZ}mm above plate.`
      );
    }, 550);
  };

  const executeProbeXYZ = async () => {
    if (runState === 'ESTOP' || runState === 'RUNNING') return;
    const meta = PROBE_CORNER_META[probeConfig.corner];
    const macro = buildProbeXYZMacro(probeConfig, machine.dialect);
    const execLines = macro.filter((l) => !l.startsWith('('));

    pushLog(
      'info',
      `Probing XYZ Corner (${meta.label}) — Block Z=${probeConfig.zThickness}mm, XY=${probeConfig.xOffset}×${probeConfig.yOffset}mm, Bit Ø${probeConfig.bitDiameter}mm…`
    );

    if (piCfg.mode === 'pi-live' && piConnected) {
      setRunState('HOMING');
      for (const line of execLines) {
        await sendGcode(line);
      }
      setRunState('IDLE');
      return;
    }

    setRunState('HOMING');
    pushLog(
      'tx',
      `G38.2 Z-${probeConfig.maxTravel} F${probeConfig.fastFeed} -> X(${
        meta.xProbeDir > 0 ? '+' : '-'
      }) -> Y(${meta.yProbeDir > 0 ? '+' : '-'})`
    );
    const stockDims = getEffectiveStockDims(stock, part, placement);
    const cornerX =
      probeConfig.corner === 'front-right' || probeConfig.corner === 'rear-right'
        ? stock.bedPositionX + stockDims.width
        : stock.bedPositionX;
    const cornerY =
      probeConfig.corner === 'rear-left' || probeConfig.corner === 'rear-right'
        ? stock.bedPositionY + stockDims.depth
        : stock.bedPositionY;

    setTimeout(() => {
      setWcsOffset([cornerX, cornerY, stockDims.thickness]);
      setMcs([
        cornerX,
        cornerY,
        stockDims.thickness + probeConfig.zThickness + probeConfig.retractZ,
      ]);
      setRunState('IDLE');
      pushLog(
        'rx',
        `ok — WCS X0 Y0 Z0 locked on ${meta.label} corner (Z=${probeConfig.zThickness}mm, XY=${probeConfig.xOffset}×${probeConfig.yOffset}mm, Bit Ø${probeConfig.bitDiameter}mm).`
      );
    }, 700);
  };

  const handleLoadCurrentSlice = () => {
    if (!sliceResult) return;
    const cleanLines = sliceResult.gcode
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('('));
    setLoadedJobName(part?.name ?? 'Sliced Job');
    setLoadedGcodeLines(cleanLines);
    setJobLineIdx(0);
    pushLog(
      'info',
      `Loaded "${part?.name ?? 'Sliced Job'}" (${cleanLines.length.toLocaleString()} executable G-code lines).`
    );
  };

  const handleConnectPi = async () => {
    pushLog('info', `Checking Raspberry Pi controller at ${piCfg.controllerUrl}…`);
    const status = await checkPiConnection(false);
    if (status.state === 'online') {
      pushLog(
        'rx',
        `Connected to ${status.controllerName ?? 'Raspberry Pi CNC bridge'} at ${
          piCfg.controllerUrl
        } (${status.latencyMs ?? 1}ms)`
      );
    } else {
      pushLog(
        'warn',
        `Could not reach ${piCfg.controllerUrl}. Staying in Virtual Demo mode until Pi bridge is online.`
      );
    }
  };

  const handleStartJob = async () => {
    if (runState === 'ESTOP') return;
    if (activeQueuedFile) {
      updateQueuedFileStatus(activeQueuedFile.id, 'running');
    }

    // If connected to a real Raspberry Pi / Duet controller, trigger remote start!
    if (piCfg.mode === 'pi-live' && piConnected && activeQueuedFile) {
      if (piStatus.protocol === 'duet-rrf') {
        await sendGcode(`M32 "0:/gcodes/${activeQueuedFile.filename}"`);
        setRunState('RUNNING');
        return;
      }
      try {
        const res = await fetch(
          `${piCfg.controllerUrl.replace(/\/$/, '')}/api/jobs/start`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filename: activeQueuedFile.filename,
              target: activeQueuedFile.target,
            }),
          }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setRunState('RUNNING');
        pushLog(
          'rx',
          `Started "${activeQueuedFile.filename}" on ${
            activeQueuedFile.target === 'controller-sd'
              ? 'CNC SD storage'
              : 'Raspberry Pi USB streamer'
          }.`
        );
      } catch (err) {
        pushLog(
          'warn',
          `Could not start remote job: ${
            err instanceof Error ? err.message : 'network error'
          }`
        );
      }
      return;
    }

    if (jobLineIdx >= loadedGcodeLines.length) setJobLineIdx(0);
    setRunState('RUNNING');
    setSpindleOn(true);
    pushLog('info', `Streaming job "${loadedJobName}"…`);
  };

  // Virtual job playback ticker when running a loaded G-code job in Demo mode
  useEffect(() => {
    if (runState !== 'RUNNING' || piCfg.mode !== 'demo') return;
    if (loadedGcodeLines.length === 0) {
      setRunState('IDLE');
      return;
    }

    const timer = window.setInterval(() => {
      setJobLineIdx((cur) => {
        const batch = Math.max(1, Math.round((feedOverride / 100) * 12));
        const next = Math.min(loadedGcodeLines.length, cur + batch);
        const line = loadedGcodeLines[Math.min(next - 1, loadedGcodeLines.length - 1)];
        if (line) {
          const upper = line.toUpperCase();
          const mx = upper.match(/X(-?\d+(\.\d+)?)/);
          const my = upper.match(/Y(-?\d+(\.\d+)?)/);
          const mz = upper.match(/Z(-?\d+(\.\d+)?)/);
          if (mx || my || mz) {
            setMcs((prev) => [
              mx ? Math.max(0, Math.min(machine.workAreaX, wcsOffset[0] + parseFloat(mx[1]))) : prev[0],
              my ? Math.max(0, Math.min(machine.workAreaY, wcsOffset[1] + parseFloat(my[1]))) : prev[1],
              mz ? Math.max(0, Math.min(machine.workAreaZ, wcsOffset[2] + parseFloat(mz[1]))) : prev[2],
            ]);
          }
          if (upper.startsWith('M3')) setSpindleOn(true);
          if (upper.startsWith('M5')) setSpindleOn(false);
        }
        if (next >= loadedGcodeLines.length) {
          setRunState('IDLE');
          setSpindleOn(false);
          if (activeQueuedFile) {
            updateQueuedFileStatus(activeQueuedFile.id, 'done');
          }
          pushLog('info', 'Job completed cleanly — spindle stopped & retracted.');
        }
        return next;
      });
    }, 65);

    return () => window.clearInterval(timer);
  }, [runState, piCfg.mode, loadedGcodeLines, feedOverride, machine, wcsOffset]);

  const jobProgressPct = useMemo(() => {
    if (loadedGcodeLines.length === 0) return 0;
    return Math.round((jobLineIdx / loadedGcodeLines.length) * 100);
  }, [jobLineIdx, loadedGcodeLines.length]);

  const stateColors: Record<MachineRunState, string> = {
    IDLE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    RUNNING: 'border-sky-500/50 bg-sky-500/20 text-sky-300 animate-pulse',
    HOLD: 'border-amber-500/50 bg-amber-500/20 text-amber-300',
    HOMING: 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300',
    ESTOP: 'border-red-500 bg-red-500/25 text-red-300 animate-pulse',
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Control Top Status Strip */}
      <div className="shrink-0 border-b border-zinc-800/90 bg-zinc-900/50 px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tracking-wider ${stateColors[runState]}`}
          >
            <Radio className="w-3.5 h-3.5" />
            {runState}
          </span>

          <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
            <button
              onClick={() => updatePiConfig({ mode: 'demo' })}
              className={`rounded px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                piCfg.mode === 'demo'
                  ? 'bg-zinc-800 text-sky-300'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Virtual Demo
            </button>
            <button
              onClick={() => void handleConnectPi()}
              className={`flex items-center gap-1 rounded px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                piConnected
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : piCfg.mode === 'pi-live'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {piConnected ? (
                <Wifi className="w-3 h-3 text-emerald-400" />
              ) : (
                <WifiOff className="w-3 h-3" />
              )}
              Raspberry Pi Live {piConnected ? '(Online)' : ''}
            </button>
          </div>

          <button
            onClick={() => setShowPiSettings((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
              showPiSettings
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Pi & Cameras Setup
          </button>
        </div>

        {/* E-STOP + Reset */}
        <div className="flex items-center gap-2">
          {runState === 'ESTOP' && (
            <button
              onClick={() => {
                setRunState('IDLE');
                pushLog('info', 'E-STOP cleared — verify tool clearance before moving.');
              }}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1.5 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Alarm
            </button>
          )}
          <button
            onClick={() => void sendGcode('M112')}
            className="flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 px-4 py-1.5 text-xs font-bold tracking-wide text-white shadow-lg shadow-red-950/50 cursor-pointer"
          >
            <OctagonAlert className="w-4 h-4" />
            E-STOP
          </button>
        </div>
      </div>

      {/* Collapsible Raspberry Pi & Dual Camera Configuration Bar */}
      {showPiSettings && (
        <div className="shrink-0 border-b border-zinc-800 bg-zinc-900/80 px-4 py-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">
              Raspberry Pi Controller API URL
            </label>
            <input
              type="text"
              value={piCfg.controllerUrl}
              onChange={(e) => updatePiConfig({ controllerUrl: e.target.value })}
              placeholder="http://workbee-pi.local:8080"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">
              Camera 1 — Bed Overview Stream (MJPEG / HTTP)
            </label>
            <input
              type="text"
              value={piCfg.overviewCamUrl}
              onChange={(e) => updatePiConfig({ overviewCamUrl: e.target.value })}
              placeholder="http://workbee-pi.local:8081/?action=stream"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">
              Camera 2 — Toolhead / Spindle Stream (MJPEG / HTTP)
            </label>
            <input
              type="text"
              value={piCfg.toolheadCamUrl}
              onChange={(e) => updatePiConfig({ toolheadCamUrl: e.target.value })}
              placeholder="http://workbee-pi.local:8082/?action=stream"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Main 3-Column CNC Control Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-y-auto lg:overflow-hidden">
        {/* Column 1: DRO, Probing & Jog Pad */}
        <div className="lg:col-span-3 flex flex-col gap-3 min-h-0 overflow-y-auto pr-0.5">
          {/* DRO Coordinates */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Position (DRO)
              </h3>
              <span className="text-[10px] font-mono text-zinc-500">mm · WCS / MCS</span>
            </div>

            {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
              const axisColor =
                axis === 'X'
                  ? 'text-red-400'
                  : axis === 'Y'
                  ? 'text-emerald-400'
                  : 'text-sky-400';
              return (
                <div
                  key={axis}
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`font-mono text-base font-bold ${axisColor}`}>
                      {axis}
                    </span>
                    <div>
                      <div className="font-mono text-base font-bold text-zinc-100 leading-none">
                        {wcs[idx].toFixed(3)}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-500 mt-0.5">
                        MCS {mcs[idx].toFixed(2)}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setWcsOffset((prev) => {
                        const next: [number, number, number] = [...prev];
                        next[idx] = mcs[idx];
                        return next;
                      });
                      pushLog('tx', `G10 L20 P1 ${axis}0`);
                    }}
                    className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[10px] font-semibold text-zinc-300 cursor-pointer"
                  >
                    Zero {axis}
                  </button>
                </div>
              );
            })}

            {/* Homing & Quick Zero */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                onClick={() => void sendGcode('G28')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 text-sky-400" />
                Home All
              </button>
              <button
                onClick={() => {
                  setWcsOffset((prev) => [mcs[0], mcs[1], prev[2]]);
                  pushLog('tx', 'G10 L20 P1 X0 Y0');
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
                Zero XY
              </button>
            </div>

            {/* Touch Probe Block with Dedicated Probe Settings Button */}
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-2 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Touch Probe
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400 truncate">
                    <span className="text-amber-300 font-semibold">
                      {PROBE_CORNER_META[probeConfig.corner].short}
                    </span>{' '}
                    · Z{probeConfig.zThickness} · XY{probeConfig.xOffset}×{probeConfig.yOffset} · Ø{probeConfig.bitDiameter}
                  </div>
                </div>
                <button
                  onClick={() => setShowProbeSettings(true)}
                  className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[10px] font-semibold text-zinc-200 cursor-pointer shrink-0 transition-colors"
                  title="Configure probe Z thickness, XY corner wall offsets, bit diameter & probe corner"
                >
                  <Sliders className="w-3 h-3 text-amber-400" />
                  Settings
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => requestProbe('z')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 py-1.5 px-2 text-[11px] font-semibold text-sky-300 cursor-pointer"
                  title={`Probe Z only (Block Z=${probeConfig.zThickness}mm)${
                    probeConfig.requireTapTest ? ' — prompts continuity tap-test first' : ''
                  }`}
                >
                  Probe Z ({probeConfig.zThickness}mm)
                </button>
                <button
                  onClick={() => requestProbe('xyz')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 py-1.5 px-2 text-[11px] font-semibold text-amber-300 cursor-pointer truncate"
                  title={`Probe XYZ on ${PROBE_CORNER_META[probeConfig.corner].label} corner (X=${probeConfig.xOffset}mm, Y=${probeConfig.yOffset}mm, Bit Ø${probeConfig.bitDiameter}mm)`}
                >
                  XYZ ({PROBE_CORNER_META[probeConfig.corner].label})
                </button>
              </div>
            </div>
          </section>

          {/* Tactile Jog Pad */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Jog Control
              </h3>
              <span className="font-mono text-[10px] text-zinc-400">
                Step: {jogStep}mm
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {/* XY Cross + Z Column */}
              <div className="col-span-3 grid grid-cols-3 gap-1.5">
                <div />
                <JogBtn onClick={() => handleJog(0, jogStep, 0)} label="Y+">
                  <ArrowUp className="w-4 h-4" />
                </JogBtn>
                <div />
                <JogBtn onClick={() => handleJog(-jogStep, 0, 0)} label="X-">
                  <ArrowLeft className="w-4 h-4" />
                </JogBtn>
                <button
                  onClick={() => void sendGcode(`G0 X0 Y0 Z${machine.safeZ}`)}
                  className="flex flex-col items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 py-2 text-[10px] font-mono text-sky-400 cursor-pointer"
                  title="Move to WCS X0 Y0 at Safe Z"
                >
                  XY0
                </button>
                <JogBtn onClick={() => handleJog(jogStep, 0, 0)} label="X+">
                  <ArrowRight className="w-4 h-4" />
                </JogBtn>
                <div />
                <JogBtn onClick={() => handleJog(0, -jogStep, 0)} label="Y-">
                  <ArrowDown className="w-4 h-4" />
                </JogBtn>
                <div />
              </div>

              <div className="flex flex-col justify-between gap-1.5">
                <JogBtn onClick={() => handleJog(0, 0, jogStep)} label="Z+" accent="sky">
                  <ArrowUp className="w-4 h-4" />
                </JogBtn>
                <JogBtn onClick={() => handleJog(0, 0, -jogStep)} label="Z-" accent="sky">
                  <ArrowDown className="w-4 h-4" />
                </JogBtn>
              </div>
            </div>

            {/* Step Size Pills */}
            <div className="grid grid-cols-4 gap-1">
              {[0.1, 1, 10, 50].map((s) => (
                <button
                  key={s}
                  onClick={() => setJogStep(s)}
                  className={`rounded-md border py-1 text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    jogStep === s
                      ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {s}mm
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
              <span>Jog Feed</span>
              <input
                type="range"
                min={200}
                max={4000}
                step={100}
                value={jogFeed}
                onChange={(e) => setJogFeed(parseInt(e.target.value, 10))}
                className="flex-1 accent-sky-400 h-1"
              />
              <span className="font-mono text-zinc-300 w-16 text-right">
                {jogFeed} mm/m
              </span>
            </div>
          </section>
        </div>

        {/* Column 2: Dual Raspberry Pi Live Camera Feeds (Bed Overview + Toolhead) */}
        <div className="lg:col-span-6 flex flex-col gap-3 min-h-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Dual Live Camera Feeds (Raspberry Pi)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  updatePiConfig({ showCrosshair: !piCfg.showCrosshair })
                }
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                  piCfg.showCrosshair
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
                title="Toggle optical alignment crosshair on Toolhead camera"
              >
                <Crosshair className="w-3 h-3" />
                Reticle
              </button>
              <button
                onClick={() =>
                  updatePiConfig({ flipToolheadCam: !piCfg.flipToolheadCam })
                }
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                  piCfg.flipToolheadCam
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
                title="Rotate toolhead camera 180°"
              >
                <FlipHorizontal2 className="w-3 h-3" />
                180°
              </button>

              <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[10px]">
                {(
                  [
                    ['split', 'Split'],
                    ['pip', 'PiP'],
                    ['overview', 'Bed'],
                    ['toolhead', 'Toolhead'],
                  ] as Array<[CameraLayout, string]>
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    onClick={() => setCamLayout(id)}
                    className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                      camLayout === id
                        ? 'bg-zinc-800 text-sky-300'
                        : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Camera Feed Viewport Container */}
          <div
            className={`flex-1 min-h-[340px] relative ${
              camLayout === 'split'
                ? 'grid grid-cols-1 md:grid-cols-2 gap-3'
                : 'flex flex-col'
            }`}
          >
            {/* Camera 1: Bed Overview */}
            {(camLayout === 'split' ||
              camLayout === 'overview' ||
              camLayout === 'pip') && (
              <CameraCard
                title="CAM 1 · Bed Overview"
                subtitle={`${machine.workAreaX}×${machine.workAreaY}mm WorkBee`}
                streamUrl={piCfg.overviewCamUrl}
                badge={piCfg.overviewCamUrl ? 'LIVE STREAM' : 'DEMO FEED'}
                onConfigure={() => setShowPiSettings(true)}
                onExpand={() =>
                  setCamLayout(camLayout === 'overview' ? 'split' : 'overview')
                }
              >
                <SimulatedBedOverviewCam
                  workX={machine.workAreaX}
                  workY={machine.workAreaY}
                  headX={mcs[0]}
                  headY={mcs[1]}
                  stockX={stock.bedPositionX}
                  stockY={stock.bedPositionY}
                  stockW={stock.width}
                  stockD={stock.depth}
                  spindleOn={spindleOn}
                />
              </CameraCard>
            )}

            {/* Camera 2: Toolhead Close-Up */}
            {(camLayout === 'split' || camLayout === 'toolhead') && (
              <CameraCard
                title="CAM 2 · Toolhead / Spindle"
                subtitle={spindleOn ? `${spindleRpm} RPM ACTIVE` : 'Spindle Stopped'}
                streamUrl={piCfg.toolheadCamUrl}
                badge={piCfg.toolheadCamUrl ? 'LIVE STREAM' : 'DEMO FEED'}
                flip180={piCfg.flipToolheadCam}
                showCrosshair={piCfg.showCrosshair}
                onConfigure={() => setShowPiSettings(true)}
                onExpand={() =>
                  setCamLayout(camLayout === 'toolhead' ? 'split' : 'toolhead')
                }
              >
                <SimulatedToolheadCam
                  wcs={wcs}
                  spindleOn={spindleOn}
                  runState={runState}
                />
              </CameraCard>
            )}

            {/* Picture-in-Picture Toolhead Inset */}
            {camLayout === 'pip' && (
              <div className="absolute bottom-3 right-3 w-64 h-44 z-20 shadow-2xl rounded-xl overflow-hidden border-2 border-sky-500/60">
                <CameraCard
                  title="CAM 2 · Toolhead"
                  subtitle=""
                  streamUrl={piCfg.toolheadCamUrl}
                  badge="PiP"
                  flip180={piCfg.flipToolheadCam}
                  showCrosshair={piCfg.showCrosshair}
                  compact
                  onConfigure={() => setShowPiSettings(true)}
                  onExpand={() => setCamLayout('toolhead')}
                >
                  <SimulatedToolheadCam
                    wcs={wcs}
                    spindleOn={spindleOn}
                    runState={runState}
                  />
                </CameraCard>
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Active Job, Spindle/Overrides & MDI G-Code Console */}
        <div className="lg:col-span-3 flex flex-col gap-3 min-h-0 overflow-y-auto pl-0.5">
          {/* Active Job Streamer */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
                Job Runner
              </h3>
              <button
                onClick={handleLoadCurrentSlice}
                disabled={!sliceResult || sliceResult.totalMoves === 0}
                className="rounded border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 px-2 py-0.5 text-[10px] font-semibold text-sky-300 cursor-pointer"
              >
                Load Sliced Job
              </button>
            </div>

            {/* Sent Multi-File Queue (from "Send to Machine") */}
            {sentMachineQueue.length > 0 && (
              <div className="space-y-1 rounded-lg border border-zinc-800 bg-zinc-950/75 p-2">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="font-semibold uppercase tracking-wider flex items-center gap-1">
                    <HardDriveUpload className="w-3 h-3 text-emerald-400" />
                    Sent Queue ({sentMachineQueue.length} file
                    {sentMachineQueue.length === 1 ? '' : 's'})
                  </span>
                  <span className="text-emerald-400 font-mono">
                    {sentMachineQueue[0].destination === 'duet-sd'
                      ? 'CNC SD'
                      : sentMachineQueue[0].destination === 'pi-live'
                      ? 'Pi Disk'
                      : 'Demo'}
                  </span>
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {sentMachineQueue.map((qf, idx) => {
                    const isSel = activeQueuedFile?.id === qf.id;
                    return (
                      <button
                        key={qf.id}
                        onClick={() => setActiveQueuedJobId(qf.id)}
                        className={`w-full text-left rounded-md border px-2 py-1 text-[10px] transition-colors cursor-pointer ${
                          isSel
                            ? 'border-sky-500/60 bg-sky-500/15 text-zinc-100'
                            : 'border-zinc-800/80 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono font-semibold truncate">
                            {idx + 1}. {qf.filename}
                          </span>
                          {qf.status === 'done' && (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[9px] text-amber-300/90 truncate mt-0.5">
                          <Wrench className="w-2.5 h-2.5 shrink-0" />
                          {qf.toolSummary}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {loadedJobName ? (
              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-100 truncate">
                  {loadedJobName}
                </div>
                {activeQueuedFile && (
                  <div className="rounded border border-amber-500/35 bg-amber-950/25 px-2 py-1 text-[10px] text-amber-200 flex items-center gap-1.5">
                    <Wrench className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="truncate">
                      Verify bit: <strong>{activeQueuedFile.toolSummary}</strong> &amp; Z0
                    </span>
                  </div>
                )}
                <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-150"
                    style={{ width: `${jobProgressPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span>
                    Line {jobLineIdx.toLocaleString()} /{' '}
                    {loadedGcodeLines.length.toLocaleString()}
                  </span>
                  <span className="text-emerald-400 font-semibold">
                    {jobProgressPct}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                  {runState === 'RUNNING' ? (
                    <button
                      onClick={() => {
                        setRunState('HOLD');
                        pushLog('tx', '! (Feed Hold)');
                      }}
                      className="flex items-center justify-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs py-1.5 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      Hold
                    </button>
                  ) : (
                    <button
                      disabled={runState === 'ESTOP'}
                      onClick={() => void handleStartJob()}
                      className="flex items-center justify-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-semibold text-xs py-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {runState === 'HOLD' ? 'Resume' : 'Start'}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setRunState('IDLE');
                      setSpindleOn(false);
                      setJobLineIdx(0);
                      pushLog('warn', 'Job cancelled — retracting to Safe Z.');
                    }}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs py-1.5 cursor-pointer"
                  >
                    <Square className="w-3 h-3" />
                    Stop
                  </button>
                  <button
                    onClick={() => setJobLineIdx(0)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs py-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-800 p-3 text-center text-[11px] text-zinc-500">
                Click <strong className="text-sky-400">Load Sliced Job</strong> to stream your current plate G-code.
              </div>
            )}
          </section>

          {/* Spindle & Feed Overrides */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <Gauge className="w-3.5 h-3.5 text-amber-400" />
                Spindle & Overrides
              </h3>
              <span className="text-[10px] text-zinc-500">
                {machine.spindleMode === 'vfd-pwm' ? 'VFD PWM' : 'Manual Router'}
              </span>
            </div>

            {machine.spindleMode === 'vfd-pwm' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-amber-300">
                    {spindleOn ? `${spindleRpm.toLocaleString()} RPM` : '0 RPM (OFF)'}
                  </span>
                  <button
                    onClick={() =>
                      void sendGcode(spindleOn ? 'M5' : `M3 S${spindleRpm}`)
                    }
                    className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      spindleOn
                        ? 'bg-red-500/20 border border-red-500/40 text-red-300'
                        : 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    <Power className="w-3 h-3" />
                    {spindleOn ? 'Stop M5' : 'Start M3'}
                  </button>
                </div>
                <input
                  type="range"
                  min={6000}
                  max={machine.maxRpm}
                  step={500}
                  value={spindleRpm}
                  onChange={(e) => setSpindleRpm(parseInt(e.target.value, 10))}
                  className="w-full accent-amber-400 h-1.5"
                />
              </div>
            ) : (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-2 text-[11px] text-zinc-400">
                Manual Makita Router active — set physical dial (~18,000 RPM) before starting cut.
              </div>
            )}

            <div className="space-y-1.5 pt-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Feed Override</span>
                <span className="font-mono text-sky-300">{feedOverride}%</span>
              </div>
              <input
                type="range"
                min={25}
                max={150}
                step={5}
                value={feedOverride}
                onChange={(e) => setFeedOverride(parseInt(e.target.value, 10))}
                className="w-full accent-sky-400 h-1.5"
              />
              <div className="flex items-center justify-between pt-1">
                <span className="text-zinc-400">Rapid Override</span>
                <div className="flex gap-1">
                  {[25, 50, 100].map((pct) => (
                    <button
                      key={pct}
                      onClick={() => setRapidOverride(pct)}
                      className={`rounded border px-2 py-0.5 text-[10px] font-mono cursor-pointer ${
                        rapidOverride === pct
                          ? 'border-sky-500/50 bg-sky-500/20 text-sky-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* G-Code / MDI Console */}
          <section className="flex-1 min-h-[160px] rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                G-Code Console
              </h3>
              <button
                onClick={() => setLogs([])}
                className="text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                Clear
              </button>
            </div>

            <div className="flex-1 overflow-y-auto rounded-lg bg-zinc-950 border border-zinc-800/80 p-2 font-mono text-[10px] space-y-1">
              {logs.map((l) => (
                <div key={l.id} className="leading-snug break-all">
                  <span className="text-zinc-600 mr-1.5">{l.time}</span>
                  <span
                    className={
                      l.dir === 'tx'
                        ? 'text-sky-400'
                        : l.dir === 'rx'
                        ? 'text-emerald-400'
                        : l.dir === 'warn'
                        ? 'text-amber-300'
                        : 'text-zinc-400'
                    }
                  >
                    {l.dir === 'tx' ? '> ' : l.dir === 'rx' ? '< ' : ''}
                    {l.text}
                  </span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>

            <form
              className="flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void sendGcode(mdiInput);
                setMdiInput('');
              }}
            >
              <input
                type="text"
                value={mdiInput}
                onChange={(e) => setMdiInput(e.target.value)}
                placeholder="Send G-code (e.g. G0 Z15)…"
                className="flex-1 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                className="flex items-center justify-center rounded-md bg-sky-500 hover:bg-sky-400 px-2.5 text-zinc-950 cursor-pointer"
                title="Send command"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </section>
        </div>
      </div>

      <ProbeSettingsModal
        open={showProbeSettings}
        onClose={() => setShowProbeSettings(false)}
        onRunProbeZ={() => requestProbe('z')}
        onRunProbeXYZ={() => requestProbe('xyz')}
      />

      <ProbeTapTestModal
        probeKind={pendingProbeKind}
        onAbort={() => {
          setPendingProbeKind(null);
          pushLog('warn', 'Probe aborted at Tap-Test — no machine motion executed.');
        }}
        onConfirmStart={(kind) => {
          setPendingProbeKind(null);
          if (kind === 'z') void executeProbeZ();
          else void executeProbeXYZ();
        }}
        onOpenSettings={() => setShowProbeSettings(true)}
      />
    </div>
  );
}

function JogBtn({
  onClick,
  label,
  accent = 'zinc',
  children,
}: {
  onClick: () => void;
  label: string;
  accent?: 'zinc' | 'sky';
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center justify-center rounded-lg border py-2 text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
        accent === 'sky'
          ? 'border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300'
          : 'border-zinc-700 bg-zinc-950 hover:bg-zinc-800 text-zinc-200'
      }`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

function CameraCard({
  title,
  subtitle,
  streamUrl,
  badge,
  flip180 = false,
  showCrosshair = false,
  compact = false,
  onConfigure,
  onExpand,
  children,
}: {
  title: string;
  subtitle: string;
  streamUrl: string;
  badge: string;
  flip180?: boolean;
  showCrosshair?: boolean;
  compact?: boolean;
  onConfigure: () => void;
  onExpand: () => void;
  children: React.ReactNode;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [streamUrl]);

  const showLive = Boolean(streamUrl.trim()) && !imgError;

  return (
    <div className="relative flex-1 flex flex-col rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden min-h-[200px]">
      {/* Camera Top HUD Overlay */}
      <div className="absolute top-0 inset-x-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent px-3 py-2 text-white">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0" />
          <span className="text-[11px] font-semibold tracking-wide truncate">
            {title}
          </span>
          {subtitle && !compact && (
            <span className="text-[10px] text-zinc-300/80 font-mono truncate">
              · {subtitle}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="rounded bg-black/60 border border-white/15 px-1.5 py-0.5 text-[9px] font-mono text-sky-300">
            {badge}
          </span>
          {!compact && (
            <button
              onClick={onExpand}
              className="rounded bg-black/50 hover:bg-black/80 p-1 text-zinc-200 cursor-pointer"
              title="Toggle fullscreen camera"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Video / Simulated Stream Area */}
      <div
        className={`flex-1 relative flex items-center justify-center bg-[#090b0f] overflow-hidden ${
          flip180 ? 'rotate-180' : ''
        }`}
      >
        {showLive ? (
          <img
            src={streamUrl}
            alt={title}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          children
        )}
      </div>

      {/* Optical Crosshair Reticle Overlay (Toolhead Alignment!) */}
      {showCrosshair && (
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full z-10"
          viewBox="0 0 200 150"
          preserveAspectRatio="xMidYMid meet"
        >
          <line x1="100" y1="10" x2="100" y2="140" stroke="#38bdf8" strokeWidth="0.6" strokeDasharray="3 3" strokeOpacity="0.8" />
          <line x1="20" y1="75" x2="180" y2="75" stroke="#38bdf8" strokeWidth="0.6" strokeDasharray="3 3" strokeOpacity="0.8" />
          <circle cx="100" cy="75" r="14" fill="none" stroke="#38bdf8" strokeWidth="0.8" strokeOpacity="0.85" />
          <circle cx="100" cy="75" r="30" fill="none" stroke="#38bdf8" strokeWidth="0.5" strokeDasharray="4 4" strokeOpacity="0.55" />
          <circle cx="100" cy="75" r="1.5" fill="#f43f5e" />
        </svg>
      )}

      {/* Footer Stream URL hint */}
      {!showLive && !compact && (
        <div className="absolute bottom-2 right-2 z-10">
          <button
            onClick={onConfigure}
            className="flex items-center gap-1 rounded-md bg-black/70 hover:bg-black/90 border border-white/15 px-2 py-1 text-[10px] text-zinc-200 cursor-pointer"
          >
            <LayoutGrid className="w-3 h-3 text-sky-400" />
            {imgError ? 'Stream Offline — Edit URL' : 'Set Pi Camera Stream URL'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Live animated top-down simulated camera of the WorkBee gantry & moving spindle head */
function SimulatedBedOverviewCam({
  workX,
  workY,
  headX,
  headY,
  stockX,
  stockY,
  stockW,
  stockD,
  spindleOn,
}: {
  workX: number;
  workY: number;
  headX: number;
  headY: number;
  stockX: number;
  stockY: number;
  stockW: number;
  stockD: number;
  spindleOn: boolean;
}) {
  const pad = 40;
  const vbW = workX + pad * 2;
  const vbH = workY + pad * 2;
  // Flip Y so front-left (0,0) is at bottom-left like standing in front of WorkBee!
  const mapY = (y: number) => pad + (workY - y);

  return (
    <svg viewBox={`0 0 ${vbW} ${vbH}`} className="w-full h-full p-4 select-none">
      {/* Spoilboard */}
      <rect
        x={pad}
        y={pad}
        width={workX}
        height={workY}
        rx={12}
        fill="#1c1917"
        stroke="#44403c"
        strokeWidth="6"
      />
      {/* T-slots */}
      {[0.2, 0.4, 0.6, 0.8].map((f, i) => (
        <line
          key={i}
          x1={pad + 10}
          y1={pad + workY * f}
          x2={pad + workX - 10}
          y2={pad + workY * f}
          stroke="#292524"
          strokeWidth="12"
        />
      ))}

      {/* Clamped Aluminum Stock Plate */}
      <rect
        x={pad + stockX}
        y={mapY(stockY + stockD)}
        width={stockW}
        height={stockD}
        fill="#64748b"
        fillOpacity="0.45"
        stroke="#f59e0b"
        strokeWidth="5"
      />

      {/* Moving WorkBee X-Gantry Beam */}
      <rect
        x={pad - 24}
        y={mapY(headY) - 22}
        width={workX + 48}
        height={44}
        rx={6}
        fill="#27272a"
        fillOpacity="0.88"
        stroke="#52525b"
        strokeWidth="4"
      />

      {/* Spindle Carriage & Toolhead */}
      <g transform={`translate(${pad + headX}, ${mapY(headY)})`}>
        <rect
          x={-36}
          y={-36}
          width={72}
          height={72}
          rx={10}
          fill="#18181b"
          stroke="#38bdf8"
          strokeWidth="5"
        />
        <circle
          cx={0}
          cy={0}
          r={spindleOn ? 20 : 14}
          fill={spindleOn ? '#38bdf8' : '#71717a'}
          fillOpacity={spindleOn ? 0.35 : 0.6}
        />
        <circle cx={0} cy={0} r={8} fill={spindleOn ? '#38bdf8' : '#e4e4e7'} />
      </g>
    </svg>
  );
}

/** Live animated close-up toolhead camera view */
function SimulatedToolheadCam({
  wcs,
  spindleOn,
  runState,
}: {
  wcs: [number, number, number];
  spindleOn: boolean;
  runState: MachineRunState;
}) {
  return (
    <div className="relative w-full h-full flex items-center justify-center bg-[radial-gradient(circle_at_center,#1e293b_0%,#090b10_75%)] select-none">
      {/* Subtle machined aluminum surface texture shifting subtly with XY */}
      <div
        className="w-40 h-40 rounded-full border border-zinc-700/60 bg-zinc-900/50 flex items-center justify-center shadow-inner"
        style={{
          boxShadow: spindleOn
            ? '0 0 40px rgba(56, 189, 248, 0.25)'
            : 'inset 0 0 25px rgba(0,0,0,0.6)',
        }}
      >
        <div
          className={`w-16 h-16 rounded-full border-2 flex items-center justify-center ${
            spindleOn
              ? 'border-sky-400 bg-sky-500/15 animate-spin'
              : 'border-zinc-600 bg-zinc-800/80'
          }`}
          style={{ animationDuration: '0.35s' }}
        >
          <div className="w-6 h-6 rounded-full bg-zinc-300 border border-zinc-500" />
        </div>
      </div>

      <div className="absolute bottom-2 left-3 font-mono text-[10px] text-zinc-400">
        WCS X{wcs[0].toFixed(2)} Y{wcs[1].toFixed(2)} Z{wcs[2].toFixed(2)} · {runState}
      </div>
    </div>
  );
}
