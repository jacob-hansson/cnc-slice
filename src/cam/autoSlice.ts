import type {
  CamOperation,
  ExtractedFeature,
  MaterialCutPreset,
  MaterialDef,
  OperationType,
  StockConfig,
  ToolDef,
} from '../types/cam';

export interface ProfileMatchStatus {
  /** True if this tool has at least one configured profile for this material */
  hasMaterialProfile: boolean;
  /** True if this tool has an exact match for this material + operation */
  hasExactOpProfile: boolean;
}

export function getToolMaterialStatus(
  presets: MaterialCutPreset[],
  toolId: string,
  materialId: string,
  operation?: OperationType
): ProfileMatchStatus {
  const forMatTool = presets.filter(
    (p) => p.toolId === toolId && p.materialId === materialId
  );
  const hasMaterialProfile = forMatTool.length > 0;
  const hasExactOpProfile = operation
    ? forMatTool.some((p) => p.operation === operation)
    : hasMaterialProfile;
  return { hasMaterialProfile, hasExactOpProfile };
}

export interface ResolvedPreset {
  rpm: number;
  feedRate: number;
  plungeRate: number;
  rampAngleDeg: number;
  stepdown: number;
  stepoverPct: number;
  finishingAllowance: number;
  climbMilling: boolean;
  /** True when the tool had NO profile configured for the chosen material */
  missingMaterialProfile: boolean;
}

/**
 * Finds the best matching Material + Tool + Operation preset, or uses the Material's
 * own configured `material.defaults` while flagging `missingMaterialProfile: true`
 * so the slicer can warn the user and ask whether to use the material defaults.
 */
export function resolveCutPreset(
  presets: MaterialCutPreset[],
  materialId: string,
  tool: ToolDef,
  operation: OperationType,
  material?: MaterialDef
): ResolvedPreset {
  // 1. Exact match (material + tool + operation)
  const exact = presets.find(
    (p) =>
      p.materialId === materialId && p.toolId === tool.id && p.operation === operation
  );
  if (exact) return { ...exact, missingMaterialProfile: false };

  // 2. Same material + same tool (any op) -> tool IS calibrated for this material
  const sameMatTool = presets.find(
    (p) => p.materialId === materialId && p.toolId === tool.id
  );
  if (sameMatTool) return { ...sameMatTool, missingMaterialProfile: false };

  // 3. NO tool-specific profile -> use the Material's own general defaults (if provided)!
  if (material?.defaults) {
    const md = material.defaults;
    return {
      rpm: md.rpm,
      feedRate: md.feedRate,
      plungeRate: md.plungeRate,
      rampAngleDeg: md.rampAngleDeg,
      stepdown: md.stepdown,
      stepoverPct: operation === 'facing' ? Math.max(55, md.stepoverPct) : md.stepoverPct,
      finishingAllowance:
        operation === 'facing' || operation === 'chamfer' ? 0 : md.finishingAllowance,
      climbMilling: md.climbMilling,
      missingMaterialProfile: true,
    };
  }

  // 4. Fallback if material object wasn't supplied
  const isAlu = materialId.includes('alu') || materialId.includes('brass');
  const isWood = materialId.includes('ply') || materialId.includes('mdf') || materialId.includes('wood');
  const d = tool.diameter;

  if (isAlu) {
    return {
      rpm: d <= 4 ? 20000 : 18000,
      feedRate: Math.round(d <= 4 ? 650 : 900),
      plungeRate: Math.round(d <= 4 ? 180 : 250),
      rampAngleDeg: 2.0,
      stepdown: Math.round(Math.min(0.6, d * 0.09) * 100) / 100,
      stepoverPct: operation === 'facing' ? 55 : 35,
      finishingAllowance: operation === 'facing' || operation === 'chamfer' ? 0 : 0.12,
      climbMilling: true,
      missingMaterialProfile: true,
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
      finishingAllowance: operation === 'facing' || operation === 'chamfer' ? 0 : 0.1,
      climbMilling: true,
      missingMaterialProfile: true,
    };
  }

  return {
    rpm: 16000,
    feedRate: 1300,
    plungeRate: 350,
    rampAngleDeg: 3.0,
    stepdown: Math.round(Math.min(1.5, d * 0.25) * 100) / 100,
    stepoverPct: operation === 'facing' ? 60 : 40,
    finishingAllowance: operation === 'facing' || operation === 'chamfer' ? 0 : 0.1,
    climbMilling: true,
    missingMaterialProfile: true,
  };
}

/**
 * One-click Auto-Slice planner:
 * Facing -> Blind Pockets -> Bearing/Large Bores -> Small Holes -> Optional Chamfer -> Tabbed Outer Contour
 */
export function buildAutoSliceOperations(params: {
  features: ExtractedFeature[];
  stock: StockConfig;
  tools: ToolDef[];
  presets: MaterialCutPreset[];
  material?: MaterialDef;
  primaryToolId: string;
  detailToolId: string | null;
  chamferToolId: string | null;
}): CamOperation[] {
  const {
    features,
    stock,
    tools,
    presets,
    material,
    primaryToolId,
    detailToolId,
    chamferToolId,
  } = params;
  const primaryTool = tools.find((t) => t.id === primaryToolId) ?? tools[0];
  const detailTool = detailToolId
    ? tools.find((t) => t.id === detailToolId) ?? null
    : null;
  const chamferTool = chamferToolId
    ? tools.find((t) => t.id === chamferToolId) ?? null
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
    const recipe = resolveCutPreset(presets, stock.materialId, tool, type, material);
    return {
      id: `op-${seq++}-${Date.now()}`,
      name,
      type,
      enabled: true,
      toolId: tool.id,
      featureIds,
      geometryMode: 'auto',
      selectedEdgeIds: [],
      contourSide: 'outside',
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
      chamferWidth: 1.0,
      chamferTipOffset: 0.5,
      ...extra,
    };
  };

  // 1. Facing (if stock has top allowance above part and isn't snug-fit)
  const hasTopFacing = stock.mode !== 'snug' && stock.topOffsetZ > 0.02;
  if (hasTopFacing) {
    ops.push(
      makeOp(`Face Top (${stock.topOffsetZ}mm)`, 'facing', primaryTool, [], {
        finishingAllowance: 0,
      })
    );
  }

  // 2. Blind Pockets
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

  // 3. Circular Bores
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

  // 4. Optional Edge Chamfer / Roundover (runs while plate is still rigidly held in sheet!)
  const outers = features.filter((f) => f.kind === 'outer-contour');
  if (chamferTool) {
    const maxTopZ = Math.max(...features.map((f) => f.topZ), 0);
    // Chamfer top-surface edges (outer contour + top-opening pockets & large bores)
    const chamferTargets = features
      .filter((f) => {
        if (Math.abs(f.topZ - maxTopZ) > 0.25) return false;
        if (f.kind === 'outer-contour') return true;
        if (f.kind === 'pocket') return true;
        if (f.kind === 'bore') {
          return (f.circle?.diameter ?? 0) > (chamferTool.tipDiameter ?? 0) + 4.0;
        }
        return false;
      })
      .map((f) => f.id);

    if (chamferTargets.length > 0) {
      ops.push(
        makeOp(
          chamferTool.type === 'roundover'
            ? `Edge Roundover (${chamferTargets.length})`
            : `Edge Chamfer 45° (${chamferTargets.length})`,
          'chamfer',
          chamferTool,
          chamferTargets,
          {
            chamferWidth: 1.2,
            chamferTipOffset: 0.5,
            finishingAllowance: 0,
          }
        )
      );
    }
  }

  // 5. Outer Contour (always last, with holding tabs!)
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
