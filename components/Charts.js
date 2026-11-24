// Simple SVG/CSS charts (no libraries, rendered on the server)
export function Donut({ slices, big, small }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  const r = 54, C = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg viewBox="0 0 140 140" className="donut" role="img" aria-label={slices.map((s) => `${s.label} ${s.value}`).join(', ')}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="#ece9fb" strokeWidth="18" />
      {total > 0 && slices.filter((s) => s.value > 0).map((s) => {
        const len = (s.value / total) * C;
        const el = <circle key={s.label} cx="70" cy="70" r={r} fill="none" stroke={s.color} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />;
        off += len;
        return el;
      })}
      <text x="70" y="68" textAnchor="middle" fontSize="26" fontWeight="800" fill="#1b2430">{big}</text>
      <text x="70" y="86" textAnchor="middle" fontSize="10.5" fill="#5d6b7a">{small}</text>
    </svg>
  );
}

export function Legend({ slices }) {
  return (
    <ul className="legend-list">
      {slices.map((s) => <li key={s.label}><i style={{ background: s.color }} />{s.label}<b>{s.value}</b></li>)}
    </ul>
  );
}

export function StackedBars({ days, data, colors }) {
  const W = 720, H = 210, padL = 28, padB = 24, top = 10;
  const totals = days.map((d) => (data[d]?.P || 0) + (data[d]?.H || 0) + (data[d]?.A || 0));
  const dn = (d) => parseInt(String(d).slice(8), 10);
  const max = Math.max(1, ...totals);
  const bw = (W - padL) / days.length;
  const y = (v) => ((H - padB - top) * v) / max;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="bars" role="img" aria-label="Daily attendance for the month">
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={padL} x2={W} y1={H - padB - y(max * f)} y2={H - padB - y(max * f)} stroke="#ece9fb" /><text x="0" y={H - padB - y(max * f) + 4} fontSize="10" fill="#8a94a6">{Math.round(max * f)}</text></g>)}
      {days.map((d, i) => {
        let acc = 0;
        return (
          <g key={d}>
            {[['A', colors.A], ['H', colors.H], ['P', colors.P]].map(([k, c]) => {
              const v = data[d]?.[k] || 0; if (!v) return null;
              const rect = <rect key={k} x={padL + i * bw + 2} width={Math.max(2, bw - 4)} y={H - padB - y(acc + v)} height={y(v)} rx="2" fill={c}><title>{`${d}: ${k} ${v}`}</title></rect>;
              acc += v; return rect;
            })}
            {(i === 0 || dn(d) % 5 === 0) && <text x={padL + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#8a94a6">{dn(d)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function HBars({ rows, colors }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.length === 0 && <p className="off">Nothing to show yet.</p>}
      {rows.map((r, i) => (
        <div key={r.label} className="hrow">
          <span className="hl">{r.label}</span>
          <span className="ht"><span style={{ width: `${(r.value / max) * 100}%`, background: colors[i % colors.length] }} /></span>
          <b>{r.value}</b>
        </div>
      ))}
    </div>
  );
}
