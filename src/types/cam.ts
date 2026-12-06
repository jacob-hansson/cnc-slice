export type SpindleMode = 'manual-router' | 'vfd-pwm';
export type ControllerDialect = 'workbee-rrf' | 'grbl';
export type XYOriginMode = 'front-left' | 'center' | 'front-right' | 'back-left' | 'back-right';
export type ZOriginMode = 'stock-top' | 'spoilboard';
export type StockMode = 'snug' | 'relative' | 'fixed';
export type ModelZPositionMode = 'from-top' | 'center' | 'from-bottom';
export type ModelXYPositionMode = 'center' | 'from-min' | 'from-max';

export interface Point2D {
  x: number;
  y: number;
}

export type Polygon2D = Point2D[];

export interface MachineProfile {
  id: string;
  name: string;
  frameX: number;
  frameY: number;
  workAreaX: number;
  workAreaY: number;
  workAreaZ: number;
  safeZ: number;
  clearanceZ: number;
  dialect: ControllerDialect;
  spindleMode: SpindleMode;
  maxRpm: number;
  spindleSpinupSec: number;
  probeThickness: number;
}

export interface StockConfig {
  mode: StockMode;
  /** Fixed mode dimensions (mm) */
  width: number;
  depth: number;
  thickness: number;
  /** Relative mode side offsets (or edge offset in Fixed from-min/from-max mode) */
  marginX: number;
  marginY: number;
  marginXY: number;
  /** Top facing allowance (mm) */
  topOffsetZ: number;
  /** Bottom stock margin below part (mm) */
  bottomOffsetZ: number;
  /** Fixed mode part-in-stock alignment */
  modelPosX: ModelXYPositionMode;
  modelPosY: ModelXYPositionMode;
  modelPosZ: ModelZPositionMode;
  /** Visual placement on the WorkBee bed (manual Work 0 on CNC always overrides) */
  bedPositionX: number;
  bedPositionY: number;
  /** Stock rotation around Z axis on the CNC bed (degrees) */
  rotationZ: number;
  xyOrigin: XYOriginMode;
  zOrigin: ZOriginMode;
  materialId: string;
}

export interface PartPlacement {
  offsetX: number;
  offsetY: number;
  rotationZ: number;
  flipX: boolean;
  orientAxis: 'z' | 'y' | 'x';
}

export interface DetectedZLevel {
  z: number;
  area: number;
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

export type ToolType =
  | 'flat-endmill'
  | 'ball-endmill'
  | 'bull-endmill'
  | 'chamfer'
  | 'tapered'
  | 'roundover'
  | 'slot-cutter'
  | 'drill';

export interface ToolDef {
  id: string;
  name: string;
  type: ToolType;
  /** Major cutting diameter (mm) */
  diameter: number;
  flutes: number;
  /** Flute / cutting edge length (LOC, mm) */
  fluteLength: number;
  /** Overall length (OAL, mm) */
  overallLength: number;
  shankDiameter: number;
  /** Corner radius for bull-nose or roundover radius for corner-rounding bit (mm) */
  cornerRadius?: number;
  /** Flat tip diameter for chamfer/V-bit, tapered mill, or pilot diameter for roundover (mm) */
  tipDiameter?: number;
  /** Included tip angle for chamfer mill / V-bit / drill (degrees, e.g. 90, 60, 118) */
  includedAngle?: number;
  /** Taper angle per side for tapered endmills (degrees, e.g. 5.4) */
  taperAngle?: number;
  /** Neck/arbor diameter for slot / T-slot cutters (mm) */
  neckDiameter?: number;
  /** Cutting disc height/thickness for slot / T-slot cutters (mm) */
  cutterHeight?: number;
  notes?: string;
}

export type OperationType = 'facing' | 'pocket' | 'bore' | 'contour' | 'chamfer';

export interface MaterialCutPreset {
  id: string;
  materialId: string;
  toolId: string;
  operation: OperationType;
  rpm: number;
  feedRate: number;
  plungeRate: number;
  rampAngleDeg: number;
  stepdown: number;
  stepoverPct: number;
  finishingAllowance: number;
  climbMilling: boolean;
}

export type MaterialTexture =
  | 'brushed-metal'
  | 'wood-grain'
  | 'plywood'
  | 'mdf'
  | 'plastic-satin'
  | 'carbon-weave';

export type CoolantMode = 'dry-dust-shoe' | 'air-blast' | 'mist-coolant' | 'wd40-alcohol';

export interface MaterialDefaults {
  rpm: number;
  feedRate: number;
  plungeRate: number;
  rampAngleDeg: number;
  stepdown: number;
  stepoverPct: number;
  finishingAllowance: number;
  climbMilling: boolean;
}

export interface MaterialDef {
  id: string;
  name: string;
  category: 'metal' | 'plastic' | 'wood' | 'composite';
  texture: MaterialTexture;
  color: string;
  secondaryColor?: string;
  roughness: number;
  metalness: number;
  coolant: CoolantMode;
  defaultThickness?: number;
  notes?: string;
  defaults: MaterialDefaults;
}

export interface ExtractedFeature {
  id: string;
  kind: 'outer-contour' | 'pocket' | 'bore';
  name: string;
  outer: Polygon2D;
  islands: Polygon2D[];
  topZ: number;
  bottomZ: number;
  isThrough: boolean;
  circle?: {
    cx: number;
    cy: number;
    diameter: number;
  };
  area: number;
}

export interface SelectableEdge {
  id: string;
  featureId: string;
  chainId: string;
  featureKind: ExtractedFeature['kind'];
  featureName: string;
  edgeIndexInChain: number;
  chainEdgeCount: number;
  /** Ordered 2D points in Part-Local XY */
  points: Point2D[];
  topZ: number;
  bottomZ: number;
  isThrough: boolean;
  isClosedLoop: boolean;
  lengthMm: number;
  label: string;
}

export type GeometryMode = 'auto' | 'manual';
export type ContourSide = 'outside' | 'inside' | 'center';

export interface CamOperation {
  id: string;
  name: string;
  type: OperationType;
  enabled: boolean;
  toolId: string;
  featureIds: string[];

  /** Auto-generated features vs Manual 3D edge/chain picking */
  geometryMode: GeometryMode;
  selectedEdgeIds: string[];
  contourSide: ContourSide;

  rpm: number;
  feedRate: number;
  plungeRate: number;
  rampAngleDeg: number;
  stepdown: number;
  stepoverPct: number;
  finishingAllowance: number;
  climbMilling: boolean;

  throughCutExtra: number;

  // Tabs (contour)
  tabsEnabled: boolean;
  tabCount: number;
  tabWidth: number;
  tabHeight: number;

  // Chamfer settings (chamfer op)
  chamferWidth: number;
  chamferTipOffset: number;
}

export type MoveKind = 'rapid' | 'plunge' | 'ramp' | 'cut' | 'finish' | 'tab';

export interface ToolpathMove {
  kind: MoveKind;
  from: [number, number, number];
  to: [number, number, number];
  feedRate: number;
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
