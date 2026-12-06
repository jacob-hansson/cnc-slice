export type SpindleMode = 'manual-router' | 'vfd-pwm';
export type ControllerDialect = 'workbee-rrf' | 'grbl';
export type XYOriginMode = 'front-left' | 'center' | 'front-right' | 'back-left' | 'back-right';
export type ZOriginMode = 'stock-top' | 'spoilboard';
export type StockMode = 'fit-part' | 'fixed';

export interface MachineProfile {
  id: string;
  name: string;
  frameX: number; // Outer machine footprint (mm), e.g. 1500
  frameY: number; // Outer machine footprint (mm), e.g. 1000
  workAreaX: number; // Usable travel X (mm), e.g. 1270
  workAreaY: number; // Usable travel Y (mm), e.g. 770
  workAreaZ: number; // Usable Z travel (mm), e.g. 95
  safeZ: number; // Retract height above Z0 (mm), e.g. 15
  clearanceZ: number; // Rapid move height between cuts (mm), e.g. 5
  dialect: ControllerDialect;
  spindleMode: SpindleMode;
  maxRpm: number;
  spindleSpinupSec: number;
  probeThickness: number; // Z probe block height (mm)
}

export interface StockConfig {
  mode: StockMode;
  width: number; // X (mm)
  depth: number; // Y (mm)
  thickness: number; // Z (mm)
  marginXY: number; // Used in fit-part mode (mm per side)
  topOffsetZ: number; // Facing allowance above part top (mm)
  bedPositionX: number; // Where stock front-left sits on WorkBee bed (mm)
  bedPositionY: number;
  xyOrigin: XYOriginMode;
  zOrigin: ZOriginMode;
  materialId: string;
}

export interface PartPlacement {
  offsetX: number; // Offset from stock center or front-left (mm)
  offsetY: number;
  rotationZ: number; // Degrees around Z
  flipX: boolean; // Flip 180° around X (invert top/bottom)
  orientAxis: 'z' | 'y' | 'x'; // Which model axis points UP (+Z)
}

export interface DetectedZLevel {
  z: number; // Z height from part bottom (mm)
  area: number; // Approximate surface area (mm^2)
  faceCount: number;
  kind: 'bottom' | 'top' | 'pocket-floor' | 'step';
}

export interface LoadedPart {
  id: string;
  name: string;
  format: 'step' | 'stl' | 'sample';
  /** Flat array of triangle positions (x, y, z) in native model space, centered at XY=0, minZ=0 */
  positions: Float32Array;
  normals: Float32Array;
  indices?: Uint32Array;
  /** Bounding box of native oriented geometry */
  size: [number, number, number];
  triangleCount: number;
  brepFaceCount?: number;
  detectedLevels: DetectedZLevel[];
}

export interface ToolDef {
  id: string;
  name: string;
  type: 'flat-endmill' | 'ball-endmill' | 'chamfer' | 'drill';
  diameter: number; // mm
  flutes: number;
  fluteLength: number; // mm
  shankDiameter: number; // mm
  notes?: string;
}

export interface MaterialCutPreset {
  id: string;
  materialId: string;
  toolId: string;
  operation: 'facing' | 'pocket' | 'contour' | 'bore';
  rpm: number;
  feedRate: number; // mm/min
  plungeRate: number; // mm/min
  rampAngleDeg: number; // deg
  stepdown: number; // DoC (mm)
  stepoverPct: number; // WoC (% of tool diameter)
  finishingAllowance: number; // Radial stock to leave for finish pass (mm)
  climbMilling: boolean;
}

export interface MaterialDef {
  id: string;
  name: string;
  color: string;
  roughness: number;
  metalness: number;
}
