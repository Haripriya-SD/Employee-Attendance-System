'use client';
import { useState } from 'react';

const W = 620, H = 230, PL = 34, PR = 14, PT = 18, PB = 28;

// Smooth curve through points (horizontal tangents, so it never overshoots).
function curve(pts) {
  return pts.reduce((d, p, i) => {
    if (i === 0) return `M${p.x},${p.y}`;
    const a = pts[i - 1], mx = (a.x + p.x) / 2;
    return `${d} C${mx},${a.y} ${mx},${p.y} ${p.x},${p.y}`;
  }, '');
}

export default function TrendChart({ data }) {
  const [hi, setHi] = useState(null);
  const n = data.length;
  const peak = Math.max(4, ...data.map((t) => t.p));
  const top = Math.ceil(peak / 4) * 4;
  const iw = W - PL - PR, ih = H - PT - PB, base = PT + ih;
  const pts = data.map((t, i) => ({
    x: n === 1 ? PL + iw / 2 : PL + (i * iw) / (n - 1),
    y: PT + ih * (1 - t.p / top),
    ...t,
  }));
  const line = curve(pts);
  const area = `${line} L${pts[n - 1].x},${base} L${pts[0].x},${base} Z`;
  const grid = [0, 1, 2, 3, 4].map((k) => ({ y: PT + (ih * k) / 4, v: Math.round(top - (top * k) / 4) }));

  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; });
    setHi(best);
  };
  const h = hi === null ? null : pts[hi];
  const label = (d) =>
    new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <div className="dx-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Present employees over the last 14 days">
        <defs>
          <linearGradient id="dxArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity=".38" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="dxLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#06b6d4" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
        </defs>
        {grid.map((g) => (
          <g key={g.y}>
            <line x1={PL} x2={W - PR} y1={g.y} y2={g.y} className="dx-grid-line" />
            <text x={PL - 8} y={g.y + 4} textAnchor="end" className="dx-axis">{g.v}</text>
          </g>
        ))}
        <path d={area} fill="url(#dxArea)" className="dx-area" />
        <path d={line} pathLength="1" className="dx-line" stroke="url(#dxLine)" />
        {h && <line x1={h.x} x2={h.x} y1={PT} y2={base} className="dx-guide" />}
        {pts.map((p, i) => (
          <circle key={p.d} cx={p.x} cy={p.y} r={hi === i ? 6 : 3.5} className="dx-dot"
            style={{ animationDelay: `${0.5 + i * 0.07}s` }} />
        ))}
        {pts.map((p, i) => (
          (n <= 8 || i % 2 === 0 || i === n - 1) && (
            <text key={'l' + p.d} x={p.x} y={H - 8} textAnchor="middle" className="dx-axis">{p.d.slice(8)}</text>
          )
        ))}
        <rect x="0" y="0" width={W} height={H} fill="transparent"
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHi(null)} />
      </svg>
      {h && (
        <div className="dx-tip" style={{ left: `${(h.x / W) * 100}%`, top: `${(h.y / H) * 100}%` }}>
          <b>{h.p}</b> present<br /><span>{label(h.d)}</span>
        </div>
      )}
    </div>
  );
}
