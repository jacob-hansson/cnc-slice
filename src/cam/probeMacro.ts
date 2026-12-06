import type { ControllerDialect } from '../types/cam';

export type ProbeCorner = 'front-left' | 'front-right' | 'rear-left' | 'rear-right';

export interface ProbeConfig {
  /** Height from stock top to top surface of probe plate (mm) */
  zThickness: number;
  /** X-axis corner lip wall thickness/offset from stock edge to probe outer wall (mm) */
  xOffset: number;
  /** Y-axis corner lip wall thickness/offset from stock edge to probe outer wall (mm) */
  yOffset: number;
  /** Which corner of the stock the XYZ probe block sits on */
  corner: ProbeCorner;
  /** Diameter of the bit/dowel currently in the spindle for XY radius compensation (mm) */
  bitDiameter: number;
  /** Initial fast probe feedrate (mm/min) */
  fastFeed: number;
  /** Second slow latch probe feedrate when double-tap is enabled (mm/min) */
  slowFeed: number;
  /** Enable fast seek + 2mm retract + slow precision latch */
  doubleTap: boolean;
  /** Maximum probe travel distance before erroring (mm) */
  maxTravel: number;
  /** Safe Z retract height above probe block top after probing (mm) */
  retractZ: number;
  /** How far below the block top surface to drop when probing X and Y side walls (mm) */
  sideDropZ: number;
  /** Prompt operator for a live touch-block continuity tap test before moving the CNC (strongly recommended!) */
  requireTapTest: boolean;
}

export const DEFAULT_PROBE_CONFIG: ProbeConfig = {
  zThickness: 19,
  xOffset: 10,
  yOffset: 10,
  corner: 'front-left',
  bitDiameter: 6,
  fastFeed: 100,
  slowFeed: 25,
  doubleTap: true,
  maxTravel: 25,
  retractZ: 10,
  sideDropZ: 5,
  requireTapTest: true,
};

export interface ProbeHardwarePreset {
  id: string;
  label: string;
  note: string;
  patch: Partial<ProbeConfig>;
}

export const PROBE_PRESETS: ProbeHardwarePreset[] = [
  {
    id: 'ooznest-xyz',
    label: 'Ooznest WorkBee XYZ',
    note: 'Z 19mm · XY 10×10mm',
    patch: { zThickness: 19, xOffset: 10, yOffset: 10, sideDropZ: 5 },
  },
  {
    id: 'openbuilds-xyz',
    label: 'OpenBuilds XYZ Plus',
    note: 'Z 9mm · XY 10×10mm',
    patch: { zThickness: 9, xOffset: 10, yOffset: 10, sideDropZ: 4 },
  },
  {
    id: 'generic-15mm',
    label: 'Generic XYZ Block (15mm)',
    note: 'Z 15mm · XY 12×12mm',
    patch: { zThickness: 15, xOffset: 12, yOffset: 12, sideDropZ: 5 },
  },
  {
    id: 'z-puck-19mm',
    label: 'Z-Only Touch Puck',
    note: 'Z 19mm · XY 0×0mm',
    patch: { zThickness: 19, xOffset: 0, yOffset: 0, sideDropZ: 5 },
  },
];

export const PROBE_CORNER_META: Record<
  ProbeCorner,
  {
    label: string;
    short: string;
    /** Sign of probe travel direction along X (+1 moves right toward stock, -1 moves left toward stock) */
    xProbeDir: 1 | -1;
    /** Sign of probe travel direction along Y (+1 moves back toward stock, -1 moves front toward stock) */
    yProbeDir: 1 | -1;
    /** Sign of spindle X position relative to stock corner when touching X outer face of block */
    xOffsetSign: 1 | -1;
    /** Sign of spindle Y position relative to stock corner when touching Y outer face of block */
    yOffsetSign: 1 | -1;
  }
> = {
  'front-left': {
    label: 'Front-Left',
    short: 'FL',
    xProbeDir: 1,
    yProbeDir: 1,
    xOffsetSign: -1,
    yOffsetSign: -1,
  },
  'front-right': {
    label: 'Front-Right',
    short: 'FR',
    xProbeDir: -1,
    yProbeDir: 1,
    xOffsetSign: 1,
    yOffsetSign: -1,
  },
  'rear-left': {
    label: 'Rear-Left',
    short: 'RL',
    xProbeDir: 1,
    yProbeDir: -1,
    xOffsetSign: -1,
    yOffsetSign: 1,
  },
  'rear-right': {
    label: 'Rear-Right',
    short: 'RR',
    xProbeDir: -1,
    yProbeDir: -1,
    xOffsetSign: 1,
    yOffsetSign: 1,
  },
};

function fmt(n: number): string {
  const cleaned = Math.abs(n) < 1e-4 ? 0 : n;
  return cleaned.toFixed(3).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m));
}

function fmtSigned(n: number): string {
  const cleaned = Math.abs(n) < 1e-4 ? 0 : n;
  return Number(cleaned.toFixed(3)).toString();
}

/**
 * Generates clean Z-only touch probe G-code commands for WorkBee RRF / GRBL.
 */
export function buildProbeZMacro(
  cfg: ProbeConfig,
  dialect: ControllerDialect = 'workbee-rrf'
): string[] {
  const travel = Math.max(5, cfg.maxTravel);
  const fast = Math.max(10, Math.round(cfg.fastFeed));
  const slow = Math.max(5, Math.round(cfg.slowFeed));
  const retract = Math.max(2, cfg.retractZ);
  const zThick = Math.max(0, cfg.zThickness);

  const lines: string[] = [
    `(PROBE Z ONLY | Block Z=${fmt(zThick)}mm | Dialect: ${dialect})`,
    'G21',
    'G91',
    `G38.2 Z-${fmt(travel)} F${fast}`,
  ];

  if (cfg.doubleTap) {
    lines.push('G0 Z2');
    lines.push(`G38.2 Z-4 F${slow}`);
  }

  lines.push(`G10 L20 P1 Z${fmtSigned(zThick)}`);
  lines.push(`G0 Z${fmt(retract)}`);
  lines.push('G90');
  return lines;
}

/**
 * Generates an accurate 3-axis XYZ corner touch-probe G-code sequence.
 *
 * Operator starts with bit centered over the Z touch pad of the corner block (~5-10mm above it):
 * 1. Probes Z down onto block top -> sets Z = zThickness.
 * 2. Retracts above block, jogs clear past the outer X wall, drops sideDropZ, probes X toward stock ->
 *    sets X = xOffsetSign * (xOffset + bitDiameter / 2).
 * 3. Retracts above block, jogs clear past the outer Y wall, drops sideDropZ, probes Y toward stock ->
 *    sets Y = yOffsetSign * (yOffset + bitDiameter / 2).
 * 4. Retracts to safe Z above block and parks over X0 Y0!
 */
export function buildProbeXYZMacro(
  cfg: ProbeConfig,
  dialect: ControllerDialect = 'workbee-rrf'
): string[] {
  const meta = PROBE_CORNER_META[cfg.corner];
  const radius = Math.max(0, cfg.bitDiameter) / 2;
  const xComp = meta.xOffsetSign * (Math.max(0, cfg.xOffset) + radius);
  const yComp = meta.yOffsetSign * (Math.max(0, cfg.yOffset) + radius);

  const travel = Math.max(5, cfg.maxTravel);
  const fast = Math.max(10, Math.round(cfg.fastFeed));
  const slow = Math.max(5, Math.round(cfg.slowFeed));
  const retract = Math.max(3, cfg.retractZ);
  const zThick = Math.max(0, cfg.zThickness);
  const dropZ = Math.max(1, Math.min(cfg.sideDropZ, Math.max(2, zThick - 1)));

  // Clearance distance to step outside the corner block before dropping to probe the side face
  const sideStepX = Math.max(15, cfg.xOffset + radius + 12);
  const sideStepY = Math.max(15, cfg.yOffset + radius + 12);
  const clearAboveBlock = 5;

  // Move outside X edge means moving OPPOSITE to xProbeDir
  const moveOutX = -meta.xProbeDir * sideStepX;
  const probeMoveX = meta.xProbeDir * travel;
  const backoffX = -meta.xProbeDir * 2;
  const slowProbeX = meta.xProbeDir * 4;

  // Move outside Y edge means moving OPPOSITE to yProbeDir
  const moveOutY = -meta.yProbeDir * sideStepY;
  const probeMoveY = meta.yProbeDir * travel;
  const backoffY = -meta.yProbeDir * 2;
  const slowProbeY = meta.yProbeDir * 4;

  const lines: string[] = [
    `(PROBE XYZ CORNER: ${meta.label.toUpperCase()} | Z=${fmt(zThick)}mm XY=${fmt(
      cfg.xOffset
    )}x${fmt(cfg.yOffset)}mm | Bit D=${fmt(cfg.bitDiameter)}mm | ${dialect})`,
    'G21',
    'G91',
    '(1. Probe Z on top of touch block)',
    `G38.2 Z-${fmt(travel)} F${fast}`,
  ];

  if (cfg.doubleTap) {
    lines.push('G0 Z2');
    lines.push(`G38.2 Z-4 F${slow}`);
  }
  lines.push(`G10 L20 P1 Z${fmtSigned(zThick)}`);
  lines.push(`G0 Z${fmt(clearAboveBlock)}`);

  // 2. Probe X side wall
  lines.push(`(2. Probe X ${meta.xProbeDir > 0 ? '+X' : '-X'} face)`);
  lines.push(`G0 X${fmtSigned(moveOutX)}`);
  lines.push(`G0 Z-${fmt(clearAboveBlock + dropZ)}`);
  lines.push(`G38.2 X${fmtSigned(probeMoveX)} F${fast}`);
  if (cfg.doubleTap) {
    lines.push(`G0 X${fmtSigned(backoffX)}`);
    lines.push(`G38.2 X${fmtSigned(slowProbeX)} F${slow}`);
  }
  lines.push(`G10 L20 P1 X${fmtSigned(xComp)}`);
  lines.push(`G0 X${fmtSigned(backoffX * 2)}`);
  lines.push(`G0 Z${fmt(clearAboveBlock + dropZ)}`);

  // Return over the block before stepping out to Y side
  lines.push(`G0 X${fmtSigned(-moveOutX * 0.6)}`);

  // 3. Probe Y side wall
  lines.push(`(3. Probe Y ${meta.yProbeDir > 0 ? '+Y' : '-Y'} face)`);
  lines.push(`G0 Y${fmtSigned(moveOutY)}`);
  lines.push(`G0 Z-${fmt(clearAboveBlock + dropZ)}`);
  lines.push(`G38.2 Y${fmtSigned(probeMoveY)} F${fast}`);
  if (cfg.doubleTap) {
    lines.push(`G0 Y${fmtSigned(backoffY)}`);
    lines.push(`G38.2 Y${fmtSigned(slowProbeY)} F${slow}`);
  }
  lines.push(`G10 L20 P1 Y${fmtSigned(yComp)}`);
  lines.push(`G0 Y${fmtSigned(backoffY * 2)}`);
  lines.push(`G0 Z${fmt(retract + dropZ)}`);

  // 4. Switch to absolute and park cleanly over corner X0 Y0 at safe Z above stock
  lines.push('G90');
  lines.push(`G0 X0 Y0`);
  lines.push(`(WCS X0 Y0 Z0 LOCKED ON ${meta.label.toUpperCase()} CORNER)`);

  return lines;
}
