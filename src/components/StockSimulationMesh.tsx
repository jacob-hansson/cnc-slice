import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { computeWcsTransform } from '../cam/toolpathEngine';
import {
  OP_TAG_CODE,
  StockHeightfieldSim,
  type SimMoveItem,
} from '../cam/stockSimulator';

interface TimedSimItem extends SimMoveItem {
  cumTime: number;
  duration: number;
}

/**
 * Renders the Fusion 360–style live carved 3D stock billet right on the WorkBee bed,
 * synchronized with the simulator playback scrubber!
 */
export function StockSimulationMesh() {
  const showStockSim = useCncStore((s) => s.showStockSim);
  const simColorByOp = useCncStore((s) => s.simColorByOp);
  const simHighRes = useCncStore((s) => s.simHighRes);
  const simProgress = useCncStore((s) => s.simProgress);
  const simPlaying = useCncStore((s) => s.simPlaying);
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

  // Build timed move items (same timing model as ToolpathViewer so cutter & stock stay locked in sync!)
  const { items, totalDuration } = useMemo(() => {
    if (!sliceResult) return { items: [] as TimedSimItem[], totalDuration: 0 };
    const list: TimedSimItem[] = [];
    let t = 0;
    for (const tp of sliceResult.toolpaths) {
      const tool = tools.find((tl) => tl.id === tp.toolId) ?? tools[0];
      const opTag = OP_TAG_CODE[tp.operationType] ?? 2;
      for (const m of tp.moves) {
        const len = Math.hypot(
          m.to[0] - m.from[0],
          m.to[1] - m.from[1],
          m.to[2] - m.from[2]
        );
        const speedMmSec = (m.kind === 'rapid' ? 3000 : Math.max(50, m.feedRate)) / 60;
        const dur = len / speedMmSec;
        list.push({
          move: m,
          tool,
          opTag,
          cumTime: t,
          duration: dur,
        });
        t += dur;
      }
    }
    return { items: list, totalDuration: Math.max(t, 0.001) };
  }, [sliceResult, tools]);

  // Create fresh heightfield simulator whenever stock dims, resolution, or slice changes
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
        const targetTime = simProgress * totalDuration;
        let lo = 0;
        let hi = items.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (items[mid].cumTime <= targetTime) lo = mid;
          else hi = mid - 1;
        }
        moveIdx = lo;
        const active = items[lo];
        frac =
          active.duration > 1e-6
            ? Math.max(0, Math.min(1, (targetTime - active.cumTime) / active.duration))
            : 1;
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
    items,
    totalDuration,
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
