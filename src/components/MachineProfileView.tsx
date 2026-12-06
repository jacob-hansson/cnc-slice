import { ArrowLeft, Cpu, Gauge, ShieldCheck, Wrench } from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import type { ControllerDialect } from '../types/cam';

/**
 * Dedicated full-screen Machine Profile workspace (accessible via Top Bar Library/Setup menu).
 */
export function MachineProfileView() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const setActiveMachine = useCncStore((s) => s.setActiveMachine);
  const updateActiveMachine = useCncStore((s) => s.updateActiveMachine);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];

  return (
    <div className="flex flex-1 min-h-0 bg-zinc-950 text-zinc-100">
      {/* Left Machine Presets */}
      <aside className="w-[320px] shrink-0 border-r border-zinc-800/90 flex flex-col">
        <div className="p-3.5 border-b border-zinc-800/90 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            CNC Machine Profiles
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {machines.map((m) => {
            const active = m.id === machine.id;
            return (
              <button
                key={m.id}
                onClick={() => setActiveMachine(m.id)}
                className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
                  active
                    ? 'border-sky-500/70 bg-sky-500/10'
                    : 'border-zinc-800/90 bg-zinc-900/50 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-100">{m.name}</div>
                <div className="mt-1 text-[10px] font-mono text-zinc-400">
                  Travel: {m.workAreaX} × {m.workAreaY} × {m.workAreaZ} mm
                </div>
                <div className="mt-0.5 text-[10px] text-sky-400">
                  {m.spindleMode === 'vfd-pwm'
                    ? 'VFD / PWM Spindle (M3/M5)'
                    : 'Manual Router (No M3/M5)'}
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-3 border-t border-zinc-800/90 bg-zinc-900/40">
          <button
            onClick={() => setActiveWorkspace('slicer')}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 py-2 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Slicer
          </button>
        </div>
      </aside>

      {/* Main Machine Configuration */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl space-y-6">
          <div>
            <h1 className="text-xl font-bold text-zinc-100">{machine.name}</h1>
            <p className="text-xs text-zinc-400 mt-1">
              Configure your WorkBee travel envelope, probe block thickness, retract heights, and spindle control dialect.
            </p>
          </div>

          <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 space-y-4">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Work Area & Safety Limits
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              <MachNum
                label="Usable Travel X"
                unit="mm"
                value={machine.workAreaX}
                step={10}
                onChange={(v) => updateActiveMachine({ workAreaX: Math.max(100, v) })}
              />
              <MachNum
                label="Usable Travel Y"
                unit="mm"
                value={machine.workAreaY}
                step={10}
                onChange={(v) => updateActiveMachine({ workAreaY: Math.max(100, v) })}
              />
              <MachNum
                label="Usable Travel Z"
                unit="mm"
                value={machine.workAreaZ}
                step={5}
                onChange={(v) => updateActiveMachine({ workAreaZ: Math.max(20, v) })}
              />
              <MachNum
                label="Outer Frame X"
                unit="mm"
                value={machine.frameX}
                step={10}
                onChange={(v) => updateActiveMachine({ frameX: Math.max(100, v) })}
              />
              <MachNum
                label="Outer Frame Y"
                unit="mm"
                value={machine.frameY}
                step={10}
                onChange={(v) => updateActiveMachine({ frameY: Math.max(100, v) })}
              />
              <MachNum
                label="Probe Block Z"
                unit="mm"
                value={machine.probeThickness}
                step={0.5}
                onChange={(v) => updateActiveMachine({ probeThickness: Math.max(1, v) })}
              />
              <MachNum
                label="Safe Retract Z"
                unit="mm"
                value={machine.safeZ}
                step={1}
                onChange={(v) => updateActiveMachine({ safeZ: Math.max(2, v) })}
              />
              <MachNum
                label="Clearance Z"
                unit="mm"
                value={machine.clearanceZ}
                step={1}
                onChange={(v) => updateActiveMachine({ clearanceZ: Math.max(1, v) })}
              />
            </div>
          </section>

          <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 space-y-4">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Gauge className="w-3.5 h-3.5 text-amber-400" />
              Spindle & Post-Processor Dialect
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => updateActiveMachine({ spindleMode: 'manual-router' })}
                className={`rounded-xl border p-3 text-left cursor-pointer transition-colors ${
                  machine.spindleMode === 'manual-router'
                    ? 'border-sky-500/60 bg-sky-500/15'
                    : 'border-zinc-800 bg-zinc-950'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-100">
                  Manual Router (Makita)
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  Omits M3/M5, emits RPM dial reminder comment (matches pocket6mm.nc).
                </div>
              </button>
              <button
                onClick={() => updateActiveMachine({ spindleMode: 'vfd-pwm' })}
                className={`rounded-xl border p-3 text-left cursor-pointer transition-colors ${
                  machine.spindleMode === 'vfd-pwm'
                    ? 'border-sky-500/60 bg-sky-500/15'
                    : 'border-zinc-800 bg-zinc-950'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-100">
                  VFD / PWM Spindle (G-Penny 2.2 kW)
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  Emits M3 S&lt;rpm&gt;, spin-up dwell (G4 P), and M5 spindle stops.
                </div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="flex items-center gap-1 text-[10px] text-zinc-400 mb-1">
                  <Wrench className="w-3 h-3" />
                  G-Code Dialect
                </label>
                <select
                  value={machine.dialect}
                  onChange={(e) =>
                    updateActiveMachine({
                      dialect: e.target.value as ControllerDialect,
                    })
                  }
                  className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="workbee-rrf">WorkBee (Duet RRF / Generic)</option>
                  <option value="grbl">GRBL / BlackBox</option>
                </select>
              </div>
              <MachNum
                label="Max Spindle RPM"
                unit="RPM"
                value={machine.maxRpm}
                step={1000}
                onChange={(v) => updateActiveMachine({ maxRpm: Math.max(3000, v) })}
              />
              <MachNum
                label="VFD Spin-Up Dwell"
                unit="sec"
                value={machine.spindleSpinupSec}
                step={1}
                onChange={(v) => updateActiveMachine({ spindleSpinupSec: Math.max(0, v) })}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function MachNum({
  label,
  unit,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <label className="block text-[10px] text-zinc-400 mb-1 truncate">{label}</label>
      <div className="relative flex items-center">
        <input
          type="number"
          value={value}
          step={step}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-full rounded-md border border-zinc-800 bg-zinc-950 pl-2.5 pr-10 py-1.5 text-xs font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2 text-[10px] text-zinc-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
