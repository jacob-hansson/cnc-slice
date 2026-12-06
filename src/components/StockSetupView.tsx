import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Environment, Line, OrbitControls, Text } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Box,
  Crosshair,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';
import { COOLANT_LABELS } from '../data/defaults';
import { MaterialSwatchIcon } from './MaterialSwatchIcon';
import type {
  ModelXYPositionMode,
  ModelZPositionMode,
  StockMode,
  XYOriginMode,
} from '../types/cam';

type StockCamView = 'iso' | 'top' | 'front' | 'right';

function StockInspectCamera({
  view,
  seq,
  span,
  thickness,
}: {
  view: StockCamView;
  seq: number;
  span: number;
  thickness: number;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();

  useEffect(() => {
    const cz = thickness / 2;
    let pos: [number, number, number];
    switch (view) {
      case 'top':
        pos = [0, -0.01, cz + span * 1.85];
        break;
      case 'front':
        pos = [0, -span * 1.75, cz + span * 0.12];
        break;
      case 'right':
        pos = [span * 1.75, 0, cz + span * 0.12];
        break;
      case 'iso':
      default:
        pos = [span * 0.88, -span * 1.15, cz + span * 0.85];
        break;
    }
    camera.up.set(0, 0, 1);
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(0, 0, cz);
    camera.updateProjectionMatrix();
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, cz);
      controlsRef.current.update();
    }
  }, [seq, view, span, thickness, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={30}
      maxDistance={4000}
    />
  );
}

function StockInspectScene({
  stockOpacity,
  camView,
  camSeq,
}: {
  stockOpacity: number;
  camView: StockCamView;
  camSeq: number;
}) {
  const [hoveredOrigin, setHoveredOrigin] = useState<XYOriginMode | null>(null);

  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const materials = useCncStore((s) => s.materials);
  const theme = useCncStore((s) => s.theme);
  const updateStock = useCncStore((s) => s.updateStock);

  const isLight = theme === 'light';
  const activeMaterial =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : [100, 100, 10];

  const { partGeom, partEdges, stockEdges } = useMemo(() => {
    const sg = new THREE.BoxGeometry(dims.width, dims.depth, dims.thickness);
    const sEdges = new THREE.EdgesGeometry(sg);
    sg.dispose();

    if (!part) {
      return { partGeom: null, partEdges: null, stockEdges: sEdges };
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.positions.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(part.normals.slice(), 3));
    if (placement.orientAxis === 'y') g.rotateX(Math.PI / 2);
    else if (placement.orientAxis === 'x') g.rotateY(Math.PI / 2);
    if (placement.flipX) g.rotateX(Math.PI);
    if (placement.rotationZ !== 0) {
      g.rotateZ((placement.rotationZ * Math.PI) / 180);
    }
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
    g.computeVertexNormals();
    const pEdges = new THREE.EdgesGeometry(g, 28);
    return { partGeom: g, partEdges: pEdges, stockEdges: sEdges };
  }, [part, placement.orientAxis, placement.flipX, placement.rotationZ, dims.width, dims.depth, dims.thickness]);

  useEffect(() => {
    return () => {
      partGeom?.dispose();
      partEdges?.dispose();
      stockEdges.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [partGeom, partEdges, stockEdges]);

  const isOutOfStock =
    Math.abs(dims.partOffsetX) + partSize[0] / 2 > dims.width / 2 + 0.05 ||
    Math.abs(dims.partOffsetY) + partSize[1] / 2 > dims.depth / 2 + 0.05 ||
    dims.topOffsetZ < -0.05 ||
    dims.bottomOffsetZ < -0.05;

  const hw = dims.width / 2;
  const hd = dims.depth / 2;
  const wz = stock.zOrigin === 'stock-top' ? dims.thickness : 0;

  // Clickable Fusion-style Stock Box WCS points!
  const wcsPoints: Array<{ mode: XYOriginMode; pos: [number, number, number] }> = [
    { mode: 'front-left', pos: [-hw, -hd, wz] },
    { mode: 'front-right', pos: [hw, -hd, wz] },
    { mode: 'back-left', pos: [-hw, hd, wz] },
    { mode: 'back-right', pos: [hw, hd, wz] },
    { mode: 'center', pos: [0, 0, wz] },
  ];

  const activeWcs =
    wcsPoints.find((p) => p.mode === stock.xyOrigin)?.pos ?? wcsPoints[0].pos;
  const span = Math.max(dims.width, dims.depth, 120);
  const triadLen = Math.min(48, Math.max(24, span * 0.22));
  const partBottomZ = dims.thickness - dims.topOffsetZ - partSize[2];

  // Subtle Z=0 reference grid under the stock
  const gridHalf = Math.max(200, span * 0.9);
  const gridGeom = useMemo(() => {
    const pts: number[] = [];
    const step = 25;
    const count = Math.floor(gridHalf / step);
    for (let i = -count; i <= count; i++) {
      const v = i * step;
      pts.push(v, -gridHalf, -0.3, v, gridHalf, -0.3);
      pts.push(-gridHalf, v, -0.3, gridHalf, v, -0.3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [gridHalf]);

  useEffect(() => {
    return () => {
      gridGeom.dispose();
    };
  }, [gridGeom]);

  return (
    <>
      <color attach="background" args={[isLight ? '#e5e9f0' : '#0b0d12']} />
      <ambientLight intensity={isLight ? 0.68 : 0.48} />
      <directionalLight position={[280, -240, 420]} intensity={1.35} />
      <directionalLight position={[-240, 260, 220]} intensity={0.48} color="#93c5fd" />
      <Environment preset="warehouse" environmentIntensity={0.38} />

      <lineSegments geometry={gridGeom}>
        <lineBasicMaterial
          color={isLight ? '#b4bcc8' : '#232833'}
          transparent
          opacity={0.7}
        />
      </lineSegments>

      {/* Solid 3D Part inside Stock */}
      {part && partGeom && partEdges && (
        <group position={[dims.partOffsetX, dims.partOffsetY, partBottomZ]}>
          <mesh geometry={partGeom}>
            <meshStandardMaterial
              color={activeMaterial.color}
              roughness={activeMaterial.roughness}
              metalness={activeMaterial.metalness}
            />
          </mesh>
          <lineSegments geometry={partEdges}>
            <lineBasicMaterial color="#18181b" transparent opacity={0.48} />
          </lineSegments>
        </group>
      )}

      {/* Semi-Transparent Fusion-style Stock Box */}
      <group position={[0, 0, dims.thickness / 2]}>
        <mesh>
          <boxGeometry args={[dims.width, dims.depth, dims.thickness]} />
          <meshPhysicalMaterial
            color={isOutOfStock ? '#ef4444' : '#f59e0b'}
            transparent
            opacity={stockOpacity}
            roughness={0.25}
            depthWrite={false}
          />
        </mesh>
        <lineSegments geometry={stockEdges}>
          <lineBasicMaterial
            color={isOutOfStock ? '#ef4444' : '#f59e0b'}
            transparent
            opacity={0.92}
          />
        </lineSegments>
      </group>

      {/* 3D Dimension Callouts */}
      <Line
        points={[
          [-hw, -hd - 14, 0],
          [hw, -hd - 14, 0],
        ]}
        color="#f59e0b"
        lineWidth={1.3}
      />
      <Text
        position={[0, -hd - 24, 0]}
        fontSize={10}
        color={isLight ? '#b45309' : '#fbbf24'}
        anchorX="center"
        anchorY="middle"
      >
        {`X: ${dims.width.toFixed(1)} mm`}
      </Text>

      <Line
        points={[
          [hw + 14, -hd, 0],
          [hw + 14, hd, 0],
        ]}
        color="#f59e0b"
        lineWidth={1.3}
      />
      <Text
        position={[hw + 26, 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        fontSize={10}
        color={isLight ? '#b45309' : '#fbbf24'}
        anchorX="center"
        anchorY="middle"
      >
        {`Y: ${dims.depth.toFixed(1)} mm`}
      </Text>

      <Line
        points={[
          [hw + 14, -hd, 0],
          [hw + 14, -hd, dims.thickness],
        ]}
        color="#38bdf8"
        lineWidth={1.5}
      />
      <Text
        position={[hw + 22, -hd, dims.thickness / 2]}
        fontSize={9.5}
        color="#38bdf8"
        anchorX="left"
        anchorY="middle"
      >
        {`Z: ${dims.thickness.toFixed(1)} mm${
          dims.topOffsetZ > 0.01 ? ` (Face ${dims.topOffsetZ.toFixed(1)})` : ''
        }`}
      </Text>

      {/* Clickable Stock Box WCS Origin Spheres (Fusion 360 style!) */}
      {wcsPoints.map((pt) => {
        const isSelected = pt.mode === stock.xyOrigin;
        const isHover = hoveredOrigin === pt.mode;
        return (
          <mesh
            key={pt.mode}
            position={pt.pos}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredOrigin(pt.mode);
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              setHoveredOrigin((prev) => (prev === pt.mode ? null : prev));
              document.body.style.cursor = 'auto';
            }}
            onClick={(e) => {
              e.stopPropagation();
              updateStock({ xyOrigin: pt.mode });
            }}
          >
            <sphereGeometry args={[isSelected ? 3.8 : isHover ? 3.4 : 2.3, 18, 18]} />
            <meshBasicMaterial
              color={isSelected ? '#38bdf8' : isHover ? '#facc15' : '#94a3b8'}
            />
          </mesh>
        );
      })}

      {/* Active WCS 0,0,0 Triad */}
      <group position={activeWcs}>
        <Line
          points={[
            [0, 0, 0],
            [triadLen, 0, 0],
          ]}
          color="#ef4444"
          lineWidth={2.8}
        />
        <Line
          points={[
            [0, 0, 0],
            [0, triadLen, 0],
          ]}
          color="#22c55e"
          lineWidth={2.8}
        />
        <Line
          points={[
            [0, 0, 0],
            [0, 0, triadLen * 0.85],
          ]}
          color="#3b82f6"
          lineWidth={2.8}
        />
        <Text
          position={[5, -10, 6]}
          fontSize={8}
          color="#38bdf8"
          anchorX="left"
          anchorY="middle"
        >
          {`WORK ZERO (0,0,0)`}
        </Text>
      </group>

      <StockInspectCamera
        view={camView}
        seq={camSeq}
        span={span}
        thickness={dims.thickness}
      />
    </>
  );
}

/**
 * Dedicated Stage 2 Environment: Fusion-Style Stock Setup & WCS Work Zero Picker!
 */
export function StockSetupView() {
  const [stockOpacity, setStockOpacity] = useState(0.2);
  const [camView, setCamView] = useState<StockCamView>('iso');
  const [camSeq, setCamSeq] = useState(0);

  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const stock = useCncStore((s) => s.stock);
  const materials = useCncStore((s) => s.materials);

  const updateStock = useCncStore((s) => s.updateStock);
  const updatePlacement = useCncStore((s) => s.updatePlacement);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const openMaterialEditor = useCncStore((s) => s.openMaterialEditor);

  const activeMaterial =
    materials.find((m) => m.id === stock.materialId) ?? materials[0];
  const dims = getEffectiveStockDims(stock, part, placement);
  const partSize = part ? getOrientedPartSize(part, placement) : null;

  const isOutOfStock = Boolean(
    partSize &&
      (Math.abs(dims.partOffsetX) + partSize[0] / 2 > dims.width / 2 + 0.05 ||
        Math.abs(dims.partOffsetY) + partSize[1] / 2 > dims.depth / 2 + 0.05 ||
        dims.topOffsetZ < -0.05 ||
        dims.bottomOffsetZ < -0.05)
  );

  const triggerCam = (v: StockCamView) => {
    setCamView(v);
    setCamSeq((n) => n + 1);
  };

  return (
    <div className="flex flex-1 min-h-0 bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Left Sidebar: Stock Mode, Dimensions, Part-in-Stock Position & WCS Origin */}
      <aside className="w-[385px] shrink-0 border-r border-zinc-800/90 bg-zinc-950 flex flex-col">
        <div className="p-4 border-b border-zinc-800/90 space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-amber-400">
            Step 2 of 3 · Stock & Work Zero
          </span>
          <h1 className="text-base font-bold tracking-tight text-zinc-100 pt-0.5">
            Define Stock Box & Probe Origin
          </h1>
          <p className="text-[11px] text-zinc-400 leading-snug">
            Match your physical plate or billet size and place the part cleanly inside the stock.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1. Stock Material */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                1. Stock Material
              </label>
              <button
                onClick={() => openMaterialEditor(activeMaterial.id)}
                className="inline-flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                <Wrench className="w-2.5 h-2.5" />
                Edit / Add Material →
              </button>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900 p-2">
              <MaterialSwatchIcon material={activeMaterial} size={36} />
              <div className="flex-1 min-w-0">
                <select
                  value={stock.materialId}
                  onChange={(e) => updateStock({ materialId: e.target.value })}
                  className="w-full bg-transparent text-xs font-semibold text-zinc-100 focus:outline-none cursor-pointer"
                >
                  {materials.map((m) => (
                    <option key={m.id} value={m.id} className="bg-zinc-900">
                      {m.name}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-zinc-500 truncate px-0.5">
                  {COOLANT_LABELS[activeMaterial.coolant]} · Default F
                  {activeMaterial.defaults.feedRate} / DoC{' '}
                  {activeMaterial.defaults.stepdown}mm
                </div>
              </div>
            </div>
          </section>

          {/* 2. Stock Mode (Snug / Relative / Fixed) */}
          <section className="space-y-2.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              2. Stock Box Mode
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-900 border border-zinc-800 p-1">
              {(
                [
                  ['snug', 'Snug Fit'],
                  ['relative', 'Relative Box'],
                  ['fixed', 'Fixed Size'],
                ] as Array<[StockMode, string]>
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  onClick={() => {
                    if (m === 'fixed') {
                      updateStock({
                        mode: 'fixed',
                        width: dims.width,
                        depth: dims.depth,
                        thickness: dims.thickness,
                        topOffsetZ: dims.topOffsetZ,
                        bottomOffsetZ: dims.bottomOffsetZ,
                      });
                    } else {
                      updateStock({ mode: m });
                    }
                  }}
                  className={`rounded-md py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                    stock.mode === m
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {stock.mode === 'snug' && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-[11px] text-zinc-400">
                Stock hugs the exact model bounding box (
                <span className="font-mono text-zinc-200">
                  {dims.width} × {dims.depth} × {dims.thickness} mm
                </span>
                ) with zero top facing or side margin. Ideal when plate thickness matches your stock sheet.
              </div>
            )}

            {stock.mode === 'relative' && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/45 p-3 space-y-2.5">
                <div className="text-[10px] text-zinc-400">
                  Add extra stock material around your model (Fusion Relative Size Box):
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <StockNum
                    label="Side Offset X (±)"
                    unit="mm"
                    value={stock.marginX}
                    min={0}
                    step={2}
                    onChange={(v) =>
                      updateStock({ marginX: Math.max(0, v), marginXY: Math.max(0, v) })
                    }
                  />
                  <StockNum
                    label="Side Offset Y (±)"
                    unit="mm"
                    value={stock.marginY}
                    min={0}
                    step={2}
                    onChange={(v) => updateStock({ marginY: Math.max(0, v) })}
                  />
                  <StockNum
                    label="Top Offset (Face)"
                    unit="mm"
                    value={stock.topOffsetZ}
                    min={0}
                    step={0.1}
                    onChange={(v) => updateStock({ topOffsetZ: Math.max(0, v) })}
                  />
                  <StockNum
                    label="Bottom Offset"
                    unit="mm"
                    value={stock.bottomOffsetZ}
                    min={0}
                    step={0.5}
                    onChange={(v) => updateStock({ bottomOffsetZ: Math.max(0, v) })}
                  />
                </div>
              </div>
            )}

            {stock.mode === 'fixed' && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/45 p-3 space-y-3">
                <div>
                  <div className="text-[10px] text-zinc-400 mb-1.5">
                    Physical Sheet / Billet Dimensions
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <StockNum
                      label="Width X"
                      unit="mm"
                      value={stock.width}
                      min={10}
                      step={5}
                      onChange={(v) => updateStock({ width: Math.max(10, v) })}
                    />
                    <StockNum
                      label="Depth Y"
                      unit="mm"
                      value={stock.depth}
                      min={10}
                      step={5}
                      onChange={(v) => updateStock({ depth: Math.max(10, v) })}
                    />
                    <StockNum
                      label="Thick Z"
                      unit="mm"
                      value={stock.thickness}
                      min={1}
                      step={0.5}
                      onChange={(v) => updateStock({ thickness: Math.max(0.5, v) })}
                    />
                  </div>
                </div>

                {/* Part Position Inside Fixed Stock Box (Fusion style!) */}
                <div className="border-t border-zinc-800/80 pt-2.5 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                    Model Position Inside Stock
                  </div>

                  {/* Z Alignment */}
                  <div className="grid grid-cols-5 gap-1.5 items-end">
                    <div className="col-span-3">
                      <label className="block text-[10px] text-zinc-400 mb-1">
                        Z Position
                      </label>
                      <select
                        value={stock.modelPosZ}
                        onChange={(e) =>
                          updateStock({
                            modelPosZ: e.target.value as ModelZPositionMode,
                          })
                        }
                        className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-100"
                      >
                        <option value="from-top">Offset from Top (+Z)</option>
                        <option value="center">Center in Z</option>
                        <option value="from-bottom">Offset from Bottom (-Z)</option>
                      </select>
                    </div>
                    <div className="col-span-2">
                      {stock.modelPosZ === 'from-top' && (
                        <StockNum
                          label="Top Face"
                          unit="mm"
                          value={stock.topOffsetZ}
                          min={0}
                          step={0.1}
                          onChange={(v) => updateStock({ topOffsetZ: v })}
                        />
                      )}
                      {stock.modelPosZ === 'from-bottom' && (
                        <StockNum
                          label="Bottom"
                          unit="mm"
                          value={stock.bottomOffsetZ}
                          min={0}
                          step={0.5}
                          onChange={(v) => updateStock({ bottomOffsetZ: v })}
                        />
                      )}
                      {stock.modelPosZ === 'center' && (
                        <div className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] font-mono text-zinc-400 text-center">
                          ±{dims.topOffsetZ.toFixed(1)}mm
                        </div>
                      )}
                    </div>
                  </div>

                  {/* X Alignment */}
                  <div className="grid grid-cols-5 gap-1.5 items-end">
                    <div className="col-span-3">
                      <label className="block text-[10px] text-zinc-400 mb-1">
                        X Position
                      </label>
                      <select
                        value={stock.modelPosX}
                        onChange={(e) =>
                          updateStock({
                            modelPosX: e.target.value as ModelXYPositionMode,
                          })
                        }
                        className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-100"
                      >
                        <option value="center">Center in X</option>
                        <option value="from-min">Offset from Left (-X)</option>
                        <option value="from-max">Offset from Right (+X)</option>
                      </select>
                    </div>
                    <div className="col-span-2">
                      {stock.modelPosX === 'center' ? (
                        <StockNum
                          label="Shift X"
                          unit="mm"
                          value={placement.offsetX}
                          step={1}
                          onChange={(v) => updatePlacement({ offsetX: v })}
                        />
                      ) : (
                        <StockNum
                          label="Edge X"
                          unit="mm"
                          value={stock.marginX}
                          min={0}
                          step={2}
                          onChange={(v) => updateStock({ marginX: Math.max(0, v) })}
                        />
                      )}
                    </div>
                  </div>

                  {/* Y Alignment */}
                  <div className="grid grid-cols-5 gap-1.5 items-end">
                    <div className="col-span-3">
                      <label className="block text-[10px] text-zinc-400 mb-1">
                        Y Position
                      </label>
                      <select
                        value={stock.modelPosY}
                        onChange={(e) =>
                          updateStock({
                            modelPosY: e.target.value as ModelXYPositionMode,
                          })
                        }
                        className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-100"
                      >
                        <option value="center">Center in Y</option>
                        <option value="from-min">Offset from Front (-Y)</option>
                        <option value="from-max">Offset from Back (+Y)</option>
                      </select>
                    </div>
                    <div className="col-span-2">
                      {stock.modelPosY === 'center' ? (
                        <StockNum
                          label="Shift Y"
                          unit="mm"
                          value={placement.offsetY}
                          step={1}
                          onChange={(v) => updatePlacement({ offsetY: v })}
                        />
                      ) : (
                        <StockNum
                          label="Edge Y"
                          unit="mm"
                          value={stock.marginY}
                          min={0}
                          step={2}
                          onChange={(v) => updateStock({ marginY: Math.max(0, v) })}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isOutOfStock && (
              <div className="rounded-lg border border-red-500/50 bg-red-950/40 p-2.5 text-[11px] text-red-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                Part sticks outside the stock box! Increase stock size or adjust part offsets.
              </div>
            )}
          </section>

          {/* 3. Work Zero (WCS 0,0,0) Probe Origin */}
          <section className="space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <Crosshair className="w-3.5 h-3.5 text-sky-400" />
              3. Work Zero (Probe Origin)
            </label>

            <div className="grid grid-cols-2 gap-1 rounded-md bg-zinc-900 p-1 border border-zinc-800">
              <button
                onClick={() => updateStock({ zOrigin: 'stock-top' })}
                className={`rounded py-1.5 text-[11px] font-semibold cursor-pointer ${
                  stock.zOrigin === 'stock-top'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'text-zinc-400'
                }`}
              >
                Stock Top (Probe Z0)
              </button>
              <button
                onClick={() => updateStock({ zOrigin: 'spoilboard' })}
                className={`rounded py-1.5 text-[11px] font-semibold cursor-pointer ${
                  stock.zOrigin === 'spoilboard'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'text-zinc-400'
                }`}
              >
                Spoilboard (Bottom Z0)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['back-left', 'Back-Left'],
                  ['center', 'Center'],
                  ['back-right', 'Back-Right'],
                  ['front-left', 'Front-Left'],
                  ['front-right', 'Front-Right'],
                ] as Array<[XYOriginMode, string]>
              ).map(([mode, lbl]) => (
                <button
                  key={mode}
                  onClick={() => updateStock({ xyOrigin: mode })}
                  className={`rounded border py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    stock.xyOrigin === mode
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-[10px] text-sky-300 flex items-start gap-2 leading-snug">
              <ShieldCheck className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
              <span>
                <strong>Manual Work Zero always wins:</strong> G-code is relative to this stock point—probing/zeroing on your WorkBee overrides where the stock sits on the virtual bed.
              </span>
            </div>
          </section>

          {/* Summary Readout */}
          <div className="rounded-lg bg-zinc-900/80 border border-zinc-800 p-2.5 text-[11px] font-mono space-y-1">
            <div className="flex justify-between">
              <span className="text-zinc-400">Final Stock Size:</span>
              <span className="text-amber-300 font-semibold">
                {dims.width} × {dims.depth} × {dims.thickness} mm
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Top Facing Stock:</span>
              <span className="text-sky-300">{dims.topOffsetZ.toFixed(2)} mm</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Bottom Margin Left:</span>
              <span
                className={
                  dims.bottomOffsetZ < -0.05 ? 'text-red-400' : 'text-emerald-400'
                }
              >
                {dims.bottomOffsetZ.toFixed(2)} mm
              </span>
            </div>
          </div>
        </div>

        {/* Footer Flow Navigation */}
        <div className="p-3.5 border-t border-zinc-800/90 bg-zinc-900/50 flex items-center gap-2">
          <button
            onClick={() => setActiveWorkspace('import')}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium py-2.5 px-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            disabled={isOutOfStock}
            onClick={() => setActiveWorkspace('slicer')}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-bold text-xs py-2.5 px-4 shadow-md transition-colors cursor-pointer"
          >
            Confirm Stock & Open Slicer
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Right Large 3D Semi-Transparent Stock Box Viewport */}
      <div className="relative flex-1 h-full overflow-hidden">
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [240, -240, 190], up: [0, 0, 1], fov: 38, near: 1, far: 10000 }}
        >
          <StockInspectScene
            stockOpacity={stockOpacity}
            camView={camView}
            camSeq={camSeq}
          />
        </Canvas>

        {/* Top Controls Pill: Camera Views + Stock Opacity */}
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3.5 py-1.5 text-xs shadow-xl backdrop-blur">
          <span className="flex items-center gap-1.5 text-amber-300 font-semibold">
            <Box className="w-3.5 h-3.5" />
            Click any corner dot to move Work Zero
          </span>
          <div className="h-4 w-px bg-zinc-800" />
          <div className="flex items-center gap-1">
            {(['iso', 'top', 'front', 'right'] as StockCamView[]).map((v) => (
              <button
                key={v}
                onClick={() => triggerCam(v)}
                className="rounded px-2 py-0.5 text-[11px] capitalize text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                {v}
              </button>
            ))}
          </div>
          <div className="h-4 w-px bg-zinc-800" />
          <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
            <span>Stock Tint</span>
            <input
              type="range"
              min={0.08}
              max={0.45}
              step={0.02}
              value={stockOpacity}
              onChange={(e) => setStockOpacity(parseFloat(e.target.value))}
              className="w-16 accent-amber-400 h-1 cursor-pointer"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

function StockNum({
  label,
  unit,
  value,
  min,
  step = 1,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min?: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="block text-[10px] text-zinc-400 mb-0.5 truncate">{label}</label>
      <div className="relative flex items-center">
        <input
          type="number"
          value={value}
          min={min}
          step={step}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-full rounded-md border border-zinc-800 bg-zinc-950 pl-2 pr-8 py-1.5 text-xs font-mono text-zinc-100 focus:border-amber-500 focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2 text-[9px] text-zinc-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
