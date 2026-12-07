import * as THREE from 'three';
import { create } from 'zustand';
import {
  createBlankMaterial,
  createBlankTool,
  DEFAULT_MACHINES,
  DEFAULT_MATERIALS,
  DEFAULT_PRESETS,
  DEFAULT_STOCK,
  DEFAULT_TOOLS,
} from '../data/defaults';
import { createSampleMobulaPlate, detectHorizontalLevels } from '../geometry/samplePlate';
import { bakeQuaternionIntoPositions } from '../geometry/faceClusters';
import { extractFeaturesFromPart } from '../cam/meshSlicer';
import { extractSelectableEdges } from '../cam/edgeExtractor';
import {
  buildAutoSliceOperations,
  getToolMaterialStatus,
  resolveCutPreset,
} from '../cam/autoSlice';
import {
  computeWcsTransform,
  generateOperationToolpath,
} from '../cam/toolpathEngine';
import { generateWorkBeeGcode } from '../cam/gcodeGenerator';
import {
  probeMachineOnline,
  type MachineQueuedFile,
  type PiConnectionConfig,
  type PiOnlineStatus,
} from '../cam/piBridgeClient';
import {
  DEFAULT_PROBE_CONFIG,
  type ProbeConfig,
} from '../cam/probeMacro';
import type {
  CamOperation,
  ExtractedFeature,
  GeometryMode,
  LoadedPart,
  MachineProfile,
  MaterialCutPreset,
  MaterialDef,
  OperationType,
  PartPlacement,
  SelectableEdge,
  SliceResult,
  StockConfig,
  ToolDef,
  ToolType,
} from '../types/cam';

export type CameraPreset = 'iso' | 'top' | 'front' | 'right' | 'stock';
export type WorkspaceTab =
  | 'home'
  | 'easy'
  | 'viewer'
  | 'import'
  | 'stock'
  | 'slicer'
  | 'control'
  | 'tools'
  | 'materials'
  | 'machine';
export type AppExperience = 'easy' | 'full';
export type ToolEditorSubTab = 'geometry' | 'materials';
export type CamPanelMode = 'auto' | 'manual';
export type ThemeMode = 'dark' | 'light';
export type ExportModalIntent = 'export' | 'send-to-machine';

const THEME_STORAGE_KEY = 'cnc-slice-theme-v1';
const PI_CFG_STORAGE_KEY = 'cnc-slice-pi-control-v1';
const PROBE_CFG_STORAGE_KEY = 'cnc-slice-probe-config-v1';

function loadSavedProbeConfig(): ProbeConfig {
  try {
    const raw = localStorage.getItem(PROBE_CFG_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_PROBE_CONFIG, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_PROBE_CONFIG };
}

function saveProbeConfig(cfg: ProbeConfig) {
  try {
    localStorage.setItem(PROBE_CFG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

function defaultPiConfig(): PiConnectionConfig {
  return {
    mode: 'demo',
    controllerUrl: 'http://workbee-pi.local:8080',
    overviewCamUrl: '',
    toolheadCamUrl: '',
    showCrosshair: true,
    flipToolheadCam: false,
    defaultTransferTarget: 'controller-sd',
  };
}

function loadSavedPiConfig(): PiConnectionConfig {
  try {
    const raw = localStorage.getItem(PI_CFG_STORAGE_KEY);
    if (raw) {
      return { ...defaultPiConfig(), ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return defaultPiConfig();
}

function savePiConfig(cfg: PiConnectionConfig) {
  try {
    localStorage.setItem(PI_CFG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

function loadSavedTheme(): ThemeMode {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    return t === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export interface MissingProfilePrompt {
  reason: 'auto-slice' | 'material-change' | 'tool-select' | 'export';
  materialId: string;
  missingToolIds: string[];
  /** Optional callback key if user clicked Export or Send to Machine */
  triggerExportAfter?: boolean;
  exportIntent?: ExportModalIntent;
}

const STORAGE_KEY = 'cnc-slice-user-library-v3';

function hydrateMaterial(raw: Partial<MaterialDef>, fallbackIdx: number): MaterialDef {
  const blank = createBlankMaterial(raw.category ?? 'wood');
  return {
    ...blank,
    ...raw,
    id: raw.id ?? `mat-${fallbackIdx}`,
    name: raw.name ?? blank.name,
    texture: raw.texture ?? blank.texture,
    coolant: raw.coolant ?? blank.coolant,
    defaults: {
      ...blank.defaults,
      ...(raw.defaults ?? {}),
    },
  };
}

function loadSavedLibrary(): {
  tools: ToolDef[];
  materials: MaterialDef[];
  presets: MaterialCutPreset[];
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        tools: DEFAULT_TOOLS,
        materials: DEFAULT_MATERIALS,
        presets: DEFAULT_PRESETS,
      };
    }
    const parsed = JSON.parse(raw);
    return {
      tools:
        Array.isArray(parsed.tools) && parsed.tools.length > 0
          ? parsed.tools
          : DEFAULT_TOOLS,
      materials:
        Array.isArray(parsed.materials) && parsed.materials.length > 0
          ? parsed.materials.map((m: Partial<MaterialDef>, i: number) =>
              hydrateMaterial(m, i)
            )
          : DEFAULT_MATERIALS,
      presets:
        Array.isArray(parsed.presets) && parsed.presets.length > 0
          ? parsed.presets
          : DEFAULT_PRESETS,
    };
  } catch {
    return {
      tools: DEFAULT_TOOLS,
      materials: DEFAULT_MATERIALS,
      presets: DEFAULT_PRESETS,
    };
  }
}

function saveLibrary(
  tools: ToolDef[],
  materials: MaterialDef[],
  presets: MaterialCutPreset[]
) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tools, materials, presets }));
  } catch {
    // ignore storage quota errors
  }
}

export function approvalKey(toolId: string, materialId: string): string {
  return `${toolId}::${materialId}`;
}

export function getOrientedPartSize(
  part: LoadedPart,
  placement: PartPlacement
): [number, number, number] {
  const [sx, sy, sz] = part.size;
  let ox = sx;
  let oy = sy;
  let oz = sz;

  if (placement.orientAxis === 'y') {
    ox = sx;
    oy = sz;
    oz = sy;
  } else if (placement.orientAxis === 'x') {
    ox = sz;
    oy = sy;
    oz = sx;
  }

  const rad = (placement.rotationZ * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const rx = ox * c + oy * s;
  const ry = ox * s + oy * c;

  return [
    Math.round(rx * 100) / 100,
    Math.round(ry * 100) / 100,
    Math.round(oz * 100) / 100,
  ];
}

export interface EffectiveStockDims {
  width: number;
  depth: number;
  thickness: number;
  /** Actual facing material above part top (mm) */
  topOffsetZ: number;
  /** Actual leftover stock below part bottom (mm) */
  bottomOffsetZ: number;
  /** Part XY center offset inside the stock box (mm) */
  partOffsetX: number;
  partOffsetY: number;
}

export function getEffectiveStockDims(
  stock: StockConfig,
  part: LoadedPart | null,
  placement: PartPlacement
): EffectiveStockDims {
  if (!part) {
    return {
      width: stock.width,
      depth: stock.depth,
      thickness: stock.thickness,
      topOffsetZ: stock.topOffsetZ,
      bottomOffsetZ: stock.bottomOffsetZ,
      partOffsetX: placement.offsetX,
      partOffsetY: placement.offsetY,
    };
  }

  const [px, py, pz] = getOrientedPartSize(part, placement);

  if (stock.mode === 'snug') {
    return {
      width: Math.round(px * 100) / 100,
      depth: Math.round(py * 100) / 100,
      thickness: Math.round(pz * 100) / 100,
      topOffsetZ: 0,
      bottomOffsetZ: 0,
      partOffsetX: 0,
      partOffsetY: 0,
    };
  }

  if (stock.mode === 'relative') {
    const mx = Math.max(0, stock.marginX);
    const my = Math.max(0, stock.marginY);
    const top = Math.max(0, stock.topOffsetZ);
    const bot = Math.max(0, stock.bottomOffsetZ);
    return {
      width: Math.round((px + mx * 2) * 100) / 100,
      depth: Math.round((py + my * 2) * 100) / 100,
      thickness: Math.round((pz + top + bot) * 100) / 100,
      topOffsetZ: top,
      bottomOffsetZ: bot,
      partOffsetX: placement.offsetX,
      partOffsetY: placement.offsetY,
    };
  }

  // Fixed Size Box mode
  const width = Math.max(1, stock.width);
  const depth = Math.max(1, stock.depth);
  const thickness = Math.max(0.5, stock.thickness);

  let topOffsetZ = stock.topOffsetZ;
  let bottomOffsetZ = thickness - topOffsetZ - pz;
  if (stock.modelPosZ === 'from-bottom') {
    bottomOffsetZ = stock.bottomOffsetZ;
    topOffsetZ = thickness - bottomOffsetZ - pz;
  } else if (stock.modelPosZ === 'center') {
    topOffsetZ = (thickness - pz) / 2;
    bottomOffsetZ = (thickness - pz) / 2;
  }

  let partOffsetX = placement.offsetX;
  if (stock.modelPosX === 'from-min') {
    partOffsetX = -width / 2 + stock.marginX + px / 2;
  } else if (stock.modelPosX === 'from-max') {
    partOffsetX = width / 2 - stock.marginX - px / 2;
  }

  let partOffsetY = placement.offsetY;
  if (stock.modelPosY === 'from-min') {
    partOffsetY = -depth / 2 + stock.marginY + py / 2;
  } else if (stock.modelPosY === 'from-max') {
    partOffsetY = depth / 2 - stock.marginY - py / 2;
  }

  return {
    width: Math.round(width * 100) / 100,
    depth: Math.round(depth * 100) / 100,
    thickness: Math.round(thickness * 100) / 100,
    topOffsetZ: Math.round(topOffsetZ * 100) / 100,
    bottomOffsetZ: Math.round(bottomOffsetZ * 100) / 100,
    partOffsetX: Math.round(partOffsetX * 100) / 100,
    partOffsetY: Math.round(partOffsetY * 100) / 100,
  };
}

function computeSlice(state: {
  machines: MachineProfile[];
  activeMachineId: string;
  materials: MaterialDef[];
  tools: ToolDef[];
  presets: MaterialCutPreset[];
  approvedDefaults: Record<string, true>;
  part: LoadedPart | null;
  placement: PartPlacement;
  stock: StockConfig;
  features: ExtractedFeature[];
  selectableEdges: SelectableEdge[];
  operations: CamOperation[];
}): SliceResult | null {
  if (!state.part) return null;
  const machine =
    state.machines.find((m) => m.id === state.activeMachineId) ?? state.machines[0];
  const material =
    state.materials.find((m) => m.id === state.stock.materialId) ?? state.materials[0];
  const stockDims = getEffectiveStockDims(state.stock, state.part, state.placement);
  const partSize = getOrientedPartSize(state.part, state.placement);
  const wcs = computeWcsTransform(
    machine,
    state.stock,
    stockDims,
    partSize[2],
    state.placement
  );

  const enabledOps = state.operations.filter((op) => op.enabled);
  const toolpaths = enabledOps.map((op) => {
    const tool = state.tools.find((t) => t.id === op.toolId) ?? state.tools[0];
    const tp = generateOperationToolpath(
      op,
      tool,
      state.features,
      wcs,
      partSize[2],
      state.selectableEdges
    );

    const matStatus = getToolMaterialStatus(
      state.presets,
      tool.id,
      state.stock.materialId,
      op.type
    );
    const isApprovedDefault = Boolean(
      state.approvedDefaults[approvalKey(tool.id, state.stock.materialId)]
    );
    if (!matStatus.hasMaterialProfile && !isApprovedDefault) {
      tp.warnings.unshift(
        `"${tool.name}" has no ${material.name} profile — using ${material.name} defaults.`
      );
    }
    return tp;
  });

  const warnings = toolpaths.flatMap((t) => t.warnings);
  const totalTimeSec = toolpaths.reduce((acc, t) => acc + t.estimatedTimeSec, 0);
  const totalMoves = toolpaths.reduce((acc, t) => acc + t.moves.length, 0);

  const gcode = generateWorkBeeGcode({
    partName: state.part.name,
    machine,
    material,
    stock: state.stock,
    stockDims,
    wcs,
    toolpaths,
  });

  return {
    toolpaths,
    totalTimeSec,
    totalMoves,
    warnings,
    gcode,
    generatedAt: Date.now(),
  };
}

export interface CncState {
  theme: ThemeMode;
  activeWorkspace: WorkspaceTab;
  appExperience: AppExperience;
  camMode: CamPanelMode;
  toolEditorToolId: string;
  toolEditorSubTab: ToolEditorSubTab;
  toolEditorMaterialId: string;
  materialEditorId: string;

  machines: MachineProfile[];
  activeMachineId: string;
  materials: MaterialDef[];
  tools: ToolDef[];
  presets: MaterialCutPreset[];

  /** Approved "use material defaults" choices keyed by `${toolId}::${materialId}` */
  approvedDefaults: Record<string, true>;
  missingProfilePrompt: MissingProfilePrompt | null;

  part: LoadedPart | null;
  placement: PartPlacement;
  stock: StockConfig;

  // CAM / Slicing & 3D Manual Edge Picking
  features: ExtractedFeature[];
  selectableEdges: SelectableEdge[];
  operations: CamOperation[];
  primaryToolId: string;
  detailToolId: string | null;
  chamferToolId: string | null;
  sliceResult: SliceResult | null;
  selectedOpId: string | null;
  pickingOpId: string | null;
  pickChainMode: boolean;

  // Viewport & Simulator UI
  showBed: boolean;
  showStock: boolean;
  showPartModel: boolean;
  showStockSim: boolean;
  simColorByOp: boolean;
  simHighRes: boolean;
  showWireframe: boolean;
  showZLevels: boolean;
  showToolpaths: boolean;
  showRapids: boolean;
  showGcodeModal: boolean;
  exportModalIntent: ExportModalIntent;
  stockFreeMoveMode: boolean;
  isGizmoDragging: boolean;
  simProgress: number;
  simPlaying: boolean;
  simSpeed: number;
  /** Per-operation visibility toggles for 3D toolpath & stock simulation inspection (does NOT disable G-code export) */
  hiddenOpIds: Record<string, true>;
  /** Shared Raspberry Pi / CNC connection config, live online probe status & sent job queue */
  piConfig: PiConnectionConfig;
  piStatus: PiOnlineStatus;
  probeConfig: ProbeConfig;
  sentMachineQueue: MachineQueuedFile[];
  activeQueuedJobId: string | null;
  cameraCommand: { preset: CameraPreset; seq: number };
  loadingMessage: string | null;
  errorMessage: string | null;

  // Actions — Navigation & Theme
  toggleTheme: () => void;
  setActiveWorkspace: (tab: WorkspaceTab) => void;
  enterEasyMode: () => void;
  enterFullMode: (target?: WorkspaceTab) => void;
  openWatchMachine: () => void;
  goHome: () => void;
  setCamMode: (mode: CamPanelMode) => void;
  setToolEditorState: (patch: {
    toolId?: string;
    subTab?: ToolEditorSubTab;
    materialId?: string;
  }) => void;
  openToolMaterialConfig: (toolId: string, materialId: string) => void;
  openMaterialEditor: (materialId: string) => void;

  // Actions — 3D Manual Edge Picking
  startEdgePicking: (opId: string) => void;
  stopEdgePicking: () => void;
  setPickChainMode: (chain: boolean) => void;
  togglePickEdge: (edgeId: string) => void;
  clearPickedEdges: (opId: string) => void;
  clearAllOperations: () => void;

  // Actions — Missing Profile Prompt & Defaults Approval
  setMissingProfilePrompt: (prompt: MissingProfilePrompt | null) => void;
  approveMaterialDefaultsForTools: (toolIds: string[], materialId: string) => void;
  saveMaterialDefaultsToTools: (toolIds: string[], materialId: string) => void;

  // Actions — Setup & Orientation
  setActiveMachine: (id: string) => void;
  updateActiveMachine: (patch: Partial<MachineProfile>) => void;
  updateStock: (patch: Partial<StockConfig>) => void;
  updatePlacement: (patch: Partial<PartPlacement>) => void;
  centerPartInStock: () => void;
  setPart: (part: LoadedPart) => void;
  applyPartOrientationQuat: (quat: THREE.Quaternion) => void;
  setStockFreeMoveMode: (active: boolean) => void;
  setIsGizmoDragging: (dragging: boolean) => void;
  loadSamplePart: () => void;
  setLoading: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  toggleDisplay: (
    key:
      | 'showBed'
      | 'showStock'
      | 'showPartModel'
      | 'showStockSim'
      | 'simColorByOp'
      | 'simHighRes'
      | 'showWireframe'
      | 'showZLevels'
      | 'showToolpaths'
      | 'showRapids'
  ) => void;
  triggerCamera: (preset: CameraPreset) => void;
  setShowGcodeModal: (open: boolean, intent?: ExportModalIntent) => void;
  setExportModalIntent: (intent: ExportModalIntent) => void;

  // Actions — Raspberry Pi / Machine Online & Job Queue
  updatePiConfig: (patch: Partial<PiConnectionConfig>) => void;
  checkPiConnection: (silent?: boolean) => Promise<PiOnlineStatus>;
  updateProbeConfig: (patch: Partial<ProbeConfig>) => void;
  resetProbeConfig: () => void;
  setSentMachineQueue: (files: MachineQueuedFile[]) => void;
  updateQueuedFileStatus: (id: string, status: MachineQueuedFile['status']) => void;
  setActiveQueuedJobId: (id: string | null) => void;
  clearSentMachineQueue: () => void;

  // Actions — CAM & Auto-Slice
  setPrimaryToolId: (id: string) => void;
  setDetailToolId: (id: string | null) => void;
  setChamferToolId: (id: string | null) => void;
  runAutoSlice: (skipPrompt?: boolean) => void;
  addOperation: (type: OperationType, geometryMode?: GeometryMode) => string;
  updateOperation: (id: string, patch: Partial<CamOperation>) => void;
  applyPresetToOperation: (opId: string, toolId: string) => void;
  deleteOperation: (id: string) => void;
  moveOperation: (id: string, dir: -1 | 1) => void;
  setSelectedOpId: (id: string | null) => void;

  // Actions — Tool, Material & Preset Library
  createTool: (type: ToolType) => string;
  duplicateTool: (id: string) => string | null;
  updateTool: (id: string, patch: Partial<ToolDef>) => void;
  deleteTool: (id: string) => void;

  createMaterial: (category?: MaterialDef['category']) => string;
  duplicateMaterial: (id: string) => string | null;
  updateMaterial: (id: string, patch: Partial<MaterialDef>) => void;
  deleteMaterial: (id: string) => void;
  addMaterial: (mat: Omit<MaterialDef, 'id'>) => string;

  upsertPreset: (preset: MaterialCutPreset) => void;
  enableMaterialProfileForTool: (toolId: string, materialId: string) => void;
  removeMaterialProfileForTool: (toolId: string, materialId: string) => void;
  deletePreset: (id: string) => void;
  resetLibraryDefaults: () => void;

  // Actions — Simulator
  setSimProgress: (p: number) => void;
  setSimPlaying: (playing: boolean) => void;
  setSimSpeed: (speed: number) => void;
  toggleOpVisibility: (opId: string) => void;
  soloOpVisibility: (opId: string) => void;
  showAllOps: () => void;
}

const savedLib = loadSavedLibrary();
const initialSample = createSampleMobulaPlate();
const initialPlacement: PartPlacement = {
  offsetX: 0,
  offsetY: 0,
  rotationZ: 0,
  flipX: false,
  orientAxis: 'z',
};
const initialStock: StockConfig = {
  ...DEFAULT_STOCK,
  width: Math.round(initialSample.size[0] + 30),
  depth: Math.round(initialSample.size[1] + 30),
  thickness: Math.ceil(initialSample.size[2] + 0.5),
};
const initialMaterial =
  savedLib.materials.find((m) => m.id === initialStock.materialId) ??
  savedLib.materials[0];
const initialExtracted = extractFeaturesFromPart(initialSample, initialPlacement);
const initialEdges = extractSelectableEdges(initialExtracted.features);
const initialPrimaryTool =
  savedLib.tools.find((t) => t.type === 'flat-endmill' && t.diameter >= 5)?.id ??
  savedLib.tools[0].id;
const initialDetailTool =
  savedLib.tools.find((t) => t.type === 'flat-endmill' && t.diameter <= 3.5)?.id ?? null;
const initialChamferTool =
  savedLib.tools.find((t) => t.type === 'chamfer')?.id ?? null;

const initialOps = buildAutoSliceOperations({
  features: initialExtracted.features,
  stock: initialStock,
  tools: savedLib.tools,
  presets: savedLib.presets,
  material: initialMaterial,
  primaryToolId: initialPrimaryTool,
  detailToolId: initialDetailTool,
  chamferToolId: initialChamferTool,
});
const initialSlice = computeSlice({
  machines: DEFAULT_MACHINES,
  activeMachineId: DEFAULT_MACHINES[0].id,
  materials: savedLib.materials,
  tools: savedLib.tools,
  presets: savedLib.presets,
  approvedDefaults: {},
  part: initialSample,
  placement: initialPlacement,
  stock: initialStock,
  features: initialExtracted.features,
  selectableEdges: initialEdges,
  operations: initialOps,
});

const initialTheme = loadSavedTheme();
if (typeof document !== 'undefined') {
  document.documentElement.dataset.theme = initialTheme;
}

export const useCncStore = create<CncState>((set, get) => ({
  theme: initialTheme,
  activeWorkspace: 'home',
  appExperience: 'full',
  camMode: 'auto',
  toolEditorToolId: initialPrimaryTool,
  toolEditorSubTab: 'geometry',
  toolEditorMaterialId: initialStock.materialId,
  materialEditorId: initialStock.materialId,

  machines: DEFAULT_MACHINES,
  activeMachineId: DEFAULT_MACHINES[0].id,
  materials: savedLib.materials,
  tools: savedLib.tools,
  presets: savedLib.presets,
  approvedDefaults: {},
  missingProfilePrompt: null,

  part: initialSample,
  placement: initialPlacement,
  stock: initialStock,

  features: initialExtracted.features,
  selectableEdges: initialEdges,
  operations: initialOps,
  primaryToolId: initialPrimaryTool,
  detailToolId: initialDetailTool,
  chamferToolId: initialChamferTool,
  sliceResult: initialSlice,
  selectedOpId: null,
  pickingOpId: null,
  pickChainMode: true,

  showBed: true,
  showStock: true,
  showPartModel: true,
  showStockSim: false,
  simColorByOp: true,
  simHighRes: false,
  showWireframe: false,
  showZLevels: false,
  showToolpaths: true,
  showRapids: true,
  showGcodeModal: false,
  exportModalIntent: 'export',
  stockFreeMoveMode: false,
  isGizmoDragging: false,
  simProgress: 1,
  simPlaying: false,
  simSpeed: 5,
  hiddenOpIds: {},
  piConfig: loadSavedPiConfig(),
  piStatus: {
    state: 'offline',
    lastCheckedAt: null,
    supportsSdUpload: false,
  },
  probeConfig: loadSavedProbeConfig(),
  sentMachineQueue: [],
  activeQueuedJobId: null,
  cameraCommand: { preset: 'stock', seq: 0 },
  loadingMessage: null,
  errorMessage: null,

  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = next;
      }
      return { theme: next };
    }),

  setActiveWorkspace: (tab) =>
    set({
      activeWorkspace: tab,
      pickingOpId: null,
      stockFreeMoveMode: tab === 'slicer' ? get().stockFreeMoveMode : false,
    }),

  enterEasyMode: () =>
    set({
      appExperience: 'easy',
      activeWorkspace: 'easy',
      camMode: 'auto',
      pickingOpId: null,
      stockFreeMoveMode: false,
    }),

  enterFullMode: (target = 'import') =>
    set({
      appExperience: 'full',
      activeWorkspace: target,
      pickingOpId: null,
      stockFreeMoveMode: false,
    }),

  openWatchMachine: () =>
    set({
      activeWorkspace: 'viewer',
      pickingOpId: null,
      stockFreeMoveMode: false,
    }),

  goHome: () =>
    set({
      activeWorkspace: 'home',
      pickingOpId: null,
      stockFreeMoveMode: false,
      simPlaying: false,
    }),

  setStockFreeMoveMode: (active) =>
    set((state) => ({
      stockFreeMoveMode: active,
      pickingOpId: active ? null : state.pickingOpId,
    })),

  setIsGizmoDragging: (dragging) => set({ isGizmoDragging: dragging }),

  applyPartOrientationQuat: (quat) =>
    set((state) => {
      if (!state.part) return {};
      const baked = bakeQuaternionIntoPositions(state.part.positions, quat);
      const detectedLevels = detectHorizontalLevels(
        baked.positions,
        baked.normals,
        baked.size[2]
      );
      const updatedPart: LoadedPart = {
        ...state.part,
        positions: baked.positions,
        normals: baked.normals,
        size: baked.size,
        detectedLevels,
      };
      const nextPlacement: PartPlacement = {
        offsetX: 0,
        offsetY: 0,
        rotationZ: 0,
        flipX: false,
        orientAxis: 'z',
      };
      const nextStock: StockConfig = {
        ...state.stock,
        width: Math.round(updatedPart.size[0] + state.stock.marginXY * 2),
        depth: Math.round(updatedPart.size[1] + state.stock.marginXY * 2),
        thickness: Math.max(
          Math.round((updatedPart.size[2] + state.stock.topOffsetZ) * 10) / 10,
          Math.ceil(updatedPart.size[2])
        ),
      };
      const mat = state.materials.find((m) => m.id === nextStock.materialId);
      const extracted = extractFeaturesFromPart(updatedPart, nextPlacement);
      const edges = extractSelectableEdges(extracted.features);
      const ops = buildAutoSliceOperations({
        features: extracted.features,
        stock: nextStock,
        tools: state.tools,
        presets: state.presets,
        material: mat,
        primaryToolId: state.primaryToolId,
        detailToolId: state.detailToolId,
        chamferToolId: state.chamferToolId,
      });
      return {
        part: updatedPart,
        placement: nextPlacement,
        stock: nextStock,
        features: extracted.features,
        selectableEdges: edges,
        operations: ops,
        pickingOpId: null,
        sliceResult: computeSlice({
          ...state,
          part: updatedPart,
          placement: nextPlacement,
          stock: nextStock,
          features: extracted.features,
          selectableEdges: edges,
          operations: ops,
        }),
        simProgress: 1,
        simPlaying: false,
      };
    }),

  setCamMode: (mode) => set({ camMode: mode }),

  startEdgePicking: (opId) =>
    set((state) => {
      const operations = state.operations.map((op) =>
        op.id === opId ? { ...op, geometryMode: 'manual' as const } : op
      );
      return {
        pickingOpId: opId,
        selectedOpId: opId,
        operations,
        showPartModel: true,
        showStockSim: false,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  stopEdgePicking: () => set({ pickingOpId: null }),

  setPickChainMode: (chain) => set({ pickChainMode: chain }),

  togglePickEdge: (edgeId) =>
    set((state) => {
      const opId = state.pickingOpId;
      if (!opId) return {};
      const clicked = state.selectableEdges.find((e) => e.id === edgeId);
      if (!clicked) return {};

      const targetIds = state.pickChainMode
        ? state.selectableEdges
            .filter((e) => e.chainId === clicked.chainId)
            .map((e) => e.id)
        : [edgeId];

      const operations = state.operations.map((op) => {
        if (op.id !== opId) return op;
        const current = new Set(op.selectedEdgeIds);
        const allAlreadySelected = targetIds.every((id) => current.has(id));
        if (allAlreadySelected) {
          for (const id of targetIds) current.delete(id);
        } else {
          for (const id of targetIds) current.add(id);
        }
        return {
          ...op,
          geometryMode: 'manual' as const,
          selectedEdgeIds: Array.from(current),
        };
      });

      return {
        operations,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  clearPickedEdges: (opId) =>
    set((state) => {
      const operations = state.operations.map((op) =>
        op.id === opId ? { ...op, selectedEdgeIds: [] } : op
      );
      return {
        operations,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  clearAllOperations: () =>
    set((state) => ({
      operations: [],
      selectedOpId: null,
      pickingOpId: null,
      sliceResult: computeSlice({ ...state, operations: [] }),
    })),

  setToolEditorState: (patch) =>
    set((state) => ({
      toolEditorToolId: patch.toolId ?? state.toolEditorToolId,
      toolEditorSubTab: patch.subTab ?? state.toolEditorSubTab,
      toolEditorMaterialId: patch.materialId ?? state.toolEditorMaterialId,
    })),

  openToolMaterialConfig: (toolId, materialId) =>
    set({
      activeWorkspace: 'tools',
      toolEditorToolId: toolId,
      toolEditorSubTab: 'materials',
      toolEditorMaterialId: materialId,
      missingProfilePrompt: null,
    }),

  openMaterialEditor: (materialId) =>
    set({
      activeWorkspace: 'materials',
      materialEditorId: materialId,
      missingProfilePrompt: null,
    }),

  setMissingProfilePrompt: (prompt) => set({ missingProfilePrompt: prompt }),

  approveMaterialDefaultsForTools: (toolIds, materialId) =>
    set((state) => {
      const approvedDefaults = { ...state.approvedDefaults };
      for (const tid of toolIds) {
        approvedDefaults[approvalKey(tid, materialId)] = true;
      }
      const mat = state.materials.find((m) => m.id === materialId);
      // Re-apply speeds from material defaults for any ops using those tools
      const operations = state.operations.map((op) => {
        if (!toolIds.includes(op.toolId)) return op;
        const tool = state.tools.find((t) => t.id === op.toolId);
        if (!tool) return op;
        const recipe = resolveCutPreset(state.presets, materialId, tool, op.type, mat);
        return {
          ...op,
          rpm: recipe.rpm,
          feedRate: recipe.feedRate,
          plungeRate: recipe.plungeRate,
          rampAngleDeg: recipe.rampAngleDeg,
          stepdown: recipe.stepdown,
          stepoverPct: recipe.stepoverPct,
          finishingAllowance:
            op.type === 'facing' || op.type === 'chamfer' ? 0 : recipe.finishingAllowance,
          climbMilling: recipe.climbMilling,
        };
      });
      return {
        approvedDefaults,
        operations,
        missingProfilePrompt: null,
        sliceResult: computeSlice({ ...state, approvedDefaults, operations }),
      };
    }),

  saveMaterialDefaultsToTools: (toolIds, materialId) => {
    for (const tid of toolIds) {
      get().enableMaterialProfileForTool(tid, materialId);
    }
    set({ missingProfilePrompt: null });
  },

  setActiveMachine: (id) =>
    set((state) => ({
      activeMachineId: id,
      sliceResult: computeSlice({ ...state, activeMachineId: id }),
    })),

  updateActiveMachine: (patch) =>
    set((state) => {
      const machines = state.machines.map((m) =>
        m.id === state.activeMachineId ? { ...m, ...patch } : m
      );
      return {
        machines,
        sliceResult: computeSlice({ ...state, machines }),
      };
    }),

  updateStock: (patch) =>
    set((state) => {
      const stock = { ...state.stock, ...patch };
      let operations = state.operations;
      let missingProfilePrompt = state.missingProfilePrompt;

      if (patch.materialId && patch.materialId !== state.stock.materialId) {
        const mat = state.materials.find((m) => m.id === stock.materialId);
        operations = state.operations.map((op) => {
          const tool = state.tools.find((t) => t.id === op.toolId);
          if (!tool) return op;
          const recipe = resolveCutPreset(
            state.presets,
            stock.materialId,
            tool,
            op.type,
            mat
          );
          return {
            ...op,
            rpm: recipe.rpm,
            feedRate: recipe.feedRate,
            plungeRate: recipe.plungeRate,
            rampAngleDeg: recipe.rampAngleDeg,
            stepdown: recipe.stepdown,
            stepoverPct: recipe.stepoverPct,
            finishingAllowance:
              op.type === 'facing' || op.type === 'chamfer'
                ? 0
                : recipe.finishingAllowance,
            climbMilling: recipe.climbMilling,
          };
        });

        // Check if any active tool lacks a profile for the newly selected material & isn't approved yet!
        const missingIds = Array.from(
          new Set(
            operations
              .filter((o) => o.enabled)
              .map((o) => o.toolId)
              .filter(
                (tid) =>
                  !getToolMaterialStatus(state.presets, tid, stock.materialId)
                    .hasMaterialProfile &&
                  !state.approvedDefaults[approvalKey(tid, stock.materialId)]
              )
          )
        );
        if (missingIds.length > 0) {
          missingProfilePrompt = {
            reason: 'material-change',
            materialId: stock.materialId,
            missingToolIds: missingIds,
          };
        }
      }

      return {
        stock,
        operations,
        missingProfilePrompt,
        sliceResult: computeSlice({ ...state, stock, operations }),
      };
    }),

  updatePlacement: (patch) =>
    set((state) => {
      const placement = { ...state.placement, ...patch };
      const orientChanged =
        patch.orientAxis !== undefined ||
        patch.flipX !== undefined ||
        patch.rotationZ !== undefined;

      if (orientChanged && state.part) {
        const mat = state.materials.find((m) => m.id === state.stock.materialId);
        const extracted = extractFeaturesFromPart(state.part, placement);
        const edges = extractSelectableEdges(extracted.features);
        const ops = buildAutoSliceOperations({
          features: extracted.features,
          stock: state.stock,
          tools: state.tools,
          presets: state.presets,
          material: mat,
          primaryToolId: state.primaryToolId,
          detailToolId: state.detailToolId,
          chamferToolId: state.chamferToolId,
        });
        return {
          placement,
          features: extracted.features,
          selectableEdges: edges,
          operations: ops,
          pickingOpId: null,
          sliceResult: computeSlice({
            ...state,
            placement,
            features: extracted.features,
            selectableEdges: edges,
            operations: ops,
          }),
          simProgress: 1,
          simPlaying: false,
        };
      }

      return {
        placement,
        sliceResult: computeSlice({ ...state, placement }),
      };
    }),

  centerPartInStock: () => {
    get().updatePlacement({ offsetX: 0, offsetY: 0 });
  },

  setPart: (part) =>
    set((state) => {
      const nextPlacement: PartPlacement = {
        offsetX: 0,
        offsetY: 0,
        rotationZ: 0,
        flipX: false,
        orientAxis: 'z',
      };
      const nextStock: StockConfig = {
        ...state.stock,
        width: Math.round(part.size[0] + state.stock.marginXY * 2),
        depth: Math.round(part.size[1] + state.stock.marginXY * 2),
        thickness: Math.max(
          Math.round((part.size[2] + state.stock.topOffsetZ) * 10) / 10,
          Math.ceil(part.size[2])
        ),
      };
      const mat = state.materials.find((m) => m.id === nextStock.materialId);
      const extracted = extractFeaturesFromPart(part, nextPlacement);
      const edges = extractSelectableEdges(extracted.features);
      const ops = buildAutoSliceOperations({
        features: extracted.features,
        stock: nextStock,
        tools: state.tools,
        presets: state.presets,
        material: mat,
        primaryToolId: state.primaryToolId,
        detailToolId: state.detailToolId,
        chamferToolId: state.chamferToolId,
      });
      return {
        part,
        placement: nextPlacement,
        stock: nextStock,
        features: extracted.features,
        selectableEdges: edges,
        operations: ops,
        pickingOpId: null,
        sliceResult: computeSlice({
          ...state,
          part,
          placement: nextPlacement,
          stock: nextStock,
          features: extracted.features,
          selectableEdges: edges,
          operations: ops,
        }),
        selectedOpId: null,
        simProgress: 1,
        simPlaying: false,
        errorMessage: null,
        loadingMessage: null,
        cameraCommand: { preset: 'stock', seq: state.cameraCommand.seq + 1 },
      };
    }),

  loadSamplePart: () => {
    get().setPart(createSampleMobulaPlate());
  },

  setLoading: (msg) => set({ loadingMessage: msg }),
  setError: (msg) => set({ errorMessage: msg }),

  toggleDisplay: (key) =>
    set((state) => {
      const nextVal = !state[key];
      if (key === 'showStockSim' && nextVal) {
        return { showStockSim: true, showPartModel: false };
      }
      if (key === 'showStockSim' && !nextVal) {
        return { showStockSim: false, showPartModel: true };
      }
      return { [key]: nextVal };
    }),

  triggerCamera: (preset) =>
    set((state) => ({
      cameraCommand: { preset, seq: state.cameraCommand.seq + 1 },
    })),

  setShowGcodeModal: (open, intent) =>
    set((state) => ({
      showGcodeModal: open,
      exportModalIntent: intent ?? state.exportModalIntent,
    })),

  setExportModalIntent: (intent) => set({ exportModalIntent: intent }),

  updatePiConfig: (patch) =>
    set((state) => {
      const next = { ...state.piConfig, ...patch };
      savePiConfig(next);
      return { piConfig: next };
    }),

  updateProbeConfig: (patch) =>
    set((state) => {
      const next: ProbeConfig = { ...state.probeConfig, ...patch };
      saveProbeConfig(next);
      const machines =
        patch.zThickness !== undefined
          ? state.machines.map((m) =>
              m.id === state.activeMachineId
                ? { ...m, probeThickness: patch.zThickness! }
                : m
            )
          : state.machines;
      return { probeConfig: next, machines };
    }),

  resetProbeConfig: () =>
    set((state) => {
      const next = { ...DEFAULT_PROBE_CONFIG };
      saveProbeConfig(next);
      const machines = state.machines.map((m) =>
        m.id === state.activeMachineId
          ? { ...m, probeThickness: next.zThickness }
          : m
      );
      return { probeConfig: next, machines };
    }),

  checkPiConnection: async (silent = false) => {
    const url = get().piConfig.controllerUrl;
    if (!silent) {
      set((state) => ({
        piStatus: { ...state.piStatus, state: 'checking' },
      }));
    }
    const status = await probeMachineOnline(url);
    set((state) => {
      // If machine just came online and user was in demo mode, keep their mode choice OR let them switch cleanly;
      // update piStatus globally so Send to Machine button immediately turns green!
      return {
        piStatus: status,
        piConfig:
          status.state === 'online' && !silent
            ? (() => {
                const next = { ...state.piConfig, mode: 'pi-live' as const };
                savePiConfig(next);
                return next;
              })()
            : state.piConfig,
      };
    });
    return status;
  },

  setSentMachineQueue: (files) =>
    set({
      sentMachineQueue: files,
      activeQueuedJobId: files[0]?.id ?? null,
    }),

  updateQueuedFileStatus: (id, status) =>
    set((state) => ({
      sentMachineQueue: state.sentMachineQueue.map((f) =>
        f.id === id ? { ...f, status } : f
      ),
    })),

  setActiveQueuedJobId: (id) => set({ activeQueuedJobId: id }),

  clearSentMachineQueue: () =>
    set({ sentMachineQueue: [], activeQueuedJobId: null }),

  setPrimaryToolId: (id) =>
    set((state) => {
      const unapprovedMissing =
        !getToolMaterialStatus(state.presets, id, state.stock.materialId)
          .hasMaterialProfile &&
        !state.approvedDefaults[approvalKey(id, state.stock.materialId)];
      return {
        primaryToolId: id,
        missingProfilePrompt: unapprovedMissing
          ? {
              reason: 'tool-select',
              materialId: state.stock.materialId,
              missingToolIds: [id],
            }
          : state.missingProfilePrompt,
      };
    }),

  setDetailToolId: (id) =>
    set((state) => {
      const unapprovedMissing =
        Boolean(id) &&
        !getToolMaterialStatus(state.presets, id!, state.stock.materialId)
          .hasMaterialProfile &&
        !state.approvedDefaults[approvalKey(id!, state.stock.materialId)];
      return {
        detailToolId: id,
        missingProfilePrompt: unapprovedMissing
          ? {
              reason: 'tool-select',
              materialId: state.stock.materialId,
              missingToolIds: [id!],
            }
          : state.missingProfilePrompt,
      };
    }),

  setChamferToolId: (id) =>
    set((state) => {
      const unapprovedMissing =
        Boolean(id) &&
        !getToolMaterialStatus(state.presets, id!, state.stock.materialId)
          .hasMaterialProfile &&
        !state.approvedDefaults[approvalKey(id!, state.stock.materialId)];
      return {
        chamferToolId: id,
        missingProfilePrompt: unapprovedMissing
          ? {
              reason: 'tool-select',
              materialId: state.stock.materialId,
              missingToolIds: [id!],
            }
          : state.missingProfilePrompt,
      };
    }),

  runAutoSlice: (skipPrompt = false) =>
    set((state) => {
      if (!state.part) return {};
      const selectedTools = [
        state.primaryToolId,
        state.detailToolId,
        state.chamferToolId,
      ].filter((id): id is string => Boolean(id));

      if (!skipPrompt) {
        const missingIds = Array.from(
          new Set(
            selectedTools.filter(
              (tid) =>
                !getToolMaterialStatus(state.presets, tid, state.stock.materialId)
                  .hasMaterialProfile &&
                !state.approvedDefaults[approvalKey(tid, state.stock.materialId)]
            )
          )
        );
        if (missingIds.length > 0) {
          return {
            missingProfilePrompt: {
              reason: 'auto-slice',
              materialId: state.stock.materialId,
              missingToolIds: missingIds,
            },
          };
        }
      }

      const mat = state.materials.find((m) => m.id === state.stock.materialId);
      const extracted = extractFeaturesFromPart(state.part, state.placement);
      const edges = extractSelectableEdges(extracted.features);
      const ops = buildAutoSliceOperations({
        features: extracted.features,
        stock: state.stock,
        tools: state.tools,
        presets: state.presets,
        material: mat,
        primaryToolId: state.primaryToolId,
        detailToolId: state.detailToolId,
        chamferToolId: state.chamferToolId,
      });
      return {
        features: extracted.features,
        selectableEdges: edges,
        operations: ops,
        pickingOpId: null,
        sliceResult: computeSlice({
          ...state,
          features: extracted.features,
          selectableEdges: edges,
          operations: ops,
        }),
        showToolpaths: true,
        simProgress: 1,
        simPlaying: false,
      };
    }),

  addOperation: (type, geometryMode = 'auto') => {
    const newId = `op-custom-${Date.now()}`;
    set((state) => {
      const preferredTool =
        type === 'chamfer'
          ? state.tools.find((t) => t.type === 'chamfer' || t.type === 'roundover') ??
            state.tools[0]
          : state.tools.find((t) => t.id === state.primaryToolId) ?? state.tools[0];
      const mat = state.materials.find((m) => m.id === state.stock.materialId);
      const recipe = resolveCutPreset(
        state.presets,
        state.stock.materialId,
        preferredTool,
        type,
        mat
      );

      let featureIds: string[] = [];
      if (geometryMode === 'auto') {
        if (type === 'pocket') {
          featureIds = state.features
            .filter((f) => f.kind === 'pocket')
            .map((f) => f.id);
        } else if (type === 'bore') {
          featureIds = state.features
            .filter((f) => f.kind === 'bore')
            .map((f) => f.id);
        } else if (type === 'contour') {
          featureIds = state.features
            .filter((f) => f.kind === 'outer-contour')
            .map((f) => f.id);
        } else if (type === 'chamfer') {
          const maxTopZ = Math.max(...state.features.map((f) => f.topZ), 0);
          featureIds = state.features
            .filter((f) => Math.abs(f.topZ - maxTopZ) < 0.25)
            .map((f) => f.id);
        }
      }

      const labels: Record<OperationType, string> = {
        facing: 'Face Top',
        pocket: '2D Pocket',
        bore: 'Helical Bore',
        contour: '2D Contour',
        chamfer: 'Edge Chamfer',
      };

      const newOp: CamOperation = {
        id: newId,
        name:
          geometryMode === 'manual' && type !== 'facing'
            ? `${labels[type]} (Manual)`
            : labels[type],
        type,
        enabled: true,
        toolId: preferredTool.id,
        featureIds,
        geometryMode: type === 'facing' ? 'auto' : geometryMode,
        selectedEdgeIds: [],
        contourSide: 'outside',
        rpm: recipe.rpm,
        feedRate: recipe.feedRate,
        plungeRate: recipe.plungeRate,
        rampAngleDeg: recipe.rampAngleDeg,
        stepdown: recipe.stepdown,
        stepoverPct: recipe.stepoverPct,
        finishingAllowance:
          type === 'facing' || type === 'chamfer' ? 0 : recipe.finishingAllowance,
        climbMilling: recipe.climbMilling,
        throughCutExtra: 0.2,
        tabsEnabled: type === 'contour',
        tabCount: 4,
        tabWidth: 8,
        tabHeight: 2.5,
        chamferWidth: 1.2,
        chamferTipOffset: 0.5,
      };

      const operations = [...state.operations, newOp];
      const startPick = geometryMode === 'manual' && type !== 'facing';
      return {
        operations,
        selectedOpId: newId,
        pickingOpId: startPick ? newId : state.pickingOpId,
        showPartModel: startPick ? true : state.showPartModel,
        showStockSim: startPick ? false : state.showStockSim,
        sliceResult: computeSlice({ ...state, operations }),
      };
    });
    return newId;
  },

  updateOperation: (id, patch) =>
    set((state) => {
      const operations = state.operations.map((op) =>
        op.id === id ? { ...op, ...patch } : op
      );
      return {
        operations,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  applyPresetToOperation: (opId, toolId) =>
    set((state) => {
      const tool = state.tools.find((t) => t.id === toolId);
      if (!tool) return {};
      const mat = state.materials.find((m) => m.id === state.stock.materialId);
      const operations = state.operations.map((op) => {
        if (op.id !== opId) return op;
        const recipe = resolveCutPreset(
          state.presets,
          state.stock.materialId,
          tool,
          op.type,
          mat
        );
        return {
          ...op,
          toolId: tool.id,
          rpm: recipe.rpm,
          feedRate: recipe.feedRate,
          plungeRate: recipe.plungeRate,
          rampAngleDeg: recipe.rampAngleDeg,
          stepdown: recipe.stepdown,
          stepoverPct: recipe.stepoverPct,
          finishingAllowance:
            op.type === 'facing' || op.type === 'chamfer'
              ? 0
              : recipe.finishingAllowance,
          climbMilling: recipe.climbMilling,
        };
      });

      const unapprovedMissing =
        !getToolMaterialStatus(state.presets, toolId, state.stock.materialId)
          .hasMaterialProfile &&
        !state.approvedDefaults[approvalKey(toolId, state.stock.materialId)];

      return {
        operations,
        missingProfilePrompt: unapprovedMissing
          ? {
              reason: 'tool-select',
              materialId: state.stock.materialId,
              missingToolIds: [toolId],
            }
          : state.missingProfilePrompt,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  deleteOperation: (id) =>
    set((state) => {
      const operations = state.operations.filter((op) => op.id !== id);
      return {
        operations,
        selectedOpId: state.selectedOpId === id ? null : state.selectedOpId,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  moveOperation: (id, dir) =>
    set((state) => {
      const idx = state.operations.findIndex((o) => o.id === id);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= state.operations.length) return {};
      const operations = [...state.operations];
      const [item] = operations.splice(idx, 1);
      operations.splice(target, 0, item);
      return {
        operations,
        sliceResult: computeSlice({ ...state, operations }),
      };
    }),

  setSelectedOpId: (id) => set({ selectedOpId: id }),

  createTool: (type) => {
    const id = `tool-${Date.now()}`;
    const blank = createBlankTool(type);
    const newTool: ToolDef = { ...blank, id };
    set((state) => {
      const tools = [...state.tools, newTool];
      saveLibrary(tools, state.materials, state.presets);
      return {
        tools,
        toolEditorToolId: id,
        toolEditorSubTab: 'geometry',
      };
    });
    return id;
  },

  duplicateTool: (id) => {
    const state = get();
    const src = state.tools.find((t) => t.id === id);
    if (!src) return null;
    const newId = `tool-${Date.now()}`;
    const copy: ToolDef = { ...src, id: newId, name: `${src.name} (Copy)` };
    const clonedPresets = state.presets
      .filter((p) => p.toolId === id)
      .map((p, idx) => ({
        ...p,
        id: `preset-${Date.now()}-${idx}`,
        toolId: newId,
      }));
    const tools = [...state.tools, copy];
    const presets = [...state.presets, ...clonedPresets];
    saveLibrary(tools, state.materials, presets);
    set({ tools, presets, toolEditorToolId: newId });
    return newId;
  },

  updateTool: (id, patch) =>
    set((state) => {
      const tools = state.tools.map((t) => (t.id === id ? { ...t, ...patch } : t));
      saveLibrary(tools, state.materials, state.presets);
      return {
        tools,
        sliceResult: computeSlice({ ...state, tools }),
      };
    }),

  deleteTool: (id) =>
    set((state) => {
      if (state.tools.length <= 1) return {};
      const tools = state.tools.filter((t) => t.id !== id);
      const presets = state.presets.filter((p) => p.toolId !== id);
      saveLibrary(tools, state.materials, presets);
      const fallbackId = tools[0].id;
      const operations = state.operations.map((op) =>
        op.toolId === id ? { ...op, toolId: fallbackId } : op
      );
      return {
        tools,
        presets,
        operations,
        toolEditorToolId: state.toolEditorToolId === id ? fallbackId : state.toolEditorToolId,
        primaryToolId: state.primaryToolId === id ? fallbackId : state.primaryToolId,
        detailToolId: state.detailToolId === id ? null : state.detailToolId,
        chamferToolId: state.chamferToolId === id ? null : state.chamferToolId,
        sliceResult: computeSlice({ ...state, tools, presets, operations }),
      };
    }),

  createMaterial: (category = 'wood') => {
    const id = `mat-${Date.now()}`;
    const blank = createBlankMaterial(category);
    const newMat: MaterialDef = { ...blank, id };
    set((state) => {
      const materials = [...state.materials, newMat];
      saveLibrary(state.tools, materials, state.presets);
      return {
        materials,
        materialEditorId: id,
        toolEditorMaterialId: id,
      };
    });
    return id;
  },

  duplicateMaterial: (id) => {
    const state = get();
    const src = state.materials.find((m) => m.id === id);
    if (!src) return null;
    const newId = `mat-${Date.now()}`;
    const copy: MaterialDef = {
      ...src,
      id: newId,
      name: `${src.name} (Copy)`,
      defaults: { ...src.defaults },
    };
    const materials = [...state.materials, copy];
    saveLibrary(state.tools, materials, state.presets);
    set({ materials, materialEditorId: newId });
    return newId;
  },

  updateMaterial: (id, patch) =>
    set((state) => {
      const materials = state.materials.map((m) =>
        m.id === id
          ? {
              ...m,
              ...patch,
              defaults: patch.defaults
                ? { ...m.defaults, ...patch.defaults }
                : m.defaults,
            }
          : m
      );
      saveLibrary(state.tools, materials, state.presets);
      return {
        materials,
        sliceResult: computeSlice({ ...state, materials }),
      };
    }),

  deleteMaterial: (id) =>
    set((state) => {
      if (state.materials.length <= 1) return {};
      const materials = state.materials.filter((m) => m.id !== id);
      const presets = state.presets.filter((p) => p.materialId !== id);
      const fallbackMatId = materials[0].id;
      const stock =
        state.stock.materialId === id
          ? { ...state.stock, materialId: fallbackMatId }
          : state.stock;
      saveLibrary(state.tools, materials, presets);
      return {
        materials,
        presets,
        stock,
        materialEditorId:
          state.materialEditorId === id ? fallbackMatId : state.materialEditorId,
        toolEditorMaterialId:
          state.toolEditorMaterialId === id
            ? fallbackMatId
            : state.toolEditorMaterialId,
        sliceResult: computeSlice({ ...state, materials, presets, stock }),
      };
    }),

  addMaterial: (matData) => {
    const id = `mat-${Date.now()}`;
    const newMat: MaterialDef = { ...matData, id };
    set((state) => {
      const materials = [...state.materials, newMat];
      saveLibrary(state.tools, materials, state.presets);
      return { materials, materialEditorId: id, toolEditorMaterialId: id };
    });
    return id;
  },

  upsertPreset: (preset) =>
    set((state) => {
      const exists = state.presets.some((p) => p.id === preset.id);
      const presets = exists
        ? state.presets.map((p) => (p.id === preset.id ? preset : p))
        : [...state.presets, preset];
      saveLibrary(state.tools, state.materials, presets);
      return {
        presets,
        sliceResult: computeSlice({ ...state, presets }),
      };
    }),

  enableMaterialProfileForTool: (toolId, materialId) =>
    set((state) => {
      const tool = state.tools.find((t) => t.id === toolId);
      const mat = state.materials.find((m) => m.id === materialId);
      if (!tool) return {};
      const alreadyHas = state.presets.some(
        (p) => p.toolId === toolId && p.materialId === materialId
      );
      if (alreadyHas) return {};

      const defaultOps: OperationType[] =
        tool.type === 'chamfer' || tool.type === 'roundover'
          ? ['chamfer']
          : tool.type === 'drill'
          ? ['bore']
          : ['contour', 'pocket', 'bore', 'facing'];

      const added: MaterialCutPreset[] = defaultOps.map((op, i) => {
        const fb = resolveCutPreset([], materialId, tool, op, mat);
        return {
          id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
          materialId,
          toolId,
          operation: op,
          rpm: fb.rpm,
          feedRate: fb.feedRate,
          plungeRate: fb.plungeRate,
          rampAngleDeg: fb.rampAngleDeg,
          stepdown: fb.stepdown,
          stepoverPct: fb.stepoverPct,
          finishingAllowance: fb.finishingAllowance,
          climbMilling: fb.climbMilling,
        };
      });

      const presets = [...state.presets, ...added];
      saveLibrary(state.tools, state.materials, presets);
      return {
        presets,
        sliceResult: computeSlice({ ...state, presets }),
      };
    }),

  removeMaterialProfileForTool: (toolId, materialId) =>
    set((state) => {
      const presets = state.presets.filter(
        (p) => !(p.toolId === toolId && p.materialId === materialId)
      );
      saveLibrary(state.tools, state.materials, presets);
      return {
        presets,
        sliceResult: computeSlice({ ...state, presets }),
      };
    }),

  deletePreset: (id) =>
    set((state) => {
      const presets = state.presets.filter((p) => p.id !== id);
      saveLibrary(state.tools, state.materials, presets);
      return {
        presets,
        sliceResult: computeSlice({ ...state, presets }),
      };
    }),

  resetLibraryDefaults: () =>
    set((state) => {
      saveLibrary(DEFAULT_TOOLS, DEFAULT_MATERIALS, DEFAULT_PRESETS);
      return {
        tools: DEFAULT_TOOLS,
        materials: DEFAULT_MATERIALS,
        presets: DEFAULT_PRESETS,
        approvedDefaults: {},
        toolEditorToolId: DEFAULT_TOOLS[0].id,
        materialEditorId: DEFAULT_MATERIALS[0].id,
        primaryToolId: DEFAULT_TOOLS[0].id,
        detailToolId: DEFAULT_TOOLS[1].id,
        chamferToolId: DEFAULT_TOOLS[2].id,
        sliceResult: computeSlice({
          ...state,
          tools: DEFAULT_TOOLS,
          materials: DEFAULT_MATERIALS,
          presets: DEFAULT_PRESETS,
          approvedDefaults: {},
        }),
      };
    }),

  setSimProgress: (p) => set({ simProgress: Math.max(0, Math.min(1, p)) }),
  setSimPlaying: (playing) => set({ simPlaying: playing }),
  setSimSpeed: (speed) => set({ simSpeed: speed }),
  toggleOpVisibility: (opId) =>
    set((state) => {
      const next = { ...state.hiddenOpIds };
      if (next[opId]) {
        delete next[opId];
      } else {
        next[opId] = true;
      }
      return { hiddenOpIds: next };
    }),
  soloOpVisibility: (opId) =>
    set((state) => {
      const enabledIds = (state.sliceResult?.toolpaths ?? []).map((t) => t.operationId);
      const otherIds = enabledIds.filter((id) => id !== opId);
      const alreadySolo =
        !state.hiddenOpIds[opId] &&
        otherIds.length > 0 &&
        otherIds.every((id) => Boolean(state.hiddenOpIds[id]));
      if (alreadySolo) {
        return { hiddenOpIds: {} };
      }
      const next: Record<string, true> = {};
      for (const id of otherIds) {
        next[id] = true;
      }
      return { hiddenOpIds: next };
    }),
  showAllOps: () => set({ hiddenOpIds: {} }),
}));
