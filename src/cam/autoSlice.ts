import type {
  CamOperation,
  ExtractedFeature,
  MaterialCutPreset,
  OperationType,
  StockConfig,
  ToolDef,
} from '../types/cam';

/**
 * Finds the best matching Material + Tool + Operation preset, or computes safe defaults
 * scaled to tool diameter & material if the user hasn't defined an exact recipe yet.
 */
export function resolveCutPreset(
  presets: MaterialCutPreset[],
  materialId: string,
  tool: ToolDef,
  operation: OperationType
): Omit<MaterialCutPreset, 'id' | 'materialId' | 'toolId' | 'operation'> {
  // 1. Exact match (material + tool + operation)
  const exact = presets.find(
    (p) =>
      p.materialId === materialId && p.toolId === tool.id && p.operation === operation
  );
  if (exact) return exact;

  // 2. Same material + same tool (any op)
  const sameMatTool = presets.find(
    (p) => p.materialId === materialId && p.toolId === tool.id
  );
  if (sameMatTool) return sameMatTool;

  // 3. Same material + same operation (scaled by tool diameter)
  const sameMatOp = presets.find(
    (p) => p.materialId === materialId && p.operation === operation
  );
  if (sameMatOp) return sameMatOp;

  // 4. Smart conservative material defaults
  const isAlu = materialId.includes('alu');
  const isWood = materialId.includes('ply') || materialId.includes('wood');
  const d = tool.diameter;

  if (isAlu) {
    return {
      rpm: d <= 4 ? 20000 : 18000,
      feedRate: Math.round(d <= 4 ? 700 : 950),
      plungeRate: Math.round(d <= 4 ? 200 : 280),
      rampAngleDeg: 2.0,
      stepdown: Math.round(Math.min(0.8, d * 0.1) * 100) / 100,
      stepoverPct: operation === 'facing' ? 60 : 35,
      finishingAllowance: operation === 'facing' ? 0 : 0.12,
      climbMilling: true,
    };
  }

  if (isWood) {
    return {
      rpm: 18000,
      feedRate: 1800,
      plungeRate: 500,
      rampAngleDeg: 5.0,
      stepdown: Math.round(Math.min(3.0, d * 0.5) * 100) / 100,
      stepoverPct: operation === 'facing' ? 65 : 45,
      finishingAllowance: 0.1,
      climbMilling: true,
    };
  }

  // Plastics (POM/Delrin)
  return {
    rpm: 16000,
    feedRate: 1300,
    plungeRate: 350,
    rampAngleDeg: 3.0,
    stepdown: Math.round(Math.min(1.5, d * 0.25) * 100) / 100,
    stepoverPct: operation === 'facing' ? 60 : 40,
    finishingAllowance: 0.1,
    climbMilling: true,
  };
}

/**
 * One-click Auto-Slice planner:
 * Inspects extracted 2.5D features + stock + primary/detail tools and builds a complete
 * ordered operation list: Facing -> Blind Pockets -> Bearing/Large Bores -> Small Holes -> Tabbed Contour!
 */
export function buildAutoSliceOperations(params: {
  features: ExtractedFeature[];
  stock: StockConfig;
  tools: ToolDef[];
  presets: MaterialCutPreset[];
  primaryToolId: string;
  detailToolId: string | null;
}): CamOperation[] {
  const { features, stock, tools, presets, primaryToolId, detailToolId } = params;
  const primaryTool = tools.find((t) => t.id === primaryToolId) ?? tools[0];
  const detailTool = detailToolId
    ? tools.find((t) => t.id === detailToolId) ?? null
    : null;

  const ops: CamOperation[] = [];
  let seq = 1;

  const makeOp = (
    name: string,
    type: OperationType,
    tool: ToolDef,
    featureIds: string[],
    extra?: Partial<CamOperation>
  ): CamOperation => {
    const recipe = resolveCutPreset(presets, stock.materialId, tool, type);
    return {
      id: `op-${seq++}-${Date.now()}`,
      name,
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
      finishingAllowance: recipe.finishingAllowance,
      climbMilling: recipe.climbMilling,
      throughCutExtra: 0.2,
      tabsEnabled: type === 'contour',
      tabCount: 4,
      tabWidth: 8,
      tabHeight: 2.5,
      ...extra,
    };
  };

  // 1. Facing (if stock has top allowance above part)
  if (stock.topOffsetZ > 0.02) {
    ops.push(
      makeOp(`Face Top (${stock.topOffsetZ}mm)`, 'facing', primaryTool, [], {
        finishingAllowance: 0,
      })
    );
  }

  // 2. Blind Pockets (non-circular pockets, e.g. lightening pockets)
  const pockets = features.filter((f) => f.kind === 'pocket');
  if (pockets.length > 0) {
    ops.push(
      makeOp(
        `2D Pockets (${pockets.length})`,
        'pocket',
        primaryTool,
        pockets.map((f) => f.id)
      )
    );
  }

  // 3. Circular Bores — split into Primary Tool bores (e.g. Ø42mm bearing seat, Ø22mm bore)
  //    and Small/Detail Tool bores (e.g. Ø6.5mm M6 bolt holes) when a smaller tool is selected!
  const bores = features.filter((f) => f.kind === 'bore');
  const primaryBores: ExtractedFeature[] = [];
  const detailBores: ExtractedFeature[] = [];

  for (const b of bores) {
    const d = b.circle?.diameter ?? 0;
    const fitsPrimary = d > primaryTool.diameter + 0.8;
    if (fitsPrimary || !detailTool) {
      primaryBores.push(b);
    } else {
      detailBores.push(b);
    }
  }

  // Order blind bearing seats before deeper through-bores inside them!
  primaryBores.sort((a, b) => b.topZ - a.topZ || b.bottomZ - a.bottomZ);

  if (primaryBores.length > 0) {
    ops.push(
      makeOp(
        `Bores & Bearing Seats (${primaryBores.length})`,
        'bore',
        primaryTool,
        primaryBores.map((f) => f.id)
      )
    );
  }

  if (detailBores.length > 0 && detailTool) {
    ops.push(
      makeOp(
        `Small Holes (${detailBores.length})`,
        'bore',
        detailTool,
        detailBores.map((f) => f.id)
      )
    );
  }

  // 4. Outer Contour (always last, with holding tabs!)
  const outers = features.filter((f) => f.kind === 'outer-contour');
  if (outers.length > 0) {
    ops.push(
      makeOp(
        `Outer Contour (Tabbed)`,
        'contour',
        primaryTool,
        outers.map((f) => f.id),
        {
          tabsEnabled: true,
          tabCount: 4,
          tabWidth: 8,
          tabHeight: 2.5,
        }
      )
    );
  }

  return ops;
}
