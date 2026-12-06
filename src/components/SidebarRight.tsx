import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  Plus,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import type { CamOperation, OperationType } from '../types/cam';

function formatTime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

const OP_BADGE: Record<OperationType, string> = {
  facing: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  pocket: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  bore: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  contour: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
};

export function SidebarRight() {
  const [expandedOpId, setExpandedOpId] = useState<string | null>(null);

  const part = useCncStore((s) => s.part);
  const tools = useCncStore((s) => s.tools);
  const features = useCncStore((s) => s.features);
  const operations = useCncStore((s) => s.operations);
  const primaryToolId = useCncStore((s) => s.primaryToolId);
  const detailToolId = useCncStore((s) => s.detailToolId);
  const sliceResult = useCncStore((s) => s.sliceResult);
  const selectedOpId = useCncStore((s) => s.selectedOpId);

  const setPrimaryToolId = useCncStore((s) => s.setPrimaryToolId);
  const setDetailToolId = useCncStore((s) => s.setDetailToolId);
  const runAutoSlice = useCncStore((s) => s.runAutoSlice);
  const addOperation = useCncStore((s) => s.addOperation);
  const updateOperation = useCncStore((s) => s.updateOperation);
  const applyPresetToOperation = useCncStore((s) => s.applyPresetToOperation);
  const deleteOperation = useCncStore((s) => s.deleteOperation);
  const moveOperation = useCncStore((s) => s.moveOperation);
  const setSelectedOpId = useCncStore((s) => s.setSelectedOpId);
  const setShowGcodeModal = useCncStore((s) => s.setShowGcodeModal);

  const handleDownloadGcode = () => {
    if (!sliceResult) return;
    const baseName = (part?.name ?? 'cnc_slice')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    const blob = new Blob([sliceResult.gcode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_workbee.nc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="w-[330px] shrink-0 border-l border-zinc-800/90 bg-zinc-950 flex flex-col h-full">
      {/* Auto-Slice Header Card */}
      <div className="p-3.5 border-b border-zinc-800/90 bg-zinc-900/40 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Auto-Slice (2.5D Plate)
          </span>
          <span className="text-[10px] font-mono text-zinc-500">
            {features.length} features found
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">Primary Tool</label>
            <select
              value={primaryToolId}
              onChange={(e) => setPrimaryToolId(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
            >
              {tools.map((t) => (
                <option key={t.id} value={t.id}>
                  Ø{t.diameter} {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">
              Small Holes Tool
            </label>
            <select
              value={detailToolId ?? ''}
              onChange={(e) => setDetailToolId(e.target.value || null)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">None (Single Tool)</option>
              {tools.map((t) => (
                <option key={t.id} value={t.id}>
                  Ø{t.diameter} {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          onClick={runAutoSlice}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs py-2 px-3 transition-colors cursor-pointer shadow-sm"
        >
          <Wand2 className="w-3.5 h-3.5" />
          Auto-Slice Plate
        </button>
      </div>

      {/* Add Operation Bar */}
      <div className="px-3.5 py-2 border-b border-zinc-800/80 flex items-center justify-between gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Operations ({operations.length})
        </span>
        <div className="flex items-center gap-1">
          {(['facing', 'pocket', 'bore', 'contour'] as OperationType[]).map((t) => (
            <button
              key={t}
              onClick={() => addOperation(t)}
              className="flex items-center gap-0.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 capitalize cursor-pointer"
              title={`Add ${t} operation`}
            >
              <Plus className="w-2.5 h-2.5" />
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Operation Stack */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {sliceResult && sliceResult.warnings.length > 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/35 p-2.5 text-[11px] text-amber-200 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Toolpath Warnings
            </div>
            {sliceResult.warnings.map((w, i) => (
              <p key={i} className="leading-snug text-amber-200/90">
                • {w}
              </p>
            ))}
          </div>
        )}

        {operations.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
            No operations yet. Click <span className="text-sky-400">Auto-Slice Plate</span> or add an operation above.
          </div>
        ) : (
          operations.map((op, idx) => {
            const tp = sliceResult?.toolpaths.find((t) => t.operationId === op.id);
            const tool = tools.find((t) => t.id === op.toolId);
            const isExpanded = expandedOpId === op.id;
            const isSelected = selectedOpId === op.id;

            return (
              <div
                key={op.id}
                className={`rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-sky-500/60 bg-zinc-900/95'
                    : 'border-zinc-800/90 bg-zinc-900/55'
                }`}
              >
                {/* Header Row */}
                <div
                  className="flex items-center gap-2 p-2.5 cursor-pointer"
                  onClick={() => {
                    const nextExp = isExpanded ? null : op.id;
                    setExpandedOpId(nextExp);
                    setSelectedOpId(nextExp);
                  }}
                >
                  <input
                    type="checkbox"
                    checked={op.enabled}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateOperation(op.id, { enabled: e.target.checked })
                    }
                    className="accent-sky-400 cursor-pointer"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${OP_BADGE[op.type]}`}
                      >
                        {op.type}
                      </span>
                      <span className="text-xs font-medium text-zinc-100 truncate">
                        {op.name}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-400 font-mono">
                      <span>Ø{tool?.diameter ?? '?'}mm</span>
                      <span>·</span>
                      <span>DoC {op.stepdown}</span>
                      <span>·</span>
                      <span>F{op.feedRate}</span>
                      {tp && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-400">
                            {formatTime(tp.estimatedTimeSec)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Reorder & Delete */}
                  <div
                    className="flex items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => moveOperation(op.id, -1)}
                      disabled={idx === 0}
                      className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => moveOperation(op.id, 1)}
                      disabled={idx === operations.length - 1}
                      className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteOperation(op.id)}
                      className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                      title="Delete operation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Expanded Editor */}
                {isExpanded && (
                  <OperationEditor
                    op={op}
                    tools={tools}
                    features={features}
                    onChange={(patch) => updateOperation(op.id, patch)}
                    onSelectTool={(toolId) => applyPresetToOperation(op.id, toolId)}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* G-code Export Footer */}
      <div className="p-3.5 border-t border-zinc-800/90 bg-zinc-900/50 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-zinc-400">Est. Cut Time</span>
          <span className="text-zinc-100 font-semibold">
            {sliceResult ? formatTime(sliceResult.totalTimeSec) : '—'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-zinc-400">Toolpath Moves</span>
          <span className="text-zinc-300">
            {sliceResult ? sliceResult.totalMoves.toLocaleString() : 0}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            onClick={() => setShowGcodeModal(true)}
            disabled={!sliceResult || sliceResult.totalMoves === 0}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-200 text-xs font-medium py-2 px-2.5 transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            View G-Code
          </button>
          <button
            onClick={handleDownloadGcode}
            disabled={!sliceResult || sliceResult.totalMoves === 0}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold py-2 px-2.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export .nc
          </button>
        </div>
      </div>
    </aside>
  );
}

function OperationEditor({
  op,
  tools,
  features,
  onChange,
  onSelectTool,
}: {
  op: CamOperation;
  tools: ReturnType<typeof useCncStore.getState>['tools'];
  features: ReturnType<typeof useCncStore.getState>['features'];
  onChange: (patch: Partial<CamOperation>) => void;
  onSelectTool: (toolId: string) => void;
}) {
  const compatibleFeatures = features.filter((f) => {
    if (op.type === 'contour') return f.kind === 'outer-contour';
    if (op.type === 'bore') return f.kind === 'bore';
    if (op.type === 'pocket') return f.kind === 'pocket' || f.kind === 'bore';
    return false;
  });

  const toggleFeature = (fid: string) => {
    const exists = op.featureIds.includes(fid);
    const next = exists
      ? op.featureIds.filter((id) => id !== fid)
      : [...op.featureIds, fid];
    onChange({ featureIds: next });
  };

  return (
    <div className="border-t border-zinc-800/80 px-2.5 py-2.5 space-y-2.5 text-[11px]">
      {/* Tool picker (auto-loads preset!) */}
      <div>
        <label className="block text-[10px] text-zinc-400 mb-1">
          Tool (auto-applies Material recipe)
        </label>
        <select
          value={op.toolId}
          onChange={(e) => onSelectTool(e.target.value)}
          className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
        >
          {tools.map((t) => (
            <option key={t.id} value={t.id}>
              Ø{t.diameter}mm — {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Cut parameters */}
      <div className="grid grid-cols-3 gap-1.5">
        <MiniNum label="RPM" value={op.rpm} step={500} onChange={(v) => onChange({ rpm: v })} />
        <MiniNum
          label="Feed mm/m"
          value={op.feedRate}
          step={50}
          onChange={(v) => onChange({ feedRate: v })}
        />
        <MiniNum
          label="Plunge"
          value={op.plungeRate}
          step={25}
          onChange={(v) => onChange({ plungeRate: v })}
        />
        <MiniNum
          label="Stepdown"
          value={op.stepdown}
          step={0.1}
          onChange={(v) => onChange({ stepdown: Math.max(0.05, v) })}
        />
        <MiniNum
          label="Stepover %"
          value={op.stepoverPct}
          step={5}
          onChange={(v) => onChange({ stepoverPct: Math.min(95, Math.max(5, v)) })}
        />
        <MiniNum
          label="Ramp °"
          value={op.rampAngleDeg}
          step={0.5}
          onChange={(v) => onChange({ rampAngleDeg: Math.max(0.5, v) })}
        />
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <MiniNum
          label="Finish Pass (mm)"
          value={op.finishingAllowance}
          step={0.05}
          onChange={(v) => onChange({ finishingAllowance: Math.max(0, v) })}
        />
        <MiniNum
          label="Thru-Cut Extra (mm)"
          value={op.throughCutExtra}
          step={0.1}
          onChange={(v) => onChange({ throughCutExtra: Math.max(0, v) })}
        />
      </div>

      {/* Tabs section for contour */}
      {op.type === 'contour' && (
        <div className="rounded border border-zinc-800 bg-zinc-950/70 p-2 space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-medium text-fuchsia-300">Holding Tabs</span>
            <input
              type="checkbox"
              checked={op.tabsEnabled}
              onChange={(e) => onChange({ tabsEnabled: e.target.checked })}
              className="accent-fuchsia-400"
            />
          </label>
          {op.tabsEnabled && (
            <div className="grid grid-cols-3 gap-1.5">
              <MiniNum
                label="Count"
                value={op.tabCount}
                step={1}
                onChange={(v) => onChange({ tabCount: Math.max(1, Math.round(v)) })}
              />
              <MiniNum
                label="Width mm"
                value={op.tabWidth}
                step={1}
                onChange={(v) => onChange({ tabWidth: Math.max(2, v) })}
              />
              <MiniNum
                label="Height mm"
                value={op.tabHeight}
                step={0.5}
                onChange={(v) => onChange({ tabHeight: Math.max(0.5, v) })}
              />
            </div>
          )}
        </div>
      )}

      {/* Feature selector */}
      {op.type !== 'facing' && compatibleFeatures.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] text-zinc-400">Target Features</div>
          <div className="max-h-28 overflow-y-auto space-y-1 rounded border border-zinc-800/80 bg-zinc-950/60 p-1.5">
            {compatibleFeatures.map((f) => (
              <label
                key={f.id}
                className="flex items-center gap-1.5 text-[10px] text-zinc-300 cursor-pointer hover:text-white"
              >
                <input
                  type="checkbox"
                  checked={op.featureIds.includes(f.id)}
                  onChange={() => toggleFeature(f.id)}
                  className="accent-sky-400"
                />
                <span className="truncate">{f.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MiniNum({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="block text-[9px] text-zinc-500 mb-0.5 truncate">{label}</label>
      <input
        type="number"
        value={value}
        step={step}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          if (!Number.isNaN(parsed)) onChange(parsed);
        }}
        className="w-full rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px] font-mono text-zinc-100 focus:border-sky-500 focus:outline-none"
      />
    </div>
  );
}
