import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { computeWcsTransform } from '../cam/toolpathEngine';
import { StockHeightfieldSim } from '../cam/stockSimulator';
import { buildSimTimeline, findActiveAtProgress } from '../cam/simTimeline';

/**
 * Renders the Fusion 360–style live carved 3D stock billet right on the WorkBee bed,
 * synchronized with the simulator playback scrubber and per-operation visibility toggles!
 */
export function StockSimulationMesh() {
  const showStockSim = useCncStore((s) => s.showStockSim);
  const simColorByOp = useCncStore((s) => s.simColorByOp);
  const simHighRes = useCncStore((s) => s.simHighRes);
  const simProgress = useCncStore((s) => s.simProgress);
  const simPlaying = useCncStore((s) => s.simPlaying);
  const hiddenOpIds = useCncStore((s) => s.hiddenOpIds);
  const sliceResult = useCncStore((s) => s.sliceResult);

  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const materials = useCncStore((s) => s.materials);
  const tools = useCncStore((s) => s.tools);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const material = materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const stockDims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : [0, 0, 0];

  const wcs = useMemo(
    () => computeWcsTransform(machine, stock, stockDims, partSize[2], placement),
    [machine, stock, stockDims, partSize, placement]
  );

  // Build synchronized timeline (shared with ToolpathViewer & SimulatorBar) respecting hiddenOpIds
  const timeline = useMemo(
    () => buildSimTimeline(sliceResult, tools, hiddenOpIds),
    [sliceResult, tools, hiddenOpIds]
  );

  // Create fresh heightfield simulator whenever stock dims, resolution, slice, or visible op set changes
  const sim = useMemo(() => {
    if (!showStockSim) return null;
    return new StockHeightfieldSim(
      stockDims.width,
      stockDims.depth,
      stockDims.thickness,
      simHighRes ? 260000 : 125000
    );
  }, [
    showStockSim,
    stockDims.width,
    stockDims.depth,
    stockDims.thickness,
    simHighRes,
    sliceResult,
    hiddenOpIds,
  ]);

  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const lastBuildTimeRef = useRef(0);

  useEffect(() => {
    if (!showStockSim || !sim) {
      setGeometry((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }

    const now = performance.now();
    // During active playback, throttle heavy BufferGeometry rebuilds to ~22fps for silky smooth orbiting
    if (simPlaying && simProgress < 0.999 && now - lastBuildTimeRef.current < 45) {
      return;
    }
    lastBuildTimeRef.current = now;

    const { items } = timeline;
    let moveIdx = 0;
    let frac = 0;
    if (items.length > 0) {
      if (simProgress >= 0.999) {
        moveIdx = items.length;
        frac = 0;
      } else if (simProgress <= 0.0001) {
        moveIdx = 0;
        frac = 0;
      } else {
        const hit = findActiveAtProgress(timeline, simProgress);
        moveIdx = hit.moveIndex;
        frac = hit.moveFrac;
      }
    }

    sim.syncTo(
      items,
      moveIdx,
      frac,
      wcs.stockMinX,
      wcs.stockMinY,
      wcs.stockBottomZ
    );

    const nextGeom = sim.buildGeometry(material.color, simColorByOp);
    setGeometry((prev) => {
      prev?.dispose();
      return nextGeom;
    });
  }, [
    showStockSim,
    sim,
    timeline,
    simProgress,
    simPlaying,
    simColorByOp,
    material.color,
    wcs.stockMinX,
    wcs.stockMinY,
    wcs.stockBottomZ,
  ]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!showStockSim || !geometry) return null;

  return (
    <mesh
      name="stock-removal-simulation"
      position={[stock.bedPositionX, stock.bedPositionY, 0]}
      geometry={geometry}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial
        vertexColors
        roughness={Math.min(0.65, material.roughness + 0.08)}
        metalness={material.metalness * 0.72}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
