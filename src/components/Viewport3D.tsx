import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { FusionOrbitControls } from './FusionOrbitControls';
import { Upload } from 'lucide-react';
import {
  getEffectiveStockDims,
  useCncStore,
} from '../store/useCncStore';
import { loadCadFile } from '../geometry/loaders';
import { MachineBed } from './MachineBed';
import { StockBlock } from './StockBlock';
import { StockSimulationMesh } from './StockSimulationMesh';
import { PartMesh } from './PartMesh';
import { ToolpathViewer } from './ToolpathViewer';
import { EdgePickerOverlay } from './EdgePickerOverlay';
import { EdgePickerHud } from './EdgePickerHud';
import { StockMoveGizmo, StockMoveHud } from './StockMoveGizmo';
import { SimulatorBar } from './SimulatorBar';

// Enforce native CNC Z-Up coordinate system globally in Three.js
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const cameraCommand = useCncStore((s) => s.cameraCommand);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const isGizmoDragging = useCncStore((s) => s.isGizmoDragging);

  useEffect(() => {
    const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
    const dims = getEffectiveStockDims(stock, part, placement);
    const sx = stock.bedPositionX + dims.width / 2;
    const sy = stock.bedPositionY + dims.depth / 2;
    const sz = dims.thickness / 2;
    const span = Math.max(dims.width, dims.depth, 120);

    let pos: [number, number, number];
    let target: [number, number, number];

    switch (cameraCommand.preset) {
      case 'top':
        target = [sx, sy, sz];
        pos = [sx, sy - 0.01, sz + span * 1.9];
        break;
      case 'front':
        target = [sx, sy, sz];
        pos = [sx, sy - span * 1.8, sz + span * 0.15];
        break;
      case 'right':
        target = [sx, sy, sz];
        pos = [sx + span * 1.8, sy, sz + span * 0.15];
        break;
      case 'iso':
        target = [machine.workAreaX / 2, machine.workAreaY / 2, 0];
        pos = [machine.workAreaX * 0.55, -machine.workAreaY * 0.72, machine.workAreaX * 0.65];
        break;
      case 'stock':
      default:
        target = [sx, sy, sz];
        pos = [sx + span * 0.85, sy - span * 1.15, sz + span * 0.95];
        break;
    }

    camera.up.set(0, 0, 1);
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(target[0], target[1], target[2]);
    camera.updateProjectionMatrix();

    if (controlsRef.current) {
      controlsRef.current.target.set(target[0], target[1], target[2]);
      controlsRef.current.update();
    }
    // Only re-aim camera when cameraCommand.seq increments (or on mount)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraCommand.seq]);

  return (
    <FusionOrbitControls
      ref={controlsRef}
      enabled={!isGizmoDragging}
      dampingFactor={0.08}
      maxDistance={5000}
      minDistance={20}
    />
  );
}

/** Rotates Stock, Part, Toolpaths, Edge Picker, and Stock Sim together cleanly around stock center! */
function RotatableStockAssembly({ children }: { children: React.ReactNode }) {
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const dims = getEffectiveStockDims(stock, part, placement);
  const cx = stock.bedPositionX + dims.width / 2;
  const cy = stock.bedPositionY + dims.depth / 2;
  const rotRad = ((stock.rotationZ || 0) * Math.PI) / 180;

  return (
    <group position={[cx, cy, 0]} rotation={[0, 0, rotRad]}>
      <group position={[-cx, -cy, 0]}>{children}</group>
    </group>
  );
}

export function Viewport3D() {
  const [isDragging, setIsDragging] = useState(false);
  const setPart = useCncStore((s) => s.setPart);
  const setLoading = useCncStore((s) => s.setLoading);
  const setError = useCncStore((s) => s.setError);
  const loadingMessage = useCncStore((s) => s.loadingMessage);
  const theme = useCncStore((s) => s.theme);

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    try {
      setError(null);
      setLoading(`Importing ${file.name}…`);
      const loaded = await loadCadFile(file);
      setPart(loaded);
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Failed to load CAD file.');
    }
  };

  return (
    <div
      className="relative flex-1 h-full bg-zinc-950 overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [420, -180, 260], up: [0, 0, 1], fov: 40, near: 1, far: 15000 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <color attach="background" args={[theme === 'light' ? '#e5e9f0' : '#0c0d10']} />
        <ambientLight intensity={theme === 'light' ? 0.65 : 0.45} />
        <directionalLight
          position={[600, -400, 900]}
          intensity={theme === 'light' ? 1.45 : 1.35}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <directionalLight position={[-500, 700, 400]} intensity={0.45} color="#93c5fd" />
        <Environment preset="warehouse" environmentIntensity={theme === 'light' ? 0.45 : 0.35} />

        <MachineBed />
        <RotatableStockAssembly>
          <StockBlock />
          <StockSimulationMesh />
          <PartMesh />
          <EdgePickerOverlay />
          <ToolpathViewer />
        </RotatableStockAssembly>
        <StockMoveGizmo />
        <CameraRig />
      </Canvas>

      <EdgePickerHud />
      <StockMoveHud />
      <SimulatorBar />

      {/* Drag & drop overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-4 z-30 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-sky-400 bg-sky-950/50 backdrop-blur-xs">
          <Upload className="w-10 h-10 text-sky-400 mb-3" />
          <p className="text-lg font-semibold text-sky-100">Drop STEP or STL onto WorkBee Bed</p>
          <p className="text-xs text-sky-300/80 mt-1">
            Auto-orients flat plates and detects Z pocket levels
          </p>
        </div>
      )}

      {/* Loading badge */}
      {loadingMessage && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-sky-500/40 bg-zinc-900/90 px-4 py-1.5 text-xs text-sky-300 shadow-lg backdrop-blur">
          <span className="inline-block h-2 w-2 rounded-full bg-sky-400 animate-ping" />
          {loadingMessage}
        </div>
      )}

      {/* Subtle viewport navigation hint */}
      <div className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-zinc-900/75 border border-zinc-800/80 px-2.5 py-1 text-[11px] text-zinc-400 backdrop-blur-xs">
        2-Finger: Pan · Shift + 2-Finger: Orbit · Pinch: Zoom · Drop `.step` / `.stl`
      </div>
    </div>
  );
}
