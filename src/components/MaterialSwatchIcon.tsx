import { useId } from 'react';
import type { MaterialDef } from '../types/cam';

function adjustHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Fusion 360–inspired 3D isometric material block swatch icon!
 * Visually renders brushed aluminum/brass, hardwood oak grain, multi-ply birch plywood,
 * speckled MDF, satin plastic/acrylic, or woven carbon fiber right inside a 3D cube.
 */
export function MaterialSwatchIcon({
  material,
  size = 32,
  className = '',
}: {
  material: Pick<MaterialDef, 'name' | 'color' | 'secondaryColor' | 'texture'>;
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const base = material.color || '#a1a1aa';
  const dark = material.secondaryColor || adjustHex(base, 0.68);
  const topLight = adjustHex(base, 1.18);
  const topMid = adjustHex(base, 1.02);
  const leftShade = adjustHex(base, 0.84);
  const rightShade = adjustHex(base, 0.62);

  // Isometric cube geometry inside 64×64 viewBox
  // Top diamond: (32,6) -> (56,19) -> (32,32) -> (8,19)
  // Left face:   (8,19) -> (32,32) -> (32,58) -> (8,45)
  // Right face:  (32,32) -> (56,19) -> (56,45) -> (32,58)
  const topPoly = '32,6 56,19 32,32 8,19';
  const leftPoly = '8,19 32,32 32,58 8,45';
  const rightPoly = '32,32 56,19 56,45 32,58';

  const clipTop = `ct-${uid}`;
  const clipLeft = `cl-${uid}`;
  const clipRight = `cr-${uid}`;
  const gradTop = `gt-${uid}`;
  const gradLeft = `gl-${uid}`;
  const gradRight = `gr-${uid}`;
  const patWeave = `pw-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 select-none ${className}`}
      aria-label={material.name}
    >
      <defs>
        <clipPath id={clipTop}>
          <polygon points={topPoly} />
        </clipPath>
        <clipPath id={clipLeft}>
          <polygon points={leftPoly} />
        </clipPath>
        <clipPath id={clipRight}>
          <polygon points={rightPoly} />
        </clipPath>

        {/* Metallic / Satin directional face gradients */}
        <linearGradient id={gradTop} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={topLight} />
          <stop offset="50%" stopColor={material.texture === 'brushed-metal' ? '#ffffff' : topMid} stopOpacity={material.texture === 'brushed-metal' ? 0.85 : 1} />
          <stop offset="100%" stopColor={base} />
        </linearGradient>

        <linearGradient id={gradLeft} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={leftShade} />
          <stop offset="100%" stopColor={adjustHex(base, 0.72)} />
        </linearGradient>

        <linearGradient id={gradRight} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={rightShade} />
          <stop offset="100%" stopColor={adjustHex(base, 0.48)} />
        </linearGradient>

        {material.texture === 'carbon-weave' && (
          <pattern id={patWeave} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
            <rect width="8" height="8" fill={dark} />
            <rect x="0" y="0" width="4" height="4" fill={base} />
            <rect x="4" y="4" width="4" height="4" fill={adjustHex(base, 1.25)} />
          </pattern>
        )}
      </defs>

      {/* Subtle ambient shadow */}
      <ellipse cx="32" cy="59" rx="20" ry="3.5" fill="#000000" fillOpacity="0.35" />

      {/* Base Cube Faces */}
      <polygon
        points={topPoly}
        fill={material.texture === 'carbon-weave' ? `url(#${patWeave})` : `url(#${gradTop})`}
      />
      <polygon
        points={leftPoly}
        fill={material.texture === 'carbon-weave' ? `url(#${patWeave})` : `url(#${gradLeft})`}
      />
      <polygon
        points={rightPoly}
        fill={material.texture === 'carbon-weave' ? `url(#${patWeave})` : `url(#${gradRight})`}
      />

      {/* Darkening overlays on Carbon Weave left/right for 3D depth */}
      {material.texture === 'carbon-weave' && (
        <>
          <polygon points={leftPoly} fill="#000000" fillOpacity="0.28" />
          <polygon points={rightPoly} fill="#000000" fillOpacity="0.52" />
        </>
      )}

      {/* Texture Overlays */}
      {material.texture === 'brushed-metal' && (
        <>
          <g clipPath={`url(#${clipTop})`} stroke="#ffffff" strokeOpacity="0.32" strokeWidth="0.8">
            <line x1="10" y1="15" x2="54" y2="15" />
            <line x1="8" y1="19" x2="56" y2="19" />
            <line x1="12" y1="23" x2="52" y2="23" />
            <line x1="16" y1="27" x2="48" y2="27" />
          </g>
          <g clipPath={`url(#${clipLeft})`} stroke="#ffffff" strokeOpacity="0.18" strokeWidth="0.9">
            <line x1="6" y1="26" x2="34" y2="41" />
            <line x1="6" y1="33" x2="34" y2="48" />
            <line x1="6" y1="40" x2="34" y2="55" />
          </g>
          <g clipPath={`url(#${clipRight})`} stroke="#000000" strokeOpacity="0.16" strokeWidth="0.9">
            <line x1="30" y1="39" x2="58" y2="24" />
            <line x1="30" y1="46" x2="58" y2="31" />
            <line x1="30" y1="53" x2="58" y2="38" />
          </g>
        </>
      )}

      {material.texture === 'wood-grain' && (
        <>
          <g clipPath={`url(#${clipTop})`} fill="none" stroke={dark} strokeOpacity="0.55" strokeWidth="1.3">
            <path d="M 10 18 Q 24 14 38 18 T 56 17" />
            <path d="M 12 23 Q 28 19 42 24 T 54 22" />
            <path d="M 18 12 Q 32 10 46 13" />
            <path d="M 20 28 Q 32 25 45 28" />
          </g>
          <g clipPath={`url(#${clipLeft})`} fill="none" stroke={dark} strokeOpacity="0.5" strokeWidth="1.2">
            <path d="M 8 25 Q 20 33 32 37" />
            <path d="M 8 33 Q 20 39 32 45" />
            <path d="M 8 40 Q 20 47 32 52" />
          </g>
          <g clipPath={`url(#${clipRight})`} fill="none" stroke={dark} strokeOpacity="0.45" strokeWidth="1.2">
            <path d="M 32 38 Q 44 33 56 26" />
            <path d="M 32 46 Q 44 41 56 34" />
            <path d="M 32 53 Q 44 47 56 41" />
          </g>
        </>
      )}

      {material.texture === 'plywood' && (
        <>
          {/* Light birch grain on top */}
          <g clipPath={`url(#${clipTop})`} fill="none" stroke={dark} strokeOpacity="0.3" strokeWidth="1">
            <path d="M 10 18 Q 32 14 54 20" />
            <path d="M 16 24 Q 34 21 50 25" />
          </g>
          {/* Iconic multi-ply edge veneer layers on left & right! */}
          <g clipPath={`url(#${clipLeft})`} stroke={dark} strokeOpacity="0.72" strokeWidth="2.1">
            <line x1="8" y1="24" x2="32" y2="37" />
            <line x1="8" y1="30" x2="32" y2="43" />
            <line x1="8" y1="36" x2="32" y2="49" />
            <line x1="8" y1="42" x2="32" y2="55" />
          </g>
          <g clipPath={`url(#${clipRight})`} stroke={dark} strokeOpacity="0.75" strokeWidth="2.1">
            <line x1="32" y1="37" x2="56" y2="24" />
            <line x1="32" y1="43" x2="56" y2="30" />
            <line x1="32" y1="49" x2="56" y2="36" />
            <line x1="32" y1="55" x2="56" y2="42" />
          </g>
        </>
      )}

      {material.texture === 'mdf' && (
        <g fill={dark} fillOpacity="0.45">
          <circle cx="24" cy="18" r="1" />
          <circle cx="36" cy="14" r="1.1" />
          <circle cx="42" cy="21" r="0.9" />
          <circle cx="29" cy="25" r="1" />
          <circle cx="16" cy="34" r="1" />
          <circle cx="24" cy="44" r="1.1" />
          <circle cx="44" cy="38" r="1" />
          <circle cx="39" cy="46" r="1" />
          <circle cx="50" cy="31" r="0.9" />
        </g>
      )}

      {material.texture === 'plastic-satin' && (
        <>
          {/* Glossy polymer specular highlight */}
          <polygon
            points="32,8 51,18.5 32,29 22,23.5"
            fill="#ffffff"
            fillOpacity="0.22"
          />
          <line
            x1="10"
            y1="20"
            x2="32"
            y2="32"
            stroke="#ffffff"
            strokeOpacity="0.55"
            strokeWidth="1.4"
          />
        </>
      )}

      {/* Crisp isometric cube wireframe highlights */}
      <polygon
        points="32,6 56,19 56,45 32,58 8,45 8,19"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.28"
        strokeWidth="1"
      />
      <polyline
        points="8,19 32,32 56,19"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.45"
        strokeWidth="1.1"
      />
      <line
        x1="32"
        y1="32"
        x2="32"
        y2="58"
        stroke="#000000"
        strokeOpacity="0.32"
        strokeWidth="1.1"
      />
    </svg>
  );
}
