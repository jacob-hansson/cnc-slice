import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ToolDef } from '../types/cam';
import { evalToolProfileZ } from '../cam/stockSimulator';

/**
 * Renders the REAL 3D revolved cutter geometry (Flat, Ball, Bull, 90° Chamfer/V-Bit,
 * Tapered, Roundover, Slot/T-Slot, Drill) at the active spindle tip in CNC Z-up space.
 */
export function ToolMesh3D({
  tool,
  isCutting,
}: {
  tool: ToolDef;
  isCutting: boolean;
}) {
  const { cutterGeom, shankStartZ, shankLen, shankR } = useMemo(() => {
    const R = Math.max(0.25, tool.diameter / 2);
    const loc = Math.max(4, Math.min(45, tool.fluteLength || 18));
    const sR = Math.max(0.5, tool.shankDiameter / 2);
    const pts: THREE.Vector2[] = [];

    if (tool.type === 'slot-cutter') {
      const neckR = Math.min(R * 0.8, Math.max(0.5, (tool.neckDiameter ?? 5) / 2));
      const discH = Math.max(1, Math.min(loc - 2, tool.cutterHeight ?? 3));
      pts.push(new THREE.Vector2(0, 0));
      pts.push(new THREE.Vector2(R, 0));
      pts.push(new THREE.Vector2(R, discH));
      pts.push(new THREE.Vector2(neckR, discH));
      pts.push(new THREE.Vector2(neckR, loc));
      pts.push(new THREE.Vector2(0, loc));
    } else {
      // Sample exact bottom profile z(r) from centerline to outer radius R
      const samples = 24;
      let maxProfileZ = 0;
      for (let i = 0; i <= samples; i++) {
        const r = (i / samples) * R;
        const z = evalToolProfileZ(tool, r);
        const clampedZ = Number.isNaN(z) ? maxProfileZ : Math.min(loc, z);
        maxProfileZ = Math.max(maxProfileZ, clampedZ);
        pts.push(new THREE.Vector2(r, clampedZ));
      }
      // Side flute cylinder up to LOC
      if (maxProfileZ < loc - 0.1) {
        pts.push(new THREE.Vector2(R, loc));
      }
      pts.push(new THREE.Vector2(0, loc));
    }

    const geom = new THREE.LatheGeometry(pts, 32);
    // LatheGeometry revolves around +Y; rotate +90° around X so tip is at Z=0 and axis goes +Z!
    geom.rotateX(Math.PI / 2);
    geom.computeVertexNormals();

    return {
      cutterGeom: geom,
      shankStartZ: loc,
      shankLen: Math.max(10, Math.min(30, (tool.overallLength || 50) - loc)),
      shankR: sR,
    };
  }, [tool]);

  useEffect(() => {
    return () => {
      cutterGeom.dispose();
    };
  }, [cutterGeom]);

  const cutterColor =
    tool.type === 'chamfer' || tool.type === 'roundover'
      ? '#fbbf24'
      : isCutting
      ? '#38bdf8'
      : '#e4e4e7';

  return (
    <group name="active-cutter-3d">
      {/* Real shaped carbide flute body */}
      <mesh geometry={cutterGeom}>
        <meshStandardMaterial
          color={cutterColor}
          metalness={0.85}
          roughness={0.22}
        />
      </mesh>

      {/* Shank */}
      <mesh
        position={[0, 0, shankStartZ + shankLen / 2]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <cylinderGeometry args={[shankR, shankR, shankLen, 24]} />
        <meshStandardMaterial color="#a1a1aa" metalness={0.9} roughness={0.25} />
      </mesh>

      {/* ER Collet Nut */}
      <mesh
        position={[0, 0, shankStartZ + shankLen + 7]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <cylinderGeometry args={[12, 10, 14, 6]} />
        <meshStandardMaterial color="#27272a" metalness={0.65} roughness={0.35} />
      </mesh>
    </group>
  );
}
