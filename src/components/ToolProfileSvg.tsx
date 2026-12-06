import type { ToolDef } from '../types/cam';

/**
 * Renders a crisp, live-updating CAD technical side-profile SVG of any CNC cutter type
 * (Flat, Ball, Bull, Chamfer/V-Bit, Tapered, Corner Rounding, Slot/T-Slot, Twist Drill).
 */
export function ToolProfileSvg({ tool }: { tool: ToolDef }) {
  const cx = 110;
  const topY = 18;
  const botY = 182;
  const totalH = botY - topY;

  const oal = Math.max(20, tool.overallLength || 55);
  const loc = Math.min(oal - 8, Math.max(4, tool.fluteLength || 18));
  const maxDia = Math.max(tool.diameter, tool.shankDiameter, 4);

  // Scale uniformly so cutter fits nicely in 220×200 SVG
  const scaleY = (totalH - 12) / oal;
  const scaleX = Math.min(scaleY * 1.4, 62 / maxDia);
  const s = Math.min(scaleX, scaleY * 1.6);

  const shankR = (tool.shankDiameter / 2) * s;
  const cutR = (tool.diameter / 2) * s;
  const locPx = Math.max(18, Math.min(totalH * 0.68, loc * scaleY));
  const fluteTopY = botY - locPx;

  // Build cutting body polygon/path (right half mirrored to left)
  const buildCutterPath = (): string => {
    switch (tool.type) {
      case 'flat-endmill':
        return `M ${cx - cutR} ${fluteTopY} L ${cx - cutR} ${botY} L ${cx + cutR} ${botY} L ${cx + cutR} ${fluteTopY} Z`;

      case 'ball-endmill': {
        const r = cutR;
        const arcTop = Math.max(fluteTopY + 2, botY - r);
        return `M ${cx - r} ${fluteTopY} L ${cx - r} ${arcTop} A ${r} ${r} 0 0 0 ${cx + r} ${arcTop} L ${cx + r} ${fluteTopY} Z`;
      }

      case 'bull-endmill': {
        const rc = Math.min(cutR * 0.9, Math.max(2, (tool.cornerRadius ?? 0.5) * s));
        const flatR = cutR - rc;
        return [
          `M ${cx - cutR} ${fluteTopY}`,
          `L ${cx - cutR} ${botY - rc}`,
          `A ${rc} ${rc} 0 0 0 ${cx - flatR} ${botY}`,
          `L ${cx + flatR} ${botY}`,
          `A ${rc} ${rc} 0 0 0 ${cx + cutR} ${botY - rc}`,
          `L ${cx + cutR} ${fluteTopY}`,
          'Z',
        ].join(' ');
      }

      case 'chamfer': {
        const tipR = Math.min(cutR * 0.85, ((tool.tipDiameter ?? 0) / 2) * s);
        const halfRad = (((tool.includedAngle ?? 90) / 2) * Math.PI) / 180;
        const coneH = Math.min(
          locPx,
          Math.max(8, (cutR - tipR) / Math.max(0.15, Math.tan(halfRad)))
        );
        const shoulderY = botY - coneH;
        return [
          `M ${cx - cutR} ${fluteTopY}`,
          `L ${cx - cutR} ${shoulderY}`,
          `L ${cx - tipR} ${botY}`,
          `L ${cx + tipR} ${botY}`,
          `L ${cx + cutR} ${shoulderY}`,
          `L ${cx + cutR} ${fluteTopY}`,
          'Z',
        ].join(' ');
      }

      case 'tapered': {
        const tipR = Math.min(cutR * 0.85, Math.max(1.5, ((tool.tipDiameter ?? 1.5) / 2) * s));
        const rc = Math.min(tipR, (tool.cornerRadius ?? tipR / s) * s);
        const arcTop = botY - rc;
        return [
          `M ${cx - cutR} ${fluteTopY}`,
          `L ${cx - tipR} ${arcTop}`,
          rc > 1
            ? `A ${rc} ${rc} 0 0 0 ${cx + tipR} ${arcTop}`
            : `L ${cx + tipR} ${botY}`,
          `L ${cx + cutR} ${fluteTopY}`,
          'Z',
        ].join(' ');
      }

      case 'roundover': {
        const pilotR = Math.min(cutR * 0.75, Math.max(4, ((tool.tipDiameter ?? 6) / 2) * s));
        const rc = Math.max(5, Math.min(cutR - pilotR, (tool.cornerRadius ?? 2) * s));
        const pilotH = Math.min(14, locPx * 0.35);
        const filletBotY = botY - pilotH;
        const filletTopY = Math.max(fluteTopY + 2, filletBotY - rc);
        return [
          `M ${cx - cutR} ${fluteTopY}`,
          `L ${cx - cutR} ${filletTopY}`,
          // Concave quarter-round inward to pilot
          `A ${rc} ${rc} 0 0 1 ${cx - pilotR} ${filletBotY}`,
          `L ${cx - pilotR} ${botY}`,
          `L ${cx + pilotR} ${botY}`,
          `L ${cx + pilotR} ${filletBotY}`,
          `A ${rc} ${rc} 0 0 1 ${cx + cutR} ${filletTopY}`,
          `L ${cx + cutR} ${fluteTopY}`,
          'Z',
        ].join(' ');
      }

      case 'slot-cutter': {
        const neckR = Math.min(cutR * 0.75, Math.max(3, ((tool.neckDiameter ?? 5) / 2) * s));
        const discH = Math.max(8, Math.min(locPx * 0.55, (tool.cutterHeight ?? 3) * scaleY * 1.8));
        const discTopY = botY - discH;
        return [
          `M ${cx - neckR} ${fluteTopY}`,
          `L ${cx - neckR} ${discTopY}`,
          `L ${cx - cutR} ${discTopY}`,
          `L ${cx - cutR} ${botY}`,
          `L ${cx + cutR} ${botY}`,
          `L ${cx + cutR} ${discTopY}`,
          `L ${cx + neckR} ${discTopY}`,
          `L ${cx + neckR} ${fluteTopY}`,
          'Z',
        ].join(' ');
      }

      case 'drill': {
        const halfRad = (((tool.includedAngle ?? 118) / 2) * Math.PI) / 180;
        const tipH = Math.min(locPx * 0.45, cutR / Math.max(0.25, Math.tan(halfRad)));
        const shoulderY = botY - tipH;
        return [
          `M ${cx - cutR} ${fluteTopY}`,
          `L ${cx - cutR} ${shoulderY}`,
          `L ${cx} ${botY}`,
          `L ${cx + cutR} ${shoulderY}`,
          `L ${cx + cutR} ${fluteTopY}`,
          'Z',
        ].join(' ');
      }
    }
  };

  const cutterPath = buildCutterPath();

  return (
    <svg
      viewBox="0 0 220 205"
      className="w-full h-full max-h-[190px] select-none"
      aria-label={`${tool.name} profile`}
    >
      <defs>
        <linearGradient id="shankGrad" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#52525b" />
          <stop offset="35%" stopColor="#a1a1aa" />
          <stop offset="65%" stopColor="#71717a" />
          <stop offset="100%" stopColor="#3f3f46" />
        </linearGradient>
        <linearGradient id="fluteGrad" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="40%" stopColor="#38bdf8" />
          <stop offset="75%" stopColor="#0369a1" />
          <stop offset="100%" stopColor="#0c4a6e" />
        </linearGradient>
      </defs>

      {/* Centerline */}
      <line
        x1={cx}
        y1={8}
        x2={cx}
        y2={195}
        stroke="#27272a"
        strokeWidth="1"
        strokeDasharray="4 3"
      />

      {/* Shank */}
      <rect
        x={cx - shankR}
        y={topY}
        width={shankR * 2}
        height={Math.max(8, fluteTopY - topY)}
        fill="url(#shankGrad)"
        stroke="#71717a"
        strokeWidth="1"
      />

      {/* Taper collar if shank != cutter */}
      {Math.abs(shankR - cutR) > 1.5 && tool.type !== 'slot-cutter' && (
        <polygon
          points={`${cx - shankR},${fluteTopY - 4} ${cx + shankR},${fluteTopY - 4} ${cx + cutR},${fluteTopY} ${cx - cutR},${fluteTopY}`}
          fill="#52525b"
        />
      )}

      {/* Cutting body */}
      <path d={cutterPath} fill="url(#fluteGrad)" stroke="#7dd3fc" strokeWidth="1.2" />

      {/* Decorative flute lines */}
      {tool.type !== 'slot-cutter' && (
        <>
          <line
            x1={cx - cutR * 0.5}
            y1={fluteTopY + 6}
            x2={cx + cutR * 0.4}
            y2={Math.min(botY - 6, fluteTopY + locPx * 0.5)}
            stroke="#082f49"
            strokeWidth="1.2"
            strokeOpacity="0.45"
          />
          <line
            x1={cx - cutR * 0.45}
            y1={fluteTopY + locPx * 0.4}
            x2={cx + cutR * 0.35}
            y2={botY - 6}
            stroke="#082f49"
            strokeWidth="1.2"
            strokeOpacity="0.45"
          />
        </>
      )}

      {/* Diameter dimension */}
      <line x1={cx - cutR} y1={botY + 11} x2={cx + cutR} y2={botY + 11} stroke="#38bdf8" strokeWidth="1" />
      <line x1={cx - cutR} y1={botY + 4} x2={cx - cutR} y2={botY + 14} stroke="#38bdf8" strokeWidth="0.8" />
      <line x1={cx + cutR} y1={botY + 4} x2={cx + cutR} y2={botY + 14} stroke="#38bdf8" strokeWidth="0.8" />
      <text
        x={cx}
        y={botY + 21}
        textAnchor="middle"
        fill="#7dd3fc"
        fontSize="10"
        fontFamily="monospace"
      >
        Ø{tool.diameter}mm
      </text>

      {/* LOC dimension */}
      <line x1={cx + Math.max(cutR, shankR) + 14} y1={fluteTopY} x2={cx + Math.max(cutR, shankR) + 14} y2={botY} stroke="#a1a1aa" strokeWidth="0.9" />
      <text
        x={cx + Math.max(cutR, shankR) + 18}
        y={(fluteTopY + botY) / 2 + 3}
        fill="#a1a1aa"
        fontSize="9"
        fontFamily="monospace"
      >
        LOC {tool.fluteLength}
      </text>

      {/* Shank callout */}
      <text
        x={cx - Math.max(cutR, shankR) - 10}
        y={topY + 14}
        textAnchor="end"
        fill="#71717a"
        fontSize="9"
        fontFamily="monospace"
      >
        Shank Ø{tool.shankDiameter}
      </text>

      {/* Angle / Radius callout */}
      {(tool.type === 'chamfer' || tool.type === 'drill') && (
        <text
          x={cx - Math.max(cutR, shankR) - 10}
          y={botY - 6}
          textAnchor="end"
          fill="#fbbf24"
          fontSize="10"
          fontFamily="monospace"
        >
          {tool.includedAngle ?? 90}°
        </text>
      )}
      {(tool.type === 'bull-endmill' || tool.type === 'roundover') && (
        <text
          x={cx - Math.max(cutR, shankR) - 10}
          y={botY - 6}
          textAnchor="end"
          fill="#fbbf24"
          fontSize="10"
          fontFamily="monospace"
        >
          R{tool.cornerRadius ?? 1}
        </text>
      )}
      {tool.type === 'tapered' && (
        <text
          x={cx - Math.max(cutR, shankR) - 10}
          y={botY - 6}
          textAnchor="end"
          fill="#fbbf24"
          fontSize="10"
          fontFamily="monospace"
        >
          {tool.taperAngle ?? 5.4}°/side
        </text>
      )}
    </svg>
  );
}
