import { OP_TAG_CODE, type SimMoveItem } from './stockSimulator';
import type {
  GeneratedOpToolpath,
  OperationType,
  SliceResult,
  ToolDef,
} from '../types/cam';

export interface OpVisualStyle {
  label: string;
  hex: string;
  barBg: string;
  dotBg: string;
  chipActive: string;
  text: string;
}

/**
 * Consistent color palette shared across:
 * - Simulation timeline segments & boundary markers
 * - Operation visibility chips
 * - Stock simulation surface tags
 */
export const OP_VISUAL_STYLE: Record<OperationType, OpVisualStyle> = {
  facing: {
    label: 'Facing',
    hex: '#34d399',
    barBg: 'bg-emerald-500',
    dotBg: 'bg-emerald-400',
    chipActive: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200',
    text: 'text-emerald-300',
  },
  pocket: {
    label: 'Pocket',
    hex: '#22d3ee',
    barBg: 'bg-cyan-400',
    dotBg: 'bg-cyan-400',
    chipActive: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200',
    text: 'text-cyan-300',
  },
  bore: {
    label: 'Bore',
    hex: '#38bdf8',
    barBg: 'bg-sky-400',
    dotBg: 'bg-sky-400',
    chipActive: 'border-sky-500/50 bg-sky-500/15 text-sky-200',
    text: 'text-sky-300',
  },
  contour: {
    label: 'Contour',
    hex: '#c084fc',
    barBg: 'bg-fuchsia-400',
    dotBg: 'bg-fuchsia-400',
    chipActive: 'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-200',
    text: 'text-fuchsia-300',
  },
  chamfer: {
    label: 'Chamfer',
    hex: '#fbbf24',
    barBg: 'bg-amber-400',
    dotBg: 'bg-amber-400',
    chipActive: 'border-amber-500/50 bg-amber-500/15 text-amber-200',
    text: 'text-amber-300',
  },
};

export interface TimedSimMove extends SimMoveItem {
  opId: string;
  opName: string;
  opType: OperationType;
  /** 1-based index among all enabled operations in sliceResult */
  opOrderIndex: number;
  cumTime: number;
  duration: number;
}

export interface SimTimelineSegment {
  opId: string;
  opOrderIndex: number;
  opName: string;
  opType: OperationType;
  toolId: string;
  toolName: string;
  toolDiameter: number;
  startTime: number;
  endTime: number;
  durationSec: number;
  /** Normalized 0..1 positions along the active simulation timeline */
  startFrac: number;
  endFrac: number;
  startMoveIdx: number;
  endMoveIdx: number;
  /** True when this segment uses a different tool than the immediately preceding visible segment */
  isToolChangeBefore: boolean;
}

export interface BuiltSimTimeline {
  items: TimedSimMove[];
  segments: SimTimelineSegment[];
  totalDuration: number;
  visibleToolpaths: GeneratedOpToolpath[];
}

/**
 * Builds the synchronized move timeline and per-operation timeline segments for
 * ToolpathViewer, StockSimulationMesh, and SimulatorBar — respecting per-op visibility toggles!
 */
export function buildSimTimeline(
  sliceResult: SliceResult | null,
  tools: ToolDef[],
  hiddenOpIds: Record<string, true>
): BuiltSimTimeline {
  if (!sliceResult) {
    return { items: [], segments: [], totalDuration: 0, visibleToolpaths: [] };
  }

  const items: TimedSimMove[] = [];
  const rawSegments: Array<Omit<SimTimelineSegment, 'startFrac' | 'endFrac'>> = [];
  const visibleToolpaths: GeneratedOpToolpath[] = [];

  let t = 0;
  let prevToolId: string | null = null;

  sliceResult.toolpaths.forEach((tp, idx) => {
    if (hiddenOpIds[tp.operationId]) return;
    if (tp.moves.length === 0) return;

    visibleToolpaths.push(tp);
    const tool = tools.find((tl) => tl.id === tp.toolId) ?? tools[0];
    const opTag = OP_TAG_CODE[tp.operationType] ?? 2;
    const startTime = t;
    const startMoveIdx = items.length;

    for (const m of tp.moves) {
      const len = Math.hypot(
        m.to[0] - m.from[0],
        m.to[1] - m.from[1],
        m.to[2] - m.from[2]
      );
      const speedMmSec = (m.kind === 'rapid' ? 3000 : Math.max(50, m.feedRate)) / 60;
      const dur = len / speedMmSec;
      items.push({
        move: m,
        tool,
        opTag,
        opId: tp.operationId,
        opName: tp.operationName,
        opType: tp.operationType,
        opOrderIndex: idx + 1,
        cumTime: t,
        duration: dur,
      });
      t += dur;
    }

    const endMoveIdx = items.length - 1;
    rawSegments.push({
      opId: tp.operationId,
      opOrderIndex: idx + 1,
      opName: tp.operationName,
      opType: tp.operationType,
      toolId: tp.toolId,
      toolName: tp.toolName,
      toolDiameter: tp.toolDiameter,
      startTime,
      endTime: t,
      durationSec: Math.max(0, t - startTime),
      startMoveIdx,
      endMoveIdx,
      isToolChangeBefore: prevToolId !== null && prevToolId !== tp.toolId,
    });
    prevToolId = tp.toolId;
  });

  const totalDuration = Math.max(t, 0.001);
  const segments: SimTimelineSegment[] = rawSegments.map((s) => ({
    ...s,
    startFrac: s.startTime / totalDuration,
    endFrac: s.endTime / totalDuration,
  }));

  return { items, segments, totalDuration, visibleToolpaths };
}

/**
 * Finds the active segment & move at normalized progress `p` in [0, 1].
 */
export function findActiveAtProgress(
  timeline: BuiltSimTimeline,
  progress: number
): {
  moveIndex: number;
  moveFrac: number;
  item: TimedSimMove | null;
  segment: SimTimelineSegment | null;
} {
  const { items, segments, totalDuration } = timeline;
  if (items.length === 0) {
    return { moveIndex: 0, moveFrac: 0, item: null, segment: null };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const targetTime = clamped * totalDuration;

  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (items[mid].cumTime <= targetTime) lo = mid;
    else hi = mid - 1;
  }

  const active = items[lo];
  const moveFrac =
    active.duration > 1e-6
      ? Math.max(0, Math.min(1, (targetTime - active.cumTime) / active.duration))
      : 1;

  const segment =
    segments.find((seg) => lo >= seg.startMoveIdx && lo <= seg.endMoveIdx) ??
    segments[segments.length - 1] ??
    null;

  return { moveIndex: lo, moveFrac, item: active, segment };
}
