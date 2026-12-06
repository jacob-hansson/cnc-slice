import type { ExtractedFeature, Point2D, SelectableEdge } from '../types/cam';

function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function polylineLength(pts: Point2D[], closed: boolean): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += dist2D(pts[i], pts[i + 1]);
  }
  if (closed && pts.length > 2) {
    len += dist2D(pts[pts.length - 1], pts[0]);
  }
  return len;
}

/**
 * Splits a closed 2D polygon into Fusion-style clickable CAD edges:
 * - Circular bores stay as 1 smooth closed loop
 * - Polygons split cleanly at sharp corners (>20°) AND at straight-to-fillet-arc transitions,
 *   so you can pick ONE straight side of a plate/pocket, string multiple edges together,
 *   or toggle Chain Selection to pick the entire closed loop in one click!
 */
export function extractSelectableEdges(features: ExtractedFeature[]): SelectableEdge[] {
  const allEdges: SelectableEdge[] = [];

  for (const feat of features) {
    const chainId = `chain-${feat.id}`;
    const poly = feat.outer;
    if (poly.length < 3) continue;

    // Circular features (bearing seats, bolt holes) -> single smooth selectable loop
    if (feat.circle) {
      const closedPts = [...poly, poly[0]];
      const len = Math.round(polylineLength(poly, true) * 10) / 10;
      allEdges.push({
        id: `${feat.id}-edge-0`,
        featureId: feat.id,
        chainId,
        featureKind: feat.kind,
        featureName: feat.name,
        edgeIndexInChain: 0,
        chainEdgeCount: 1,
        points: closedPts,
        topZ: feat.topZ,
        bottomZ: feat.bottomZ,
        isThrough: feat.isThrough,
        isClosedLoop: true,
        lengthMm: len,
        label: `Ø${feat.circle.diameter.toFixed(1)}mm Circle (${len}mm)`,
      });
      continue;
    }

    const n = poly.length;
    const segLens: number[] = [];
    const segAngles: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      segLens.push(dist2D(a, b));
      segAngles.push(Math.atan2(b.y - a.y, b.x - a.x));
    }

    // Classify each segment as "long straight" (>5.5mm) vs "curve/fillet step"
    const isLongStraight = segLens.map((l) => l >= 5.5);

    // Find split vertex indices where direction jumps sharply OR straight meets fillet arc
    const splitIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      const prevSeg = (i - 1 + n) % n;
      const curSeg = i;
      let dAng = segAngles[curSeg] - segAngles[prevSeg];
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      const absDeg = Math.abs((dAng * 180) / Math.PI);

      const sharpCorner = absDeg > 20;
      const straightArcTransition =
        isLongStraight[prevSeg] !== isLongStraight[curSeg];

      if (sharpCorner || straightArcTransition) {
        splitIndices.push(i);
      }
    }

    // If polygon has no corners (smooth organic closed loop), keep as 1 closed loop
    if (splitIndices.length <= 1) {
      const closedPts = [...poly, poly[0]];
      const len = Math.round(polylineLength(poly, true) * 10) / 10;
      allEdges.push({
        id: `${feat.id}-edge-0`,
        featureId: feat.id,
        chainId,
        featureKind: feat.kind,
        featureName: feat.name,
        edgeIndexInChain: 0,
        chainEdgeCount: 1,
        points: closedPts,
        topZ: feat.topZ,
        bottomZ: feat.bottomZ,
        isThrough: feat.isThrough,
        isClosedLoop: true,
        lengthMm: len,
        label: `${feat.name} Loop (${len}mm)`,
      });
      continue;
    }

    // Build individual edges between consecutive split vertices
    const edgeCount = splitIndices.length;
    for (let eIdx = 0; eIdx < edgeCount; eIdx++) {
      const startV = splitIndices[eIdx];
      const endV = splitIndices[(eIdx + 1) % edgeCount];
      const pts: Point2D[] = [];
      let v = startV;
      let guard = 0;
      while (guard <= n) {
        pts.push(poly[v]);
        if (v === endV && guard > 0) break;
        v = (v + 1) % n;
        guard++;
      }

      const len = Math.round(polylineLength(pts, false) * 10) / 10;
      const kindLabel = pts.length === 2 ? 'Edge' : 'Arc';
      allEdges.push({
        id: `${feat.id}-edge-${eIdx}`,
        featureId: feat.id,
        chainId,
        featureKind: feat.kind,
        featureName: feat.name,
        edgeIndexInChain: eIdx,
        chainEdgeCount: edgeCount,
        points: pts,
        topZ: feat.topZ,
        bottomZ: feat.bottomZ,
        isThrough: feat.isThrough,
        isClosedLoop: false,
        lengthMm: len,
        label: `${feat.kind === 'outer-contour' ? 'Outer' : 'Pocket'} ${kindLabel} #${eIdx + 1} (${len}mm)`,
      });
    }
  }

  return allEdges;
}

export interface StitchedEdgePath {
  closed: boolean;
  points: Point2D[];
  featureId: string;
  featureKind: ExtractedFeature['kind'];
  topZ: number;
  bottomZ: number;
  isThrough: boolean;
}

/**
 * Stitches a user's selected edges into either complete closed loops (when a full chain
 * is selected) or contiguous open polylines (when 1 or more partial sides are selected)!
 */
export function stitchSelectedEdges(
  allEdges: SelectableEdge[],
  selectedEdgeIds: string[]
): StitchedEdgePath[] {
  const selectedSet = new Set(selectedEdgeIds);
  const byChain = new Map<string, SelectableEdge[]>();

  for (const edge of allEdges) {
    if (!selectedSet.has(edge.id)) continue;
    const arr = byChain.get(edge.chainId);
    if (arr) arr.push(edge);
    else byChain.set(edge.chainId, [edge]);
  }

  const results: StitchedEdgePath[] = [];

  for (const [, edges] of byChain.entries()) {
    edges.sort((a, b) => a.edgeIndexInChain - b.edgeIndexInChain);
    const first = edges[0];

    // Case 1: Full closed chain selected!
    if (first.isClosedLoop || edges.length === first.chainEdgeCount) {
      const loopPts: Point2D[] = [];
      for (const e of edges) {
        const limit = e.isClosedLoop ? e.points.length - 1 : e.points.length - 1;
        for (let i = 0; i < limit; i++) {
          loopPts.push(e.points[i]);
        }
      }
      if (loopPts.length >= 3) {
        results.push({
          closed: true,
          points: loopPts,
          featureId: first.featureId,
          featureKind: first.featureKind,
          topZ: first.topZ,
          bottomZ: first.bottomZ,
          isThrough: first.isThrough,
        });
      }
      continue;
    }

    // Case 2: Partial subset of edges -> stitch contiguous runs (including wrap-around from last edge to edge 0!)
    const runs: SelectableEdge[][] = [];
    for (const e of edges) {
      const prevRun = runs[runs.length - 1];
      if (
        prevRun &&
        prevRun[prevRun.length - 1].edgeIndexInChain + 1 === e.edgeIndexInChain
      ) {
        prevRun.push(e);
      } else {
        runs.push([e]);
      }
    }

    // Merge wrap-around run if both edge (N-1) and edge 0 are selected!
    if (
      runs.length >= 2 &&
      runs[0][0].edgeIndexInChain === 0 &&
      runs[runs.length - 1][runs[runs.length - 1].length - 1].edgeIndexInChain ===
        first.chainEdgeCount - 1
    ) {
      const tail = runs.pop()!;
      runs[0] = [...tail, ...runs[0]];
    }

    for (const run of runs) {
      const pts: Point2D[] = [];
      run.forEach((e, rIdx) => {
        for (let i = rIdx === 0 ? 0 : 1; i < e.points.length; i++) {
          pts.push(e.points[i]);
        }
      });
      if (pts.length >= 2) {
        results.push({
          closed: false,
          points: pts,
          featureId: first.featureId,
          featureKind: first.featureKind,
          topZ: first.topZ,
          bottomZ: first.bottomZ,
          isThrough: first.isThrough,
        });
      }
    }
  }

  return results;
}
