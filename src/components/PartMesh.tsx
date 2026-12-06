import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';

export function PartMesh() {
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const materials = useCncStore((s) => s.materials);
  const showPartModel = useCncStore((s) => s.showPartModel);
  const showStockSim = useCncStore((s) => s.showStockSim);
  const showWireframe = useCncStore((s) => s.showWireframe);
  const showZLevels = useCncStore((s) => s.showZLevels);

  const activeMaterial =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];

  // Build oriented geometry centered XY=0, minZ=0
  const { geometry, edgesGeometry } = useMemo(() => {
    if (!part) return { geometry: null, edgesGeometry: null };

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.positions.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(part.normals.slice(), 3));

    // Apply user orientation axis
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

    // Re-center XY and anchor bottom at Z=0
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(
      -(b.min.x + b.max.x) / 2,
      -(b.min.y + b.max.y) / 2,
      -b.min.z
    );
    g.computeVertexNormals();

    const edges = new THREE.EdgesGeometry(g, 28);
    return { geometry: g, edgesGeometry: edges };
  }, [part, placement.orientAxis, placement.flipX, placement.rotationZ]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
      edgesGeometry?.dispose();
    };
  }, [geometry, edgesGeometry]);

  if (!part || !geometry || !edgesGeometry || !showPartModel) return null;

  const dims = getEffectiveStockDims(stock, part, placement);
  const [px, py, pz] = getOrientedPartSize(part, placement);

  // Position part in machine bed space using effective stock offsets (Snug / Relative / Fixed!)
  const partX = stock.bedPositionX + dims.width / 2 + dims.partOffsetX;
  const partY = stock.bedPositionY + dims.depth / 2 + dims.partOffsetY;
  const partBottomZ = dims.thickness - dims.topOffsetZ - pz;

  const pocketLevels = part.detectedLevels.filter((l) => l.kind === 'pocket-floor');

  return (
    <group name="loaded-part" position={[partX, partY, partBottomZ]}>
      <mesh geometry={geometry} castShadow={!showStockSim} receiveShadow>
        {showStockSim ? (
          /* Translucent ghost overlay when comparing CAD model against live Stock Sim */
          <meshStandardMaterial
            color="#38bdf8"
            transparent
            opacity={0.32}
            roughness={0.3}
            depthWrite={false}
          />
        ) : (
          <meshStandardMaterial
            color={activeMaterial.color}
            roughness={activeMaterial.roughness}
            metalness={activeMaterial.metalness}
            wireframe={showWireframe}
          />
        )}
      </mesh>

      {/* Crisp CAD silhouette edges */}
      {!showWireframe && (
        <lineSegments geometry={edgesGeometry}>
          <lineBasicMaterial color="#18181b" transparent opacity={0.45} />
        </lineSegments>
      )}

      {/* Subtle cyan highlight borders for auto-detected pocket Z levels */}
      {showZLevels &&
        placement.orientAxis === 'z' &&
        !placement.flipX &&
        pocketLevels.map((lvl, idx) => {
          const hw = px / 2 + 2;
          const hh = py / 2 + 2;
          return (
            <Line
              key={idx}
              points={[
                [-hw, -hh, lvl.z],
                [hw, -hh, lvl.z],
                [hw, hh, lvl.z],
                [-hw, hh, lvl.z],
                [-hw, -hh, lvl.z],
              ]}
              color="#22d3ee"
              lineWidth={1}
              dashed
              dashSize={4}
              gapSize={3}
            />
          );
        })}
    </group>
  );
}
