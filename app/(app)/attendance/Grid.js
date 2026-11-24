'use client';
import { memo, useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const OK_STATUS = ['active', 'on_notice', 'resigned'];
const dayOf = (d) => parseInt(d.slice(8), 10);
const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

function editable(emp, date, today, locked) {
  return OK_STATUS.includes(emp.status) && date >= emp.doj && (!emp.dol || date <= emp.dol) && date <= today && !locked?.[date];
}
const otValue = (v) => (v === 'P' ? 1 : /^[1-9]$/.test(v) ? Number(v) : 0);

const Row = memo(function Row({ emp, saved, locked, edit, dates, today, isOt, onSet }) {
  let p = 0, a = 0, h = 0, otDays = 0, otHrs = 0;
  const cells = dates.map((d) => {
    const val = edit?.[d] ?? saved?.[d] ?? '';
    if (isOt) { if (val && val !== 'A') { otDays++; otHrs += otValue(val); } }
    else if (val === 'P') p++; else if (val === 'A') a++; else if (val === 'H') h++;
    const cls = isOt ? (val === 'A' ? 'A' : val ? 'O' : '') : val;
    const wd = weekday(d);
    return (
      <td key={d} className={`${wd === 0 ? 'we' : ''}${d === today ? ' today' : ''}`}>
        <input className={`cell ${cls}${edit?.[d] ? ' dirty' : ''}${locked?.[d] ? ' locked' : ''}`} value={val} disabled={!editable(emp, d, today, locked)} maxLength={2}
          aria-label={`${emp.code} ${d}`} onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = e.target.value.toUpperCase().slice(-1);
            if (v === '' || (isOt ? /^[PA1-9]$/.test(v) : 'PAH'.includes(v))) onSet(emp.id, d, v);
          }} />
      </td>
    );
  });
  const color = `hsl(${hue(emp.code)} 62% 42%)`;
  return (
    <tr>
      <td className="c1"><b>{emp.code}</b></td>
      <td className="c2"><span className="av" style={{ background: color }} aria-hidden="true">{initials(emp.name)}</span>{emp.name}</td>
      <td className="c3">{emp.vendor ? <span className="chip">{emp.vendor}</span> : <span className="off">Direct</span>}</td>
      <td className="c4">{emp.shift || '—'}</td>
      {cells}
      {isOt ? <><td className="tot">{otDays}</td><td className="tot"><b>{otHrs}</b></td></> : <><td className="tot g">{p}</td><td className="tot r">{a}</td><td className="tot y">{h}</td><td className="tot"><b>{p + h / 2}</b></td></>}
    </tr>
  );
});

export default function Grid({ emps, saved, locked, dates, today, type }) {
  const router = useRouter();
  const toast = useToast();
  const isOt = type === 'overtime';
  const [edits, setEdits] = useState({});
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSet = useCallback((id, d, v) => {
    setEdits((prev) => {
      const mine = { ...(prev[id] || {}) };
      if (v === '' || v === (saved[id]?.[d] || '')) delete mine[d]; else mine[d] = v;
      const next = { ...prev };
      if (Object.keys(mine).length) next[id] = mine; else delete next[id];
      return next;
    });
  }, [saved]);

  const fillDay = (d) => { if (isOt) return; setEdits((prev) => {
    const next = { ...prev };
    for (const e of emps) if (editable(e, d, today, locked[e.id]) && !saved[e.id]?.[d] && !prev[e.id]?.[d]) next[e.id] = { ...(next[e.id] || {}), [d]: 'P' };
    return next;
  }); };

  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? emps.filter((e) => e.code.toLowerCase().includes(s) || e.name.toLowerCase().includes(s)) : emps;
  }, [emps, search]);
  const dirtyCount = Object.values(edits).reduce((n, o) => n + Object.keys(o).length, 0);

  async function save() {
    const changes = []; let fixes = 0;
    for (const [id, dd] of Object.entries(edits)) for (const [date, code] of Object.entries(dd)) {
      if (saved[id]?.[date]) fixes++;
      changes.push({ employee_id: id, date, code });
    }
    let reason = '';
    if (fixes) {
      reason = window.prompt(`${fixes} already-saved value(s) will be changed. Enter the reason (min 5 characters):`) || '';
      if (reason.trim().length < 5) return setMsg({ bad: true, text: 'Not saved: a reason is required for changes to saved values.' });
    }
    setBusy(true); setMsg(null);
    const res = await fetch(isOt ? '/api/overtime' : '/api/attendance', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes, reason }) });
    const data = await res.json();
    setBusy(false);
    if (res.ok) { setEdits({}); setMsg(null); toast.ok(data.saved ? `💾 ${isOt ? 'Overtime' : 'Attendance'} saved successfully! ${data.saved} entr${data.saved === 1 ? 'y' : 'ies'} ✨` : '👍 Everything was already up to date.'); router.refresh(); }
    else setMsg({ bad: true, text: data.error, details: data.details });
  }

  // month banner above the day numbers, e.g. OCT 2026 | NOV 2026
  const months = [];
  for (const d of dates) { const k = d.slice(0, 7); const last = months[months.length - 1]; if (last && last.k === k) last.n++; else months.push({ k, n: 1, label: `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` }); }

  return (
    <>
      <div className="savebar">
        <input placeholder="🔍 Search ID or name" value={search} onChange={(e) => setSearch(e.target.value)} style={{ minWidth: 240 }} aria-label="Search employees" />
        <span className="off">{shown.length} of {emps.length} employees</span>
        <span style={{ flex: 1 }} />
        {dirtyCount > 0 && <span className="tag warn">✏️ {dirtyCount} unsaved</span>}
        <button className="btn ghost" onClick={() => setEdits({})} disabled={!dirtyCount || busy}>Discard</button>
        <button className="btn" onClick={save} disabled={!dirtyCount || busy}>{busy ? 'Saving…' : '💾 Save'}</button>
      </div>
      {msg && (msg.bad ? (
        <div className="msg-bad" role="alert">{msg.text}
          {msg.details && <ul>{msg.details.slice(0, 6).map((x, i) => <li key={i}>{x.date}: {x.error}</li>)}</ul>}
        </div>
      ) : <div className="ok">{msg.text}</div>)}
      <div className="gridwrap">
        <table className="reg">
          <thead>
            <tr className="mrow">
              <th className="c1" rowSpan={2}>Emp Code</th><th className="c2" rowSpan={2}>Employee</th><th className="c3" rowSpan={2}>Contract</th><th className="c4" rowSpan={2}>Shift</th>
              {months.map((m) => <th key={m.k} colSpan={m.n} className="mh">{m.label}</th>)}
              {isOt ? <th colSpan={2} className="mh">OT</th> : <th colSpan={4} className="mh">Totals</th>}
            </tr>
            <tr className="drow">
              {dates.map((d) => (
                <th key={d} className={`dh${weekday(d) === 0 ? ' we' : ''}${d === today ? ' today' : ''}`} onClick={() => fillDay(d)} title={isOt ? d : `${d} · click to mark all empty boxes as P`}>{dayOf(d)}<small>{WD[weekday(d)]}</small></th>
              ))}
              {isOt ? <><th>Days</th><th>Hours</th></> : <><th>P</th><th>A</th><th>H</th><th>Paid</th></>}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td className="c1 off" colSpan={4}>No employees found for this location.</td></tr>}
            {shown.map((e) => <Row key={e.id} emp={e} saved={saved[e.id]} locked={locked[e.id]} edit={edits[e.id]} dates={dates} today={today} isOt={isOt} onSet={onSet} />)}
          </tbody>
        </table>
      </div>
      <p className="legend">{isOt
        ? 'P = 1 hour of overtime, a number (1–9) = that many hours, A = no overtime. Only days the employee was not absent can have overtime.'
        : 'P = present, A = absent, H = half day (counts 0.5). Click a day number to mark every empty box in that day as P.'} Hatched boxes are locked. Grey boxes are before joining, after leaving, in the future, or for inactive staff. Pink columns are Sundays.</p>
    </>
  );
}
