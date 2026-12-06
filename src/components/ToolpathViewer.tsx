import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { computeWcsTransform } from '../cam/toolpathEngine';
import { buildSimTimeline, findActiveAtProgress } from '../cam/simTimeline';
import { ToolMesh3D } from './ToolMesh3D';
import type { MoveKind } from '../types/cam';

const MOVE_COLORS: Record<MoveKind, THREE.Color> = {
  rapid: new THREE.Color('#facc15'),
  plunge: new THREE.Color('#fb923c'),
  ramp: new THREE.Color('#f97316'),
  cut: new THREE.Color('#34d399'),
  finish: new THREE.Color('#38bdf8'),
  tab: new THREE.Color('#e879f9'),
};

export function ToolpathViewer() {
  const sliceResult = useCncStore((s) => s.sliceResult);
  const showToolpaths = useCncStore((s) => s.showToolpaths);
  const showRapids = useCncStore((s) => s.showRapids);
  const selectedOpId = useCncStore((s) => s.selectedOpId);
  const hiddenOpIds = useCncStore((s) => s.hiddenOpIds);
  const simProgress = useCncStore((s) => s.simProgress);
  const simPlaying = useCncStore((s) => s.simPlaying);
  const simSpeed = useCncStore((s) => s.simSpeed);
  const setSimProgress = useCncStore((s) => s.setSimProgress);
  const setSimPlaying = useCncStore((s) => s.setSimPlaying);

  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const tools = useCncStore((s) => s.tools);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const showStockSim = useCncStore((s) => s.showStockSim);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const stockDims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : [0, 0, 0];

  const wcs = useMemo(
    () => computeWcsTransform(machine, stock, stockDims, partSize[2], placement),
    [machine, stock, stockDims, partSize, placement]
  );

  // Build synchronized visible timeline (shared with StockSimulationMesh & SimulatorBar)
  const timeline = useMemo(
    () => buildSimTimeline(sliceResult, tools, hiddenOpIds),
    [sliceResult, tools, hiddenOpIds]
  );

  // Animate simulation playback
  useFrame((_, delta) => {
    if (!simPlaying || timeline.items.length === 0) return;
    const step = (delta * simSpeed) / timeline.totalDuration;
    const next = simProgress + step;
    if (next >= 1) {
      setSimProgress(1);
      setSimPlaying(false);
    } else {
      setSimProgress(next);
    }
  });

  // Compute current active cutter tip position and tool diameter
  const cutterState = useMemo(() => {
    if (timeline.items.length === 0) return null;
    const { moveIndex, moveFrac, item: active } = findActiveAtProgress(
      timeline,
      simProgress
    );
    if (!active) return null;

    const x =
      active.move.from[0] + (active.move.to[0] - active.move.from[0]) * moveFrac;
    const y =
      active.move.from[1] + (active.move.to[1] - active.move.from[1]) * moveFrac;
    const z =
      active.move.from[2] + (active.move.to[2] - active.move.from[2]) * moveFrac;

    return {
      moveIndex,
      posBed: [
        x + wcs.wcsOriginBedX,
        y + wcs.wcsOriginBedY,
        z + wcs.wcsOriginBedZ,
      ] as [number, number, number],
      tool: active.tool,
      kind: active.move.kind,
    };
  }, [timeline, simProgress, wcs]);

  // Build vertex-colored LineSegments geometries (cut moves vs rapid moves)
  const { cutGeom, rapidGeom } = useMemo(() => {
    const cutPos: number[] = [];
    const cutCol: number[] = [];
    const rapPos: number[] = [];
    const rapCol: number[] = [];

    const flatMoves = timeline.items;
    const maxIdx = cutterState ? cutterState.moveIndex : flatMoves.length - 1;
    const dimColor = new THREE.Color('#27272a');

    for (let i = 0; i < flatMoves.length; i++) {
      const fm = flatMoves[i];
      if (i > maxIdx) break;

      const isRapid = fm.move.kind === 'rapid';
      if (isRapid && !showRapids) continue;

      const isDimmed = selectedOpId !== null && fm.opId !== selectedOpId;
      const baseCol = isDimmed ? dimColor : MOVE_COLORS[fm.move.kind];

      const x0 = fm.move.from[0] + wcs.wcsOriginBedX;
      const y0 = fm.move.from[1] + wcs.wcsOriginBedY;
      const z0 = fm.move.from[2] + wcs.wcsOriginBedZ;
      const x1 = fm.move.to[0] + wcs.wcsOriginBedX;
      const y1 = fm.move.to[1] + wcs.wcsOriginBedY;
      const z1 = fm.move.to[2] + wcs.wcsOriginBedZ;

      if (isRapid) {
        rapPos.push(x0, y0, z0, x1, y1, z1);
        rapCol.push(baseCol.r, baseCol.g, baseCol.b, baseCol.r, baseCol.g, baseCol.b);
      } else {
        cutPos.push(x0, y0, z0, x1, y1, z1);
        cutCol.push(baseCol.r, baseCol.g, baseCol.b, baseCol.r, baseCol.g, baseCol.b);
      }
    }

    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cutPos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(cutCol, 3));

    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rapPos, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(rapCol, 3));

    return { cutGeom: cg, rapidGeom: rg };
  }, [timeline.items, cutterState, showRapids, selectedOpId, wcs]);

  useEffect(() => {
    return () => {
      cutGeom.dispose();
      rapidGeom.dispose();
    };
  }, [cutGeom, rapidGeom]);

  if ((!showToolpaths && !showStockSim) || !sliceResult || timeline.items.length === 0) {
    return null;
  }

  return (
    <group name="toolpaths">
      {/* Cutting / Ramping / Finish / Tab paths */}
      {showToolpaths && (
        <lineSegments geometry={cutGeom}>
          <lineBasicMaterial vertexColors transparent opacity={0.95} />
        </lineSegments>
      )}

      {/* Rapid travel paths */}
      {showToolpaths && showRapids && (
        <lineSegments geometry={rapidGeom}>
          <lineBasicMaterial vertexColors transparent opacity={0.28} />
        </lineSegments>
      )}

      {/* Animated real-shape 3D carbide cutter + ER collet nut */}
      {cutterState && (
        <group position={cutterState.posBed}>
          <ToolMesh3D
            tool={cutterState.tool}
            isCutting={cutterState.kind !== 'rapid'}
          />
        </group>
      )}
    </group>
  );
}
