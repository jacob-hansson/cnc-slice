import { create } from 'zustand';
import {
  createBlankTool,
  DEFAULT_MACHINES,
  DEFAULT_MATERIALS,
  DEFAULT_PRESETS,
  DEFAULT_STOCK,
  DEFAULT_TOOLS,
} from '../data/defaults';
import { createSampleMobulaPlate } from '../geometry/samplePlate';
import { extractFeaturesFromPart } from '../cam/meshSlicer';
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
  ToolType,
} from '../types/cam';

export type CameraPreset = 'iso' | 'top' | 'front' | 'right' | 'stock';
export type WorkspaceTab = 'slicer' | 'tools';
export type ToolEditorSubTab = 'geometry' | 'materials';

const STORAGE_KEY = 'cnc-slice-user-library-v2';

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
          ? parsed.materials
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
    // ignore quota errors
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
  presets: MaterialCutPreset[];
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
    const tp = generateOperationToolpath(op, tool, state.features, wcs, partSize[2]);

    // Check Bambu-style missing Tool × Material profile warning
    const matStatus = getToolMaterialStatus(
      state.presets,
      tool.id,
      state.stock.materialId,
      op.type
    );
    if (!matStatus.hasMaterialProfile) {
      tp.warnings.unshift(
        `"${tool.name}" has no ${material.name} profile — using conservative fallback speeds.`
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
  activeWorkspace: WorkspaceTab;
  toolEditorToolId: string;
  toolEditorSubTab: ToolEditorSubTab;
  toolEditorMaterialId: string;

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
  chamferToolId: string | null;
  sliceResult: SliceResult | null;
  selectedOpId: string | null;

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
  simProgress: number;
  simPlaying: boolean;
  simSpeed: number;
  cameraCommand: { preset: CameraPreset; seq: number };
  loadingMessage: string | null;
  errorMessage: string | null;

  // Actions — Navigation
  setActiveWorkspace: (tab: WorkspaceTab) => void;
  setToolEditorState: (patch: {
    toolId?: string;
    subTab?: ToolEditorSubTab;
    materialId?: string;
  }) => void;
  openToolMaterialConfig: (toolId: string, materialId: string) => void;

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
  setShowGcodeModal: (open: boolean) => void;

  // Actions — CAM & Auto-Slice
  setPrimaryToolId: (id: string) => void;
  setDetailToolId: (id: string | null) => void;
  setChamferToolId: (id: string | null) => void;
  runAutoSlice: () => void;
  addOperation: (type: OperationType) => void;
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
}

// Bootstrap with Sample Mobula Plate already sliced (including 90° Chamfer!)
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
  part: initialSample,
  placement: initialPlacement,
  stock: initialStock,
  features: initialExtracted.features,
  operations: initialOps,
});

export const useCncStore = create<CncState>((set, get) => ({
  activeWorkspace: 'slicer',
  toolEditorToolId: initialPrimaryTool,
  toolEditorSubTab: 'geometry',
  toolEditorMaterialId: initialStock.materialId,

  machines: DEFAULT_MACHINES,
  activeMachineId: DEFAULT_MACHINES[0].id,
  materials: savedLib.materials,
  tools: savedLib.tools,
  presets: savedLib.presets,

  part: initialSample,
  placement: initialPlacement,
  stock: initialStock,

  features: initialExtracted.features,
  operations: initialOps,
  primaryToolId: initialPrimaryTool,
  detailToolId: initialDetailTool,
  chamferToolId: initialChamferTool,
  sliceResult: initialSlice,
  selectedOpId: null,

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
  simProgress: 1,
  simPlaying: false,
  simSpeed: 10,
  cameraCommand: { preset: 'stock', seq: 0 },
  loadingMessage: null,
  errorMessage: null,

  setActiveWorkspace: (tab) => set({ activeWorkspace: tab }),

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
    }),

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
      // If material changed, auto-refresh speeds of all operations from the matching Tool × Material profiles!
      let operations = state.operations;
      if (patch.materialId && patch.materialId !== state.stock.materialId) {
        operations = state.operations.map((op) => {
          const tool = state.tools.find((t) => t.id === op.toolId);
          if (!tool) return op;
          const recipe = resolveCutPreset(state.presets, stock.materialId, tool, op.type);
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
      }
      return {
        stock,
        operations,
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
        const extracted = extractFeaturesFromPart(state.part, placement);
        const ops = buildAutoSliceOperations({
          features: extracted.features,
          stock: state.stock,
          tools: state.tools,
          presets: state.presets,
          primaryToolId: state.primaryToolId,
          detailToolId: state.detailToolId,
          chamferToolId: state.chamferToolId,
        });
        return {
          placement,
          features: extracted.features,
          operations: ops,
          sliceResult: computeSlice({
            ...state,
            placement,
            features: extracted.features,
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
      const extracted = extractFeaturesFromPart(part, nextPlacement);
      const ops = buildAutoSliceOperations({
        features: extracted.features,
        stock: nextStock,
        tools: state.tools,
        presets: state.presets,
        primaryToolId: state.primaryToolId,
        detailToolId: state.detailToolId,
        chamferToolId: state.chamferToolId,
      });
      return {
        part,
        placement: nextPlacement,
        stock: nextStock,
        features: extracted.features,
        operations: ops,
        sliceResult: computeSlice({
          ...state,
          part,
          placement: nextPlacement,
          stock: nextStock,
          features: extracted.features,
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
      // UX polish: when enabling Stock Sim, automatically hide solid CAD PartModel so you see the carved billet cleanly (user can toggle PartModel back on to inspect overlay!)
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

  setShowGcodeModal: (open) => set({ showGcodeModal: open }),

  setPrimaryToolId: (id) => set({ primaryToolId: id }),
  setDetailToolId: (id) => set({ detailToolId: id }),
  setChamferToolId: (id) => set({ chamferToolId: id }),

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
        chamferToolId: state.chamferToolId,
      });
      return {
        features: extracted.features,
        operations: ops,
        sliceResult: computeSlice({
          ...state,
          features: extracted.features,
          operations: ops,
        }),
        showToolpaths: true,
        simProgress: 1,
        simPlaying: false,
      };
    }),

  addOperation: (type) =>
    set((state) => {
      const preferredTool =
        type === 'chamfer'
          ? state.tools.find((t) => t.type === 'chamfer' || t.type === 'roundover') ??
            state.tools[0]
          : state.tools.find((t) => t.id === state.primaryToolId) ?? state.tools[0];

      const recipe = resolveCutPreset(
        state.presets,
        state.stock.materialId,
        preferredTool,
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
      } else if (type === 'chamfer') {
        const maxTopZ = Math.max(...state.features.map((f) => f.topZ), 0);
        featureIds = state.features
          .filter((f) => Math.abs(f.topZ - maxTopZ) < 0.25)
          .map((f) => f.id);
      }

      const labels: Record<OperationType, string> = {
        facing: 'Face Top',
        pocket: '2D Pocket',
        bore: 'Helical Bore',
        contour: 'Outer Contour',
        chamfer: 'Edge Chamfer',
      };

      const newOp: CamOperation = {
        id: `op-custom-${Date.now()}`,
        name: labels[type],
        type,
        enabled: true,
        toolId: preferredTool.id,
        featureIds,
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
      return {
        operations,
        selectedOpId: newOp.id,
        sliceResult: computeSlice({ ...state, operations }),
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
          finishingAllowance:
            op.type === 'facing' || op.type === 'chamfer'
              ? 0
              : recipe.finishingAllowance,
          climbMilling: recipe.climbMilling,
        };
      });
      return {
        operations,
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

  addMaterial: (matData) => {
    const id = `mat-${Date.now()}`;
    const newMat: MaterialDef = { ...matData, id };
    set((state) => {
      const materials = [...state.materials, newMat];
      saveLibrary(state.tools, materials, state.presets);
      return { materials, toolEditorMaterialId: id };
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
        const fb = resolveCutPreset([], materialId, tool, op);
        return {
          id: `preset-${Date.now()}-${i}`,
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
        toolEditorToolId: DEFAULT_TOOLS[0].id,
        primaryToolId: DEFAULT_TOOLS[0].id,
        detailToolId: DEFAULT_TOOLS[1].id,
        chamferToolId: DEFAULT_TOOLS[2].id,
        sliceResult: computeSlice({
          ...state,
          tools: DEFAULT_TOOLS,
          materials: DEFAULT_MATERIALS,
          presets: DEFAULT_PRESETS,
        }),
      };
    }),

  setSimProgress: (p) => set({ simProgress: Math.max(0, Math.min(1, p)) }),
  setSimPlaying: (playing) => set({ simPlaying: playing }),
  setSimSpeed: (speed) => set({ simSpeed: speed }),
}));
