import { Check, Link2, MousePointerClick, Trash2 } from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import { stitchSelectedEdges } from '../cam/edgeExtractor';
import type { ContourSide } from '../types/cam';

/**
 * Floating Fusion-style HUD at the top of the 3D viewport while manually picking edges or chains.
 */
export function EdgePickerHud() {
  const pickingOpId = useCncStore((s) => s.pickingOpId);
  const pickChainMode = useCncStore((s) => s.pickChainMode);
  const operations = useCncStore((s) => s.operations);
  const selectableEdges = useCncStore((s) => s.selectableEdges);

  const setPickChainMode = useCncStore((s) => s.setPickChainMode);
  const updateOperation = useCncStore((s) => s.updateOperation);
  const clearPickedEdges = useCncStore((s) => s.clearPickedEdges);
  const stopEdgePicking = useCncStore((s) => s.stopEdgePicking);

  if (!pickingOpId) return null;
  const op = operations.find((o) => o.id === pickingOpId);
  if (!op) return null;

  const stitched = stitchSelectedEdges(selectableEdges, op.selectedEdgeIds);
  const closedCount = stitched.filter((s) => s.closed).length;
  const openCount = stitched.filter((s) => !s.closed).length;

  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2.5 rounded-xl border border-sky-500/60 bg-zinc-950/92 px-3.5 py-2 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-500/20 text-sky-400">
          <MousePointerClick className="w-3.5 h-3.5" />
        </span>
        <div className="leading-tight">
          <div className="text-xs font-semibold text-zinc-100">
            Select Edges: <span className="text-sky-300">{op.name}</span>
          </div>
          <div className="text-[10px] text-zinc-400">
            {op.selectedEdgeIds.length === 0
              ? 'Click edges on the 3D part below'
              : `${op.selectedEdgeIds.length} edge${
                  op.selectedEdgeIds.length === 1 ? '' : 's'
                } (${closedCount} closed chain${closedCount === 1 ? '' : 's'}, ${openCount} open path${
                  openCount === 1 ? '' : 's'
                })`}
          </div>
        </div>
      </div>

      {/* Chain vs Single-Side Toggle */}
      <label className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 cursor-pointer">
        <input
          type="checkbox"
          checked={pickChainMode}
          onChange={(e) => setPickChainMode(e.target.checked)}
          className="accent-sky-400"
        />
        <Link2 className="w-3 h-3 text-sky-400" />
        Chain
      </label>

      {/* Side compensation for Contours */}
      {op.type === 'contour' && (
        <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[10px]">
          {(['outside', 'inside', 'center'] as ContourSide[]).map((side) => (
            <button
              key={side}
              onClick={() => updateOperation(op.id, { contourSide: side })}
              className={`rounded px-2 py-0.5 capitalize font-medium cursor-pointer transition-colors ${
                op.contourSide === side
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {side}
            </button>
          ))}
        </div>
      )}

      {/* Clear & Done */}
      <div className="flex items-center gap-1.5">
        {op.selectedEdgeIds.length > 0 && (
          <button
            onClick={() => clearPickedEdges(op.id)}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        )}
        <button
          onClick={stopEdgePicking}
          className="flex items-center gap-1 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1 text-[11px] font-semibold text-zinc-950 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          Done
        </button>
      </div>
    </div>
  );
}
