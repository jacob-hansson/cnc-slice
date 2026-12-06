import { generateWorkBeeGcode, type ToolChangePolicy } from './gcodeGenerator';
import type { WcsTransform } from './toolpathEngine';
import type {
  GeneratedOpToolpath,
  MachineProfile,
  MaterialDef,
  StockConfig,
} from '../types/cam';

export type ExportStrategy =
  | 'by-tool'
  | 'per-operation'
  | 'selected-ops'
  | 'combined-one-go';

export interface ToolSummaryItem {
  toolId: string;
  toolName: string;
  toolDiameter: number;
  opCount: number;
}

export interface ToolChangeAnalysis {
  distinctTools: ToolSummaryItem[];
  hasMultipleTools: boolean;
  toolChangeCount: number;
  /** Number of consecutive single-tool blocks */
  consecutiveGroupCount: number;
  /** Tools that are swapped away from and then loaded again later */
  repeatedAfterSwapTools: string[];
}

export interface ExportFileEntry {
  id: string;
  filename: string;
  title: string;
  subtitle: string;
  toolpaths: GeneratedOpToolpath[];
  distinctTools: ToolSummaryItem[];
  hasToolChanges: boolean;
  toolChangeCount: number;
  estimatedTimeSec: number;
  lineCount: number;
  sizeBytes: number;
  gcode: string;
}

function slugify(s: string, maxLen = 32, stripExt = false): string {
  const base = stripExt ? s.replace(/\.(step|stp|stl|nc|gcode)$/i, '') : s;
  const clean = base
    .replace(/(\d)\.(\d)/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (clean || 'job').slice(0, maxLen).replace(/_+$/, '');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function analyzeToolUsage(
  toolpaths: GeneratedOpToolpath[]
): ToolChangeAnalysis {
  const active = toolpaths.filter((tp) => tp.moves.length > 0);
  const byId = new Map<string, ToolSummaryItem>();
  let toolChangeCount = 0;
  let consecutiveGroupCount = 0;
  let prevToolId: string | null = null;
  const finishedToolIds = new Set<string>();
  const repeated = new Set<string>();

  for (const tp of active) {
    const existing = byId.get(tp.toolId);
    if (existing) {
      existing.opCount += 1;
    } else {
      byId.set(tp.toolId, {
        toolId: tp.toolId,
        toolName: tp.toolName,
        toolDiameter: tp.toolDiameter,
        opCount: 1,
      });
    }

    if (prevToolId === null) {
      consecutiveGroupCount = 1;
    } else if (prevToolId !== tp.toolId) {
      toolChangeCount += 1;
      consecutiveGroupCount += 1;
      finishedToolIds.add(prevToolId);
      if (finishedToolIds.has(tp.toolId)) {
        repeated.add(tp.toolName);
      }
    }
    prevToolId = tp.toolId;
  }

  const distinctTools = Array.from(byId.values());
  return {
    distinctTools,
    hasMultipleTools: distinctTools.length > 1,
    toolChangeCount,
    consecutiveGroupCount,
    repeatedAfterSwapTools: Array.from(repeated),
  };
}

/**
 * Groups consecutive toolpaths that share the exact same tool into single-tool runs.
 * Preserves exact machining order so you never mill a contour before a pocket!
 */
export function groupConsecutiveByTool(
  toolpaths: GeneratedOpToolpath[]
): GeneratedOpToolpath[][] {
  const groups: GeneratedOpToolpath[][] = [];
  for (const tp of toolpaths) {
    if (tp.moves.length === 0) continue;
    const last = groups[groups.length - 1];
    if (last && last[0].toolId === tp.toolId) {
      last.push(tp);
    } else {
      groups.push([tp]);
    }
  }
  return groups;
}

export function buildExportFiles(params: {
  strategy: ExportStrategy;
  selectedOpIds: string[];
  partName: string;
  machine: MachineProfile;
  material: MaterialDef;
  stock: StockConfig;
  stockDims: { width: number; depth: number; thickness: number };
  wcs: WcsTransform;
  allToolpaths: GeneratedOpToolpath[];
  toolChangePolicy: ToolChangePolicy;
  toolChangeRetractZ: number;
  toolChangeParkXY: boolean;
}): ExportFileEntry[] {
  const {
    strategy,
    selectedOpIds,
    partName,
    machine,
    material,
    stock,
    stockDims,
    wcs,
    allToolpaths,
    toolChangePolicy,
    toolChangeRetractZ,
    toolChangeParkXY,
  } = params;

  const baseSlug = slugify(partName, 28, true);
  const nonEmpty = allToolpaths.filter((tp) => tp.moves.length > 0);
  if (nonEmpty.length === 0) return [];

  const makeEntry = (
    id: string,
    filename: string,
    title: string,
    subtitle: string,
    ops: GeneratedOpToolpath[],
    policy: ToolChangePolicy
  ): ExportFileEntry => {
    const analysis = analyzeToolUsage(ops);
    const gcode = generateWorkBeeGcode({
      partName,
      machine,
      material,
      stock,
      stockDims,
      wcs,
      toolpaths: ops,
      jobLabel: `${title} — ${subtitle}`,
      toolChangePolicy: policy,
      toolChangeRetractZ,
      toolChangeParkXY,
    });
    const lineCount = gcode.split('\n').length;
    return {
      id,
      filename,
      title,
      subtitle,
      toolpaths: ops,
      distinctTools: analysis.distinctTools,
      hasToolChanges: analysis.toolChangeCount > 0,
      toolChangeCount: analysis.toolChangeCount,
      estimatedTimeSec: ops.reduce((a, b) => a + b.estimatedTimeSec, 0),
      lineCount,
      sizeBytes: new Blob([gcode]).size,
      gcode,
    };
  };

  if (strategy === 'by-tool') {
    const groups = groupConsecutiveByTool(nonEmpty);
    return groups.map((grp, idx) => {
      const tool = grp[0];
      const toolSlug = slugify(`D${tool.toolDiameter}mm_${tool.toolName.replace(/^\d+(\.\d+)?mm\s*/i, '')}`, 28);
      const opSummary = grp.map((g) => g.operationName).join(' + ');
      return makeEntry(
        `tool-grp-${idx}`,
        `${pad2(idx + 1)}_${baseSlug}_${toolSlug}.nc`,
        `Setup ${idx + 1}: ${tool.toolName}`,
        `${grp.length} op${grp.length === 1 ? '' : 's'} (${opSummary})`,
        grp,
        'none'
      );
    });
  }

  if (strategy === 'per-operation') {
    return nonEmpty.map((tp, idx) => {
      const opSlug = slugify(tp.operationName, 22);
      const diaSlug = `D${tp.toolDiameter}mm`;
      return makeEntry(
        `op-${tp.operationId}`,
        `${pad2(idx + 1)}_${baseSlug}_${opSlug}_${diaSlug}.nc`,
        `${idx + 1}. ${tp.operationName}`,
        `${tp.toolName} (Ø${tp.toolDiameter}mm · ${tp.rpm} RPM)`,
        [tp],
        'none'
      );
    });
  }

  if (strategy === 'selected-ops') {
    const picked = nonEmpty.filter((tp) => selectedOpIds.includes(tp.operationId));
    if (picked.length === 0) return [];
    const analysis = analyzeToolUsage(picked);
    const labelSlug =
      picked.length === 1
        ? slugify(picked[0].operationName, 24)
        : `${picked.length}_selected_ops`;
    const suffix =
      analysis.toolChangeCount > 0 && toolChangePolicy === 'm0-pause'
        ? '_M0_PAUSE'
        : analysis.toolChangeCount > 0 && toolChangePolicy === 'm6-pause'
        ? '_M6'
        : '';
    return [
      makeEntry(
        'selected-bundle',
        `${baseSlug}_${labelSlug}${suffix}.nc`,
        picked.length === 1
          ? picked[0].operationName
          : `${picked.length} Selected Toolpaths`,
        picked.map((p) => p.operationName).join(' → '),
        picked,
        toolChangePolicy
      ),
    ];
  }

  // 'combined-one-go'
  const analysis = analyzeToolUsage(nonEmpty);
  const suffix =
    analysis.toolChangeCount > 0
      ? toolChangePolicy === 'm0-pause'
        ? '_FULL_M0_PAUSE'
        : toolChangePolicy === 'm6-pause'
        ? '_FULL_M6_MACRO'
        : '_FULL_NO_PAUSE'
      : '_FULL';
  return [
    makeEntry(
      'combined-full',
      `${baseSlug}${suffix}.nc`,
      `Full Job (${nonEmpty.length} Operations)`,
      analysis.hasMultipleTools
        ? `${analysis.distinctTools.length} tools · ${analysis.toolChangeCount} tool change${
            analysis.toolChangeCount === 1 ? '' : 's'
          }`
        : `Single tool: ${nonEmpty[0].toolName}`,
      nonEmpty,
      toolChangePolicy
    ),
  ];
}
