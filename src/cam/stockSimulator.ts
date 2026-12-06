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

export interface SimMoveItem {
  move: ToolpathMove;
  tool: ToolDef;
  opTag: number;
}

/**
 * High-resolution Fusion 360–style 2.5D Continuous-Capsule Heightfield Material Removal Simulator.
 *
 * Key quality improvements over naive point stamping:
 * 1. Continuous 2D segment-capsule distance evaluation (exact sub-pixel radial distance, zero scalloping!)
 * 2. High-density grid (~125k cells standard, ~260k cells HD -> ~0.37mm–0.55mm resolution)
 * 3. Smooth 3×3 Sobel gradient normals on machined walls so circular holes & bearing bores
 *    shade as smooth cylindrical walls instead of stair-stepped grid facets!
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

  private appliedCount = 0;

  constructor(width: number, depth: number, thickness: number, targetCells = 125000) {
    this.width = Math.max(1, width);
    this.depth = Math.max(1, depth);
    this.thickness = Math.max(0.5, thickness);

    const aspect = this.width / this.depth;
    this.cols = Math.max(80, Math.min(640, Math.round(Math.sqrt(targetCells * aspect))));
    this.rows = Math.max(80, Math.min(640, Math.round(targetCells / this.cols)));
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

  /**
   * Exact continuous capsule carving for segment (ax,ay,az) -> (bx,by,bz).
   * Evaluates true Euclidean distance from each covered grid cell to the 2D segment AB
   * with exact interpolated Z height and full cutter profile z(r).
   */
  private carveSegmentCapsule(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    tool: ToolDef,
    opTag: number
  ) {
    if (az > this.thickness + 0.15 && bz > this.thickness + 0.15) return;

    const R = tool.diameter / 2;
    const R2 = R * R;
    const minX = Math.max(0, Math.floor((Math.min(ax, bx) - R) / this.cellX));
    const maxX = Math.min(this.cols - 1, Math.ceil((Math.max(ax, bx) + R) / this.cellX));
    const minY = Math.max(0, Math.floor((Math.min(ay, by) - R) / this.cellY));
    const maxY = Math.min(this.rows - 1, Math.ceil((Math.max(ay, by) + R) / this.cellY));

    if (minX > maxX || minY > maxY) return;

    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    const invLenSq = lenSq > 1e-10 ? 1 / lenSq : 0;
    const dzSeg = bz - az;

    const cols = this.cols;
    const cellX = this.cellX;
    const cellY = this.cellY;
    const heights = this.heights;
    const opTags = this.opTags;
    const isFlat = tool.type === 'flat-endmill' || tool.type === 'slot-cutter';

    for (let gy = minY; gy <= maxY; gy++) {
      const py = gy * cellY;
      const rowOffset = gy * cols;
      const dpy = py - ay;

      for (let gx = minX; gx <= maxX; gx++) {
        const px = gx * cellX;
        const dpx = px - ax;

        let t = 0;
        if (invLenSq > 0) {
          t = (dpx * vx + dpy * vy) * invLenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
        }

        const cx = ax + t * vx;
        const cy = ay + t * vy;
        const dx = px - cx;
        const dy = py - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq > R2) continue;

        const tipZ = az + t * dzSeg;
        const cutZ = isFlat ? tipZ : tipZ + evalToolProfileZ(tool, Math.sqrt(distSq));

        const idx = rowOffset + gx;
        if (cutZ < heights[idx] - 1e-4) {
          heights[idx] = cutZ < 0 ? 0 : cutZ;
          opTags[idx] = opTag;
        }
      }
    }
  }

  syncTo(
    items: SimMoveItem[],
    targetMoveIdx: number,
    partialFrac: number,
    stockMinWcsX: number,
    stockMinWcsY: number,
    stockBottomWcsZ: number
  ) {
    const fullEnd = Math.min(items.length, targetMoveIdx);

    if (fullEnd < this.appliedCount) {
      this.reset();
    }

    for (let i = this.appliedCount; i < fullEnd; i++) {
      const it = items[i];
      if (it.move.kind === 'rapid') continue;
      this.carveSegmentCapsule(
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

    if (targetMoveIdx < items.length && partialFrac > 0.001) {
      const it = items[targetMoveIdx];
      if (it.move.kind !== 'rapid') {
        const ax = it.move.from[0] - stockMinWcsX;
        const ay = it.move.from[1] - stockMinWcsY;
        const az = it.move.from[2] - stockBottomWcsZ;
        const bx = ax + (it.move.to[0] - it.move.from[0]) * partialFrac;
        const by = ay + (it.move.to[1] - it.move.from[1]) * partialFrac;
        const bz = az + (it.move.to[2] - it.move.from[2]) * partialFrac;
        this.carveSegmentCapsule(ax, ay, az, bx, by, bz, it.tool, it.opTag);
      }
    }
  }

  /**
   * Builds a high-quality vertex-colored BufferGeometry with:
   * - Analytic 3×3 Sobel smooth normals on machined walls (eliminates stair-stepped circular shading!)
   * - Clean open see-through through-holes
   * - Solid 4-sided outer billet walls
   */
  buildGeometry(baseMaterialHex: string, colorByOp: boolean): THREE.BufferGeometry {
    const cols = this.cols;
    const rows = this.rows;
    const topCount = cols * rows;

    const skirtVertsCount = (cols * 2 + rows * 2) * 2;
    const totalVerts = topCount + skirtVertsCount;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);

    const baseCol = new THREE.Color(baseMaterialHex);
    const opPalette: Record<number, THREE.Color> = {
      0: baseCol.clone().multiplyScalar(0.86),
      1: new THREE.Color('#a7f3d0').lerp(baseCol, 0.48),
      2: new THREE.Color('#67e8f9').lerp(baseCol, 0.35),
      3: new THREE.Color('#7dd3fc').lerp(baseCol, 0.3),
      4: new THREE.Color('#c4b5fd').lerp(baseCol, 0.4),
      5: new THREE.Color('#fbbf24'),
    };
    const cutBrightCol = baseCol.clone().multiplyScalar(1.12);

    const heights = this.heights;
    const opTags = this.opTags;
    const invTwoCellX = 1 / (8 * this.cellX);
    const invTwoCellY = 1 / (8 * this.cellY);

    // Fill top heightfield positions, colors, and smooth 3×3 Sobel radial normals!
    for (let y = 0; y < rows; y++) {
      const py = y * this.cellY;
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < rows - 1 ? y + 1 : rows - 1;
      const rowM = ym * cols;
      const row0 = y * cols;
      const rowP = yp * cols;

      for (let x = 0; x < cols; x++) {
        const idx = row0 + x;
        const h = heights[idx];
        const o3 = idx * 3;
        positions[o3] = x * this.cellX;
        positions[o3 + 1] = py;
        positions[o3 + 2] = h;

        // 3×3 Sobel gradient -> smooth radial normals around circular bore/pocket walls!
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < cols - 1 ? x + 1 : cols - 1;

        const h00 = heights[rowM + xm];
        const h10 = heights[rowM + x];
        const h20 = heights[rowM + xp];
        const h01 = heights[row0 + xm];
        const h21 = heights[row0 + xp];
        const h02 = heights[rowP + xm];
        const h12 = heights[rowP + x];
        const h22 = heights[rowP + xp];

        const dhdx = (h20 + 2 * h21 + h22 - (h00 + 2 * h01 + h02)) * invTwoCellX;
        const dhdy = (h02 + 2 * h12 + h22 - (h00 + 2 * h10 + h20)) * invTwoCellY;

        let nx = -dhdx;
        let ny = -dhdy;
        let nz = 1.0;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen > 1e-6) {
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;
        }
        normals[o3] = nx;
        normals[o3 + 1] = ny;
        normals[o3 + 2] = nz;

        const tag = opTags[idx];
        const col = colorByOp
          ? opPalette[tag] ?? baseCol
          : tag === 0
          ? opPalette[0]
          : cutBrightCol;

        const ao = 0.78 + 0.22 * (h / this.thickness);
        colors[o3] = col.r * ao;
        colors[o3 + 1] = col.g * ao;
        colors[o3 + 2] = col.b * ao;
      }
    }

    // Build top surface triangle indices, skipping completely cut-through quads
    const maxTris = (cols - 1) * (rows - 1) * 2 + (cols + rows) * 4;
    const indexBuf = new Uint32Array(maxTris * 3);
    let iPtr = 0;
    const THROUGH_EPS = 0.08;

    for (let y = 0; y < rows - 1; y++) {
      const row0 = y * cols;
      const row1 = row0 + cols;
      for (let x = 0; x < cols - 1; x++) {
        const i00 = row0 + x;
        const i10 = i00 + 1;
        const i01 = row1 + x;
        const i11 = i01 + 1;

        const h00 = heights[i00];
        const h10 = heights[i10];
        const h01 = heights[i01];
        const h11 = heights[i11];

        if (
          h00 <= THROUGH_EPS &&
          h10 <= THROUGH_EPS &&
          h01 <= THROUGH_EPS &&
          h11 <= THROUGH_EPS
        ) {
          continue;
        }

        // Split quad along the diagonal with smaller height difference so circular edges stay smooth!
        if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
          indexBuf[iPtr++] = i00;
          indexBuf[iPtr++] = i10;
          indexBuf[iPtr++] = i11;
          indexBuf[iPtr++] = i00;
          indexBuf[iPtr++] = i11;
          indexBuf[iPtr++] = i01;
        } else {
          indexBuf[iPtr++] = i00;
          indexBuf[iPtr++] = i10;
          indexBuf[iPtr++] = i01;
          indexBuf[iPtr++] = i10;
          indexBuf[iPtr++] = i11;
          indexBuf[iPtr++] = i01;
        }
      }
    }

    // Add 4 solid outer side walls with crisp outward normals
    let vCursor = topCount;
    const wallCol = baseCol.clone().multiplyScalar(0.72);

    const pushWallStrip = (
      coords: Array<[number, number, number]>,
      nx: number,
      ny: number,
      flipWinding: boolean
    ) => {
      const startV = vCursor;
      for (let i = 0; i < coords.length; i++) {
        const [wx, wy, wz] = coords[i];
        const oTop = vCursor * 3;
        positions[oTop] = wx;
        positions[oTop + 1] = wy;
        positions[oTop + 2] = wz;
        normals[oTop] = nx;
        normals[oTop + 1] = ny;
        normals[oTop + 2] = 0;
        colors[oTop] = wallCol.r;
        colors[oTop + 1] = wallCol.g;
        colors[oTop + 2] = wallCol.b;
        vCursor++;

        const oBot = vCursor * 3;
        positions[oBot] = wx;
        positions[oBot + 1] = wy;
        positions[oBot + 2] = 0;
        normals[oBot] = nx;
        normals[oBot + 1] = ny;
        normals[oBot + 2] = 0;
        colors[oBot] = wallCol.r * 0.85;
        colors[oBot + 1] = wallCol.g * 0.85;
        colors[oBot + 2] = wallCol.b * 0.85;
        vCursor++;
      }

      for (let i = 0; i < coords.length - 1; i++) {
        const t0 = startV + i * 2;
        const b0 = t0 + 1;
        const t1 = t0 + 2;
        const b1 = t0 + 3;
        if (flipWinding) {
          indexBuf[iPtr++] = t0;
          indexBuf[iPtr++] = t1;
          indexBuf[iPtr++] = b1;
          indexBuf[iPtr++] = t0;
          indexBuf[iPtr++] = b1;
          indexBuf[iPtr++] = b0;
        } else {
          indexBuf[iPtr++] = t0;
          indexBuf[iPtr++] = b1;
          indexBuf[iPtr++] = t1;
          indexBuf[iPtr++] = t0;
          indexBuf[iPtr++] = b0;
          indexBuf[iPtr++] = b1;
        }
      }
    };

    const front: Array<[number, number, number]> = [];
    for (let x = 0; x < cols; x++) front.push([x * this.cellX, 0, heights[x]]);
    pushWallStrip(front, 0, -1, false);

    const back: Array<[number, number, number]> = [];
    for (let x = 0; x < cols; x++)
      back.push([x * this.cellX, this.depth, heights[(rows - 1) * cols + x]]);
    pushWallStrip(back, 0, 1, true);

    const left: Array<[number, number, number]> = [];
    for (let y = 0; y < rows; y++) left.push([0, y * this.cellY, heights[y * cols]]);
    pushWallStrip(left, -1, 0, true);

    const right: Array<[number, number, number]> = [];
    for (let y = 0; y < rows; y++)
      right.push([this.width, y * this.cellY, heights[y * cols + (cols - 1)]]);
    pushWallStrip(right, 1, 0, false);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setIndex(new THREE.BufferAttribute(indexBuf.subarray(0, iPtr), 1));
    return geom;
  }
}
