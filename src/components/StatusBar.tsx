import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';

export function StatusBar() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : null;

  const warnings: string[] = [];
  if (partSize) {
    if (Math.abs(placement.offsetX) + partSize[0] / 2 > dims.width / 2 + 0.01) {
      warnings.push('Part exceeds Stock X');
    }
    if (Math.abs(placement.offsetY) + partSize[1] / 2 > dims.depth / 2 + 0.01) {
      warnings.push('Part exceeds Stock Y');
    }
    if (partSize[2] + stock.topOffsetZ > dims.thickness + 0.01) {
      warnings.push('Part taller than Stock Z');
    }
  }
  if (
    stock.bedPositionX + dims.width > machine.workAreaX ||
    stock.bedPositionY + dims.depth > machine.workAreaY
  ) {
    warnings.push('Stock exceeds WorkBee usable travel');
  }

  return (
    <footer className="h-8 shrink-0 border-t border-zinc-800/90 bg-zinc-950 px-4 flex items-center justify-between text-[11px] text-zinc-400">
      <div className="flex items-center gap-4">
        {warnings.length === 0 ? (
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Ready — Inside Stock & WorkBee Travel
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-red-400 font-medium">
            <AlertTriangle className="w-3.5 h-3.5" />
            {warnings.join(' · ')}
          </span>
        )}
      </div>

      <div className="flex items-center gap-4 font-mono">
        <span>
          Stock: {dims.width} × {dims.depth} × {dims.thickness} mm
        </span>
        <span>
          Z0: {stock.zOrigin === 'stock-top' ? 'Stock Top' : 'Spoilboard'}
        </span>
        <span>Safe Z: +{machine.safeZ} mm</span>
      </div>
    </footer>
  );
}
