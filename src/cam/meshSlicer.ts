import * as THREE from 'three';
import {
  FillRule,
  PointInPolygonResult,
  areaD,
  differenceD,
  isPositiveD,
  pointInPolygonD,
  reversePathD,
  simplifyPathsD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type {
  DetectedZLevel,
  ExtractedFeature,
  LoadedPart,
  PartPlacement,
  Polygon2D,
} from '../types/cam';
import { detectHorizontalLevels } from '../geometry/samplePlate';

interface OrientedMeshData {
  positions: Float32Array;
  normals: Float32Array;
  size: [number, number, number];
  levels: DetectedZLevel[];
}

/**
 * Applies the exact same orientation/flip/rotationZ transforms as PartMesh.tsx,
 * centered at XY=0 and anchored with minZ=0.
 */
export function buildOrientedMesh(
  part: LoadedPart,
  placement: PartPlacement
): OrientedMeshData {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.positions.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(part.normals.slice(), 3));

  if (placement.orientAxis === 'y') {
    g.rotateX(Math.PI / 2);
  } else if (placement.orientAxis === 'x') {
    g.rotateY(Math.PI / 2);
  }
  if (placement.flipX) {
    g.rotateX(Math.PI);
  }
  if (placement.rotationZ !== 0) {
    g.rotateZ((placement.rotationZ * Math.PI) / 180);
  }

  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
  g.computeVertexNormals();
  g.computeBoundingBox();

  const b2 = g.boundingBox!;
  const size: [number, number, number] = [
    Math.round((b2.max.x - b2.min.x) * 100) / 100,
    Math.round((b2.max.y - b2.min.y) * 100) / 100,
    Math.round((b2.max.z - b2.min.z) * 100) / 100,
  ];

  const positions = new Float32Array(
    (g.getAttribute('position') as THREE.BufferAttribute).array
  );
  const normals = new Float32Array(
    (g.getAttribute('normal') as THREE.BufferAttribute).array
  );
  const levels = detectHorizontalLevels(positions, normals, size[2]);
  g.dispose();

  return { positions, normals, size, levels };
}

interface Seg2D {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/**
 * Slices a triangle soup at height zSlice and returns cleaned solid cross-section PathsD.
 */
export function sliceMeshAtZ(positions: Float32Array, zSlice: number): PathsD {
  const segs: Seg2D[] = [];
  const triCount = Math.floor(positions.length / 9);

  for (let i = 0; i < triCount; i++) {
    const idx = i * 9;
    const x0 = positions[idx],
      y0 = positions[idx + 1],
      z0 = positions[idx + 2];
    const x1 = positions[idx + 3],
      y1 = positions[idx + 4],
      z1 = positions[idx + 5];
    const x2 = positions[idx + 6],
      y2 = positions[idx + 7],
      z2 = positions[idx + 8];

    const d0 = z0 - zSlice;
    const d1 = z1 - zSlice;
    const d2 = z2 - zSlice;

    // Skip triangles completely above or below zSlice
    if ((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0)) {
      continue;
    }
    // Skip triangles lying directly in the slice plane
    if (Math.abs(d0) < 1e-6 && Math.abs(d1) < 1e-6 && Math.abs(d2) < 1e-6) {
      continue;
    }

    const pts: Array<[number, number]> = [];
    const checkEdge = (
      ax: number,
      ay: number,
      ad: number,
      bx: number,
      by: number,
      bd: number
    ) => {
      if ((ad > 0 && bd <= 0) || (ad <= 0 && bd > 0)) {
        const t = ad / (ad - bd);
        pts.push([ax + t * (bx - ax), ay + t * (by - ay)]);
      }
    };

    checkEdge(x0, y0, d0, x1, y1, d1);
    checkEdge(x1, y1, d1, x2, y2, d2);
    checkEdge(x2, y2, d2, x0, y0, d0);

    if (pts.length === 2) {
      const dx = pts[1][0] - pts[0][0];
      const dy = pts[1][1] - pts[0][1];
      if (dx * dx + dy * dy > 1e-8) {
        segs.push({
          ax: pts[0][0],
          ay: pts[0][1],
          bx: pts[1][0],
          by: pts[1][1],
        });
      }
    }
  }

  if (segs.length < 3) return [];

  const loops = stitchSegmentsToLoops(segs);
  if (loops.length === 0) return [];

  // Normalize winding & clean self-intersections with Clipper2 EvenOdd fill
  const cleaned = unionD(loops, FillRule.EvenOdd, 4);
  return simplifyPathsD(cleaned, 0.012, true);
}

function stitchSegmentsToLoops(segs: Seg2D[]): PathsD {
  const quant = (x: number, y: number) =>
    `${Math.round(x * 100)},${Math.round(y * 100)}`;

  // Adjacency map from quantized vertex -> list of segment indices
  const adj = new Map<string, number[]>();
  const addAdj = (key: string, idx: number) => {
    const arr = adj.get(key);
    if (arr) arr.push(idx);
    else adj.set(key, [idx]);
  };

  for (let i = 0; i < segs.length; i++) {
    addAdj(quant(segs[i].ax, segs[i].ay), i);
    addAdj(quant(segs[i].bx, segs[i].by), i);
  }

  const used = new Uint8Array(segs.length);
  const loops: PathsD = [];

  for (let start = 0; start < segs.length; start++) {
    if (used[start]) continue;
    used[start] = 1;

    const path: PathD = [
      { x: segs[start].ax, y: segs[start].ay },
      { x: segs[start].bx, y: segs[start].by },
    ];
    let curX = segs[start].bx;
    let curY = segs[start].by;
    const startX = segs[start].ax;
    const startY = segs[start].ay;

    for (let step = 0; step < segs.length; step++) {
      // Closed check
      const distStartSq = (curX - startX) ** 2 + (curY - startY) ** 2;
      if (path.length >= 3 && distStartSq < 0.0025) {
        path.pop(); // remove duplicate closing vertex
        break;
      }

      const key = quant(curX, curY);
      const candidates = adj.get(key);
      let nextIdx = -1;
      let flip = false;

      if (candidates) {
        let bestDist = 0.04; // 0.2 mm max snap
        for (const ci of candidates) {
          if (used[ci]) continue;
          const s = segs[ci];
          const dA = (s.ax - curX) ** 2 + (s.ay - curY) ** 2;
          const dB = (s.bx - curX) ** 2 + (s.by - curY) ** 2;
          if (dA < bestDist) {
            bestDist = dA;
            nextIdx = ci;
            flip = false;
          }
          if (dB < bestDist) {
            bestDist = dB;
            nextIdx = ci;
            flip = true;
          }
        }
      }

      // Fallback nearest unused endpoint within 0.25mm for slightly noisy meshes
      if (nextIdx === -1) {
        let bestDist = 0.0625;
        for (let ci = 0; ci < segs.length; ci++) {
          if (used[ci]) continue;
          const s = segs[ci];
          const dA = (s.ax - curX) ** 2 + (s.ay - curY) ** 2;
          const dB = (s.bx - curX) ** 2 + (s.by - curY) ** 2;
          if (dA < bestDist) {
            bestDist = dA;
            nextIdx = ci;
            flip = false;
          }
          if (dB < bestDist) {
            bestDist = dB;
            nextIdx = ci;
            flip = true;
          }
        }
      }

      if (nextIdx === -1) break;
      used[nextIdx] = 1;
      const s = segs[nextIdx];
      curX = flip ? s.ax : s.bx;
      curY = flip ? s.ay : s.by;
      path.push({ x: curX, y: curY });
    }

    if (path.length >= 3) {
      const absArea = Math.abs(areaD(path));
      if (absArea > 0.5) {
        loops.push(path);
      }
    }
  }

  return loops;
}

function getPolygonStats(poly: Polygon2D) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const absArea = Math.abs(areaD(poly));

  // Circle detection: check bounding-box squareness + radial variance + area match
  let circle: { cx: number; cy: number; diameter: number } | undefined;
  const aspect = Math.min(w, h) / Math.max(w, h, 1e-6);
  if (poly.length >= 10 && aspect > 0.94) {
    let rSum = 0;
    let rMin = Infinity;
    let rMax = -Infinity;
    for (const p of poly) {
      const r = Math.hypot(p.x - cx, p.y - cy);
      rSum += r;
      if (r < rMin) rMin = r;
      if (r > rMax) rMax = r;
    }
    const rMean = rSum / poly.length;
    const expectedArea = Math.PI * rMean * rMean;
    const areaRatio = absArea / Math.max(expectedArea, 1e-6);
    if (
      rMax - rMin < Math.max(0.25, rMean * 0.045) &&
      areaRatio > 0.93 &&
      areaRatio < 1.07
    ) {
      circle = {
        cx: Math.round(cx * 100) / 100,
        cy: Math.round(cy * 100) / 100,
        diameter: Math.round(rMean * 2 * 100) / 100,
      };
    }
  }

  return { cx, cy, w, h, area: absArea, circle };
}

interface RawRegion {
  outer: Polygon2D;
  islands: Polygon2D[];
  cx: number;
  cy: number;
  area: number;
  circle?: { cx: number; cy: number; diameter: number };
}

/** Groups Clipper2 PathsD (positive outers + negative holes/islands) into regions */
function groupPathsIntoRegions(paths: PathsD): RawRegion[] {
  const outers: PathD[] = [];
  const holes: PathD[] = [];

  for (const p of paths) {
    if (Math.abs(areaD(p)) < 1.0) continue;
    if (isPositiveD(p)) {
      outers.push(p);
    } else {
      holes.push(p);
    }
  }

  const regions: RawRegion[] = outers.map((outer) => {
    const stats = getPolygonStats(outer);
    return {
      outer,
      islands: [],
      cx: stats.cx,
      cy: stats.cy,
      area: stats.area,
      circle: stats.circle,
    };
  });

  for (const hole of holes) {
    const probe = hole[0];
    // Assign island to smallest containing outer polygon
    let bestRegion: RawRegion | null = null;
    for (const r of regions) {
      const res = pointInPolygonD(probe, r.outer, 4);
      if (res !== PointInPolygonResult.IsOutside) {
        if (!bestRegion || r.area < bestRegion.area) {
          bestRegion = r;
        }
      }
    }
    if (bestRegion) {
      bestRegion.islands.push(hole);
    }
  }

  return regions;
}

/**
 * Extracts all 2.5D machinable features (Outer Contour, Blind Pockets, Circular Bores/Holes)
 * directly from the oriented 3D mesh!
 */
export function extractFeaturesFromPart(
  part: LoadedPart,
  placement: PartPlacement
): {
  features: ExtractedFeature[];
  orientedSize: [number, number, number];
  levels: DetectedZLevel[];
} {
  const mesh = buildOrientedMesh(part, placement);
  const H = mesh.size[2];
  if (H < 0.05) {
    return { features: [], orientedSize: mesh.size, levels: mesh.levels };
  }

  // Unique Z heights sorted descending: [H, ..., 0]
  const rawZs = [H, 0, ...mesh.levels.map((l) => l.z)]
    .map((z) => Math.max(0, Math.min(H, Math.round(z * 100) / 100)))
    .sort((a, b) => b - a);

  const zLevels: number[] = [];
  for (const z of rawZs) {
    if (zLevels.length === 0 || Math.abs(zLevels[zLevels.length - 1] - z) > 0.15) {
      zLevels.push(z);
    }
  }
  if (zLevels.length < 2) {
    zLevels.push(0);
  }

  // Slice each Z band at its midpoint
  const bands: Array<{ zTop: number; zBottom: number; solid: PathsD }> = [];
  let allSolids: PathsD = [];

  for (let i = 0; i < zLevels.length - 1; i++) {
    const zTop = zLevels[i];
    const zBottom = zLevels[i + 1];
    if (zTop - zBottom < 0.1) continue;
    const zMid = (zTop + zBottom) / 2;
    const solid = sliceMeshAtZ(mesh.positions, zMid);
    if (solid.length > 0) {
      bands.push({ zTop, zBottom, solid });
      allSolids = allSolids.concat(solid);
    }
  }

  if (bands.length === 0) {
    return { features: [], orientedSize: mesh.size, levels: mesh.levels };
  }

  // Outer silhouette = union of all solid slices, keeping ONLY positive outer boundaries
  const unionAll = unionD(allSolids, FillRule.NonZero, 4);
  const outerSilhouettes = unionAll
    .filter((p) => isPositiveD(p) && Math.abs(areaD(p)) > 4)
    .map((p) => simplifyPathsD([p], 0.015, true)[0]);

  const features: ExtractedFeature[] = [];

  // Track active open cavities from top down so contiguous bands merge into ONE feature!
  interface OpenCavity {
    region: RawRegion;
    topZ: number;
    bottomZ: number;
  }
  const activeCavities: OpenCavity[] = [];
  const finishedCavities: OpenCavity[] = [];

  for (const band of bands) {
    // Void to cut in this band = OuterSilhouette - Solid(band)
    const voids = differenceD(outerSilhouettes, band.solid, FillRule.NonZero, 4);
    const regions = groupPathsIntoRegions(voids);

    const matchedActive = new Set<number>();

    for (const reg of regions) {
      // Try matching an existing open cavity directly above this band
      let foundIdx = -1;
      for (let ai = 0; ai < activeCavities.length; ai++) {
        if (matchedActive.has(ai)) continue;
        const ac = activeCavities[ai];
        const dist = Math.hypot(ac.region.cx - reg.cx, ac.region.cy - reg.cy);
        const areaDiff =
          Math.abs(ac.region.area - reg.area) / Math.max(ac.region.area, reg.area, 1);
        if (dist < 0.8 && areaDiff < 0.04) {
          foundIdx = ai;
          break;
        }
      }

      if (foundIdx !== -1) {
        matchedActive.add(foundIdx);
        activeCavities[foundIdx].bottomZ = band.zBottom;
      } else {
        // New cavity opening at band.zTop (either top of part OR stepped bore below a wider pocket!)
        activeCavities.push({
          region: reg,
          topZ: band.zTop,
          bottomZ: band.zBottom,
        });
        matchedActive.add(activeCavities.length - 1);
      }
    }

    // Close cavities that didn't continue into this band (blind pocket floor reached!)
    for (let ai = activeCavities.length - 1; ai >= 0; ai--) {
      if (!matchedActive.has(ai)) {
        finishedCavities.push(activeCavities[ai]);
        activeCavities.splice(ai, 1);
      }
    }
  }

  // Remaining active cavities broke through to the bottom
  for (const ac of activeCavities) {
    finishedCavities.push(ac);
  }

  // Convert cavities into clean ExtractedFeature entries
  let pocketIdx = 1;
  let boreIdx = 1;

  for (const cav of finishedCavities) {
    const isThrough = cav.bottomZ <= 0.08;
    const isCircle = Boolean(cav.region.circle) && cav.region.islands.length === 0;
    const depth = Math.round((cav.topZ - cav.bottomZ) * 100) / 100;

    if (isCircle && cav.region.circle) {
      const d = cav.region.circle.diameter;
      features.push({
        id: `bore-${boreIdx}`,
        kind: 'bore',
        name: isThrough
          ? `Ø${d.toFixed(1)}mm Through-Bore #${boreIdx}`
          : `Ø${d.toFixed(1)}mm Bearing/Blind Bore (${depth}mm deep)`,
        outer: isPositiveD(cav.region.outer)
          ? cav.region.outer
          : reversePathD(cav.region.outer),
        islands: [],
        topZ: cav.topZ,
        bottomZ: cav.bottomZ,
        isThrough,
        circle: cav.region.circle,
        area: Math.round(cav.region.area),
      });
      boreIdx++;
    } else {
      features.push({
        id: `pocket-${pocketIdx}`,
        kind: 'pocket',
        name: isThrough
          ? `Through Pocket #${pocketIdx}`
          : `Blind Pocket #${pocketIdx} (${depth}mm deep)`,
        outer: isPositiveD(cav.region.outer)
          ? cav.region.outer
          : reversePathD(cav.region.outer),
        islands: cav.region.islands,
        topZ: cav.topZ,
        bottomZ: cav.bottomZ,
        isThrough,
        area: Math.round(cav.region.area),
      });
      pocketIdx++;
    }
  }

  // Add outer contour feature(s)
  outerSilhouettes.forEach((poly, idx) => {
    const stats = getPolygonStats(poly);
    features.push({
      id: `outer-${idx + 1}`,
      kind: 'outer-contour',
      name:
        outerSilhouettes.length === 1
          ? `Outer Profile (${Math.round(stats.w)}×${Math.round(stats.h)}mm)`
          : `Outer Profile #${idx + 1}`,
      outer: isPositiveD(poly) ? poly : reversePathD(poly),
      islands: [],
      topZ: H,
      bottomZ: 0,
      isThrough: true,
      area: Math.round(stats.area),
    });
  });

  return { features, orientedSize: mesh.size, levels: mesh.levels };
}
