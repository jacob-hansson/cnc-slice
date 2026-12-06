import * as THREE from 'three';

export interface PlanarFaceCluster {
  id: string;
  normal: [number, number, number];
  centroid: [number, number, number];
  area: number;
  /** Flat triangle vertex coordinates (x,y,z...) in the mesh's current space */
  positions: Float32Array;
  label: string;
}

/**
 * Detects significant flat planar faces on any 3D mesh (STEP, STL, or procedural plate)
 * for PrusaSlicer / Bambu Studio–style "Lay Flat / Place on Face" orientation picking!
 */
export function extractPlanarFaceClusters(
  positions: Float32Array,
  maxClusters = 24
): PlanarFaceCluster[] {
  const triCount = Math.floor(positions.length / 9);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  interface Bucket {
    nxSum: number;
    nySum: number;
    nzSum: number;
    cxSum: number;
    cySum: number;
    czSum: number;
    area: number;
    tris: number[];
  }

  const buckets = new Map<string, Bucket>();

  for (let i = 0; i < triCount; i++) {
    const o = i * 9;
    a.set(positions[o], positions[o + 1], positions[o + 2]);
    b.set(positions[o + 3], positions[o + 4], positions[o + 5]);
    c.set(positions[o + 6], positions[o + 7], positions[o + 8]);

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    const len = cross.length();
    if (len < 1e-5) continue;

    const area = 0.5 * len;
    if (area < 0.02) continue;

    const nx = cross.x / len;
    const ny = cross.y / len;
    const nz = cross.z / len;

    // Signed plane distance from origin
    const d = nx * a.x + ny * a.y + nz * a.z;

    // Quantize normal (~3.5° bins) and plane offset (0.4 mm bins)
    const qnx = Math.round(nx * 16);
    const qny = Math.round(ny * 16);
    const qnz = Math.round(nz * 16);
    const qd = Math.round(d * 2.5);
    const key = `${qnx},${qny},${qnz}|${qd}`;

    const triCx = (a.x + b.x + c.x) / 3;
    const triCy = (a.y + b.y + c.y) / 3;
    const triCz = (a.z + b.z + c.z) / 3;

    const prev = buckets.get(key);
    if (prev) {
      prev.nxSum += nx * area;
      prev.nySum += ny * area;
      prev.nzSum += nz * area;
      prev.cxSum += triCx * area;
      prev.cySum += triCy * area;
      prev.czSum += triCz * area;
      prev.area += area;
      prev.tris.push(o);
    } else {
      buckets.set(key, {
        nxSum: nx * area,
        nySum: ny * area,
        nzSum: nz * area,
        cxSum: triCx * area,
        cySum: triCy * area,
        czSum: triCz * area,
        area,
        tris: [o],
      });
    }
  }

  // Sort by largest area first and keep meaningful clickable faces
  const sorted = Array.from(buckets.values())
    .filter((bk) => bk.area >= 6)
    .sort((u, v) => v.area - u.area)
    .slice(0, maxClusters);

  return sorted.map((bk, idx) => {
    const nLen = Math.hypot(bk.nxSum, bk.nySum, bk.nzSum) || 1;
    const nx = bk.nxSum / nLen;
    const ny = bk.nySum / nLen;
    const nz = bk.nzSum / nLen;

    const outPos = new Float32Array(bk.tris.length * 9);
    for (let ti = 0; ti < bk.tris.length; ti++) {
      const srcO = bk.tris[ti];
      const dstO = ti * 9;
      for (let k = 0; k < 9; k++) {
        outPos[dstO + k] = positions[srcO + k];
      }
    }

    let label = `Face #${idx + 1}`;
    if (nz > 0.95) label = 'Top Face';
    else if (nz < -0.95) label = 'Bottom Face';
    else if (Math.abs(ny) > 0.95) label = ny > 0 ? 'Back Side' : 'Front Side';
    else if (Math.abs(nx) > 0.95) label = nx > 0 ? 'Right Side' : 'Left Side';

    return {
      id: `face-${idx}`,
      normal: [nx, ny, nz],
      centroid: [bk.cxSum / bk.area, bk.cySum / bk.area, bk.czSum / bk.area],
      area: Math.round(bk.area),
      positions: outPos,
      label,
    };
  });
}

/**
 * Permanently rotates a part's vertex positions by a quaternion, re-centers XY=0,
 * sets minZ=0, and recomputes clean vertex normals & bounding box size.
 */
export function bakeQuaternionIntoPositions(
  rawPositions: Float32Array,
  quat: THREE.Quaternion
): {
  positions: Float32Array;
  normals: Float32Array;
  size: [number, number, number];
} {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(rawPositions.slice(), 3));

  const mat = new THREE.Matrix4().makeRotationFromQuaternion(quat);
  g.applyMatrix4(mat);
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
  g.dispose();

  return { positions, normals, size };
}
