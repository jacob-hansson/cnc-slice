import { useMemo } from 'react';
import * as THREE from 'three';
import { Line, Text } from '@react-three/drei';
import { useCncStore } from '../store/useCncStore';

export function MachineBed() {
  const machines = useCncStore((s) => s.machines);
  const activeMachineId = useCncStore((s) => s.activeMachineId);
  const showBed = useCncStore((s) => s.showBed);
  const theme = useCncStore((s) => s.theme);
  const isLight = theme === 'light';

  const machine = machines.find((m) => m.id === activeMachineId) ?? machines[0];
  const { workAreaX: wx, workAreaY: wy, frameX: fx, frameY: fy } = machine;

  const gridLines = useMemo(() => {
    const major: Array<[number, number, number]> = [];
    const minor: Array<[number, number, number]> = [];
    const stepMinor = 50;
    const stepMajor = 100;

    for (let x = 0; x <= wx; x += stepMinor) {
      const target = x % stepMajor === 0 ? major : minor;
      target.push([x, 0, 0.05], [x, wy, 0.05]);
    }
    for (let y = 0; y <= wy; y += stepMinor) {
      const target = y % stepMajor === 0 ? major : minor;
      target.push([0, y, 0.05], [wx, y, 0.05]);
    }

    const buildGeom = (pts: Array<[number, number, number]>) => {
      const g = new THREE.BufferGeometry();
      const arr = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        arr[i * 3] = pts[i][0];
        arr[i * 3 + 1] = pts[i][1];
        arr[i * 3 + 2] = pts[i][2];
      }
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      return g;
    };

    return {
      majorGeom: buildGeom(major),
      minorGeom: buildGeom(minor),
    };
  }, [wx, wy]);

  if (!showBed) return null;

  const padX = Math.max(0, (fx - wx) / 2);
  const padY = Math.max(0, (fy - wy) / 2);

  // Outer WorkBee frame footprint centered around usable work area
  const framePts: Array<[number, number, number]> = [
    [-padX, -padY, -2],
    [wx + padX, -padY, -2],
    [wx + padX, wy + padY, -2],
    [-padX, wy + padY, -2],
    [-padX, -padY, -2],
  ];

  // Usable travel border
  const workBorderPts: Array<[number, number, number]> = [
    [0, 0, 0.15],
    [wx, 0, 0.15],
    [wx, wy, 0.15],
    [0, wy, 0.15],
    [0, 0, 0.15],
  ];

  return (
    <group name="workbee-bed">
      {/* Outer aluminum frame shadow deck */}
      <mesh position={[wx / 2, wy / 2, -14]} receiveShadow>
        <boxGeometry args={[fx, fy, 12]} />
        <meshStandardMaterial
          color={isLight ? '#cbd5e1' : '#16181d'}
          roughness={0.7}
          metalness={isLight ? 0.3 : 0.5}
        />
      </mesh>

      {/* Outer frame outline */}
      <Line points={framePts} color={isLight ? '#94a3b8' : '#3f3f46'} lineWidth={1.5} />

      {/* MDF Spoilboard (usable work area) */}
      <mesh position={[wx / 2, wy / 2, -4]} receiveShadow>
        <boxGeometry args={[wx, wy, 8]} />
        <meshStandardMaterial
          color={isLight ? '#d6cfc4' : '#23211e'}
          roughness={0.92}
          metalness={0.05}
        />
      </mesh>

      {/* T-slot accent strips along X */}
      {[0.15, 0.38, 0.62, 0.85].map((frac, idx) => (
        <mesh key={idx} position={[wx / 2, wy * frac, -0.05]}>
          <boxGeometry args={[wx - 10, 8, 0.2]} />
          <meshStandardMaterial
            color={isLight ? '#94a3b8' : '#35383f'}
            roughness={0.4}
            metalness={0.7}
          />
        </mesh>
      ))}

      {/* Grid lines */}
      <lineSegments geometry={gridLines.minorGeom}>
        <lineBasicMaterial
          color={isLight ? '#b4bcc8' : '#2c2f36'}
          transparent
          opacity={0.6}
        />
      </lineSegments>
      <lineSegments geometry={gridLines.majorGeom}>
        <lineBasicMaterial
          color={isLight ? '#94a3b8' : '#3f4550'}
          transparent
          opacity={0.85}
        />
      </lineSegments>

      {/* Usable work area border */}
      <Line points={workBorderPts} color="#52525b" lineWidth={1.6} />

      {/* Machine Home (0,0) indicator */}
      <Line
        points={[
          [0, 0, 0.5],
          [55, 0, 0.5],
        ]}
        color="#ef4444"
        lineWidth={2}
      />
      <Line
        points={[
          [0, 0, 0.5],
          [0, 55, 0.5],
        ]}
        color="#22c55e"
        lineWidth={2}
      />
      <Line
        points={[
          [0, 0, 0.5],
          [0, 0, 40],
        ]}
        color="#3b82f6"
        lineWidth={2}
      />

      {/* Bed dimension labels */}
      <Text
        position={[wx / 2, -26, 0.5]}
        fontSize={18}
        color="#71717a"
        anchorX="center"
        anchorY="middle"
      >
        {`X Travel: ${wx} mm  (Frame ${fx} mm)`}
      </Text>
      <Text
        position={[-28, wy / 2, 0.5]}
        rotation={[0, 0, Math.PI / 2]}
        fontSize={18}
        color="#71717a"
        anchorX="center"
        anchorY="middle"
      >
        {`Y Travel: ${wy} mm  (Frame ${fy} mm)`}
      </Text>
      <Text
        position={[18, -12, 0.5]}
        fontSize={12}
        color="#52525b"
        anchorX="left"
        anchorY="middle"
      >
        MACHINE HOME (0,0)
      </Text>
    </group>
  );
}
