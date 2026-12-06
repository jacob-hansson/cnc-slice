import { useMemo } from 'react';
import * as THREE from 'three';
import { Line, Text } from '@react-three/drei';
import {
  getEffectiveStockDims,
  getOrientedPartSize,
  useCncStore,
} from '../store/useCncStore';

export function StockBlock() {
  const stock = useCncStore((s) => s.stock);
  const part = useCncStore((s) => s.part);
  const placement = useCncStore((s) => s.placement);
  const showStock = useCncStore((s) => s.showStock);
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const dims = getEffectiveStockDims(stock, part, placement);

  const isOutOfStock = useMemo(() => {
    if (!part) return false;
    const [px, py, pz] = getOrientedPartSize(part, placement);
    const fitsX = Math.abs(dims.partOffsetX) + px / 2 <= dims.width / 2 + 0.05;
    const fitsY = Math.abs(dims.partOffsetY) + py / 2 <= dims.depth / 2 + 0.05;
    const fitsZ =
      dims.topOffsetZ >= -0.05 &&
      dims.bottomOffsetZ >= -0.05 &&
      pz <= dims.thickness + 0.05;
    return !(fitsX && fitsY && fitsZ);
  }, [part, placement, dims]);

  const isOutOfBed = useMemo(() => {
    const cx = stock.bedPositionX + dims.width / 2;
    const cy = stock.bedPositionY + dims.depth / 2;
    const rad = ((stock.rotationZ || 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const halfW = (dims.width * c + dims.depth * s) / 2;
    const halfH = (dims.width * s + dims.depth * c) / 2;
    return (
      cx - halfW < -0.1 ||
      cy - halfH < -0.1 ||
      cx + halfW > machine.workAreaX + 0.1 ||
      cy + halfH > machine.workAreaY + 0.1
    );
  }, [stock.bedPositionX, stock.bedPositionY, stock.rotationZ, dims, machine]);

  const boxEdges = useMemo(() => {
    const geom = new THREE.BoxGeometry(dims.width, dims.depth, dims.thickness);
    const edges = new THREE.EdgesGeometry(geom);
    geom.dispose();
    return edges;
  }, [dims.width, dims.depth, dims.thickness]);

  // Compute WCS Origin (where user probes X0, Y0, Z0) in machine bed coordinates
  const wcsPos = useMemo<[number, number, number]>(() => {
    const x0 = stock.bedPositionX;
    const y0 = stock.bedPositionY;
    let wx = x0;
    let wy = y0;
    if (stock.xyOrigin === 'center') {
      wx = x0 + dims.width / 2;
      wy = y0 + dims.depth / 2;
    } else if (stock.xyOrigin === 'front-right') {
      wx = x0 + dims.width;
      wy = y0;
    } else if (stock.xyOrigin === 'back-left') {
      wx = x0;
      wy = y0 + dims.depth;
    } else if (stock.xyOrigin === 'back-right') {
      wx = x0 + dims.width;
      wy = y0 + dims.depth;
    }
    const wz = stock.zOrigin === 'stock-top' ? dims.thickness : 0;
    return [wx, wy, wz];
  }, [stock.bedPositionX, stock.bedPositionY, stock.xyOrigin, stock.zOrigin, dims]);

  const cx = stock.bedPositionX + dims.width / 2;
  const cy = stock.bedPositionY + dims.depth / 2;
  const cz = dims.thickness / 2;

  const edgeColor = isOutOfStock || isOutOfBed ? '#ef4444' : '#f59e0b';
  const triadLen = Math.min(40, Math.max(20, Math.min(dims.width, dims.depth) * 0.25));

  return (
    <group name="stock-and-wcs">
      {showStock && (
        <group position={[cx, cy, cz]}>
          {/* Semi-transparent stock volume */}
          <mesh>
            <boxGeometry args={[dims.width, dims.depth, dims.thickness]} />
            <meshPhysicalMaterial
              color={isOutOfStock || isOutOfBed ? '#dc2626' : '#f59e0b'}
              transparent
              opacity={0.14}
              roughness={0.3}
              depthWrite={false}
            />
          </mesh>

          {/* Crisp stock wireframe outline */}
          <lineSegments geometry={boxEdges}>
            <lineBasicMaterial color={edgeColor} transparent opacity={0.85} />
          </lineSegments>
        </group>
      )}

      {/* WCS Probe Origin Triad (X0, Y0, Z0) */}
      <group position={wcsPos}>
        {/* Glowing datum sphere */}
        <mesh>
          <sphereGeometry args={[2.2, 20, 20]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
        {/* Datum ring */}
        <mesh rotation={[0, 0, 0]}>
          <ringGeometry args={[3.5, 4.8, 32]} />
          <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} />
        </mesh>

        {/* X axis */}
        <Line
          points={[
            [0, 0, 0],
            [triadLen, 0, 0],
          ]}
          color="#f87171"
          lineWidth={2.5}
        />
        {/* Y axis */}
        <Line
          points={[
            [0, 0, 0],
            [0, triadLen, 0],
          ]}
          color="#4ade80"
          lineWidth={2.5}
        />
        {/* Z axis */}
        <Line
          points={[
            [0, 0, 0],
            [0, 0, triadLen * 0.85],
          ]}
          color="#60a5fa"
          lineWidth={2.5}
        />

        {/* Safe Z retract indicator tick */}
        <Line
          points={[
            [0, 0, 0],
            [0, 0, machine.safeZ],
          ]}
          color="#38bdf8"
          lineWidth={1.2}
          dashed
          dashSize={2}
          gapSize={1.5}
        />

        <Text
          position={[4, -8, 4]}
          fontSize={6.5}
          color="#38bdf8"
          anchorX="left"
          anchorY="middle"
        >
          {`WCS 0,0,0 (${stock.zOrigin === 'stock-top' ? 'Stock Top' : 'Spoilboard'})`}
        </Text>
      </group>
    </group>
  );
}
