import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetectedZLevel, LoadedPart } from '../types/cam';

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const pts: THREE.Vector2[] = [];
  const hw = w / 2;
  const hh = h / 2;
  const corners: Array<[number, number, number, number]> = [
    [hw - r, -hh + r, -Math.PI / 2, 0],
    [hw - r, hh - r, 0, Math.PI / 2],
    [-hw + r, hh - r, Math.PI / 2, Math.PI],
    [-hw + r, -hh + r, Math.PI, (3 * Math.PI) / 2],
  ];
  const segs = 12;
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + ((a1 - a0) * i) / segs;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  }
  return new THREE.Shape(pts);
}

function makeCircleHole(cx: number, cy: number, radius: number, segments = 48): THREE.Path {
  const pts: THREE.Vector2[] = [];
  // Clockwise winding for holes (opposite of CCW outer shape)
  for (let i = 0; i < segments; i++) {
    const a = -(i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector2(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius));
  }
  return new THREE.Path(pts);
}

function makeRoundedRectHole(cx: number, cy: number, w: number, h: number, r: number): THREE.Path {
  const pts: THREE.Vector2[] = [];
  const hw = w / 2;
  const hh = h / 2;
  const corners: Array<[number, number, number, number]> = [
    [cx + hw - r, cy - hh + r, -Math.PI / 2, 0],
    [cx + hw - r, cy + hh - r, 0, Math.PI / 2],
    [cx - hw + r, cy + hh - r, Math.PI / 2, Math.PI],
    [cx - hw + r, cy - hh + r, Math.PI, (3 * Math.PI) / 2],
  ];
  const segs = 10;
  for (const [kx, ky, a0, a1] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + ((a1 - a0) * i) / segs;
      pts.push(new THREE.Vector2(kx + Math.cos(a) * r, ky + Math.sin(a) * r));
    }
  }
  pts.reverse(); // Clockwise winding for hole
  return new THREE.Path(pts);
}

export function detectHorizontalLevels(positions: Float32Array, _normals: Float32Array, totalHeight: number): DetectedZLevel[] {
  const buckets = new Map<number, { zSum: number; area: number; count: number }>();
  const triCount = Math.floor(positions.length / 9);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let i = 0; i < triCount; i++) {
    const idx = i * 9;
    const z0 = positions[idx + 2];
    const z1 = positions[idx + 5];
    const z2 = positions[idx + 8];
    const zAvg = (z0 + z1 + z2) / 3;
    if (Math.max(Math.abs(z0 - zAvg), Math.abs(z1 - zAvg), Math.abs(z2 - zAvg)) > 0.05) {
      continue;
    }

    a.set(positions[idx], positions[idx + 1], z0);
    b.set(positions[idx + 3], positions[idx + 4], z1);
    c.set(positions[idx + 6], positions[idx + 7], z2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    const len = cross.length();
    if (len < 1e-5) continue;

    // Geometric face normal check (immune to vertex normal smoothing or flipped STL caps)
    const absNz = Math.abs(cross.z) / len;
    if (absNz < 0.96) continue;

    const area = 0.5 * len;
    if (area < 0.05) continue;

    const key = Math.round(zAvg * 20) / 20; // 0.05 mm quantization
    const prev = buckets.get(key);
    if (prev) {
      prev.zSum += zAvg * area;
      prev.area += area;
      prev.count += 1;
    } else {
      buckets.set(key, { zSum: zAvg * area, area, count: 1 });
    }
  }

  const levels: DetectedZLevel[] = [];
  for (const [, val] of buckets.entries()) {
    if (val.area < 4) continue; // Ignore tiny artifacts
    const z = Math.round((val.zSum / val.area) * 100) / 100;
    let kind: DetectedZLevel['kind'] = 'pocket-floor';
    if (Math.abs(z - totalHeight) < 0.1) kind = 'top';
    else if (z < 0.1) kind = 'bottom';
    levels.push({
      z,
      area: Math.round(val.area),
      faceCount: val.count,
      kind,
    });
  }

  // Add bottom reference if not present
  if (!levels.some((l) => l.kind === 'bottom')) {
    levels.push({ z: 0, area: 0, faceCount: 0, kind: 'bottom' });
  }

  return levels.sort((l1, l2) => l2.z - l1.z);
}

/**
 * Generates a realistic Mobula 2.5D aluminum bearing bulkhead plate:
 * - 210 × 130 × 10 mm rounded plate
 * - Central Ø42mm × 6mm deep blind bearing pocket (floor at Z = 4mm)
 * - Central Ø22mm through-bore
 * - Two 42 × 64 mm lightening pockets (floor at Z = 5.5mm)
 * - 4× corner Ø6.5mm M6 mounting through-holes
 */
export function createSampleMobulaPlate(): LoadedPart {
  const W = 210;
  const H = 130;
  const R = 14;
  const boltCoords: Array<[number, number]> = [
    [-W / 2 + 16, -H / 2 + 16],
    [W / 2 - 16, -H / 2 + 16],
    [W / 2 - 16, H / 2 - 16],
    [-W / 2 + 16, H / 2 - 16],
  ];

  // Layer 1 (Z: 0 -> 4mm): Full plate with through-bore (Ø22) + 4 M6 holes
  const baseShape = makeRoundedRectShape(W, H, R);
  baseShape.holes.push(makeCircleHole(0, 0, 11));
  for (const [bx, by] of boltCoords) {
    baseShape.holes.push(makeCircleHole(bx, by, 3.25));
  }
  const layer1 = new THREE.ExtrudeGeometry(baseShape, {
    depth: 4.0,
    bevelEnabled: false,
    curveSegments: 48,
  });

  // Layer 2 (Z: 4 -> 5.5mm): Bearing pocket (Ø42mm) opens up here
  const midShape = makeRoundedRectShape(W, H, R);
  midShape.holes.push(makeCircleHole(0, 0, 21));
  for (const [bx, by] of boltCoords) {
    midShape.holes.push(makeCircleHole(bx, by, 3.25));
  }
  const layer2 = new THREE.ExtrudeGeometry(midShape, {
    depth: 1.5,
    bevelEnabled: false,
    curveSegments: 48,
  });
  layer2.translate(0, 0, 4.0);

  // Layer 3 (Z: 5.5 -> 10mm): Bearing pocket + 2 side lightening pockets
  const topShape = makeRoundedRectShape(W, H, R);
  topShape.holes.push(makeCircleHole(0, 0, 21));
  topShape.holes.push(makeRoundedRectHole(-62, 0, 44, 62, 10));
  topShape.holes.push(makeRoundedRectHole(62, 0, 44, 62, 10));
  for (const [bx, by] of boltCoords) {
    topShape.holes.push(makeCircleHole(bx, by, 3.25));
  }
  const layer3 = new THREE.ExtrudeGeometry(topShape, {
    depth: 4.5,
    bevelEnabled: false,
    curveSegments: 48,
  });
  layer3.translate(0, 0, 5.5);

  const merged = mergeGeometries([layer1, layer2, layer3], false);
  if (!merged) {
    throw new Error('Failed to build sample Mobula plate geometry');
  }

  merged.computeVertexNormals();
  merged.computeBoundingBox();

  const posAttr = merged.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = merged.getAttribute('normal') as THREE.BufferAttribute;
  const positions = new Float32Array(posAttr.array);
  const normals = new Float32Array(normAttr.array);

  const box = merged.boundingBox!;
  const size: [number, number, number] = [
    Math.round((box.max.x - box.min.x) * 100) / 100,
    Math.round((box.max.y - box.min.y) * 100) / 100,
    Math.round((box.max.z - box.min.z) * 100) / 100,
  ];

  const detectedLevels = detectHorizontalLevels(positions, normals, size[2]);

  layer1.dispose();
  layer2.dispose();
  layer3.dispose();
  merged.dispose();

  return {
    id: 'sample-mobula-bearing-plate',
    name: 'mobula_bearing_bulkhead_10mm.step (Sample)',
    format: 'sample',
    positions,
    normals,
    size,
    triangleCount: Math.floor(positions.length / 9),
    brepFaceCount: 28,
    detectedLevels,
  };
}
