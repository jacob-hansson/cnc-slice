import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Hand,
  OctagonX,
  Play,
  ShieldCheck,
  Sliders,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import { pollProbePinState } from '../cam/piBridgeClient';
import { PROBE_CORNER_META } from '../cam/probeMacro';

export type PendingProbeKind = 'z' | 'xyz';

interface ProbeTapTestModalProps {
  probeKind: PendingProbeKind | null;
  onAbort: () => void;
  onConfirmStart: (kind: PendingProbeKind) => void;
  onOpenSettings: () => void;
}

/** Plays a crisp, short continuity-meter beep using Web Audio API (zero external files) */
function playContinuityBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 200);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

export function ProbeTapTestModal({
  probeKind,
  onAbort,
  onConfirmStart,
  onOpenSettings,
}: ProbeTapTestModalProps) {
  const probeConfig = useCncStore((s) => s.probeConfig);
  const piConfig = useCncStore((s) => s.piConfig);
  const piStatus = useCncStore((s) => s.piStatus);

  const isLiveHardware =
    piConfig.mode === 'pi-live' && piStatus.state === 'online';

  const [isContact, setIsContact] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [sensorUnavailable, setSensorUnavailable] = useState(false);
  const [manualVerified, setManualVerified] = useState(false);
  const [rawSensorVal, setRawSensorVal] = useState<number | undefined>(undefined);

  const prevContactRef = useRef(false);

  // Reset state whenever modal opens for a new probe action
  useEffect(() => {
    if (!probeKind) return;
    setIsContact(false);
    setTapCount(0);
    setSensorUnavailable(false);
    setManualVerified(false);
    setRawSensorVal(undefined);
    prevContactRef.current = false;
  }, [probeKind]);

  const applyContactReading = useCallback(
    (triggered: boolean, rawVal?: number) => {
      setIsContact(triggered);
      setRawSensorVal(rawVal);
      if (triggered && !prevContactRef.current) {
        setTapCount((c) => c + 1);
        if (soundEnabled) {
          playContinuityBeep();
        }
      }
      prevContactRef.current = triggered;
    },
    [soundEnabled]
  );

  // Live hardware probe pin polling (every 150ms when connected to Raspberry Pi / Duet RRF)
  useEffect(() => {
    if (!probeKind || !isLiveHardware) return;
    let cancelled = false;
    let failStreak = 0;

    const tick = async () => {
      const reading = await pollProbePinState(
        piConfig.controllerUrl,
        piStatus.protocol
      );
      if (cancelled) return;
      if (reading.ok) {
        failStreak = 0;
        setSensorUnavailable(false);
        applyContactReading(reading.triggered, reading.rawValue);
      } else {
        failStreak += 1;
        if (failStreak >= 3) {
          setSensorUnavailable(true);
        }
      }
    };

    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 160);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    probeKind,
    isLiveHardware,
    piConfig.controllerUrl,
    piStatus.protocol,
    applyContactReading,
  ]);

  // Keyboard shortcuts: Esc aborts, Space simulates tap in Virtual Demo mode
  useEffect(() => {
    if (!probeKind) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onAbort();
      } else if (e.code === 'Space' && !isLiveHardware && !e.repeat) {
        e.preventDefault();
        applyContactReading(true, 1000);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isLiveHardware) {
        e.preventDefault();
        applyContactReading(false, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [probeKind, isLiveHardware, onAbort, applyContactReading]);

  if (!probeKind) return null;

  const cornerMeta = PROBE_CORNER_META[probeConfig.corner];
  const hasTapped = tapCount > 0;
  // Safe to proceed ONLY when verified AND circuit is currently OPEN (not shorted / still touching!)
  const readyToProbe =
    !isContact && (hasTapped || (sensorUnavailable && manualVerified));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
      onClick={onAbort}
    >
      <div
        className="w-[min(560px,95vw)] rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-900/75 px-5 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all ${
                isContact
                  ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.45)]'
                  : readyToProbe
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                  : 'border-amber-500/50 bg-amber-500/15 text-amber-400'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Probe Safety Tap-Test — Verify Before Moving!
              </h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {probeKind === 'xyz'
                  ? `XYZ Corner Probe (${cornerMeta.label}) · Block Z${probeConfig.zThickness}mm · XY ${probeConfig.xOffset}×${probeConfig.yOffset}mm · Bit Ø${probeConfig.bitDiameter}mm`
                  : `Z-Only Probe · Block Thickness Z=${probeConfig.zThickness}mm`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSoundEnabled((s) => !s)}
              className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              title={soundEnabled ? 'Mute contact beep' : 'Enable contact beep'}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              onClick={() => {
                onAbort();
                onOpenSettings();
              }}
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2 py-1.5 text-[11px] text-zinc-300 cursor-pointer"
              title="Change probe corner or block dimensions"
            >
              <Sliders className="w-3 h-3 text-amber-400" />
              Settings
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* LIVE CONTINUITY LIGHT-UP INDICATOR */}
          <div
            className={`relative rounded-2xl border-2 p-5 text-center transition-all duration-150 ${
              isContact
                ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_32px_rgba(16,185,129,0.4)] scale-[1.01]'
                : readyToProbe
                ? 'border-emerald-500/50 bg-emerald-950/25'
                : 'border-zinc-800 bg-zinc-900/70'
            }`}
          >
            {/* Status Pill */}
            <div className="flex items-center justify-center gap-2 mb-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold tracking-wider uppercase transition-all ${
                  isContact
                    ? 'border-emerald-300 bg-emerald-400 text-zinc-950 shadow-md'
                    : readyToProbe
                    ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isContact
                      ? 'bg-zinc-950 animate-ping'
                      : readyToProbe
                      ? 'bg-emerald-400'
                      : 'bg-zinc-600'
                  }`}
                />
                {isContact
                  ? 'CONTACT DETECTED — PROBE TRIGGERED!'
                  : readyToProbe
                  ? `PROBE VERIFIED (${tapCount} TAP${tapCount === 1 ? '' : 'S'}) · CIRCUIT OPEN`
                  : 'WAITING FOR TEST TAP · CIRCUIT OPEN'}
              </span>
            </div>

            {/* Visual Bit + Block Contact Schematic */}
            <div className="flex items-center justify-center py-1">
              <svg
                viewBox="0 0 260 88"
                className="w-64 h-22 select-none"
                role="img"
                aria-label="Touch probe tap test schematic"
              >
                {/* Spindle collet & bit */}
                <rect
                  x="114"
                  y="4"
                  width="32"
                  height="16"
                  rx="2"
                  fill="#334155"
                  stroke="#64748b"
                  strokeWidth="1.2"
                />
                <rect
                  x="124"
                  y="20"
                  width="12"
                  height="26"
                  rx="1"
                  fill={isContact ? '#6ee7b7' : '#cbd5e1'}
                  stroke={isContact ? '#34d399' : '#94a3b8'}
                  strokeWidth="1.2"
                />
                {/* Alligator clip wire */}
                <path
                  d="M 114 14 C 76 14, 62 28, 42 48"
                  fill="none"
                  stroke={isContact ? '#34d399' : '#f59e0b'}
                  strokeWidth="2.2"
                  strokeDasharray={isContact ? undefined : '4 3'}
                />
                <circle
                  cx="114"
                  cy="14"
                  r="4"
                  fill={isContact ? '#34d399' : '#f59e0b'}
                />
                <text
                  x="42"
                  y="32"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  CLIP
                </text>

                {/* Spark / Contact Halo when touched */}
                {isContact && (
                  <g>
                    <circle
                      cx="130"
                      cy="48"
                      r="14"
                      fill="#10b981"
                      fillOpacity="0.35"
                    />
                    <circle
                      cx="130"
                      cy="48"
                      r="6"
                      fill="#6ee7b7"
                    />
                  </g>
                )}

                {/* Touch Probe Block (lifts up to meet bit when touching!) */}
                <g
                  transform={`translate(0, ${isContact ? -8 : 0})`}
                  style={{ transition: 'transform 120ms ease-out' }}
                >
                  <rect
                    x="92"
                    y="56"
                    width="76"
                    height="22"
                    rx="3"
                    fill={isContact ? '#10b981' : '#f59e0b'}
                    fillOpacity={isContact ? '0.38' : '0.22'}
                    stroke={isContact ? '#34d399' : '#fbbf24'}
                    strokeWidth="2"
                  />
                  <text
                    x="130"
                    y="70"
                    textAnchor="middle"
                    fill={isContact ? '#d1fae5' : '#fde68a'}
                    fontSize="9"
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    TOUCH BLOCK
                  </text>
                  {/* Probe wire */}
                  <path
                    d="M 168 67 C 198 67, 206 58, 224 48"
                    fill="none"
                    stroke={isContact ? '#34d399' : '#38bdf8'}
                    strokeWidth="2.2"
                  />
                </g>

                <text
                  x="224"
                  y="38"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  SIGNAL
                </text>
              </svg>
            </div>

            {/* Live mode readout vs Virtual Demo interactive tap button */}
            {isLiveHardware ? (
              <div className="mt-2 space-y-2">
                <div className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 px-3 py-1 text-[11px] font-mono text-zinc-300">
                  <Zap
                    className={`w-3.5 h-3.5 ${
                      isContact ? 'text-emerald-400' : 'text-zinc-500'
                    }`}
                  />
                  Live CNC Sensor:{' '}
                  <strong
                    className={
                      isContact ? 'text-emerald-300' : 'text-zinc-200'
                    }
                  >
                    {isContact ? 'TRIGGERED (CLOSED)' : 'OPEN'}
                  </strong>
                  {rawSensorVal !== undefined && (
                    <span className="text-zinc-500">[{rawSensorVal}]</span>
                  )}
                </div>

                {sensorUnavailable && (
                  <div className="rounded-lg border border-amber-500/45 bg-amber-950/35 p-2.5 text-left text-[11px] text-amber-200 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Your Pi bridge isn&apos;t exposing live pin status at{' '}
                        <code className="font-mono text-amber-100">/api/probe</code> yet.
                        Tap the block to the bit and check the LED on your controller/probe plate!
                      </span>
                    </div>
                    <label className="flex items-center gap-2 text-amber-100 font-medium cursor-pointer pl-6">
                      <input
                        type="checkbox"
                        checked={manualVerified}
                        onChange={(e) => setManualVerified(e.target.checked)}
                        className="accent-emerald-400"
                      />
                      I tested the tap and verified the probe LED lights up
                    </label>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                <button
                  onPointerDown={() => applyContactReading(true, 1000)}
                  onPointerUp={() => applyContactReading(false, 0)}
                  onPointerLeave={() => {
                    if (isContact) applyContactReading(false, 0);
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-all cursor-pointer select-none ${
                    isContact
                      ? 'border-emerald-300 bg-emerald-400 text-zinc-950 scale-95 shadow-lg'
                      : 'border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                  {isContact
                    ? 'Touching Bit — Release Now!'
                    : 'Press & Hold: Simulate Tap Block to Bit (or Spacebar)'}
                </button>
                <div className="text-[10px] text-zinc-500">
                  Virtual Demo Mode — when connected to your Raspberry Pi / Duet, tapping your real block lights this up automatically!
                </div>
              </div>
            )}
          </div>

          {/* STUCK-CLOSED / SHORTED WARNING */}
          {isContact && (
            <div className="rounded-xl border border-amber-500/50 bg-amber-950/35 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Circuit currently closed!</strong> Pull the touch block away from the bit so the circuit returns to <strong>OPEN</strong> before starting.
              </span>
            </div>
          )}

          {/* Clear 3-Step Operator Checklist */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2 text-[11px]">
            <StepRow
              done={hasTapped}
              active={!hasTapped}
              step="1"
              text="Attach the alligator/magnet clip securely to the endmill or collet (clean bare metal — not anodized/coated)."
            />
            <StepRow
              done={hasTapped && !isContact}
              active={!hasTapped || isContact}
              step="2"
              text="Hold the touch block by hand and tap it to the bit tip — confirm the indicator above lights up GREEN, then pull away."
            />
            <StepRow
              done={false}
              active={readyToProbe}
              step="3"
              text={
                probeKind === 'xyz'
                  ? `Place the block snugly on the ${cornerMeta.label} corner of your stock and position the bit ~5–10 mm above the touch pad.`
                  : 'Lay the touch block flat on top of your stock and position the bit ~5–10 mm above it.'
              }
            />
          </div>
        </div>

        {/* Footer Actions: Big ABORT vs CONFIRM & PROBE */}
        <div className="flex items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-900/75 px-5 py-3.5">
          <button
            onClick={onAbort}
            className="flex items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-950/40 hover:bg-red-500/25 px-4 py-2.5 text-xs font-bold text-red-300 cursor-pointer transition-colors"
          >
            <OctagonX className="w-4 h-4" />
            Abort (Don&apos;t Move)
          </button>

          <button
            onClick={() => onConfirmStart(probeKind)}
            disabled={!readyToProbe}
            className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-all ${
              readyToProbe
                ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-md cursor-pointer'
                : 'border border-zinc-800 bg-zinc-900 text-zinc-500 cursor-not-allowed'
            }`}
          >
            {readyToProbe ? (
              <>
                <Play className="w-4 h-4 fill-current" />
                It&apos;s OK — Start {probeKind === 'xyz' ? `XYZ (${cornerMeta.short})` : 'Z'} Probe
              </>
            ) : isContact ? (
              'Release Touch Block First…'
            ) : (
              'Tap Block to Bit to Unlock…'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function StepRow({
  step,
  done,
  active,
  text,
}: {
  step: string;
  done: boolean;
  active: boolean;
  text: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
          done
            ? 'bg-emerald-500 text-zinc-950'
            : active
            ? 'bg-sky-500/25 border border-sky-400 text-sky-300'
            : 'bg-zinc-800 text-zinc-500'
        }`}
      >
        {done ? <CheckCircle2 className="w-3 h-3" /> : step}
      </div>
      <span
        className={
          done
            ? 'text-emerald-300/90'
            : active
            ? 'text-zinc-200 font-medium'
            : 'text-zinc-500'
        }
      >
        {text}
      </span>
    </div>
  );
}
