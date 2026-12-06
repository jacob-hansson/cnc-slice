export type SpindleMode = 'manual-router' | 'vfd-pwm';
export type ControllerDialect = 'workbee-rrf' | 'grbl';
export type XYOriginMode = 'front-left' | 'center' | 'front-right' | 'back-left' | 'back-right';
export type ZOriginMode = 'stock-top' | 'spoilboard';
export type StockMode = 'fit-part' | 'fixed';

export interface Point2D {
  x: number;
  y: number;
}

export type Polygon2D = Point2D[];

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
  offsetX: number; // Offset from stock center (mm)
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
  positions: Float32Array;
  normals: Float32Array;
  indices?: Uint32Array;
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

export type OperationType = 'facing' | 'pocket' | 'bore' | 'contour';

export interface MaterialCutPreset {
  id: string;
  materialId: string;
  toolId: string;
  operation: OperationType;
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

/** Extracted 2.5D geometric feature in Part Local XY (centered at 0,0) and Z from part bottom (0..H) */
export interface ExtractedFeature {
  id: string;
  kind: 'outer-contour' | 'pocket' | 'bore';
  name: string;
  /** Outer loop(s) of this feature */
  outer: Polygon2D;
  /** Optional islands inside a pocket */
  islands: Polygon2D[];
  /** Part-local Z where cutting begins (measured from part bottom, e.g. 10.0) */
  topZ: number;
  /** Part-local Z where cutting ends (measured from part bottom, e.g. 4.0 or 0.0) */
  bottomZ: number;
  /** True if feature breaks through part bottom (bottomZ <= 0.05) */
  isThrough: boolean;
  /** Circle metadata when feature is circular (bearing seat / bolt hole) */
  circle?: {
    cx: number;
    cy: number;
    diameter: number;
  };
  area: number;
}

export interface CamOperation {
  id: string;
  name: string;
  type: OperationType;
  enabled: boolean;
  toolId: string;
  /** Feature IDs this operation machines (empty for facing, which uses stock bounds) */
  featureIds: string[];

  // Cutting parameters (initialized from tool+material preset, user-overridable)
  rpm: number;
  feedRate: number; // mm/min
  plungeRate: number; // mm/min
  rampAngleDeg: number; // deg
  stepdown: number; // mm
  stepoverPct: number; // % of tool diameter
  finishingAllowance: number; // mm radial finish pass
  climbMilling: boolean;

  // Depth overrides (part-local Z or extra through-cut)
  throughCutExtra: number; // extra depth below part bottom (e.g. 0.2 mm)

  // Tabs (for contour operations)
  tabsEnabled: boolean;
  tabCount: number;
  tabWidth: number; // mm
  tabHeight: number; // mm
}

export type MoveKind = 'rapid' | 'plunge' | 'ramp' | 'cut' | 'finish' | 'tab';

export interface ToolpathMove {
  kind: MoveKind;
  /** Coordinates in WCS (same coordinates emitted to G-code!) */
  from: [number, number, number];
  to: [number, number, number];
  feedRate: number; // mm/min (0 for rapid)
}

export interface GeneratedOpToolpath {
  operationId: string;
  operationName: string;
  operationType: OperationType;
  toolId: string;
  toolName: string;
  toolDiameter: number;
  rpm: number;
  moves: ToolpathMove[];
  warnings: string[];
  estimatedTimeSec: number;
  cutLengthMm: number;
  rapidLengthMm: number;
}

export interface SliceResult {
  toolpaths: GeneratedOpToolpath[];
  totalTimeSec: number;
  totalMoves: number;
  warnings: string[];
  gcode: string;
  generatedAt: number;
}
