"use client";

/**
 * Sculptural fin-ribbon wave, generated in code as SVG.
 * ~110 thin vertical blades, each with a shadow face and a lit face,
 * shaded plum -> lavender -> sage -> cream toward the crest so it
 * reads as a pre-rendered 3D ribbon without any WebGL cost.
 */

type RGB = [number, number, number];

const STOPS: { at: number; rgb: RGB }[] = [
  { at: 0, rgb: [43, 30, 56] }, // deep plum shadow
  { at: 0.38, rgb: [96, 74, 122] }, // plum-lavender
  { at: 0.62, rgb: [165, 139, 191] }, // lavenderDeep
  { at: 0.82, rgb: [181, 199, 163] }, // sageLight
  { at: 1, rgb: [246, 243, 238] }, // cream crest
];

function ramp(t: number): RGB {
  const clamped = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) {
    if (clamped <= STOPS[i].at) {
      const prev = STOPS[i - 1];
      const span = STOPS[i].at - prev.at;
      const k = span === 0 ? 0 : (clamped - prev.at) / span;
      return [
        Math.round(prev.rgb[0] + (STOPS[i].rgb[0] - prev.rgb[0]) * k),
        Math.round(prev.rgb[1] + (STOPS[i].rgb[1] - prev.rgb[1]) * k),
        Math.round(prev.rgb[2] + (STOPS[i].rgb[2] - prev.rgb[2]) * k),
      ];
    }
  }
  return STOPS[STOPS.length - 1].rgb;
}

function css(rgb: RGB, scale = 1) {
  return `rgb(${Math.round(rgb[0] * scale)},${Math.round(rgb[1] * scale)},${Math.round(rgb[2] * scale)})`;
}

/** Height profile 0..1 across the ribbon: low left, cream crest near centre, dip, rise right. */
function profile(u: number) {
  const crest = Math.exp(-Math.pow((u - 0.46) / 0.24, 2));
  const right = 0.58 * Math.exp(-Math.pow((u - 0.94) / 0.26, 2));
  const left = 0.26 * Math.exp(-Math.pow((u - 0.0) / 0.2, 2));
  const ripple = 0.012 * Math.sin(u * Math.PI * 7);
  return Math.min(1, 0.2 + 0.8 * crest + right + left + ripple);
}

export default function Ribbon({
  className,
  paused = false,
  height = 300,
}: {
  className?: string;
  paused?: boolean;
  height?: number;
}) {
  const W = 1440;
  const H = 320;
  const fins = 112;
  const step = W / fins;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
      style={{ height, width: "100%", display: "block" }}
    >
      <defs>
        <linearGradient id="ribbon-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="45%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.62" />
        </linearGradient>
      </defs>
      {Array.from({ length: fins }, (_, i) => {
        const u = i / (fins - 1);
        const x = i * step;
        const hgt = profile(u) * (H - 26);
        const top = H - hgt;
        const slant = 6 + profile(u) * 6;
        const base = 0.06 + Math.pow(profile(u), 1.7) * 0.86;
        const lit = ramp(base + 0.07);
        const shadow = ramp(base - 0.09);
        const midX = x + step * 0.52;
        return (
          <g
            key={i}
            className={paused ? undefined : "ribbon-fin"}
            style={{ animationDelay: `${(i % 28) * 0.14}s` }}
          >
            {/* shadow face */}
            <polygon
              points={`${x},${top + slant} ${midX},${top} ${midX},${H} ${x},${H}`}
              fill={css(shadow, 0.94)}
            />
            {/* lit face */}
            <polygon
              points={`${midX},${top} ${x + step + 1},${top + slant * 0.72} ${x + step + 1},${H} ${midX},${H}`}
              fill={css(lit)}
            />
            {/* crest highlight edge */}
            <line x1={midX} y1={top} x2={x + step + 1} y2={top + slant * 0.72} stroke={css(ramp(Math.min(1, profile(u) + 0.25)))} strokeWidth="1.1" opacity="0.8" />
          </g>
        );
      })}
      <rect x="0" y="0" width={W} height={H} fill="url(#ribbon-fade)" />
    </svg>
  );
}
