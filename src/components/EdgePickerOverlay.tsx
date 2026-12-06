import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import type { SelectableEdge } from '../types/cam';

function EdgeHitTube({
  edge,
  zHeight,
  isSelected,
  isHovered,
  onHover,
  onUnhover,
  onClick,
}: {
  edge: SelectableEdge;
  zHeight: number;
  isSelected: boolean;
  isHovered: boolean;
  onHover: () => void;
  onUnhover: () => void;
  onClick: () => void;
}) {
  const { linePts, tubeGeom } = useMemo(() => {
    const pts: Array<[number, number, number]> = edge.points.map((p) => [
      p.x,
      p.y,
      zHeight,
    ]);
    const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    // Build lightweight invisible hit tube so clicking an edge is super forgiving!
    let geom: THREE.TubeGeometry | null = null;
    if (vecs.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.01);
      const tubularSegs = Math.min(64, Math.max(8, vecs.length * 2));
      geom = new THREE.TubeGeometry(curve, tubularSegs, 2.4, 6, false);
    }
    return { linePts: pts, tubeGeom: geom };
  }, [edge.points, zHeight]);

  useEffect(() => {
    return () => {
      tubeGeom?.dispose();
    };
  }, [tubeGeom]);

  if (linePts.length < 2) return null;

  const color = isHovered
    ? '#facc15' // Bright yellow hover (entire chain when Chain ON!)
    : isSelected
    ? '#38bdf8' // Electric sky-blue selected
    : '#94a3b8'; // Subtle slate selectable rail

  const lineWidth = isHovered ? 4.5 : isSelected ? 4.0 : 2.0;

  return (
    <group>
      <Line points={linePts} color={color} lineWidth={lineWidth} />
      {tubeGeom && (
        <mesh
          geometry={tubeGeom}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
            onHover();
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'auto';
            onUnhover();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
        >
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Interactive 3D CAD edge & chain picker overlay (Fusion CAM style).
 * Activates whenever the user hits "Select in 3D" on any operation!
 */
export function EdgePickerOverlay() {
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const pickingOpId = useCncStore((s) => s.pickingOpId);
  const pickChainMode = useCncStore((s) => s.pickChainMode);
  const selectableEdges = useCncStore((s) => s.selectableEdges);
  const operations = useCncStore((s) => s.operations);
  const togglePickEdge = useCncStore((s) => s.togglePickEdge);

  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [pickingOpId]);

  if (!pickingOpId || !part) return null;

  const op = operations.find((o) => o.id === pickingOpId);
  if (!op) return null;

  const dims = getEffectiveStockDims(stock, part, placement);
  const [, , pz] = getOrientedPartSize(part, placement);

  const partX = stock.bedPositionX + dims.width / 2 + placement.offsetX;
  const partY = stock.bedPositionY + dims.depth / 2 + placement.offsetY;
  const partBottomZ = dims.thickness - stock.topOffsetZ - pz;

  const selectedSet = new Set(op.selectedEdgeIds);
  const hoveredEdge = selectableEdges.find((e) => e.id === hoveredEdgeId) ?? null;

  // Filter edges compatible with the operation type
  const visibleEdges = selectableEdges.filter((e) => {
    if (op.type === 'bore') return e.featureKind === 'bore';
    if (op.type === 'pocket') return e.featureKind === 'pocket' || e.featureKind === 'bore';
    return true; // contour & chamfer can pick ANY edge or chain!
  });

  return (
    <group name="edge-picker-3d" position={[partX, partY, partBottomZ]}>
      {visibleEdges.map((edge) => {
        const isSelected = selectedSet.has(edge.id);
        const isHovered = Boolean(
          hoveredEdge &&
            (pickChainMode
              ? edge.chainId === hoveredEdge.chainId
              : edge.id === hoveredEdge.id)
        );
        return (
          <EdgeHitTube
            key={edge.id}
            edge={edge}
            zHeight={edge.topZ + 0.18}
            isSelected={isSelected}
            isHovered={isHovered}
            onHover={() => setHoveredEdgeId(edge.id)}
            onUnhover={() =>
              setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))
            }
            onClick={() => togglePickEdge(edge.id)}
          />
        );
      })}
    </group>
  );
}
