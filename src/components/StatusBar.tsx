import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { getToolMaterialStatus } from '../cam/autoSlice';

export function StatusBar() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);
  const presets = useCncStore((s) => s.presets);
  const operations = useCncStore((s) => s.operations);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const material = materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : null;

  const errors: string[] = [];
  if (partSize) {
    if (Math.abs(placement.offsetX) + partSize[0] / 2 > dims.width / 2 + 0.01) {
      errors.push('Part exceeds Stock X');
    }
    if (Math.abs(placement.offsetY) + partSize[1] / 2 > dims.depth / 2 + 0.01) {
      errors.push('Part exceeds Stock Y');
    }
    if (partSize[2] + stock.topOffsetZ > dims.thickness + 0.01) {
      errors.push('Part taller than Stock Z');
    }
  }
  if (
    stock.bedPositionX + dims.width > machine.workAreaX ||
    stock.bedPositionY + dims.depth > machine.workAreaY
  ) {
    errors.push('Stock exceeds WorkBee usable travel');
  }

  const missingProfileOps = operations.filter(
    (op) =>
      op.enabled &&
      !getToolMaterialStatus(presets, op.toolId, stock.materialId).hasMaterialProfile
  );

  return (
    <footer className="h-8 shrink-0 border-t border-zinc-800/90 bg-zinc-950 px-4 flex items-center justify-between text-[11px] text-zinc-400">
      <div className="flex items-center gap-4 min-w-0">
        {errors.length > 0 ? (
          <span className="flex items-center gap-1.5 text-red-400 font-medium truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {errors.join(' · ')}
          </span>
        ) : missingProfileOps.length > 0 ? (
          <span className="flex items-center gap-1.5 text-amber-300 font-medium truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {missingProfileOps.length} op{missingProfileOps.length === 1 ? '' : 's'} using tool with no {material.name} profile (fallback speeds)
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Ready — Inside Stock & WorkBee Travel · All Tool Profiles Matched
          </span>
        )}
      </div>

      <div className="flex items-center gap-4 font-mono shrink-0">
        <span>{material.name}</span>
        <span>
          Stock: {dims.width} × {dims.depth} × {dims.thickness} mm
        </span>
        <span>
          Z0: {stock.zOrigin === 'stock-top' ? 'Stock Top' : 'Spoilboard'}
        </span>
      </div>
    </footer>
  );
}
