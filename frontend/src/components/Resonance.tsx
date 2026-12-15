import { memo, useEffect, useRef, useState } from 'react';

// Each cross-section is a point and its spread vector. Interpolating along
// those vectors lets the staff twist through itself without a mesh or a GPU.
const score = [
  [-130, 338, 0, 130],
  [42, 383, 0, 225],
  [182, 61, 68, -62],
  [319, 98, 10, -27],
  [443, 131, -68, 16],
  [313, 258, -8, 68],
  [259, 188, 29, 8],
  [213, 129, 40, -6],
  [325, 62, 22, -12],
  [361, 193, 59, -18],
  [384, 278, 86, -18],
  [409, 329, 20, 0],
  [446, 338, 0, -12],
  [486, 345, -14, -12],
  [506, 220, -25, 6],
  [535, 179, 0, 19],
  [562, 217, 34, -5],
  [585, 345, 13, -9],
  [625, 338, 0, -12],
  [680, 326, -24, -3],
  [688, 197, -85, -35],
  [720, 147, -32, -18],
  [782, 43, -24, 12],
  [861, 119, -40, 29],
  [816, 182, 14, 12],
  [755, 267, 16, -91],
  [647, 109, 25, 49],
  [788, 76, 12, 27],
  [910, 46, 25, -136],
  [940, 362, 0, 178],
  [1220, 151, 0, 110],
];
const silk = [
  [-110, 215, 0, 80],
  [170, 92, 0, -170],
  [220, 493, 80, -146],
  [513, 305, 0, 18],
  [790, 125, -40, 185],
  [856, 461, 80, -170],
  [1190, 256, 0, 150],
];
function curve(points: number[][], t: number) {
  return points
    .map(
      ([x, y, dx, dy], i) =>
        `${i === 0 ? 'M' : i === 1 ? 'C' : ''}${(x + dx * t).toFixed(1)} ${(y + dy * t).toFixed(1)}`,
    )
    .join(' ');
}
const lines = Array.from({ length: 41 }, (_, i) => curve(score, (i - 20) / 20));
const threads = Array.from({ length: 34 }, (_, i) => curve(silk, (i - 17) / 17));
// The bloom sits on the W's central peak; the glint layers share one centre there.
const APEX = { x: 535, y: 179 };

export const Resonance = memo(function Resonance() {
  const ref = useRef<SVGSVGElement>(null);
  const coreRef = useRef<SVGPathElement>(null);
  const [apex, setApex] = useState(48);
  useEffect(() => {
    const svg = ref.current;
    const stage = svg?.closest<HTMLElement>('.auth-entry');
    if (!svg || !stage || !window.matchMedia) return;
    const active = matchMedia('(pointer:fine) and (prefers-reduced-motion:no-preference)');
    const move = (e: PointerEvent) => {
      if (!active.matches) return;
      const x = e.clientX / window.innerWidth - 0.5,
        y = e.clientY / window.innerHeight - 0.5;
      svg.style.setProperty('--rx', `${x * 20}px`);
      svg.style.setProperty('--ry', `${y * 15}px`);
    };
    const reset = () => {
      svg.style.removeProperty('--rx');
      svg.style.removeProperty('--ry');
    };
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerleave', reset);
    active.addEventListener?.('change', reset);
    return () => {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerleave', reset);
      active.removeEventListener?.('change', reset);
    };
  }, []);
  // Measure where the central peak falls along the staff path so the still state
  // and the travelling light agree on one shared centre.
  useEffect(() => {
    const path = coreRef.current;
    if (!path || typeof path.getTotalLength !== 'function') return;
    const total = path.getTotalLength();
    if (!total) return;
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i <= 200; i += 1) {
      const point = path.getPointAtLength((total * i) / 200);
      const distance = Math.hypot(point.x - APEX.x, point.y - APEX.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    setApex(Math.round((best / 200) * 100));
  }, []);

  return (
    <svg
      ref={ref}
      className="res-score"
      viewBox="0 0 1070 430"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ '--res-apex': apex } as React.CSSProperties}
    >
      <defs>
        <linearGradient id="res-brass">
          <stop stopColor="#3e9881" />
          <stop offset=".22" stopColor="#c28e47" />
          <stop offset=".31" stopColor="#fff5cd" />
          <stop offset=".39" stopColor="#b68340" />
          <stop offset=".5" stopColor="#ffe1a4" />
          <stop offset=".59" stopColor="#fff9db" />
          <stop offset=".71" stopColor="#c59249" />
          <stop offset=".78" stopColor="#ffefc0" />
          <stop offset="1" stopColor="#298570" />
        </linearGradient>
        <linearGradient id="res-jade">
          <stop stopColor="#227d69" />
          <stop offset=".36" stopColor="#71f5c1" />
          <stop offset=".59" stopColor="#147c67" />
          <stop offset=".82" stopColor="#8bf6c6" />
          <stop offset="1" stopColor="#194d4a" />
        </linearGradient>
        <radialGradient id="res-glow">
          <stop stopColor="#fffce3" />
          <stop offset=".09" stopColor="#ffd289" stopOpacity=".88" />
          <stop offset=".32" stopColor="#ffc571" stopOpacity=".22" />
          <stop offset="1" stopColor="#ffc571" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="res-silk" stroke="url(#res-jade)">
        {threads.map((d, i) => (
          <path key={i} d={d} opacity={0.07 + i / 340} strokeWidth={i % 8 === 0 ? 1.2 : 0.7} />
        ))}
      </g>
      <g className="res-engraving">
        <g className="res-rise" stroke="url(#res-brass)">
          {lines.map((d, i) => (
            <path key={i} d={d} opacity={i % 10 === 0 ? 0.98 : 0.15} strokeWidth={i % 10 === 0 ? 1.65 : 0.62} />
          ))}
          <path
            ref={coreRef}
            d={lines[20]}
            pathLength="100"
            className="res-light res-light--halo"
            stroke="#ffd289"
            strokeWidth="7"
          />
          <path d={lines[20]} pathLength="100" className="res-light res-light--core" stroke="#fffbdf" strokeWidth="3" />
          <path
            d={lines[20]}
            pathLength="100"
            className="res-light res-light--spark"
            stroke="#fffce3"
            strokeWidth="1.4"
          />
        </g>
        {[
          [318, 98],
          [535, 179],
          [626, 338],
          [815, 182],
        ].map(([x, y], i) => (
          <g key={x} transform={`translate(${x},${y})`}>
            <circle className={i === 1 ? 'res-bloom' : undefined} r={i === 1 ? 65 : 34} fill="url(#res-glow)" />
            <path d="M-18 0Q0 1 0 -24Q1 0 18 0Q0 1 0 24Q-1 0 -18 0" fill="#fffae1" />
          </g>
        ))}
      </g>
    </svg>
  );
});
