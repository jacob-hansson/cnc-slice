import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { Environment, Line, Text } from '@react-three/drei';
import { FusionOrbitControls } from './FusionOrbitControls';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  FlipVertical2,
  FolderOpen,
  Layers,
  MousePointerClick,
  RotateCcw,
  RotateCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useCncStore } from '../store/useCncStore';
import { loadCadFile } from '../geometry/loaders';
import {
  extractPlanarFaceClusters,
  type PlanarFaceCluster,
} from '../geometry/faceClusters';

function ClickableFacePatch({
  cluster,
  isHovered,
  onHover,
  onUnhover,
  onSelect,
}: {
  cluster: PlanarFaceCluster;
  isHovered: boolean;
  onHover: () => void;
  onUnhover: () => void;
  onSelect: () => void;
}) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    // Offset slightly along outward normal to avoid z-fighting with part mesh
    const shifted = new Float32Array(cluster.positions.length);
    const eps = 0.14;
    const [nx, ny, nz] = cluster.normal;
    for (let i = 0; i < cluster.positions.length; i += 3) {
      shifted[i] = cluster.positions[i] + nx * eps;
      shifted[i + 1] = cluster.positions[i + 1] + ny * eps;
      shifted[i + 2] = cluster.positions[i + 2] + nz * eps;
    }
    g.setAttribute('position', new THREE.BufferAttribute(shifted, 3));
    g.computeVertexNormals();
    return g;
  }, [cluster]);

  useEffect(() => {
    return () => {
      geom.dispose();
    };
  }, [geom]);

  return (
    <mesh
      geometry={geom}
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
        onSelect();
      }}
    >
      <meshBasicMaterial
        color={isHovered ? '#f59e0b' : '#38bdf8'}
        transparent
        opacity={isHovered ? 0.65 : 0.22}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

function OrientTurntableScene({
  layFlatActive,
  hoveredFaceId,
  onHoverFace,
  onPickFace,
}: {
  layFlatActive: boolean;
  hoveredFaceId: string | null;
  onHoverFace: (id: string | null) => void;
  onPickFace: (cluster: PlanarFaceCluster) => void;
}) {
  const part = useCncStore((s) => s.part);
  const materials = useCncStore((s) => s.materials);
  const stockMatId = useCncStore((s) => s.stock.materialId);
  const theme = useCncStore((s) => s.theme);
  const isLight = theme === 'light';

  const activeMaterial =
    materials.find((m) => m.id === stockMatId) ?? materials[0];

  const { geometry, edgesGeometry, clusters, span } = useMemo(() => {
    if (!part) {
      return {
        geometry: null,
        edgesGeometry: null,
        clusters: [] as PlanarFaceCluster[],
        span: 160,
      };
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.positions.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(part.normals.slice(), 3));
    const edges = new THREE.EdgesGeometry(g, 26);
    const faceClusters = extractPlanarFaceClusters(part.positions, 24);
    const maxDim = Math.max(part.size[0], part.size[1], part.size[2], 80);
    return {
      geometry: g,
      edgesGeometry: edges,
      clusters: faceClusters,
      span: maxDim,
    };
  }, [part]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
      edgesGeometry?.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [geometry, edgesGeometry]);

  const plateSize = Math.max(260, span * 1.6);
  const half = plateSize / 2;
  const gridGeom = useMemo(() => {
    const pts: number[] = [];
    const step = 20;
    const count = Math.floor(half / step);
    for (let i = -count; i <= count; i++) {
      const v = i * step;
      pts.push(v, -half, 0, v, half, 0);
      pts.push(-half, v, 0, half, v, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [half]);

  useEffect(() => {
    return () => {
      gridGeom.dispose();
    };
  }, [gridGeom]);

  const topZ = part ? part.size[2] : 20;

  return (
    <>
      <color attach="background" args={[isLight ? '#e5e9f0' : '#0b0d12']} />
      <ambientLight intensity={isLight ? 0.68 : 0.48} />
      <directionalLight position={[260, -240, 380]} intensity={1.35} />
      <directionalLight position={[-240, 260, 200]} intensity={0.5} color="#93c5fd" />
      <Environment preset="warehouse" environmentIntensity={0.38} />

      {/* Semi-transparent Z=0 Reference Spoilboard (pointer-transparent so you can orbit underneath & click downward faces!) */}
      <mesh position={[0, 0, -0.45]} raycast={() => null}>
        <planeGeometry args={[plateSize, plateSize]} />
        <meshStandardMaterial
          color={isLight ? '#94a3b8' : '#334155'}
          transparent
          opacity={isLight ? 0.18 : 0.22}
          roughness={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={gridGeom} position={[0, 0, -0.4]} raycast={() => null}>
        <lineBasicMaterial
          color={isLight ? '#64748b' : '#475569'}
          transparent
          opacity={0.4}
        />
      </lineSegments>

      {/* Bed axes & Spindle UP indicator */}
      <Line
        points={[
          [0, 0, topZ + 42],
          [0, 0, topZ + 12],
        ]}
        color="#38bdf8"
        lineWidth={3}
      />
      <mesh position={[0, 0, topZ + 10]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[4.5, 11, 16]} />
        <meshBasicMaterial color="#38bdf8" />
      </mesh>
      <Text
        position={[0, 0, topZ + 52]}
        fontSize={10}
        color="#38bdf8"
        anchorX="center"
        anchorY="middle"
      >
        SPINDLE CUTS FROM TOP (+Z)
      </Text>
      <Text
        position={[0, -half + 14, 1]}
        fontSize={9}
        color={isLight ? '#475569' : '#71717a'}
        anchorX="center"
        anchorY="middle"
      >
        SPOILBOARD (BOTTOM · Z = 0)
      </Text>

      {/* Loaded 3D Part */}
      {part && geometry && edgesGeometry && (
        <group>
          <mesh geometry={geometry}>
            <meshStandardMaterial
              color={activeMaterial.color}
              roughness={activeMaterial.roughness}
              metalness={activeMaterial.metalness}
            />
          </mesh>
          <lineSegments geometry={edgesGeometry}>
            <lineBasicMaterial color="#18181b" transparent opacity={0.45} />
          </lineSegments>

          {/* PrusaSlicer / Bambu Studio-style clickable Lay-Flat face patches! */}
          {layFlatActive &&
            clusters.map((c) => (
              <ClickableFacePatch
                key={c.id}
                cluster={c}
                isHovered={hoveredFaceId === c.id}
                onHover={() => onHoverFace(c.id)}
                onUnhover={() =>
                  onHoverFace(hoveredFaceId === c.id ? null : hoveredFaceId)
                }
                onSelect={() => onPickFace(c)}
              />
            ))}
        </group>
      )}

      <FusionOrbitControls
        dampingFactor={0.08}
        minDistance={30}
        maxDistance={2500}
      />
    </>
  );
}

/**
 * Welcome / Import & Interactive 3D Model Orientation + Lay-Flat Workspace!
 */
export function ImportOrientView() {
  const [layFlatActive, setLayFlatActive] = useState(true);
  const [hoveredFaceId, setHoveredFaceId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const part = useCncStore((s) => s.part);
  const appExperience = useCncStore((s) => s.appExperience);
  const loadingMessage = useCncStore((s) => s.loadingMessage);
  const errorMessage = useCncStore((s) => s.errorMessage);
  const setPart = useCncStore((s) => s.setPart);
  const loadSamplePart = useCncStore((s) => s.loadSamplePart);
  const applyPartOrientationQuat = useCncStore((s) => s.applyPartOrientationQuat);
  const setActiveWorkspace = useCncStore((s) => s.setActiveWorkspace);
  const setLoading = useCncStore((s) => s.setLoading);
  const setError = useCncStore((s) => s.setError);

  const clusters = useMemo(
    () => (part ? extractPlanarFaceClusters(part.positions, 24) : []),
    [part]
  );
  const hoveredCluster =
    clusters.find((c) => c.id === hoveredFaceId) ?? null;

  const handleFile = async (file: File) => {
    try {
      setError(null);
      setLoading(`Importing ${file.name}…`);
      const loaded = await loadCadFile(file);
      setPart(loaded);
      setLayFlatActive(true);
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Failed to load CAD file.');
    }
  };

  const rotateAxisDeg = (axis: 'x' | 'y' | 'z', deg: number) => {
    const v =
      axis === 'x'
        ? new THREE.Vector3(1, 0, 0)
        : axis === 'y'
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(0, 0, 1);
    const q = new THREE.Quaternion().setFromAxisAngle(v, (deg * Math.PI) / 180);
    applyPartOrientationQuat(q);
  };

  const placeFaceOnBottom = (cluster: PlanarFaceCluster) => {
    const n = new THREE.Vector3(
      cluster.normal[0],
      cluster.normal[1],
      cluster.normal[2]
    ).normalize();
    const down = new THREE.Vector3(0, 0, -1);
    const q = new THREE.Quaternion();
    if (n.dot(down) < -0.9999) {
      // Face points straight UP (+Z) -> flip 180° around X so it becomes the bottom
      q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    } else {
      q.setFromUnitVectors(n, down);
    }
    applyPartOrientationQuat(q);
    setHoveredFaceId(null);
  };

  const autoLayLargestFlat = () => {
    if (clusters.length === 0) return;
    // Pick the largest planar face and place it flat on the bed (Z=0)!
    placeFaceOnBottom(clusters[0]);
  };

  return (
    <div
      className="flex flex-1 min-h-0 bg-zinc-950 text-zinc-100 overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void handleFile(f);
      }}
    >
      {/* Left Column: Welcome, Dropzone & Orientation Tools */}
      <aside className="w-[375px] shrink-0 border-r border-zinc-800/90 bg-zinc-950 flex flex-col">
        <div className="p-5 border-b border-zinc-800/90 space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-sky-400">
            Step 1 of 3 · Import & Orient
          </span>
          <h1 className="text-lg font-bold tracking-tight text-zinc-100 pt-1">
            Welcome to CNC Slice
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Drop a <strong className="text-zinc-200">.STEP</strong> or{' '}
            <strong className="text-zinc-200">.STL</strong> plate, click any flat face to lay it flat on the WorkBee bed, then jump straight into slicing.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMessage && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-2.5 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* File Dropzone */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".step,.stp,.stl"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-sky-400 bg-sky-500/15'
                : 'border-zinc-700 bg-zinc-900/50 hover:border-sky-500/60 hover:bg-zinc-900'
            }`}
          >
            <Upload className="w-7 h-7 text-sky-400 mx-auto mb-2" />
            <div className="text-xs font-semibold text-zinc-100">
              Drop .STEP / .STL here or click to browse
            </div>
            <div className="text-[10px] text-zinc-500 mt-1">
              OpenCASCADE STEP parser preserves exact holes & Z levels
            </div>
            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs px-3 py-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Choose CAD File
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  loadSamplePart();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs px-2.5 py-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Sample Plate
              </button>
            </div>
          </div>

          {/* Model Orientation & Lay Flat Controls */}
          {part && (
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/45 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Orient Model (+Z = Top)
                </h2>
                <span className="font-mono text-[10px] text-sky-300">
                  {part.size[0]} × {part.size[1]} × {part.size[2]} mm
                </span>
              </div>

              {/* PrusaSlicer / Bambu Studio Lay Flat Mode Toggle */}
              <div className="space-y-1.5">
                <button
                  onClick={() => setLayFlatActive((v) => !v)}
                  className={`w-full flex items-center justify-center gap-2 rounded-lg border py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    layFlatActive
                      ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <MousePointerClick className="w-4 h-4" />
                  {layFlatActive
                    ? 'Lay Flat Active — Click Any Face on 3D Model'
                    : 'Enable Lay Flat (Place on Face)'}
                </button>
                <button
                  onClick={autoLayLargestFlat}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 py-1.5 text-[11px] text-zinc-300 cursor-pointer"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-400" />
                  Auto-Lay Largest Flat Face on Bed
                </button>
              </div>

              {/* 90° Rotation Grid */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[10px] text-zinc-500">Manual 90° Rotation</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <RotBtn
                    label="X -90°"
                    onClick={() => rotateAxisDeg('x', -90)}
                    icon={<RotateCcw className="w-3 h-3 text-red-400" />}
                  />
                  <RotBtn
                    label="Y -90°"
                    onClick={() => rotateAxisDeg('y', -90)}
                    icon={<RotateCcw className="w-3 h-3 text-emerald-400" />}
                  />
                  <RotBtn
                    label="Z -90°"
                    onClick={() => rotateAxisDeg('z', -90)}
                    icon={<RotateCcw className="w-3 h-3 text-sky-400" />}
                  />
                  <RotBtn
                    label="X +90°"
                    onClick={() => rotateAxisDeg('x', 90)}
                    icon={<RotateCw className="w-3 h-3 text-red-400" />}
                  />
                  <RotBtn
                    label="Y +90°"
                    onClick={() => rotateAxisDeg('y', 90)}
                    icon={<RotateCw className="w-3 h-3 text-emerald-400" />}
                  />
                  <RotBtn
                    label="Z +90°"
                    onClick={() => rotateAxisDeg('z', 90)}
                    icon={<RotateCw className="w-3 h-3 text-sky-400" />}
                  />
                </div>
                <button
                  onClick={() => rotateAxisDeg('x', 180)}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 py-1.5 text-[11px] text-zinc-300 cursor-pointer"
                >
                  <FlipVertical2 className="w-3.5 h-3.5 text-amber-400" />
                  Flip Upside-Down (180°)
                </button>
              </div>

              {/* Detected Z-levels preview so user can confirm pockets face UP! */}
              <div className="border-t border-zinc-800/80 pt-2.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="flex items-center gap-1 font-semibold uppercase">
                    <Layers className="w-3 h-3 text-cyan-400" />
                    Machinable Z-Levels (Current Up)
                  </span>
                  <span className="font-mono">{part.detectedLevels.length}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {part.detectedLevels.map((lvl, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-mono text-zinc-300"
                    >
                      {lvl.kind}: {lvl.z.toFixed(1)}mm
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Confirm & Open Stock Setup Footer CTA */}
        <div className="p-4 border-t border-zinc-800/90 bg-zinc-900/50">
          <button
            disabled={!part}
            onClick={() =>
              setActiveWorkspace(appExperience === 'easy' ? 'easy' : 'stock')
            }
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-bold text-sm py-2.5 px-4 shadow-md transition-colors cursor-pointer"
          >
            {appExperience === 'easy'
              ? 'Done — Back to Easy Mode'
              : 'Confirm Orientation & Setup Stock'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Right Large 3D Orientation Turntable Viewport */}
      <div className="relative flex-1 h-full overflow-hidden">
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [210, -210, 175], up: [0, 0, 1], fov: 38, near: 1, far: 8000 }}
        >
          <OrientTurntableScene
            layFlatActive={layFlatActive}
            hoveredFaceId={hoveredFaceId}
            onHoverFace={setHoveredFaceId}
            onPickFace={placeFaceOnBottom}
          />
        </Canvas>

        {/* Top Floating Lay-Flat Helper Pill */}
        {part && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 rounded-full border border-zinc-800 bg-zinc-950/90 px-4 py-1.5 text-xs shadow-xl backdrop-blur">
            <span className="font-medium text-zinc-200 truncate max-w-[260px]">
              {part.name}
            </span>
            <span className="text-zinc-600">·</span>
            {hoveredCluster ? (
              <span className="font-semibold text-amber-400">
                Click to place {hoveredCluster.label} ({hoveredCluster.area.toLocaleString()} mm²) on Bed (Bottom)
              </span>
            ) : layFlatActive ? (
              <span className="text-sky-400">
                Click any highlighted blue face to make it the bottom
              </span>
            ) : (
              <span className="text-zinc-400">
                Orbit freely · Use rotation buttons on the left
              </span>
            )}
          </div>
        )}

        {loadingMessage && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-sky-500/40 bg-zinc-900/95 px-4 py-1.5 text-xs text-sky-300 shadow-lg">
            <span className="inline-block h-2 w-2 rounded-full bg-sky-400 animate-ping" />
            {loadingMessage}
          </div>
        )}
      </div>
    </div>
  );
}

function RotBtn({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 py-1.5 text-[11px] font-mono text-zinc-200 cursor-pointer transition-colors"
    >
      {icon}
      {label}
    </button>
  );
}
