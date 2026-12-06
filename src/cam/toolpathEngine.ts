import {
  EndType,
  JoinType,
  areaD,
  inflatePathsD,
  isPositiveD,
  reversePathD,
  simplifyPathsD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type {
  CamOperation,
  ExtractedFeature,
  GeneratedOpToolpath,
  MachineProfile,
  MoveKind,
  PartPlacement,
  Point2D,
  Polygon2D,
  SelectableEdge,
  StockConfig,
  ToolDef,
  ToolpathMove,
} from '../types/cam';
import { stitchSelectedEdges } from './edgeExtractor';

export interface WcsTransform {
  /** Add to Part-Local X to get WCS X */
  dx: number;
  /** Add to Part-Local Y to get WCS Y */
  dy: number;
  /** Add to Part-Local Z (0..partHeight) to get WCS Z */
  dz: number;
  /** Stock bounds in WCS */
  stockMinX: number;
  stockMaxX: number;
  stockMinY: number;
  stockMaxY: number;
  stockTopZ: number;
  stockBottomZ: number;
  /** Safe retract & clearance Z in WCS (always above stock top!) */
  safeZ: number;
  clearanceZ: number;
  /** Offset to convert WCS -> Machine Bed space (for 3D rendering) */
  wcsOriginBedX: number;
  wcsOriginBedY: number;
  wcsOriginBedZ: number;
}

export function computeWcsTransform(
  machine: MachineProfile,
  stock: StockConfig,
  stockDims: {
    width: number;
    depth: number;
    thickness: number;
    topOffsetZ?: number;
    partOffsetX?: number;
    partOffsetY?: number;
  },
  partHeight: number,
  placement: PartPlacement
): WcsTransform {
  const x0 = stock.bedPositionX;
  const y0 = stock.bedPositionY;
  const w = stockDims.width;
  const d = stockDims.depth;
  const t = stockDims.thickness;
  const effTopOffsetZ = stockDims.topOffsetZ ?? stock.topOffsetZ;
  const effPartOffX = stockDims.partOffsetX ?? placement.offsetX;
  const effPartOffY = stockDims.partOffsetY ?? placement.offsetY;

  let wcsOriginBedX = x0;
  let wcsOriginBedY = y0;
  if (stock.xyOrigin === 'center') {
    wcsOriginBedX = x0 + w / 2;
    wcsOriginBedY = y0 + d / 2;
  } else if (stock.xyOrigin === 'front-right') {
    wcsOriginBedX = x0 + w;
    wcsOriginBedY = y0;
  } else if (stock.xyOrigin === 'back-left') {
    wcsOriginBedX = x0;
    wcsOriginBedY = y0 + d;
  } else if (stock.xyOrigin === 'back-right') {
    wcsOriginBedX = x0 + w;
    wcsOriginBedY = y0 + d;
  }
  const wcsOriginBedZ = stock.zOrigin === 'stock-top' ? t : 0;

  const partBedX = x0 + w / 2 + effPartOffX;
  const partBedY = y0 + d / 2 + effPartOffY;
  const partBedZ = t - effTopOffsetZ - partHeight;

  const stockTopZ = t - wcsOriginBedZ;
  const stockBottomZ = 0 - wcsOriginBedZ;

  return {
    dx: partBedX - wcsOriginBedX,
    dy: partBedY - wcsOriginBedY,
    dz: partBedZ - wcsOriginBedZ,
    stockMinX: x0 - wcsOriginBedX,
    stockMaxX: x0 + w - wcsOriginBedX,
    stockMinY: y0 - wcsOriginBedY,
    stockMaxY: y0 + d - wcsOriginBedY,
    stockTopZ,
    stockBottomZ,
    safeZ: stockTopZ + machine.safeZ,
    clearanceZ: stockTopZ + machine.clearanceZ,
    wcsOriginBedX,
    wcsOriginBedY,
    wcsOriginBedZ,
  };
}

class MoveBuilder {
  moves: ToolpathMove[] = [];
  pos: [number, number, number];
  safeZ: number;
  clearanceZ: number;

  constructor(safeZ: number, clearanceZ: number) {
    this.safeZ = safeZ;
    this.clearanceZ = clearanceZ;
    this.pos = [0, 0, safeZ];
  }

  private push(kind: MoveKind, x: number, y: number, z: number, feedRate: number) {
    const to: [number, number, number] = [
      Math.round(x * 1000) / 1000,
      Math.round(y * 1000) / 1000,
      Math.round(z * 1000) / 1000,
    ];
    const d = Math.hypot(
      to[0] - this.pos[0],
      to[1] - this.pos[1],
      to[2] - this.pos[2]
    );
    if (d < 1e-4) return;
    this.moves.push({
      kind,
      from: [...this.pos],
      to,
      feedRate,
    });
    this.pos = to;
  }

  rapidTo(x: number, y: number, z: number) {
    this.push('rapid', x, y, z, 0);
  }

  retractToClearance() {
    if (this.pos[2] < this.clearanceZ - 0.001) {
      this.push('rapid', this.pos[0], this.pos[1], this.clearanceZ, 0);
    }
  }

  retractToSafe() {
    if (this.pos[2] < this.safeZ - 0.001) {
      this.push('rapid', this.pos[0], this.pos[1], this.safeZ, 0);
    }
  }

  rapidXYAtClearance(x: number, y: number) {
    this.retractToClearance();
    this.push('rapid', x, y, this.pos[2], 0);
  }

  moveTo(kind: MoveKind, x: number, y: number, z: number, feedRate: number) {
    this.push(kind, x, y, z, feedRate);
  }
}

function buildStepdowns(startZ: number, targetZ: number, stepdown: number): number[] {
  const step = Math.max(0.05, stepdown);
  const depth = startZ - targetZ;
  if (depth <= 1e-4) return [];
  const count = Math.max(1, Math.ceil(depth / step - 1e-6));
  const actualStep = depth / count;
  const levels: number[] = [];
  for (let i = 1; i <= count; i++) {
    levels.push(i === count ? targetZ : startZ - i * actualStep);
  }
  return levels;
}

function translatePolyToWcs(poly: Polygon2D, wcs: WcsTransform): PathD {
  return poly.map((p) => ({ x: p.x + wcs.dx, y: p.y + wcs.dy }));
}

function orientLoop(path: PathD, wantCCW: boolean): PathD {
  const isCCW = isPositiveD(path);
  return isCCW === wantCCW ? path : reversePathD(path);
}

function loopPerimeter(path: PathD): number {
  let len = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

/**
 * Ramps smoothly down along a closed 2D loop from zStart to zTarget at rampAngleDeg,
 * then finishes with a full level pass at zTarget.
 */
function cutLoopWithRamp(
  mb: MoveBuilder,
  loop: PathD,
  zStart: number,
  zTarget: number,
  rampAngleDeg: number,
  feedRate: number,
  plungeRate: number,
  cutKind: 'cut' | 'finish' = 'cut'
) {
  if (loop.length < 3) return;
  const p0 = loop[0];

  // Move to start XY if far away
  const distXY = Math.hypot(mb.pos[0] - p0.x, mb.pos[1] - p0.y);
  if (distXY > 0.25) {
    mb.rapidXYAtClearance(p0.x, p0.y);
  }

  // Approach just above cut start
  const approachZ = Math.min(mb.clearanceZ, zStart + 0.5);
  if (mb.pos[2] > approachZ + 0.05) {
    mb.rapidTo(p0.x, p0.y, approachZ);
  }
  if (mb.pos[2] > zStart + 0.01) {
    mb.moveTo('plunge', p0.x, p0.y, zStart, plungeRate);
  }

  const dz = zStart - zTarget;
  const perim = loopPerimeter(loop);
  const rampRad = (Math.max(0.5, Math.min(30, rampAngleDeg)) * Math.PI) / 180;
  const rampFeed = Math.min(feedRate, Math.max(plungeRate * 1.4, feedRate * 0.65));

  if (dz > 0.01 && perim > 0.5) {
    const requiredDist = dz / Math.tan(rampRad);
    let remainingZ = dz;
    let curZ = zStart;
    let totalTraveled = 0;
    const maxLoops = Math.min(8, Math.max(1, Math.ceil(requiredDist / perim)));
    const dropPerMm = dz / Math.max(requiredDist, 0.001);

    // Ramp smoothly around the loop until reaching zTarget
    outer: for (let lap = 0; lap < maxLoops + 1; lap++) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLen < 1e-5) continue;

        const segDrop = Math.min(remainingZ, segLen * dropPerMm);
        if (segDrop < remainingZ - 1e-4) {
          curZ -= segDrop;
          remainingZ -= segDrop;
          totalTraveled += segLen;
          mb.moveTo('ramp', b.x, b.y, curZ, rampFeed);
        } else {
          // Reach exact zTarget partway along this edge
          const frac = Math.min(1, remainingZ / Math.max(segLen * dropPerMm, 1e-6));
          const mx = a.x + (b.x - a.x) * frac;
          const my = a.y + (b.y - a.y) * frac;
          curZ = zTarget;
          remainingZ = 0;
          mb.moveTo('ramp', mx, my, curZ, rampFeed);
          if (frac < 0.999) {
            mb.moveTo(cutKind, b.x, b.y, zTarget, feedRate);
          }
          // Finish the rest of the current lap + full level lap for clean floor
          for (let j = i + 1; j < loop.length; j++) {
            const nb = loop[(j + 1) % loop.length];
            mb.moveTo(cutKind, nb.x, nb.y, zTarget, feedRate);
          }
          break outer;
        }

        if (totalTraveled > requiredDist * 1.5 && lap >= maxLoops) {
          curZ = zTarget;
          mb.moveTo('ramp', b.x, b.y, curZ, rampFeed);
          break outer;
        }
      }
    }
  } else {
    mb.moveTo('plunge', p0.x, p0.y, zTarget, plungeRate);
  }

  // Full clean level pass around the loop at zTarget
  for (let i = 0; i < loop.length; i++) {
    const b = loop[(i + 1) % loop.length];
    mb.moveTo(cutKind, b.x, b.y, zTarget, feedRate);
  }
}

/**
 * Cuts an outer contour loop with optional evenly spaced holding tabs!
 */
function cutLoopWithTabs(
  mb: MoveBuilder,
  loop: PathD,
  zStart: number,
  zTarget: number,
  tabTopZ: number,
  tabsEnabled: boolean,
  tabCount: number,
  tabWidth: number,
  rampAngleDeg: number,
  feedRate: number,
  plungeRate: number,
  cutKind: 'cut' | 'finish' = 'cut'
) {
  // If tabs aren't active at this Z depth yet, use normal smooth ramp cut!
  if (!tabsEnabled || tabCount <= 0 || tabWidth <= 0.1 || zTarget >= tabTopZ - 0.01) {
    cutLoopWithRamp(mb, loop, zStart, zTarget, rampAngleDeg, feedRate, plungeRate, cutKind);
    return;
  }

  const perim = loopPerimeter(loop);
  if (perim < tabWidth * tabCount * 1.3) {
    cutLoopWithRamp(mb, loop, zStart, zTarget, rampAngleDeg, feedRate, plungeRate, cutKind);
    return;
  }

  // Build evenly spaced tab intervals [startS, endS] along perimeter
  const tabIntervals: Array<[number, number]> = [];
  const spacing = perim / tabCount;
  for (let t = 0; t < tabCount; t++) {
    const center = (t + 0.5) * spacing;
    tabIntervals.push([
      Math.max(0, center - tabWidth / 2),
      Math.min(perim, center + tabWidth / 2),
    ]);
  }

  // Sample perimeter into fine points with exact tab transitions
  const p0 = loop[0];
  const distXY = Math.hypot(mb.pos[0] - p0.x, mb.pos[1] - p0.y);
  if (distXY > 0.25) {
    mb.rapidXYAtClearance(p0.x, p0.y);
  }
  const approachZ = Math.min(mb.clearanceZ, Math.max(zStart, tabTopZ) + 0.5);
  if (mb.pos[2] > approachZ + 0.05) {
    mb.rapidTo(p0.x, p0.y, approachZ);
  }
  mb.moveTo('plunge', p0.x, p0.y, zTarget, plungeRate);

  let sCursor = 0;
  let inTab = false;

  const isInsideTab = (s: number) =>
    tabIntervals.some(([a, b]) => s >= a && s <= b);

  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen < 1e-5) continue;

    // Collect split points along this segment where tabs start or end
    const cuts = [0, 1];
    for (const [ta, tb] of tabIntervals) {
      if (ta > sCursor && ta < sCursor + segLen) {
        cuts.push((ta - sCursor) / segLen);
      }
      if (tb > sCursor && tb < sCursor + segLen) {
        cuts.push((tb - sCursor) / segLen);
      }
    }
    cuts.sort((u, v) => u - v);

    for (let k = 0; k < cuts.length - 1; k++) {
      const t0 = cuts[k];
      const t1 = cuts[k + 1];
      if (t1 - t0 < 1e-5) continue;
      const midS = sCursor + ((t0 + t1) / 2) * segLen;
      const wantTab = isInsideTab(midS);
      const sx = a.x + (b.x - a.x) * t0;
      const sy = a.y + (b.y - a.y) * t0;
      const ex = a.x + (b.x - a.x) * t1;
      const ey = a.y + (b.y - a.y) * t1;

      if (wantTab && !inTab) {
        // Lift over tab
        mb.moveTo('tab', sx, sy, tabTopZ, feedRate);
        inTab = true;
      } else if (!wantTab && inTab) {
        // Plunge back down after tab
        mb.moveTo('plunge', sx, sy, zTarget, plungeRate);
        inTab = false;
      }

      mb.moveTo(
        wantTab ? 'tab' : cutKind,
        ex,
        ey,
        wantTab ? tabTopZ : zTarget,
        feedRate
      );
    }

    sCursor += segLen;
  }

  // Ensure back down at start point if ended on a tab
  if (inTab) {
    mb.moveTo('plunge', p0.x, p0.y, zTarget, plungeRate);
  }
}

/**
 * Generates Facing (Surfacing) zigzag passes across Stock XY from stockTopZ to partTopZ.
 */
function generateFacing(
  op: CamOperation,
  tool: ToolDef,
  wcs: WcsTransform,
  partTopZ: number
): { moves: ToolpathMove[]; warnings: string[] } {
  const warnings: string[] = [];
  const mb = new MoveBuilder(wcs.safeZ, wcs.clearanceZ);

  if (wcs.stockTopZ - partTopZ <= 0.01) {
    warnings.push('Top Facing Allowance is 0 mm — no material above part to face.');
    return { moves: [], warnings };
  }

  const r = tool.diameter / 2;
  const stepover = Math.max(0.2, tool.diameter * (op.stepoverPct / 100));
  const minX = wcs.stockMinX - r * 0.7;
  const maxX = wcs.stockMaxX + r * 0.7;
  const minY = wcs.stockMinY + r * 0.35;
  const maxY = wcs.stockMaxY - r * 0.35;

  const ys: number[] = [];
  if (minY >= maxY) {
    ys.push((wcs.stockMinY + wcs.stockMaxY) / 2);
  } else {
    const passes = Math.max(1, Math.ceil((maxY - minY) / stepover));
    const actualStep = (maxY - minY) / passes;
    for (let i = 0; i <= passes; i++) {
      ys.push(minY + i * actualStep);
    }
  }

  const zLevels = buildStepdowns(wcs.stockTopZ, partTopZ, op.stepdown);

  for (const z of zLevels) {
    mb.rapidXYAtClearance(minX, ys[0]);
    mb.rapidTo(minX, ys[0], z + 0.5);
    mb.moveTo('plunge', minX, ys[0], z, op.plungeRate);

    let dir = 1;
    for (let i = 0; i < ys.length; i++) {
      const y = ys[i];
      if (i > 0) {
        mb.moveTo('cut', dir === 1 ? minX : maxX, y, z, op.feedRate);
      }
      mb.moveTo('cut', dir === 1 ? maxX : minX, y, z, op.feedRate);
      dir *= -1;
    }
    mb.retractToClearance();
  }

  mb.retractToSafe();
  return { moves: mb.moves, warnings };
}

/**
 * Generates Helical Bore (for small/medium circular holes) OR concentric Bore Pocket (for large bearing seats).
 */
function generateBore(
  op: CamOperation,
  tool: ToolDef,
  features: ExtractedFeature[],
  wcs: WcsTransform
): { moves: ToolpathMove[]; warnings: string[] } {
  const warnings: string[] = [];
  const mb = new MoveBuilder(wcs.safeZ, wcs.clearanceZ);
  const rTool = tool.diameter / 2;

  for (const feat of features) {
    if (!feat.circle) {
      // Fallback to pocket generator if non-circular
      const sub = generatePocket(op, tool, [feat], wcs);
      mb.moves.push(...sub.moves);
      warnings.push(...sub.warnings);
      continue;
    }

    const cx = feat.circle.cx + wcs.dx;
    const cy = feat.circle.cy + wcs.dy;
    const dia = feat.circle.diameter;

    if (dia <= tool.diameter + 0.08) {
      warnings.push(
        `${feat.name}: Hole Ø${dia.toFixed(2)}mm is too small for Ø${tool.diameter}mm tool — use a smaller endmill.`
      );
      continue;
    }

    const zStart = feat.topZ + wcs.dz;
    const zEnd = feat.bottomZ + wcs.dz - (feat.isThrough ? op.throughCutExtra : 0);
    const finishAllow = Math.min(
      op.finishingAllowance,
      Math.max(0, (dia - tool.diameter) * 0.25)
    );
    const maxRadius = dia / 2 - rTool;
    const roughRadius = Math.max(0.05, maxRadius - finishAllow);

    // Case A: Small/medium hole -> single continuous helical ramp!
    if (dia <= tool.diameter * 2.15) {
      const segsPerRev = dia <= 10 ? 20 : 32;
      const circum = 2 * Math.PI * roughRadius;
      const rampRad = (Math.max(0.5, op.rampAngleDeg) * Math.PI) / 180;
      const maxDropPerRev = Math.min(op.stepdown, Math.max(0.15, circum * Math.tan(rampRad)));
      const depth = zStart - zEnd;
      const revs = Math.max(1, Math.ceil(depth / maxDropPerRev));
      const totalSteps = revs * segsPerRev;

      mb.rapidXYAtClearance(cx + roughRadius, cy);
      mb.rapidTo(cx + roughRadius, cy, zStart + 0.5);
      mb.moveTo('plunge', cx + roughRadius, cy, zStart, op.plungeRate);

      // Climb inside a bore = CCW (+angle)
      const dir = op.climbMilling ? 1 : -1;
      const rampFeed = Math.min(op.feedRate, Math.max(op.plungeRate * 1.3, op.feedRate * 0.65));

      for (let s = 1; s <= totalSteps; s++) {
        const t = s / totalSteps;
        const ang = dir * (s / segsPerRev) * Math.PI * 2;
        const x = cx + Math.cos(ang) * roughRadius;
        const y = cy + Math.sin(ang) * roughRadius;
        const z = zStart - t * depth;
        mb.moveTo('ramp', x, y, z, rampFeed);
      }

      // Flat bottom cleanup pass
      for (let s = 1; s <= segsPerRev; s++) {
        const ang = dir * (s / segsPerRev) * Math.PI * 2;
        mb.moveTo('cut', cx + Math.cos(ang) * roughRadius, cy + Math.sin(ang) * roughRadius, zEnd, op.feedRate);
      }

      // Radial spring/finish pass for tight bearing/bolt tolerance!
      if (finishAllow > 0.005) {
        mb.moveTo('finish', cx + maxRadius, cy, zEnd, op.feedRate * 0.85);
        for (let s = 1; s <= segsPerRev; s++) {
          const ang = dir * (s / segsPerRev) * Math.PI * 2;
          mb.moveTo(
            'finish',
            cx + Math.cos(ang) * maxRadius,
            cy + Math.sin(ang) * maxRadius,
            zEnd,
            op.feedRate * 0.85
          );
        }
      }

      // Lead-out to center before retracting so we don't mark the bore wall
      mb.moveTo('cut', cx, cy, zEnd, op.feedRate);
      mb.retractToClearance();
      continue;
    }

    // Case B: Wide circular pocket / bearing seat -> helical ramp in center + spiral outward rings per Z step!
    const stepover = Math.max(0.2, tool.diameter * (op.stepoverPct / 100));
    const rings: number[] = [];
    for (let rad = roughRadius; rad > rTool * 0.35; rad -= stepover) {
      rings.push(rad);
    }
    if (rings.length === 0 || rings[rings.length - 1] > stepover * 0.8) {
      rings.push(Math.max(0.3, Math.min(roughRadius, rTool * 0.45)));
    }
    rings.reverse(); // Inside -> Outside!

    const zLevels = buildStepdowns(zStart, zEnd, op.stepdown);
    const segs = 40;
    const dir = op.climbMilling ? 1 : -1;
    let prevZ = zStart;

    for (const z of zLevels) {
      const innerR = rings[0];
      const innerLoop: PathD = [];
      for (let s = 0; s < segs; s++) {
        const ang = dir * (s / segs) * Math.PI * 2;
        innerLoop.push({ x: cx + Math.cos(ang) * innerR, y: cy + Math.sin(ang) * innerR });
      }
      cutLoopWithRamp(mb, innerLoop, prevZ, z, op.rampAngleDeg, op.feedRate, op.plungeRate, 'cut');

      for (let ri = 1; ri < rings.length; ri++) {
        const rad = rings[ri];
        mb.moveTo('cut', cx + rad, cy, z, op.feedRate);
        for (let s = 1; s <= segs; s++) {
          const ang = dir * (s / segs) * Math.PI * 2;
          mb.moveTo('cut', cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, z, op.feedRate);
        }
      }
      prevZ = z;
    }

    // Full-depth finishing wall pass for press-fit bearing accuracy!
    if (finishAllow > 0.005) {
      const finishLevels = buildStepdowns(zStart, zEnd, Math.max(op.stepdown * 2, tool.diameter));
      for (const fz of finishLevels) {
        mb.moveTo('finish', cx + maxRadius, cy, fz, op.feedRate * 0.8);
        for (let s = 1; s <= 48; s++) {
          const ang = dir * (s / 48) * Math.PI * 2;
          mb.moveTo(
            'finish',
            cx + Math.cos(ang) * maxRadius,
            cy + Math.sin(ang) * maxRadius,
            fz,
            op.feedRate * 0.8
          );
        }
      }
    }

    mb.moveTo('cut', cx, cy, zEnd, op.feedRate);
    mb.retractToClearance();
  }

  mb.retractToSafe();
  return { moves: mb.moves, warnings };
}

/**
 * Generates 2D Pocket clearing toolpaths using inward Clipper2 offsets + ramped entry + wall finish pass.
 */
function generatePocket(
  op: CamOperation,
  tool: ToolDef,
  features: ExtractedFeature[],
  wcs: WcsTransform
): { moves: ToolpathMove[]; warnings: string[] } {
  const warnings: string[] = [];
  const mb = new MoveBuilder(wcs.safeZ, wcs.clearanceZ);
  const rTool = tool.diameter / 2;
  const stepover = Math.max(0.2, tool.diameter * (op.stepoverPct / 100));

  for (const feat of features) {
    const outerWcs = translatePolyToWcs(feat.outer, wcs);
    const islandsWcs = feat.islands.map((isl) => translatePolyToWcs(isl, wcs));
    const regionPaths: PathsD = [outerWcs, ...islandsWcs];

    // Finish wall boundary (inset by tool radius)
    const finishPaths = simplifyPathsD(
      inflatePathsD(regionPaths, -rTool, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
      0.015,
      true
    );

    if (finishPaths.length === 0) {
      warnings.push(
        `${feat.name} is too narrow for Ø${tool.diameter}mm tool — switch to a smaller endmill.`
      );
      continue;
    }

    // Build concentric inward roughing offset rings
    const firstInset = -(rTool + op.finishingAllowance);
    let current = simplifyPathsD(
      inflatePathsD(regionPaths, firstInset, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
      0.015,
      true
    );
    if (current.length === 0) {
      current = finishPaths;
    }

    const ringLevels: PathsD[] = [];
    let guard = 0;
    while (current.length > 0 && guard < 120) {
      ringLevels.push(current);
      current = simplifyPathsD(
        inflatePathsD(current, -stepover, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
        0.015,
        true
      );
      guard++;
    }

    // Order innermost -> outermost so cutter ramps into open center and spirals outward!
    ringLevels.reverse();

    const zStart = feat.topZ + wcs.dz;
    const zEnd = feat.bottomZ + wcs.dz - (feat.isThrough ? op.throughCutExtra : 0);
    const zLevels = buildStepdowns(zStart, zEnd, op.stepdown);

    // Climb inside pocket = CCW (positive area)
    const wantCCW = op.climbMilling;

    let prevZ = zStart;
    for (const z of zLevels) {
      let rampedThisLayer = false;
      for (const ringGroup of ringLevels) {
        for (const rawLoop of ringGroup) {
          if (Math.abs(areaD(rawLoop)) < 0.05) continue;
          const loop = orientLoop(rawLoop, wantCCW);
          if (!rampedThisLayer) {
            cutLoopWithRamp(
              mb,
              loop,
              prevZ,
              z,
              op.rampAngleDeg,
              op.feedRate,
              op.plungeRate,
              'cut'
            );
            rampedThisLayer = true;
          } else {
            // Link smoothly if close, else retract & ramp
            const p0 = loop[0];
            const dist = Math.hypot(mb.pos[0] - p0.x, mb.pos[1] - p0.y);
            if (dist <= stepover * 2.5) {
              mb.moveTo('cut', p0.x, p0.y, z, op.feedRate);
              for (let i = 0; i < loop.length; i++) {
                const b = loop[(i + 1) % loop.length];
                mb.moveTo('cut', b.x, b.y, z, op.feedRate);
              }
            } else {
              cutLoopWithRamp(
                mb,
                loop,
                prevZ,
                z,
                op.rampAngleDeg,
                op.feedRate,
                op.plungeRate,
                'cut'
              );
            }
          }
        }
      }
      prevZ = z;
    }

    // Wall finishing pass
    if (op.finishingAllowance > 0.005) {
      for (const rawLoop of finishPaths) {
        if (Math.abs(areaD(rawLoop)) < 0.05) continue;
        const loop = orientLoop(rawLoop, wantCCW);
        cutLoopWithRamp(
          mb,
          loop,
          zEnd,
          zEnd,
          op.rampAngleDeg,
          op.feedRate * 0.85,
          op.plungeRate,
          'finish'
        );
      }
    }

    mb.retractToClearance();
  }

  mb.retractToSafe();
  return { moves: mb.moves, warnings };
}

/**
 * Offsets an open 2D polyline perpendicularly to the RIGHT of travel (positive = outward for CCW outer chains)
 * with clean miter joins clamped to prevent spikes at sharp corners.
 */
function offsetOpenPolyline(pts: Point2D[], offset: number): PathD {
  if (Math.abs(offset) < 1e-4 || pts.length < 2) {
    return pts.map((p) => ({ x: p.x, y: p.y }));
  }

  // Compute unit right-hand normal for each segment (for CCW outer polygon, right-hand normal points OUTWARD!)
  const segNormals: Array<[number, number]> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const len = Math.hypot(dx, dy) || 1;
    // Right-hand normal of (dx, dy) is (dy/len, -dx/len)
    segNormals.push([dy / len, -dx / len]);
  }

  const out: PathD = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i === 0) {
      const [nx, ny] = segNormals[0];
      out.push({ x: p.x + nx * offset, y: p.y + ny * offset });
    } else if (i === pts.length - 1) {
      const [nx, ny] = segNormals[segNormals.length - 1];
      out.push({ x: p.x + nx * offset, y: p.y + ny * offset });
    } else {
      const [n1x, n1y] = segNormals[i - 1];
      const [n2x, n2y] = segNormals[i];
      let bx = n1x + n2x;
      let by = n1y + n2y;
      const bLen = Math.hypot(bx, by);
      if (bLen < 1e-4) {
        out.push({ x: p.x + n1x * offset, y: p.y + n1y * offset });
      } else {
        bx /= bLen;
        by /= bLen;
        const dot = Math.max(0.35, bx * n1x + by * n1y);
        const miter = Math.min(2.2, 1 / dot) * offset;
        out.push({ x: p.x + bx * miter, y: p.y + by * miter });
      }
    }
  }
  return out;
}

/**
 * Cuts an open polyline across Z stepdowns (e.g. cutting ONE side of a square or 2 strung-together edges!),
 * using smooth bidirectional ramped passes or safe retract per pass.
 */
function cutOpenPolylineStepdowns(
  mb: MoveBuilder,
  path: PathD,
  zStart: number,
  zEnd: number,
  stepdown: number,
  feedRate: number,
  plungeRate: number,
  cutKind: 'cut' | 'finish' = 'cut'
) {
  if (path.length < 2) return;
  const zLevels = buildStepdowns(zStart, zEnd, stepdown);
  if (zLevels.length === 0) return;

  let forward = true;
  for (const z of zLevels) {
    const ordered = forward ? path : [...path].reverse();
    const p0 = ordered[0];
    const distXY = Math.hypot(mb.pos[0] - p0.x, mb.pos[1] - p0.y);
    if (distXY > 0.3) {
      mb.rapidXYAtClearance(p0.x, p0.y);
    }
    const approachZ = Math.min(mb.clearanceZ, Math.max(zStart, z) + 0.5);
    if (mb.pos[2] > approachZ + 0.05) {
      mb.rapidTo(p0.x, p0.y, approachZ);
    }
    mb.moveTo('plunge', p0.x, p0.y, z, plungeRate);
    for (let i = 1; i < ordered.length; i++) {
      mb.moveTo(cutKind, ordered[i].x, ordered[i].y, z, feedRate);
    }
    forward = !forward;
  }
  mb.retractToClearance();
}

/**
 * Generates 2D Contour — supports BOTH Auto-mode closed outer profiles AND Manual 3D Edge/Chain selection
 * (including single-side open contours, multi-edge strung paths, inside/outside/center compensation & tabs!).
 */
function generateContour(
  op: CamOperation,
  tool: ToolDef,
  features: ExtractedFeature[],
  allEdges: SelectableEdge[],
  wcs: WcsTransform
): { moves: ToolpathMove[]; warnings: string[] } {
  const warnings: string[] = [];
  const mb = new MoveBuilder(wcs.safeZ, wcs.clearanceZ);
  const rTool = tool.diameter / 2;

  const sideSign =
    op.contourSide === 'inside' ? -1 : op.contourSide === 'center' ? 0 : 1;

  // Manual 3D edge / chain mode
  if (op.geometryMode === 'manual') {
    const stitched = stitchSelectedEdges(allEdges, op.selectedEdgeIds);
    if (stitched.length === 0) {
      warnings.push('No edges selected — click "Select in 3D" to pick edges or a chain.');
      return { moves: [], warnings };
    }

    for (const sp of stitched) {
      const wcsPts = translatePolyToWcs(sp.points, wcs);
      const zStart = sp.topZ + wcs.dz;
      const zEnd = sp.bottomZ + wcs.dz - (sp.isThrough ? op.throughCutExtra : 0);
      const tabTopZ = zEnd + op.tabHeight;

      if (sp.closed) {
        const effSign =
          sp.featureKind === 'outer-contour' ? sideSign : -sideSign;
        const roughDelta = effSign * (rTool + op.finishingAllowance);
        const finishDelta = effSign * rTool;

        const roughPaths =
          Math.abs(roughDelta) < 1e-4
            ? [wcsPts]
            : simplifyPathsD(
                inflatePathsD([wcsPts], roughDelta, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
                0.015,
                true
              );
        const finishPaths =
          op.finishingAllowance > 0.005 && effSign !== 0
            ? simplifyPathsD(
                inflatePathsD([wcsPts], finishDelta, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
                0.015,
                true
              )
            : [];

        const zLevels = buildStepdowns(zStart, zEnd, op.stepdown);
        const wantCCW = effSign >= 0 ? !op.climbMilling : op.climbMilling;

        for (const rawLoop of roughPaths) {
          const loop = orientLoop(rawLoop, wantCCW);
          let prevZ = zStart;
          for (const z of zLevels) {
            cutLoopWithTabs(
              mb,
              loop,
              prevZ,
              z,
              tabTopZ,
              op.tabsEnabled && sp.isThrough,
              op.tabCount,
              op.tabWidth,
              op.rampAngleDeg,
              op.feedRate,
              op.plungeRate,
              'cut'
            );
            prevZ = z;
          }
          mb.retractToClearance();
        }
        for (const rawLoop of finishPaths) {
          const loop = orientLoop(rawLoop, wantCCW);
          cutLoopWithTabs(
            mb,
            loop,
            zEnd,
            zEnd,
            tabTopZ,
            op.tabsEnabled && sp.isThrough,
            op.tabCount,
            op.tabWidth,
            op.rampAngleDeg,
            op.feedRate * 0.85,
            op.plungeRate,
            'finish'
          );
          mb.retractToClearance();
        }
      } else {
        // Open single-side or multi-edge strung contour!
        const effSign =
          sp.featureKind === 'outer-contour' ? sideSign : -sideSign;
        const roughOffset = effSign * (rTool + op.finishingAllowance);
        const roughOpen = offsetOpenPolyline(wcsPts, roughOffset);
        cutOpenPolylineStepdowns(
          mb,
          roughOpen,
          zStart,
          zEnd,
          op.stepdown,
          op.feedRate,
          op.plungeRate,
          'cut'
        );

        if (op.finishingAllowance > 0.005 && effSign !== 0) {
          const finishOpen = offsetOpenPolyline(wcsPts, effSign * rTool);
          cutOpenPolylineStepdowns(
            mb,
            finishOpen,
            zEnd,
            zEnd,
            Math.max(op.stepdown, zStart - zEnd),
            op.feedRate * 0.85,
            op.plungeRate,
            'finish'
          );
        }
      }
    }

    mb.retractToSafe();
    return { moves: mb.moves, warnings };
  }

  for (const feat of features) {
    const outerWcs = translatePolyToWcs(feat.outer, wcs);
    const roughPaths = simplifyPathsD(
      inflatePathsD(
        [outerWcs],
        rTool + op.finishingAllowance,
        JoinType.Round,
        EndType.Polygon,
        2,
        4,
        0.02
      ),
      0.015,
      true
    );
    const finishPaths =
      op.finishingAllowance > 0.005
        ? simplifyPathsD(
            inflatePathsD([outerWcs], rTool, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
            0.015,
            true
          )
        : [];

    const zStart = feat.topZ + wcs.dz;
    const zEnd = feat.bottomZ + wcs.dz - (feat.isThrough ? op.throughCutExtra : 0);
    const tabTopZ = zEnd + op.tabHeight;
    const zLevels = buildStepdowns(zStart, zEnd, op.stepdown);

    const wantCCW = !op.climbMilling;

    for (const rawLoop of roughPaths) {
      const loop = orientLoop(rawLoop, wantCCW);
      let prevZ = zStart;
      for (const z of zLevels) {
        cutLoopWithTabs(
          mb,
          loop,
          prevZ,
          z,
          tabTopZ,
          op.tabsEnabled,
          op.tabCount,
          op.tabWidth,
          op.rampAngleDeg,
          op.feedRate,
          op.plungeRate,
          'cut'
        );
        prevZ = z;
      }
      mb.retractToClearance();
    }

    for (const rawLoop of finishPaths) {
      const loop = orientLoop(rawLoop, wantCCW);
      cutLoopWithTabs(
        mb,
        loop,
        zEnd,
        zEnd,
        tabTopZ,
        op.tabsEnabled,
        op.tabCount,
        op.tabWidth,
        op.rampAngleDeg,
        op.feedRate * 0.85,
        op.plungeRate,
        'finish'
      );
      mb.retractToClearance();
    }
  }

  mb.retractToSafe();
  return { moves: mb.moves, warnings };
}

/**
 * Generates Edge Chamfer / Corner-Rounding toolpaths along closed chains OR manually selected open edges!
 */
function generateChamfer(
  op: CamOperation,
  tool: ToolDef,
  features: ExtractedFeature[],
  allEdges: SelectableEdge[],
  wcs: WcsTransform
): { moves: ToolpathMove[]; warnings: string[] } {
  const warnings: string[] = [];
  const mb = new MoveBuilder(wcs.safeZ, wcs.clearanceZ);

  const rOuter = tool.diameter / 2;
  const chamferW = Math.max(0.1, op.chamferWidth || 1.0);
  const tipOffset = Math.max(0.05, op.chamferTipOffset || 0.5);

  let offsetDist = 0;
  let cutDepth = 0;

  if (tool.type === 'roundover') {
    const pilotR = (tool.tipDiameter ?? Math.max(1, tool.diameter - 4)) / 2;
    const rc = tool.cornerRadius ?? Math.max(0.5, rOuter - pilotR);
    offsetDist = pilotR + 0.05;
    cutDepth = rc + 0.05;
  } else {
    if (tool.type !== 'chamfer' && tool.type !== 'tapered') {
      warnings.push(
        `Tool "${tool.name}" is a ${tool.type}, not a Chamfer or Roundover cutter — using 90° bevel fallback.`
      );
    }
    const angleDeg = tool.includedAngle ?? 90;
    const halfRad = ((Math.max(10, Math.min(160, angleDeg)) / 2) * Math.PI) / 180;
    const tanHalf = Math.tan(halfRad);
    const tipR = (tool.tipDiameter ?? 0) / 2;

    offsetDist = tipR + tipOffset * tanHalf;
    cutDepth = chamferW / tanHalf + tipOffset;

    if (offsetDist + chamferW > rOuter + 0.05) {
      warnings.push(
        `Chamfer width (${chamferW}mm) + tip offset exceeds Ø${tool.diameter}mm cutter radius — reduce chamfer width or pick a wider chamfer mill.`
      );
    }
  }

  if (op.geometryMode === 'manual') {
    const stitched = stitchSelectedEdges(allEdges, op.selectedEdgeIds);
    if (stitched.length === 0) {
      warnings.push('No edges selected — click "Select in 3D" to pick edges to chamfer.');
      return { moves: [], warnings };
    }

    for (const sp of stitched) {
      const wcsPts = translatePolyToWcs(sp.points, wcs);
      const isOuter = sp.featureKind === 'outer-contour';
      const signedOffset = isOuter ? offsetDist : -offsetDist;
      const edgeTopZ = sp.topZ + wcs.dz;
      const zTarget = edgeTopZ - cutDepth;

      if (sp.closed) {
        const paths = simplifyPathsD(
          inflatePathsD([wcsPts], signedOffset, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
          0.015,
          true
        );
        const zLevels = buildStepdowns(edgeTopZ, zTarget, Math.max(op.stepdown, cutDepth));
        const wantCCW = isOuter ? !op.climbMilling : op.climbMilling;
        for (const rawLoop of paths) {
          const loop = orientLoop(rawLoop, wantCCW);
          let prevZ = edgeTopZ;
          for (const z of zLevels) {
            cutLoopWithRamp(
              mb,
              loop,
              prevZ,
              z,
              Math.max(op.rampAngleDeg, 3),
              op.feedRate,
              op.plungeRate,
              'finish'
            );
            prevZ = z;
          }
          mb.retractToClearance();
        }
      } else {
        const openOffset = offsetOpenPolyline(wcsPts, signedOffset);
        cutOpenPolylineStepdowns(
          mb,
          openOffset,
          edgeTopZ,
          zTarget,
          Math.max(op.stepdown, cutDepth),
          op.feedRate,
          op.plungeRate,
          'finish'
        );
      }
    }

    mb.retractToSafe();
    return { moves: mb.moves, warnings };
  }

  for (const feat of features) {
    const outerWcs = translatePolyToWcs(feat.outer, wcs);
    const isOuter = feat.kind === 'outer-contour';
    const signedOffset = isOuter ? offsetDist : -offsetDist;

    const paths = simplifyPathsD(
      inflatePathsD([outerWcs], signedOffset, JoinType.Round, EndType.Polygon, 2, 4, 0.02),
      0.015,
      true
    );

    if (paths.length === 0) {
      warnings.push(`${feat.name}: Too small to chamfer with Ø${tool.diameter}mm cutter.`);
      continue;
    }

    const edgeTopZ = feat.topZ + wcs.dz;
    const zTarget = edgeTopZ - cutDepth;
    const zLevels = buildStepdowns(edgeTopZ, zTarget, Math.max(op.stepdown, cutDepth));
    const wantCCW = isOuter ? !op.climbMilling : op.climbMilling;

    for (const rawLoop of paths) {
      const loop = orientLoop(rawLoop, wantCCW);
      let prevZ = edgeTopZ;
      for (const z of zLevels) {
        cutLoopWithRamp(
          mb,
          loop,
          prevZ,
          z,
          Math.max(op.rampAngleDeg, 3),
          op.feedRate,
          op.plungeRate,
          'finish'
        );
        prevZ = z;
      }
      mb.retractToClearance();
    }
  }

  mb.retractToSafe();
  return { moves: mb.moves, warnings };
}

export function generateOperationToolpath(
  op: CamOperation,
  tool: ToolDef,
  allFeatures: ExtractedFeature[],
  wcs: WcsTransform,
  partHeight: number,
  allEdges: SelectableEdge[] = []
): GeneratedOpToolpath {
  // In manual mode for pockets/bores, resolve target features from the selected edges' featureIds
  const manualFeatureIds =
    op.geometryMode === 'manual'
      ? Array.from(
          new Set(
            allEdges
              .filter((e) => op.selectedEdgeIds.includes(e.id))
              .map((e) => e.featureId)
          )
        )
      : op.featureIds;

  const targetFeatures = allFeatures.filter((f) => manualFeatureIds.includes(f.id));
  let res: { moves: ToolpathMove[]; warnings: string[] };

  switch (op.type) {
    case 'facing':
      res = generateFacing(op, tool, wcs, partHeight + wcs.dz);
      break;
    case 'bore':
      res = generateBore(op, tool, targetFeatures, wcs);
      break;
    case 'pocket':
      res = generatePocket(op, tool, targetFeatures, wcs);
      break;
    case 'contour':
      res = generateContour(op, tool, targetFeatures, allEdges, wcs);
      break;
    case 'chamfer':
      res = generateChamfer(op, tool, targetFeatures, allEdges, wcs);
      break;
  }

  // Estimate time and distance
  const RAPID_SPEED_MM_MIN = 3000;
  let cutLengthMm = 0;
  let rapidLengthMm = 0;
  let totalMin = 0;

  for (const m of res.moves) {
    const len = Math.hypot(
      m.to[0] - m.from[0],
      m.to[1] - m.from[1],
      m.to[2] - m.from[2]
    );
    if (m.kind === 'rapid') {
      rapidLengthMm += len;
      totalMin += len / RAPID_SPEED_MM_MIN;
    } else {
      cutLengthMm += len;
      totalMin += len / Math.max(50, m.feedRate);
    }
  }

  return {
    operationId: op.id,
    operationName: op.name,
    operationType: op.type,
    toolId: tool.id,
    toolName: tool.name,
    toolDiameter: tool.diameter,
    rpm: op.rpm,
    moves: res.moves,
    warnings: res.warnings,
    estimatedTimeSec: Math.round(totalMin * 60),
    cutLengthMm: Math.round(cutLengthMm),
    rapidLengthMm: Math.round(rapidLengthMm),
  };
}
