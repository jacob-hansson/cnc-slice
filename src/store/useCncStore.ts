import { create } from 'zustand';
import {
  DEFAULT_MACHINES,
  DEFAULT_MATERIALS,
  DEFAULT_PRESETS,
  DEFAULT_STOCK,
  DEFAULT_TOOLS,
} from '../data/defaults';
import { createSampleMobulaPlate } from '../geometry/samplePlate';
import { extractFeaturesFromPart } from '../cam/meshSlicer';
import { buildAutoSliceOperations, resolveCutPreset } from '../cam/autoSlice';
import {
  computeWcsTransform,
  generateOperationToolpath,
} from '../cam/toolpathEngine';
import { generateWorkBeeGcode } from '../cam/gcodeGenerator';
import type {
  CamOperation,
  ExtractedFeature,
  LoadedPart,
  MachineProfile,
  MaterialCutPreset,
  MaterialDef,
  OperationType,
  PartPlacement,
  SliceResult,
  StockConfig,
  ToolDef,
} from '../types/cam';

export type CameraPreset = 'iso' | 'top' | 'front' | 'right' | 'stock';

const STORAGE_KEY = 'cnc-slice-user-library-v1';

function loadSavedLibrary(): {
  tools: ToolDef[];
  presets: MaterialCutPreset[];
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { tools: DEFAULT_TOOLS, presets: DEFAULT_PRESETS };
    const parsed = JSON.parse(raw);
    return {
      tools: Array.isArray(parsed.tools) && parsed.tools.length > 0 ? parsed.tools : DEFAULT_TOOLS,
      presets:
        Array.isArray(parsed.presets) && parsed.presets.length > 0
          ? parsed.presets
          : DEFAULT_PRESETS,
    };
  } catch {
    return { tools: DEFAULT_TOOLS, presets: DEFAULT_PRESETS };
  }
}

function saveLibrary(tools: ToolDef[], presets: MaterialCutPreset[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tools, presets }));
  } catch {
    // ignore storage quota issues
  }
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

export function getEffectiveStockDims(
  stock: StockConfig,
  part: LoadedPart | null,
  placement: PartPlacement
): { width: number; depth: number; thickness: number } {
  if (stock.mode === 'fit-part' && part) {
    const [px, py, pz] = getOrientedPartSize(part, placement);
    return {
      width: Math.round((px + stock.marginXY * 2) * 10) / 10,
      depth: Math.round((py + stock.marginXY * 2) * 10) / 10,
      thickness: Math.max(stock.thickness, Math.round((pz + stock.topOffsetZ) * 10) / 10),
    };
  }
  return {
    width: stock.width,
    depth: stock.depth,
    thickness: stock.thickness,
  };
}

function computeSlice(state: {
  machines: MachineProfile[];
  activeMachineId: string;
  materials: MaterialDef[];
  tools: ToolDef[];
  part: LoadedPart | null;
  placement: PartPlacement;
  stock: StockConfig;
  features: ExtractedFeature[];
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
    return generateOperationToolpath(op, tool, state.features, wcs, partSize[2]);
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
  machines: MachineProfile[];
  activeMachineId: string;
  materials: MaterialDef[];
  tools: ToolDef[];
  presets: MaterialCutPreset[];

  part: LoadedPart | null;
  placement: PartPlacement;
  stock: StockConfig;

  // CAM / Slicing
  features: ExtractedFeature[];
  operations: CamOperation[];
  primaryToolId: string;
  detailToolId: string | null;
  sliceResult: SliceResult | null;
  sliceDirty: boolean;
  selectedOpId: string | null;

  // Viewport & Simulator UI
  showBed: boolean;
  showStock: boolean;
  showWireframe: boolean;
  showZLevels: boolean;
  showToolpaths: boolean;
  showRapids: boolean;
  showGcodeModal: boolean;
  simProgress: number; // 0..1
  simPlaying: boolean;
  simSpeed: number;
  cameraCommand: { preset: CameraPreset; seq: number };
  loadingMessage: string | null;
  errorMessage: string | null;

  // Actions — Setup
  setActiveMachine: (id: string) => void;
  updateActiveMachine: (patch: Partial<MachineProfile>) => void;
  updateStock: (patch: Partial<StockConfig>) => void;
  updatePlacement: (patch: Partial<PartPlacement>) => void;
  centerPartInStock: () => void;
  setPart: (part: LoadedPart) => void;
  loadSamplePart: () => void;
  setLoading: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  toggleDisplay: (
    key:
      | 'showBed'
      | 'showStock'
      | 'showWireframe'
      | 'showZLevels'
      | 'showToolpaths'
      | 'showRapids'
  ) => void;
  triggerCamera: (preset: CameraPreset) => void;
  setShowGcodeModal: (open: boolean) => void;

  // Actions — CAM & Auto-Slice
  setPrimaryToolId: (id: string) => void;
  setDetailToolId: (id: string | null) => void;
  runAutoSlice: () => void;
  resliceCurrentOps: () => void;
  addOperation: (type: OperationType) => void;
  updateOperation: (id: string, patch: Partial<CamOperation>) => void;
  applyPresetToOperation: (opId: string, toolId: string) => void;
  deleteOperation: (id: string) => void;
  moveOperation: (id: string, dir: -1 | 1) => void;
  setSelectedOpId: (id: string | null) => void;

  // Actions — Tool & Preset Library
  addTool: (tool: Omit<ToolDef, 'id'>) => void;
  updateTool: (id: string, patch: Partial<ToolDef>) => void;
  deleteTool: (id: string) => void;
  upsertPreset: (preset: MaterialCutPreset) => void;
  deletePreset: (id: string) => void;
  resetLibraryDefaults: () => void;

  // Actions — Simulator
  setSimProgress: (p: number) => void;
  setSimPlaying: (playing: boolean) => void;
  setSimSpeed: (speed: number) => void;
}

// Bootstrap with Sample Mobula Plate already sliced!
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
const initialExtracted = extractFeaturesFromPart(initialSample, initialPlacement);
const initialPrimaryTool = savedLib.tools[0]?.id ?? DEFAULT_TOOLS[0].id;
const initialDetailTool =
  savedLib.tools.find((t) => t.diameter <= 3.5)?.id ?? null;
const initialOps = buildAutoSliceOperations({
  features: initialExtracted.features,
  stock: initialStock,
  tools: savedLib.tools,
  presets: savedLib.presets,
  primaryToolId: initialPrimaryTool,
  detailToolId: initialDetailTool,
});
const initialSlice = computeSlice({
  machines: DEFAULT_MACHINES,
  activeMachineId: DEFAULT_MACHINES[0].id,
  materials: DEFAULT_MATERIALS,
  tools: savedLib.tools,
  part: initialSample,
  placement: initialPlacement,
  stock: initialStock,
  features: initialExtracted.features,
  operations: initialOps,
});

export const useCncStore = create<CncState>((set, get) => ({
  machines: DEFAULT_MACHINES,
  activeMachineId: DEFAULT_MACHINES[0].id,
  materials: DEFAULT_MATERIALS,
  tools: savedLib.tools,
  presets: savedLib.presets,

  part: initialSample,
  placement: initialPlacement,
  stock: initialStock,

  features: initialExtracted.features,
  operations: initialOps,
  primaryToolId: initialPrimaryTool,
  detailToolId: initialDetailTool,
  sliceResult: initialSlice,
  sliceDirty: false,
  selectedOpId: null,

  showBed: true,
  showStock: true,
  showWireframe: false,
  showZLevels: false,
  showToolpaths: true,
  showRapids: true,
  showGcodeModal: false,
  simProgress: 1,
  simPlaying: false,
  simSpeed: 10,
  cameraCommand: { preset: 'stock', seq: 0 },
  loadingMessage: null,
  errorMessage: null,

  setActiveMachine: (id) =>
    set((state) => {
      const next = { ...state, activeMachineId: id };
      return {
        activeMachineId: id,
        sliceResult: computeSlice(next),
        sliceDirty: false,
      };
    }),

  updateActiveMachine: (patch) =>
    set((state) => {
      const machines = state.machines.map((m) =>
        m.id === state.activeMachineId ? { ...m, ...patch } : m
      );
      return {
        machines,
        sliceResult: computeSlice({ ...state, machines }),
        sliceDirty: false,
      };
    }),

  updateStock: (patch) =>
    set((state) => {
      const stock = { ...state.stock, ...patch };
      return {
        stock,
        sliceResult: computeSlice({ ...state, stock }),
        sliceDirty: false,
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
        const extracted = extractFeaturesFromPart(state.part, placement);
        const ops = buildAutoSliceOperations({
          features: extracted.features,
          stock: state.stock,
          tools: state.tools,
          presets: state.presets,
          primaryToolId: state.primaryToolId,
          detailToolId: state.detailToolId,
        });
        const next = { ...state, placement, features: extracted.features, operations: ops };
        return {
          placement,
          features: extracted.features,
          operations: ops,
          sliceResult: computeSlice(next),
          sliceDirty: false,
          simProgress: 1,
          simPlaying: false,
        };
      }

      return {
        placement,
        sliceResult: computeSlice({ ...state, placement }),
        sliceDirty: false,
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
      const extracted = extractFeaturesFromPart(part, nextPlacement);
      const ops = buildAutoSliceOperations({
        features: extracted.features,
        stock: nextStock,
        tools: state.tools,
        presets: state.presets,
        primaryToolId: state.primaryToolId,
        detailToolId: state.detailToolId,
      });
      const nextState = {
        ...state,
        part,
        placement: nextPlacement,
        stock: nextStock,
        features: extracted.features,
        operations: ops,
      };
      return {
        part,
        placement: nextPlacement,
        stock: nextStock,
        features: extracted.features,
        operations: ops,
        sliceResult: computeSlice(nextState),
        sliceDirty: false,
        selectedOpId: null,
        simProgress: 1,
        simPlaying: false,
        errorMessage: null,
        loadingMessage: null,
        cameraCommand: { preset: 'stock', seq: state.cameraCommand.seq + 1 },
      };
    }),

  loadSamplePart: () => {
    const sample = createSampleMobulaPlate();
    get().setPart(sample);
  },

  setLoading: (msg) => set({ loadingMessage: msg }),
  setError: (msg) => set({ errorMessage: msg }),

  toggleDisplay: (key) => set((state) => ({ [key]: !state[key] })),

  triggerCamera: (preset) =>
    set((state) => ({
      cameraCommand: { preset, seq: state.cameraCommand.seq + 1 },
    })),

  setShowGcodeModal: (open) => set({ showGcodeModal: open }),

  setPrimaryToolId: (id) => set({ primaryToolId: id }),
  setDetailToolId: (id) => set({ detailToolId: id }),

  runAutoSlice: () =>
    set((state) => {
      if (!state.part) return {};
      const extracted = extractFeaturesFromPart(state.part, state.placement);
      const ops = buildAutoSliceOperations({
        features: extracted.features,
        stock: state.stock,
        tools: state.tools,
        presets: state.presets,
        primaryToolId: state.primaryToolId,
        detailToolId: state.detailToolId,
      });
      const next = { ...state, features: extracted.features, operations: ops };
      return {
        features: extracted.features,
        operations: ops,
        sliceResult: computeSlice(next),
        sliceDirty: false,
        showToolpaths: true,
        simProgress: 1,
        simPlaying: false,
      };
    }),

  resliceCurrentOps: () =>
    set((state) => ({
      sliceResult: computeSlice(state),
      sliceDirty: false,
      simProgress: 1,
      simPlaying: false,
    })),

  addOperation: (type) =>
    set((state) => {
      const tool =
        state.tools.find((t) => t.id === state.primaryToolId) ?? state.tools[0];
      const recipe = resolveCutPreset(
        state.presets,
        state.stock.materialId,
        tool,
        type
      );

      let featureIds: string[] = [];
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
      }

      const labels: Record<OperationType, string> = {
        facing: 'Face Top',
        pocket: '2D Pocket',
        bore: 'Helical Bore',
        contour: 'Outer Contour',
      };

      const newOp: CamOperation = {
        id: `op-custom-${Date.now()}`,
        name: labels[type],
        type,
        enabled: true,
        toolId: tool.id,
        featureIds,
        rpm: recipe.rpm,
        feedRate: recipe.feedRate,
        plungeRate: recipe.plungeRate,
        rampAngleDeg: recipe.rampAngleDeg,
        stepdown: recipe.stepdown,
        stepoverPct: recipe.stepoverPct,
        finishingAllowance: type === 'facing' ? 0 : recipe.finishingAllowance,
        climbMilling: recipe.climbMilling,
        throughCutExtra: 0.2,
        tabsEnabled: type === 'contour',
        tabCount: 4,
        tabWidth: 8,
        tabHeight: 2.5,
      };

      const operations = [...state.operations, newOp];
      return {
        operations,
        selectedOpId: newOp.id,
        sliceResult: computeSlice({ ...state, operations }),
        sliceDirty: false,
      };
    }),

  updateOperation: (id, patch) =>
    set((state) => {
      const operations = state.operations.map((op) =>
        op.id === id ? { ...op, ...patch } : op
      );
      return {
        operations,
        sliceResult: computeSlice({ ...state, operations }),
        sliceDirty: false,
      };
    }),

  applyPresetToOperation: (opId, toolId) =>
    set((state) => {
      const tool = state.tools.find((t) => t.id === toolId);
      if (!tool) return {};
      const operations = state.operations.map((op) => {
        if (op.id !== opId) return op;
        const recipe = resolveCutPreset(
          state.presets,
          state.stock.materialId,
          tool,
          op.type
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
          finishingAllowance: op.type === 'facing' ? 0 : recipe.finishingAllowance,
          climbMilling: recipe.climbMilling,
        };
      });
      return {
        operations,
        sliceResult: computeSlice({ ...state, operations }),
        sliceDirty: false,
      };
    }),

  deleteOperation: (id) =>
    set((state) => {
      const operations = state.operations.filter((op) => op.id !== id);
      return {
        operations,
        selectedOpId: state.selectedOpId === id ? null : state.selectedOpId,
        sliceResult: computeSlice({ ...state, operations }),
        sliceDirty: false,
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
        sliceDirty: false,
      };
    }),

  setSelectedOpId: (id) => set({ selectedOpId: id }),

  addTool: (toolData) =>
    set((state) => {
      const newTool: ToolDef = { ...toolData, id: `tool-${Date.now()}` };
      const tools = [...state.tools, newTool];
      saveLibrary(tools, state.presets);
      return { tools };
    }),

  updateTool: (id, patch) =>
    set((state) => {
      const tools = state.tools.map((t) => (t.id === id ? { ...t, ...patch } : t));
      saveLibrary(tools, state.presets);
      return {
        tools,
        sliceResult: computeSlice({ ...state, tools }),
      };
    }),

  deleteTool: (id) =>
    set((state) => {
      if (state.tools.length <= 1) return {};
      const tools = state.tools.filter((t) => t.id !== id);
      saveLibrary(tools, state.presets);
      return {
        tools,
        primaryToolId: state.primaryToolId === id ? tools[0].id : state.primaryToolId,
        detailToolId: state.detailToolId === id ? null : state.detailToolId,
      };
    }),

  upsertPreset: (preset) =>
    set((state) => {
      const exists = state.presets.some((p) => p.id === preset.id);
      const presets = exists
        ? state.presets.map((p) => (p.id === preset.id ? preset : p))
        : [...state.presets, preset];
      saveLibrary(state.tools, presets);
      return { presets };
    }),

  deletePreset: (id) =>
    set((state) => {
      const presets = state.presets.filter((p) => p.id !== id);
      saveLibrary(state.tools, presets);
      return { presets };
    }),

  resetLibraryDefaults: () =>
    set(() => {
      saveLibrary(DEFAULT_TOOLS, DEFAULT_PRESETS);
      return {
        tools: DEFAULT_TOOLS,
        presets: DEFAULT_PRESETS,
        primaryToolId: DEFAULT_TOOLS[0].id,
        detailToolId: DEFAULT_TOOLS[1].id,
      };
    }),

  setSimProgress: (p) => set({ simProgress: Math.max(0, Math.min(1, p)) }),
  setSimPlaying: (playing) => set({ simPlaying: playing }),
  setSimSpeed: (speed) => set({ simSpeed: speed }),
}));
