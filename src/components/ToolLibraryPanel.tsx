import { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import type { OperationType } from '../types/cam';

export function ToolLibraryPanel() {
  const tools = useCncStore((s) => s.tools);
  const materials = useCncStore((s) => s.materials);
  const presets = useCncStore((s) => s.presets);
  const stockMaterialId = useCncStore((s) => s.stock.materialId);

  const addTool = useCncStore((s) => s.addTool);
  const updateTool = useCncStore((s) => s.updateTool);
  const deleteTool = useCncStore((s) => s.deleteTool);
  const upsertPreset = useCncStore((s) => s.upsertPreset);
  const deletePreset = useCncStore((s) => s.deletePreset);
  const resetLibraryDefaults = useCncStore((s) => s.resetLibraryDefaults);

  const [filterMatId, setFilterMatId] = useState(stockMaterialId);

  const handleAddTool = () => {
    addTool({
      name: '4mm 1-Flute Carbide',
      type: 'flat-endmill',
      diameter: 4.0,
      flutes: 1,
      fluteLength: 16,
      shankDiameter: 4.0,
    });
  };

  const handleAddPreset = () => {
    const firstTool = tools[0];
    if (!firstTool) return;
    upsertPreset({
      id: `preset-${Date.now()}`,
      materialId: filterMatId,
      toolId: firstTool.id,
      operation: 'contour',
      rpm: 18000,
      feedRate: 900,
      plungeRate: 250,
      rampAngleDeg: 2.0,
      stepdown: 0.5,
      stepoverPct: 35,
      finishingAllowance: 0.1,
      climbMilling: true,
    });
  };

  const visiblePresets = presets.filter((p) => p.materialId === filterMatId);

  return (
    <div className="space-y-4">
      {/* Tool List */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Endmills ({tools.length})
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={handleAddTool}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-0.5 text-[10px] text-sky-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Tool
            </button>
            <button
              onClick={resetLibraryDefaults}
              title="Reset tools & presets to WorkBee defaults"
              className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {tools.map((t) => (
            <div
              key={t.id}
              className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 space-y-2"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={t.name}
                  onChange={(e) => updateTool(t.id, { name: e.target.value })}
                  className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs font-medium text-zinc-100 focus:border-sky-500 focus:outline-none"
                />
                {tools.length > 1 && (
                  <button
                    onClick={() => deleteTool(t.id)}
                    className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                    title="Delete tool"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <SmallNum
                  label="Dia (mm)"
                  value={t.diameter}
                  step={0.125}
                  onChange={(v) => updateTool(t.id, { diameter: Math.max(0.5, v) })}
                />
                <SmallNum
                  label="Flutes"
                  value={t.flutes}
                  step={1}
                  onChange={(v) => updateTool(t.id, { flutes: Math.max(1, Math.round(v)) })}
                />
                <SmallNum
                  label="LOC (mm)"
                  value={t.fluteLength}
                  step={1}
                  onChange={(v) => updateTool(t.id, { fluteLength: Math.max(2, v) })}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Material Cut Recipes */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Material Cut Recipes
          </h2>
          <button
            onClick={handleAddPreset}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-0.5 text-[10px] text-amber-300 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add Recipe
          </button>
        </div>

        <select
          value={filterMatId}
          onChange={(e) => setFilterMatId(e.target.value)}
          className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
        >
          {materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>

        {visiblePresets.length === 0 ? (
          <p className="text-[11px] text-zinc-500 rounded-lg border border-dashed border-zinc-800 p-3 text-center">
            No custom recipes for this material yet (Auto-Slice uses safe fallback speeds).
          </p>
        ) : (
          <div className="space-y-2">
            {visiblePresets.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 space-y-2 text-[11px]"
              >
                <div className="flex items-center gap-1.5">
                  <select
                    value={p.operation}
                    onChange={(e) =>
                      upsertPreset({ ...p, operation: e.target.value as OperationType })
                    }
                    className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[10px] uppercase font-semibold text-amber-300"
                  >
                    <option value="facing">Facing</option>
                    <option value="pocket">Pocket</option>
                    <option value="bore">Bore</option>
                    <option value="contour">Contour</option>
                  </select>
                  <select
                    value={p.toolId}
                    onChange={(e) => upsertPreset({ ...p, toolId: e.target.value })}
                    className="flex-1 min-w-0 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[10px] text-zinc-200"
                  >
                    {tools.map((t) => (
                      <option key={t.id} value={t.id}>
                        Ø{t.diameter} {t.name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => deletePreset(p.id)}
                    className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <SmallNum
                    label="RPM"
                    value={p.rpm}
                    step={500}
                    onChange={(v) => upsertPreset({ ...p, rpm: v })}
                  />
                  <SmallNum
                    label="Feed"
                    value={p.feedRate}
                    step={50}
                    onChange={(v) => upsertPreset({ ...p, feedRate: v })}
                  />
                  <SmallNum
                    label="DoC mm"
                    value={p.stepdown}
                    step={0.1}
                    onChange={(v) => upsertPreset({ ...p, stepdown: Math.max(0.05, v) })}
                  />
                  <SmallNum
                    label="Plunge"
                    value={p.plungeRate}
                    step={25}
                    onChange={(v) => upsertPreset({ ...p, plungeRate: v })}
                  />
                  <SmallNum
                    label="WoC %"
                    value={p.stepoverPct}
                    step={5}
                    onChange={(v) => upsertPreset({ ...p, stepoverPct: v })}
                  />
                  <SmallNum
                    label="Finish"
                    value={p.finishingAllowance}
                    step={0.05}
                    onChange={(v) => upsertPreset({ ...p, finishingAllowance: Math.max(0, v) })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="text-[10px] text-zinc-500">
          Saved automatically in your browser. Click Auto-Slice to apply updated recipes.
        </p>
      </section>
    </div>
  );
}

function SmallNum({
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
