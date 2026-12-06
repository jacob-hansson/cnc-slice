import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import occtimportjs, { type OcctModule } from 'occt-import-js';
import occtWasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';
import type { LoadedPart } from '../types/cam';
import { detectHorizontalLevels } from './samplePlate';

let occtPromise: Promise<OcctModule> | null = null;

function getOcct(): Promise<OcctModule> {
  if (!occtPromise) {
    occtPromise = occtimportjs({
      locateFile: () => occtWasmUrl,
    });
  }
  return occtPromise;
}

/**
 * Normalizes a non-indexed BufferGeometry:
 * - Optionally auto-orients thinnest dimension onto +Z (ideal for flat CNC plates)
 * - Centers X and Y at 0
 * - Shifts minZ to 0
 */
function finalizeGeometry(
  rawGeom: THREE.BufferGeometry,
  name: string,
  format: 'step' | 'stl',
  brepFaceCount?: number
): LoadedPart {
  const geom = rawGeom.index ? rawGeom.toNonIndexed() : rawGeom.clone();
  geom.computeBoundingBox();
  const box = geom.boundingBox!;
  const dx = box.max.x - box.min.x;
  const dy = box.max.y - box.min.y;
  const dz = box.max.z - box.min.z;

  // Auto lay-flat: if Fusion exported Y-up (common for plates where Y is thickness)
  if (dy < dz && dy < dx) {
    geom.rotateX(Math.PI / 2);
  } else if (dx < dz && dx < dy) {
    geom.rotateY(Math.PI / 2);
  }

  geom.computeBoundingBox();
  const b2 = geom.boundingBox!;
  const cx = (b2.min.x + b2.max.x) / 2;
  const cy = (b2.min.y + b2.max.y) / 2;
  const minZ = b2.min.z;
  geom.translate(-cx, -cy, -minZ);
  geom.computeVertexNormals();
  geom.computeBoundingBox();

  const b3 = geom.boundingBox!;
  const size: [number, number, number] = [
    Math.round((b3.max.x - b3.min.x) * 100) / 100,
    Math.round((b3.max.y - b3.min.y) * 100) / 100,
    Math.round((b3.max.z - b3.min.z) * 100) / 100,
  ];

  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute;
  const positions = new Float32Array(posAttr.array);
  const normals = new Float32Array(normAttr.array);
  const detectedLevels = detectHorizontalLevels(positions, normals, size[2]);

  geom.dispose();

  return {
    id: `${name}-${Date.now()}`,
    name,
    format,
    positions,
    normals,
    size,
    triangleCount: Math.floor(positions.length / 9),
    brepFaceCount,
    detectedLevels,
  };
}

export async function loadStepFile(file: File): Promise<LoadedPart> {
  const occt = await getOcct();
  const buffer = new Uint8Array(await file.arrayBuffer());
  const result = occt.ReadStepFile(buffer, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'absolute_value',
    linearDeflection: 0.08,
    angularDeflection: 0.25,
  });

  if (!result.success || result.meshes.length === 0) {
    throw new Error('Could not parse any 3D solids from this STEP file.');
  }

  // Merge all solid meshes into one non-indexed geometry
  const allPositions: number[] = [];
  let totalBrepFaces = 0;

  for (const mesh of result.meshes) {
    const pos = mesh.attributes.position.array;
    const idx = mesh.index?.array;
    if (mesh.brep_faces) {
      totalBrepFaces += mesh.brep_faces.length;
    }

    if (idx && idx.length > 0) {
      for (let i = 0; i < idx.length; i++) {
        const v = idx[i] * 3;
        allPositions.push(pos[v], pos[v + 1], pos[v + 2]);
      }
    } else {
      for (let i = 0; i < pos.length; i++) {
        allPositions.push(pos[i]);
      }
    }
  }

  if (allPositions.length === 0) {
    throw new Error('STEP file contained empty geometry.');
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(allPositions, 3));
  const part = finalizeGeometry(geom, file.name, 'step', totalBrepFaces || undefined);
  geom.dispose();
  return part;
}

export async function loadStlFile(file: File): Promise<LoadedPart> {
  const loader = new STLLoader();
  const arrayBuffer = await file.arrayBuffer();
  const geom = loader.parse(arrayBuffer);
  const part = finalizeGeometry(geom, file.name, 'stl');
  geom.dispose();
  return part;
}

export async function loadCadFile(file: File): Promise<LoadedPart> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.step') || lower.endsWith('.stp')) {
    return loadStepFile(file);
  }
  if (lower.endsWith('.stl')) {
    return loadStlFile(file);
  }
  throw new Error(`Unsupported file format "${file.name}". Drop a .step, .stp, or .stl file.`);
}
