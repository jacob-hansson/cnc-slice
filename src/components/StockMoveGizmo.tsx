import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { Line, Text } from '@react-three/drei';
import { Check, Move, RotateCw } from 'lucide-react';
import {
  getEffectiveStockDims,
  useCncStore,
} from '../store/useCncStore';

type DragMode = 'x' | 'y' | 'xy' | 'rotZ' | null;

/**
 * Fusion 360–style interactive XY Translate + Z-Rotate Stock Placement Gizmo!
 * - Red X arrow: slide strictly along Machine X
 * - Green Y arrow: slide strictly along Machine Y
 * - Cyan XY center square: free-move anywhere in XY on the WorkBee bed
 * - Blue circular Z ring: rotate stock + part around Z axis
 * Hold Shift while dragging to snap to 5mm / 15° increments.
 */
export function StockMoveGizmo() {
  const { camera, gl } = useThree();
  const [hovered, setHovered] = useState<DragMode>(null);
  const [activeMode, setActiveMode] = useState<DragMode>(null);

  const stockFreeMoveMode = useCncStore((s) => s.stockFreeMoveMode);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const updateStock = useCncStore((s) => s.updateStock);
  const setIsGizmoDragging = useCncStore((s) => s.setIsGizmoDragging);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const centerX = stock.bedPositionX + dims.width / 2;
  const centerY = stock.bedPositionY + dims.depth / 2;
  const gizmoZ = dims.thickness + 3;

  const dragRef = useRef<{
    mode: DragMode;
    startHit: THREE.Vector3;
    startBedX: number;
    startBedY: number;
    startRotZ: number;
    startAngle: number;
    centerX: number;
    centerY: number;
  } | null>(null);

  const raycasterRef = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0));

  const intersectPointerOnZPlane = (
    clientX: number,
    clientY: number,
    planeZ: number
  ): THREE.Vector3 | null => {
    const rect = gl.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycasterRef.current.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    planeRef.current.set(new THREE.Vector3(0, 0, 1), -planeZ);
    const hit = new THREE.Vector3();
    return raycasterRef.current.ray.intersectPlane(planeRef.current, hit) ? hit : null;
  };

  useEffect(() => {
    if (!activeMode) return;

    const handleMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || !d.mode) return;
      const hit = intersectPointerOnZPlane(ev.clientX, ev.clientY, gizmoZ);
      if (!hit) return;

      const snap = ev.shiftKey;

      if (d.mode === 'x' || d.mode === 'y' || d.mode === 'xy') {
        const dx = d.mode === 'y' ? 0 : hit.x - d.startHit.x;
        const dy = d.mode === 'x' ? 0 : hit.y - d.startHit.y;
        let nx = d.startBedX + dx;
        let ny = d.startBedY + dy;
        if (snap) {
          nx = Math.round(nx / 5) * 5;
          ny = Math.round(ny / 5) * 5;
        } else {
          nx = Math.round(nx * 10) / 10;
          ny = Math.round(ny * 10) / 10;
        }
        // Keep stock comfortably inside WorkBee neighborhood
        nx = Math.max(-100, Math.min(machine.workAreaX + 100, nx));
        ny = Math.max(-100, Math.min(machine.workAreaY + 100, ny));
        updateStock({ bedPositionX: nx, bedPositionY: ny });
      } else if (d.mode === 'rotZ') {
        const curAngle = Math.atan2(hit.y - d.centerY, hit.x - d.centerX);
        const deltaDeg = ((curAngle - d.startAngle) * 180) / Math.PI;
        let nextRot = d.startRotZ + deltaDeg;
        if (snap) {
          nextRot = Math.round(nextRot / 15) * 15;
        } else {
          nextRot = Math.round(nextRot * 2) / 2;
        }
        // Normalize into [-180, 180] or [0, 360)
        nextRot = ((nextRot % 360) + 360) % 360;
        updateStock({ rotationZ: nextRot });
      }
    };

    const handleUp = () => {
      dragRef.current = null;
      setActiveMode(null);
      setIsGizmoDragging(false);
      document.body.style.cursor = 'auto';
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [activeMode, gizmoZ, machine.workAreaX, machine.workAreaY, updateStock, setIsGizmoDragging]);

  useEffect(() => {
    return () => {
      setIsGizmoDragging(false);
      document.body.style.cursor = 'auto';
    };
  }, [stockFreeMoveMode, setIsGizmoDragging]);

  if (!stockFreeMoveMode) return null;

  const startDrag = (mode: Exclude<DragMode, null>) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const hit = intersectPointerOnZPlane(e.clientX, e.clientY, gizmoZ);
    if (!hit) return;
    dragRef.current = {
      mode,
      startHit: hit,
      startBedX: stock.bedPositionX,
      startBedY: stock.bedPositionY,
      startRotZ: stock.rotationZ || 0,
      startAngle: Math.atan2(hit.y - centerY, hit.x - centerX),
      centerX,
      centerY,
    };
    setActiveMode(mode);
    setIsGizmoDragging(true);
    document.body.style.cursor = mode === 'rotZ' ? 'grabbing' : 'move';
  };

  const span = Math.max(dims.width, dims.depth, 100);
  const arrowLen = Math.min(120, Math.max(60, span * 0.45));
  const ringR = Math.min(95, Math.max(46, span * 0.34));
  const knobRad = ((stock.rotationZ || 0) * Math.PI) / 180;
  const knobX = Math.cos(knobRad) * ringR;
  const knobY = Math.sin(knobRad) * ringR;

  const isX = activeMode === 'x' || hovered === 'x';
  const isY = activeMode === 'y' || hovered === 'y';
  const isXY = activeMode === 'xy' || hovered === 'xy';
  const isRot = activeMode === 'rotZ' || hovered === 'rotZ';

  return (
    <group name="stock-move-gizmo" position={[centerX, centerY, gizmoZ]}>
      {/* Center XY Free-Move Plane Square */}
      <mesh
        position={[0, 0, 0.5]}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('xy');
          document.body.style.cursor = 'move';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'xy' ? null : prev));
          if (!activeMode) document.body.style.cursor = 'auto';
        }}
        onPointerDown={startDrag('xy')}
      >
        <planeGeometry args={[28, 28]} />
        <meshBasicMaterial
          color={isXY ? '#38bdf8' : '#0284c7'}
          transparent
          opacity={isXY ? 0.65 : 0.35}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Line
        points={[
          [-14, -14, 0.8],
          [14, -14, 0.8],
          [14, 14, 0.8],
          [-14, 14, 0.8],
          [-14, -14, 0.8],
        ]}
        color={isXY ? '#7dd3fc' : '#38bdf8'}
        lineWidth={2}
      />

      {/* Red X-Axis Slide Arrow */}
      <group
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('x');
          document.body.style.cursor = 'ew-resize';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'x' ? null : prev));
          if (!activeMode) document.body.style.cursor = 'auto';
        }}
        onPointerDown={startDrag('x')}
      >
        <mesh position={[arrowLen / 2, 0, 1]} rotation={[0, 0, -Math.PI / 2]}>
          <cylinderGeometry args={[isX ? 2.4 : 1.7, isX ? 2.4 : 1.7, arrowLen, 14]} />
          <meshBasicMaterial color={isX ? '#fca5a5' : '#ef4444'} />
        </mesh>
        <mesh position={[arrowLen + 7, 0, 1]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[isX ? 6.5 : 5.2, 15, 18]} />
          <meshBasicMaterial color={isX ? '#fca5a5' : '#ef4444'} />
        </mesh>
        {/* Invisible fat hit cylinder */}
        <mesh position={[arrowLen / 2 + 4, 0, 1]} rotation={[0, 0, -Math.PI / 2]}>
          <cylinderGeometry args={[8, 8, arrowLen + 20, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* Green Y-Axis Slide Arrow */}
      <group
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('y');
          document.body.style.cursor = 'ns-resize';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'y' ? null : prev));
          if (!activeMode) document.body.style.cursor = 'auto';
        }}
        onPointerDown={startDrag('y')}
      >
        <mesh position={[0, arrowLen / 2, 1]}>
          <cylinderGeometry args={[isY ? 2.4 : 1.7, isY ? 2.4 : 1.7, arrowLen, 14]} />
          <meshBasicMaterial color={isY ? '#86efac' : '#22c55e'} />
        </mesh>
        <mesh position={[0, arrowLen + 7, 1]}>
          <coneGeometry args={[isY ? 6.5 : 5.2, 15, 18]} />
          <meshBasicMaterial color={isY ? '#86efac' : '#22c55e'} />
        </mesh>
        <mesh position={[0, arrowLen / 2 + 4, 1]}>
          <cylinderGeometry args={[8, 8, arrowLen + 20, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* Blue Z-Rotation Ring & Handle Knob */}
      <group
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('rotZ');
          document.body.style.cursor = 'grab';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'rotZ' ? null : prev));
          if (!activeMode) document.body.style.cursor = 'auto';
        }}
        onPointerDown={startDrag('rotZ')}
      >
        <mesh position={[0, 0, 0.8]}>
          <torusGeometry args={[ringR, isRot ? 2.3 : 1.5, 12, 64]} />
          <meshBasicMaterial color={isRot ? '#fbbf24' : '#3b82f6'} />
        </mesh>
        {/* Invisible wider hit ring */}
        <mesh position={[0, 0, 0.8]}>
          <torusGeometry args={[ringR, 7.5, 8, 36]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {/* Rotation angle grab knob */}
        <mesh position={[knobX, knobY, 1.5]}>
          <sphereGeometry args={[isRot ? 6.2 : 4.8, 18, 18]} />
          <meshBasicMaterial color={isRot ? '#fbbf24' : '#60a5fa'} />
        </mesh>
      </group>

      {/* Floating Z-Angle Readout */}
      <Text
        position={[knobX + 12, knobY + 10, 4]}
        fontSize={9}
        color={isRot ? '#fbbf24' : '#60a5fa'}
        anchorX="left"
        anchorY="middle"
      >
        {`${(stock.rotationZ || 0).toFixed(1)}°`}
      </Text>
    </group>
  );
}

/** Floating HUD banner while Stock Free-Move mode is active */
export function StockMoveHud() {
  const stockFreeMoveMode = useCncStore((s) => s.stockFreeMoveMode);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const updateStock = useCncStore((s) => s.updateStock);
  const setStockFreeMoveMode = useCncStore((s) => s.setStockFreeMoveMode);

  if (!stockFreeMoveMode) return null;

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const dims = getEffectiveStockDims(stock, part, placement);

  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2.5 rounded-xl border border-amber-500/60 bg-zinc-950/92 px-3.5 py-2 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-500/20 text-amber-400">
          <Move className="w-3.5 h-3.5" />
        </span>
        <div className="leading-tight">
          <div className="text-xs font-semibold text-zinc-100">
            Free Move Stock on Bed
          </div>
          <div className="text-[10px] text-zinc-400">
            Drag arrows/square to slide XY · Drag blue ring to rotate Z · Hold Shift to snap
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 font-mono text-[11px] bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1 text-zinc-200">
        <span>X:{stock.bedPositionX.toFixed(0)}</span>
        <span>Y:{stock.bedPositionY.toFixed(0)}</span>
        <span className="text-sky-400">Rot:{(stock.rotationZ || 0).toFixed(0)}°</span>
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={() =>
            updateStock({ rotationZ: ((stock.rotationZ || 0) + 90) % 360 })
          }
          className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 cursor-pointer"
          title="Rotate stock 90° on bed"
        >
          <RotateCw className="w-3 h-3 text-sky-400" />
          +90°
        </button>
        <button
          onClick={() =>
            updateStock({
              bedPositionX: Math.round((machine.workAreaX - dims.width) / 2),
              bedPositionY: Math.round((machine.workAreaY - dims.depth) / 2),
              rotationZ: 0,
            })
          }
          className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300 cursor-pointer"
        >
          Center Bed
        </button>
        <button
          onClick={() => setStockFreeMoveMode(false)}
          className="flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1 text-[11px] font-semibold text-zinc-950 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          Done
        </button>
      </div>
    </div>
  );
}
