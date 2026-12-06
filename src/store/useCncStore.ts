import { create } from 'zustand';
import {
  DEFAULT_MACHINES,
  DEFAULT_MATERIALS,
  DEFAULT_PRESETS,
  DEFAULT_STOCK,
  DEFAULT_TOOLS,
} from '../data/defaults';
import { createSampleMobulaPlate } from '../geometry/samplePlate';
import type {
  LoadedPart,
  MachineProfile,
  MaterialCutPreset,
  MaterialDef,
  PartPlacement,
  StockConfig,
  ToolDef,
} from '../types/cam';

export type CameraPreset = 'iso' | 'top' | 'front' | 'right' | 'stock';

export interface CncState {
  machines: MachineProfile[];
  activeMachineId: string;
  materials: MaterialDef[];
  tools: ToolDef[];
  presets: MaterialCutPreset[];

  part: LoadedPart | null;
  placement: PartPlacement;
  stock: StockConfig;

  // Viewport & UI
  showBed: boolean;
  showStock: boolean;
  showWireframe: boolean;
  showZLevels: boolean;
  cameraCommand: { preset: CameraPreset; seq: number };
  loadingMessage: string | null;
  errorMessage: string | null;

  // Actions
  setActiveMachine: (id: string) => void;
  updateActiveMachine: (patch: Partial<MachineProfile>) => void;
  updateStock: (patch: Partial<StockConfig>) => void;
  updatePlacement: (patch: Partial<PartPlacement>) => void;
  centerPartInStock: () => void;
  setPart: (part: LoadedPart) => void;
  loadSamplePart: () => void;
  setLoading: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  toggleDisplay: (key: 'showBed' | 'showStock' | 'showWireframe' | 'showZLevels') => void;
  triggerCamera: (preset: CameraPreset) => void;
}

const initialSample = createSampleMobulaPlate();

/** Compute rotated XY footprint of the part given placement */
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

export const useCncStore = create<CncState>((set) => ({
  machines: DEFAULT_MACHINES,
  activeMachineId: DEFAULT_MACHINES[0].id,
  materials: DEFAULT_MATERIALS,
  tools: DEFAULT_TOOLS,
  presets: DEFAULT_PRESETS,

  part: initialSample,
  placement: {
    offsetX: 0,
    offsetY: 0,
    rotationZ: 0,
    flipX: false,
    orientAxis: 'z',
  },
  stock: {
    ...DEFAULT_STOCK,
    width: Math.round(initialSample.size[0] + 30),
    depth: Math.round(initialSample.size[1] + 30),
    thickness: Math.ceil(initialSample.size[2] + 0.5),
  },

  showBed: true,
  showStock: true,
  showWireframe: false,
  showZLevels: true,
  cameraCommand: { preset: 'stock', seq: 0 },
  loadingMessage: null,
  errorMessage: null,

  setActiveMachine: (id) => set({ activeMachineId: id }),

  updateActiveMachine: (patch) =>
    set((state) => ({
      machines: state.machines.map((m) =>
        m.id === state.activeMachineId ? { ...m, ...patch } : m
      ),
    })),

  updateStock: (patch) =>
    set((state) => ({
      stock: { ...state.stock, ...patch },
    })),

  updatePlacement: (patch) =>
    set((state) => ({
      placement: { ...state.placement, ...patch },
    })),

  centerPartInStock: () =>
    set((state) => ({
      placement: { ...state.placement, offsetX: 0, offsetY: 0 },
    })),

  setPart: (part) =>
    set((state) => {
      const nextPlacement: PartPlacement = {
        offsetX: 0,
        offsetY: 0,
        rotationZ: 0,
        flipX: false,
        orientAxis: 'z',
      };
      return {
        part,
        placement: nextPlacement,
        errorMessage: null,
        loadingMessage: null,
        stock: {
          ...state.stock,
          width: Math.round(part.size[0] + state.stock.marginXY * 2),
          depth: Math.round(part.size[1] + state.stock.marginXY * 2),
          thickness: Math.max(
            Math.round((part.size[2] + state.stock.topOffsetZ) * 10) / 10,
            Math.ceil(part.size[2])
          ),
        },
        cameraCommand: { preset: 'stock', seq: state.cameraCommand.seq + 1 },
      };
    }),

  loadSamplePart: () => {
    const sample = createSampleMobulaPlate();
    useCncStore.getState().setPart(sample);
  },

  setLoading: (msg) => set({ loadingMessage: msg }),
  setError: (msg) => set({ errorMessage: msg }),

  toggleDisplay: (key) => set((state) => ({ [key]: !state[key] })),

  triggerCamera: (preset) =>
    set((state) => ({
      cameraCommand: { preset, seq: state.cameraCommand.seq + 1 },
    })),
}));
