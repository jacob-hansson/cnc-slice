import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetectedZLevel, LoadedPart } from '../types/cam';

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

function makeCircleHole(cx: number, cy: number, radius: number, segments = 48): THREE.Path {
  const path = new THREE.Path();
  path.absarc(cx, cy, radius, 0, Math.PI * 2, true);
  // Ensure smooth discretization via curveSegments on ExtrudeGeometry
  void segments;
  return path;
}

function makeRoundedRectHole(cx: number, cy: number, w: number, h: number, r: number): THREE.Path {
  const p = new THREE.Path();
  const x = cx - w / 2;
  const y = cy - h / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r);
  p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r);
  p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

export function detectHorizontalLevels(positions: Float32Array, normals: Float32Array, totalHeight: number): DetectedZLevel[] {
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
    // Check average normal Z (upward-facing flat faces)
    const nz = (normals[idx + 2] + normals[idx + 5] + normals[idx + 8]) / 3;
    if (nz < 0.96) continue;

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
    const area = 0.5 * cross.length();
    if (area < 0.1) continue;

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

  const merged = mergeGeometries(
    [layer1.toNonIndexed(), layer2.toNonIndexed(), layer3.toNonIndexed()],
    false
  );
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
