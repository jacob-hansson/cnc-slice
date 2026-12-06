import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  approvalKey,
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { getToolMaterialStatus } from '../cam/autoSlice';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';

export function StatusBar() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);
  const presets = useCncStore((s) => s.presets);
  const approvedDefaults = useCncStore((s) => s.approvedDefaults);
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
  const stockCx = stock.bedPositionX + dims.width / 2;
  const stockCy = stock.bedPositionY + dims.depth / 2;
  const stockRad = ((stock.rotationZ || 0) * Math.PI) / 180;
  const stockHalfW =
    (dims.width * Math.abs(Math.cos(stockRad)) +
      dims.depth * Math.abs(Math.sin(stockRad))) /
    2;
  const stockHalfH =
    (dims.width * Math.abs(Math.sin(stockRad)) +
      dims.depth * Math.abs(Math.cos(stockRad))) /
    2;
  if (
    stockCx - stockHalfW < -0.1 ||
    stockCy - stockHalfH < -0.1 ||
    stockCx + stockHalfW > machine.workAreaX + 0.1 ||
    stockCy + stockHalfH > machine.workAreaY + 0.1
  ) {
    errors.push('Stock exceeds WorkBee usable travel');
  }

  const unconfirmedMissingOps = operations.filter(
    (op) =>
      op.enabled &&
      !getToolMaterialStatus(presets, op.toolId, stock.materialId).hasMaterialProfile &&
      !approvedDefaults[approvalKey(op.toolId, stock.materialId)]
  );

  const approvedDefaultOps = operations.filter(
    (op) =>
      op.enabled &&
      !getToolMaterialStatus(presets, op.toolId, stock.materialId).hasMaterialProfile &&
      Boolean(approvedDefaults[approvalKey(op.toolId, stock.materialId)])
  );

  return (
    <footer className="h-8 shrink-0 border-t border-zinc-800/90 bg-zinc-950 px-4 flex items-center justify-between text-[11px] text-zinc-400">
      <div className="flex items-center gap-4 min-w-0">
        {errors.length > 0 ? (
          <span className="flex items-center gap-1.5 text-red-400 font-medium truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {errors.join(' · ')}
          </span>
        ) : unconfirmedMissingOps.length > 0 ? (
          <span className="flex items-center gap-1.5 text-amber-300 font-medium truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {unconfirmedMissingOps.length} op
            {unconfirmedMissingOps.length === 1 ? '' : 's'} missing {material.name} tool profile
          </span>
        ) : approvedDefaultOps.length > 0 ? (
          <span className="flex items-center gap-1.5 text-sky-300 font-medium truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Ready — Using {material.name} general defaults on {approvedDefaultOps.length} op
            {approvedDefaultOps.length === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium truncate">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Ready — Inside Stock & WorkBee Travel · All Tool Profiles Matched
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 font-mono shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <MaterialSwatchIcon material={material} size={18} />
          <span>{material.name}</span>
        </span>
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
