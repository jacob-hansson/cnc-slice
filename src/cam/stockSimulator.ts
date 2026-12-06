import * as THREE from 'three';
import type { OperationType, ToolDef, ToolpathMove } from '../types/cam';

/**
 * Evaluates the exact vertical bottom profile height offset z(r) >= 0 of ANY supported CNC tool
 * at radial distance r from the tool centerline (where r=0 at tool tip => z=0).
 * Returns NaN if r exceeds the cutter's outer radius.
 */
export function evalToolProfileZ(tool: ToolDef, r: number): number {
  const R = tool.diameter / 2;
  if (r > R + 1e-6) return Number.NaN;

  switch (tool.type) {
    case 'flat-endmill':
    case 'slot-cutter':
      return 0;

    case 'ball-endmill': {
      const cr = Math.min(R, tool.cornerRadius ?? R);
      const inside = Math.max(0, cr * cr - r * r);
      return cr - Math.sqrt(inside);
    }

    case 'bull-endmill': {
      const rc = Math.min(R, Math.max(0.05, tool.cornerRadius ?? 0.5));
      const flatR = R - rc;
      if (r <= flatR) return 0;
      const dr = r - flatR;
      return rc - Math.sqrt(Math.max(0, rc * rc - dr * dr));
    }

    case 'chamfer': {
      const rt = Math.min(R, (tool.tipDiameter ?? 0) / 2);
      if (r <= rt) return 0;
      const halfRad = (((tool.includedAngle ?? 90) / 2) * Math.PI) / 180;
      return (r - rt) / Math.max(0.05, Math.tan(halfRad));
    }

    case 'tapered': {
      const rt = Math.min(R, (tool.tipDiameter ?? 1.5) / 2);
      const rc = Math.min(rt, tool.cornerRadius ?? rt);
      if (r <= rt) {
        if (rc > 0.05) {
          const flatR = rt - rc;
          if (r <= flatR) return 0;
          const dr = r - flatR;
          return rc - Math.sqrt(Math.max(0, rc * rc - dr * dr));
        }
        return 0;
      }
      const taperRad = (Math.max(0.5, tool.taperAngle ?? 5.4) * Math.PI) / 180;
      const tipEdgeZ = rc > 0.05 ? rc : 0;
      return tipEdgeZ + (r - rt) / Math.tan(taperRad);
    }

    case 'roundover': {
      const rp = Math.min(R - 0.1, (tool.tipDiameter ?? Math.max(1, tool.diameter - 4)) / 2);
      const rc = Math.max(0.2, Math.min(R - rp, tool.cornerRadius ?? R - rp));
      if (r <= rp) return 0;
      // Concave flute rises steeply from pilot edge rp and levels horizontally at rp + rc
      const dFromOuter = Math.max(0, rp + rc - r);
      return Math.sqrt(Math.max(0, rc * rc - dFromOuter * dFromOuter));
    }

    case 'drill': {
      const halfRad = (((tool.includedAngle ?? 118) / 2) * Math.PI) / 180;
      return r / Math.max(0.05, Math.tan(halfRad));
    }
  }
}

export const OP_TAG_CODE: Record<OperationType, number> = {
  facing: 1,
  pocket: 2,
  bore: 3,
  contour: 4,
  chamfer: 5,
};

interface StampCell {
  dx: number;
  dy: number;
  dz: number;
}

export interface SimMoveItem {
  move: ToolpathMove;
  tool: ToolDef;
  opTag: number;
}

/**
 * Fusion 360–style 2.5D Dexel / Heightfield Material Removal Simulator.
 * Carves real cutter shapes (Flat, Ball, Bull, 90° Chamfer/V-Bit, Tapered, Roundover, Drill)
 * into a solid stock grid and builds a vertex-colored 3D BufferGeometry with open through-holes!
 */
export class StockHeightfieldSim {
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly depth: number;
  readonly thickness: number;
  readonly cellX: number;
  readonly cellY: number;

  readonly heights: Float32Array;
  readonly opTags: Uint8Array;

  private stampCache = new Map<string, StampCell[]>();
  private appliedCount = 0;

  constructor(width: number, depth: number, thickness: number, targetCells = 54000) {
    this.width = Math.max(1, width);
    this.depth = Math.max(1, depth);
    this.thickness = Math.max(0.5, thickness);

    const aspect = this.width / this.depth;
    this.cols = Math.max(48, Math.min(360, Math.round(Math.sqrt(targetCells * aspect))));
    this.rows = Math.max(48, Math.min(360, Math.round(targetCells / this.cols)));
    this.cellX = this.width / (this.cols - 1);
    this.cellY = this.depth / (this.rows - 1);

    const total = this.cols * this.rows;
    this.heights = new Float32Array(total);
    this.opTags = new Uint8Array(total);
    this.reset();
  }

  reset() {
    this.heights.fill(this.thickness);
    this.opTags.fill(0);
    this.appliedCount = 0;
  }

  private getStamp(tool: ToolDef): StampCell[] {
    const key = [
      tool.id,
      tool.type,
      tool.diameter,
      tool.tipDiameter ?? 0,
      tool.cornerRadius ?? 0,
      tool.includedAngle ?? 0,
      tool.taperAngle ?? 0,
    ].join('|');

    const cached = this.stampCache.get(key);
    if (cached) return cached;

    const R = tool.diameter / 2;
    const rx = Math.ceil(R / this.cellX) + 1;
    const ry = Math.ceil(R / this.cellY) + 1;
    const cells: StampCell[] = [];

    for (let dy = -ry; dy <= ry; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        const dist = Math.hypot(dx * this.cellX, dy * this.cellY);
        if (dist <= R) {
          const dz = evalToolProfileZ(tool, dist);
          if (!Number.isNaN(dz)) {
            cells.push({ dx, dy, dz });
          }
        }
      }
    }
    this.stampCache.set(key, cells);
    return cells;
  }

  private stampAt(localX: number, localY: number, tipZ: number, tool: ToolDef, opTag: number) {
    if (tipZ >= this.thickness + 0.05) return;
    const cx = Math.round(localX / this.cellX);
    const cy = Math.round(localY / this.cellY);
    const stamp = this.getStamp(tool);
    const cols = this.cols;
    const rows = this.rows;
    const heights = this.heights;
    const opTags = this.opTags;

    for (let i = 0; i < stamp.length; i++) {
      const s = stamp[i];
      const gx = cx + s.dx;
      const gy = cy + s.dy;
      if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) continue;
      const idx = gy * cols + gx;
      const cutZ = tipZ + s.dz;
      if (cutZ < heights[idx] - 1e-4) {
        heights[idx] = cutZ < 0 ? 0 : cutZ;
        opTags[idx] = opTag;
      }
    }
  }

  private carveSegment(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    tool: ToolDef,
    opTag: number
  ) {
    if (az > this.thickness + 0.1 && bz > this.thickness + 0.1) return;
    const distXY = Math.hypot(bx - ax, by - ay);
    const stepLen = Math.min(this.cellX, this.cellY) * 0.6;
    const steps = Math.max(1, Math.ceil(distXY / stepLen));

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      this.stampAt(x, y, z, tool, opTag);
    }
  }

  /**
   * Advances simulation cleanly to `targetMoveIdx` + `partialFrac` (0..1) inside that move.
   * Coordinates of `moves` are in WCS; `stockMinWcsX/Y` and `stockBottomWcsZ` convert to stock-local [0..W, 0..D, 0..T].
   */
  syncTo(
    items: SimMoveItem[],
    targetMoveIdx: number,
    partialFrac: number,
    stockMinWcsX: number,
    stockMinWcsY: number,
    stockBottomWcsZ: number
  ) {
    const fullEnd = Math.min(items.length, targetMoveIdx);

    // If scrubbing backward or starting over, reset & replay up to fullEnd
    if (fullEnd < this.appliedCount) {
      this.reset();
    }

    for (let i = this.appliedCount; i < fullEnd; i++) {
      const it = items[i];
      if (it.move.kind === 'rapid') continue;
      this.carveSegment(
        it.move.from[0] - stockMinWcsX,
        it.move.from[1] - stockMinWcsY,
        it.move.from[2] - stockBottomWcsZ,
        it.move.to[0] - stockMinWcsX,
        it.move.to[1] - stockMinWcsY,
        it.move.to[2] - stockBottomWcsZ,
        it.tool,
        it.opTag
      );
    }
    this.appliedCount = fullEnd;

    // Carve partial active segment without advancing appliedCount (Wait: if we carve partial and next frame moves forward,
    // over-carving is idempotent with Math.min, and backward scrub resets cleanly!)
    if (targetMoveIdx < items.length && partialFrac > 0.001) {
      const it = items[targetMoveIdx];
      if (it.move.kind !== 'rapid') {
        const ax = it.move.from[0] - stockMinWcsX;
        const ay = it.move.from[1] - stockMinWcsY;
        const az = it.move.from[2] - stockBottomWcsZ;
        const bx = ax + (it.move.to[0] - it.move.from[0]) * partialFrac;
        const by = ay + (it.move.to[1] - it.move.from[1]) * partialFrac;
        const bz = az + (it.move.to[2] - it.move.from[2]) * partialFrac;
        this.carveSegment(ax, ay, az, bx, by, bz, it.tool, it.opTag);
      }
    }
  }

  /**
   * Builds a solid THREE.BufferGeometry representing the carved stock block:
   * - Machined top heightfield with Fusion-style operation colorization & open see-through through-cuts
   * - Solid perimeter skirt walls around all 4 outer edges of the stock billet
   */
  buildGeometry(baseMaterialHex: string, colorByOp: boolean): THREE.BufferGeometry {
    const cols = this.cols;
    const rows = this.rows;
    const topCount = cols * rows;

    // Extra vertices for the 4 outer side skirts (top edge + bottom edge at Z=0)
    const skirtVertsCount = (cols * 2 + rows * 2) * 2;
    const totalVerts = topCount + skirtVertsCount;

    const positions = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);

    const baseCol = new THREE.Color(baseMaterialHex);
    const opPalette: Record<number, THREE.Color> = {
      0: baseCol.clone().multiplyScalar(0.86), // Raw uncut stock
      1: new THREE.Color('#a7f3d0').lerp(baseCol, 0.45), // Facing
      2: new THREE.Color('#67e8f9').lerp(baseCol, 0.35), // Pocket
      3: new THREE.Color('#7dd3fc').lerp(baseCol, 0.3), // Bore / Bearing seat
      4: new THREE.Color('#c4b5fd').lerp(baseCol, 0.4), // Outer Contour
      5: new THREE.Color('#fbbf24'), // Chamfer / Roundover (crisp gold highlight!)
    };

    const cutBrightCol = baseCol.clone().multiplyScalar(1.12);

    // Fill top surface grid vertices
    for (let y = 0; y < rows; y++) {
      const py = y * this.cellY;
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const h = this.heights[idx];
        positions[idx * 3] = x * this.cellX;
        positions[idx * 3 + 1] = py;
        positions[idx * 3 + 2] = h;

        const tag = this.opTags[idx];
        const col = colorByOp
          ? opPalette[tag] ?? baseCol
          : tag === 0
          ? opPalette[0]
          : cutBrightCol;

        // Subtle ambient occlusion near spoilboard
        const ao = 0.78 + 0.22 * (h / this.thickness);
        colors[idx * 3] = col.r * ao;
        colors[idx * 3 + 1] = col.g * ao;
        colors[idx * 3 + 2] = col.b * ao;
      }
    }

    // Build top surface triangle indices, skipping completely cut-through quads so holes are see-through!
    const indices: number[] = [];
    const THROUGH_EPS = 0.08;

    for (let y = 0; y < rows - 1; y++) {
      for (let x = 0; x < cols - 1; x++) {
        const i00 = y * cols + x;
        const i10 = i00 + 1;
        const i01 = i00 + cols;
        const i11 = i01 + 1;

        const h00 = this.heights[i00];
        const h10 = this.heights[i10];
        const h01 = this.heights[i01];
        const h11 = this.heights[i11];

        // If all 4 corners are cut completely through to the spoilboard, leave hole open!
        if (
          h00 <= THROUGH_EPS &&
          h10 <= THROUGH_EPS &&
          h01 <= THROUGH_EPS &&
          h11 <= THROUGH_EPS
        ) {
          continue;
        }

        indices.push(i00, i10, i11);
        indices.push(i00, i11, i01);
      }
    }

    // Add 4 solid outer side walls (front y=0, back y=rows-1, left x=0, right x=cols-1)
    let vCursor = topCount;
    const wallCol = baseCol.clone().multiplyScalar(0.72);

    const pushWallStrip = (coords: Array<[number, number, number]>, flipWinding: boolean) => {
      const startV = vCursor;
      for (let i = 0; i < coords.length; i++) {
        const [wx, wy, wz] = coords[i];
        // Top edge vertex
        positions[vCursor * 3] = wx;
        positions[vCursor * 3 + 1] = wy;
        positions[vCursor * 3 + 2] = wz;
        colors[vCursor * 3] = wallCol.r;
        colors[vCursor * 3 + 1] = wallCol.g;
        colors[vCursor * 3 + 2] = wallCol.b;
        vCursor++;

        // Bottom edge vertex (at Z=0)
        positions[vCursor * 3] = wx;
        positions[vCursor * 3 + 1] = wy;
        positions[vCursor * 3 + 2] = 0;
        colors[vCursor * 3] = wallCol.r * 0.85;
        colors[vCursor * 3 + 1] = wallCol.g * 0.85;
        colors[vCursor * 3 + 2] = wallCol.b * 0.85;
        vCursor++;
      }

      for (let i = 0; i < coords.length - 1; i++) {
        const t0 = startV + i * 2;
        const b0 = t0 + 1;
        const t1 = t0 + 2;
        const b1 = t0 + 3;
        if (flipWinding) {
          indices.push(t0, t1, b1, t0, b1, b0);
        } else {
          indices.push(t0, b1, t1, t0, b0, b1);
        }
      }
    };

    // Front wall (y = 0)
    const front: Array<[number, number, number]> = [];
    for (let x = 0; x < cols; x++) {
      front.push([x * this.cellX, 0, this.heights[x]]);
    }
    pushWallStrip(front, false);

    // Back wall (y = rows - 1)
    const back: Array<[number, number, number]> = [];
    for (let x = 0; x < cols; x++) {
      back.push([x * this.cellX, this.depth, this.heights[(rows - 1) * cols + x]]);
    }
    pushWallStrip(back, true);

    // Left wall (x = 0)
    const left: Array<[number, number, number]> = [];
    for (let y = 0; y < rows; y++) {
      left.push([0, y * this.cellY, this.heights[y * cols]]);
    }
    pushWallStrip(left, true);

    // Right wall (x = cols - 1)
    const right: Array<[number, number, number]> = [];
    for (let y = 0; y < rows; y++) {
      right.push([this.width, y * this.cellY, this.heights[y * cols + (cols - 1)]]);
    }
    pushWallStrip(right, false);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return geom;
  }
}
