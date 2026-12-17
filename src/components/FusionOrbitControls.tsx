import { forwardRef, useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

export interface FusionOrbitControlsProps {
  enabled?: boolean;
  minDistance?: number;
  maxDistance?: number;
  dampingFactor?: number;
}

interface SafariGestureEvent extends Event {
  scale: number;
}

/**
 * Fusion 360–style Trackpad + Mouse 3D Camera Controls (Z-Up native):
 * - Two-finger slide on trackpad        -> Pan smoothly 1:1 in screen plane
 * - Shift + two-finger slide            -> Orbit smoothly around target (Z-Up)
 * - Two-finger pinch (or Cmd + scroll)  -> Zoom smoothly
 * - Left-click drag                     -> Orbit (standard mouse)
 * - Right-click / Middle-click drag     -> Pan (standard mouse)
 */
export const FusionOrbitControls = forwardRef<
  OrbitControlsImpl | null,
  FusionOrbitControlsProps
>(function FusionOrbitControls(
  {
    enabled = true,
    minDistance = 20,
    maxDistance = 5000,
    dampingFactor = 0.08,
  },
  forwardedRef
) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, gl } = useThree();

  const handleOrbitRef = useCallback(
    (instance: OrbitControlsImpl | null) => {
      controlsRef.current = instance;
      if (typeof forwardedRef === 'function') {
        forwardedRef(instance);
      } else if (forwardedRef) {
        forwardedRef.current = instance;
      }
    },
    [forwardedRef]
  );

  useEffect(() => {
    const dom = gl.domElement;
    if (!dom) return;

    const offset = new THREE.Vector3();
    const panRight = new THREE.Vector3();
    const panUp = new THREE.Vector3();
    const panDelta = new THREE.Vector3();
    let gestureStartDist: number | null = null;

    const onWheel = (e: WheelEvent) => {
      const ctrl = controlsRef.current;
      if (!enabled || !ctrl) return;

      // Always prevent default so pinch never zooms the Electron/browser page and 2-finger pan never scrolls
      e.preventDefault();
      e.stopPropagation();

      const unitScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
      const dx = e.deltaX * unitScale;
      const dy = e.deltaY * unitScale;

      const target = ctrl.target;
      offset.copy(camera.position).sub(target);
      const dist = Math.max(1e-3, offset.length());

      // 1. PINCH TO ZOOM (Chromium/Electron sends wheel with ctrlKey=true for trackpad pinch!) or Cmd + scroll
      if (e.ctrlKey || e.metaKey) {
        const zoomFactor = Math.exp(dy * 0.0085);
        const nextDist = Math.max(minDistance, Math.min(maxDistance, dist * zoomFactor));
        offset.multiplyScalar(nextDist / dist);
        camera.position.copy(target).add(offset);
        ctrl.update();
        return;
      }

      // 2. SHIFT + TWO-FINGER SLIDE -> ORBIT (Fusion 360 macOS style, native Z-Up!)
      if (e.shiftKey) {
        const orbitSpeed = 0.0055;
        const rho = Math.hypot(offset.x, offset.y);
        let theta = Math.atan2(offset.y, offset.x);
        let phi = Math.atan2(rho, offset.z); // 0 = +Z top, PI/2 = horizon, PI = -Z bottom

        // Match natural Fusion trackpad feel: sliding fingers right turns model right, down tilts top toward you
        theta += dx * orbitSpeed;
        phi = Math.max(0.04, Math.min(Math.PI - 0.04, phi + dy * orbitSpeed));

        offset.set(
          dist * Math.sin(phi) * Math.cos(theta),
          dist * Math.sin(phi) * Math.sin(theta),
          dist * Math.cos(phi)
        );
        camera.up.set(0, 0, 1);
        camera.position.copy(target).add(offset);
        camera.lookAt(target);
        ctrl.update();
        return;
      }

      // 3. TWO-FINGER SLIDE -> PAN (1:1 screen-space pixel tracking!)
      const viewportHeight = Math.max(1, dom.clientHeight);
      let worldPerPx = dist / viewportHeight;
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const persp = camera as THREE.PerspectiveCamera;
        const fovRad = THREE.MathUtils.degToRad(persp.fov);
        worldPerPx = (2 * dist * Math.tan(fovRad / 2)) / viewportHeight;
      }

      panRight.setFromMatrixColumn(camera.matrix, 0).normalize();
      panUp.setFromMatrixColumn(camera.matrix, 1).normalize();

      panDelta
        .set(0, 0, 0)
        .addScaledVector(panRight, dx * worldPerPx)
        .addScaledVector(panUp, -dy * worldPerPx);

      camera.position.add(panDelta);
      target.add(panDelta);
      ctrl.update();
    };

    // Safari / WebKit native trackpad pinch support
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      const ctrl = controlsRef.current;
      if (!enabled || !ctrl) return;
      gestureStartDist = camera.position.distanceTo(ctrl.target);
    };

    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ctrl = controlsRef.current;
      if (!enabled || !ctrl || gestureStartDist === null) return;
      const scale = (e as SafariGestureEvent).scale;
      if (!scale || scale <= 0) return;
      offset.copy(camera.position).sub(ctrl.target);
      const curDist = Math.max(1e-3, offset.length());
      const nextDist = Math.max(
        minDistance,
        Math.min(maxDistance, gestureStartDist / scale)
      );
      offset.multiplyScalar(nextDist / curDist);
      camera.position.copy(ctrl.target).add(offset);
      ctrl.update();
    };

    const onGestureEnd = () => {
      gestureStartDist = null;
    };

    dom.addEventListener('wheel', onWheel, { passive: false, capture: true });
    dom.addEventListener('gesturestart', onGestureStart, { passive: false });
    dom.addEventListener('gesturechange', onGestureChange, { passive: false });
    dom.addEventListener('gestureend', onGestureEnd, { passive: false });

    return () => {
      dom.removeEventListener('wheel', onWheel, true);
      dom.removeEventListener('gesturestart', onGestureStart);
      dom.removeEventListener('gesturechange', onGestureChange);
      dom.removeEventListener('gestureend', onGestureEnd);
    };
  }, [camera, gl, enabled, minDistance, maxDistance]);

  return (
    <OrbitControls
      ref={handleOrbitRef}
      makeDefault
      enabled={enabled}
      enableDamping
      dampingFactor={dampingFactor}
      enableZoom={false}
      enablePan
      enableRotate
      minDistance={minDistance}
      maxDistance={maxDistance}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      }}
    />
  );
});
