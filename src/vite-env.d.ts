/// <reference types="vite/client" />

declare module 'occt-import-js' {
  export interface OcctMesh {
    name?: string;
    color?: [number, number, number];
    attributes: {
      position: { array: number[] };
      normal?: { array: number[] };
    };
    index?: { array: number[] };
    brep_faces?: Array<{
      first: number;
      last: number;
      color?: [number, number, number] | null;
    }>;
  }

  export interface OcctImportResult {
    success: boolean;
    meshes: OcctMesh[];
  }

  export interface OcctModule {
    ReadStepFile: (
      buffer: Uint8Array,
      params?: {
        linearUnit?: 'millimeter' | 'centimeter' | 'meter' | 'inch' | 'foot';
        linearDeflectionType?: 'bounding_box_ratio' | 'absolute_value';
        linearDeflection?: number;
        angularDeflection?: number;
      } | null
    ) => OcctImportResult;
  }

  export default function occtimportjs(options?: {
    locateFile?: (path: string, prefix: string) => string;
  }): Promise<OcctModule>;
}

declare module 'occt-import-js/dist/occt-import-js.wasm?url' {
  const url: string;
  export default url;
}
