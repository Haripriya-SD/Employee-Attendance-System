import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { BACK, MONTHS, todayIST } from '@/lib/attendance';
import { cycleFromParams, getStartDay, rangeText } from '@/lib/cycle';
import { otCode } from '@/lib/overtime';
import Grid from './Grid';
import ImportPanel from './ImportPanel';

export default async function Attendance({ searchParams }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  const sp = await searchParams;
  const today = todayIST();
  const isOt = sp.type === 'ot';
  const type = isOt ? 'overtime' : 'attendance';
  const cyc = cycleFromParams(sp, today, await getStartDay(q));

  const locations = me.role === 'admin'
    ? await q('SELECT id::text AS id, name FROM locations WHERE is_active ORDER BY name')
    : await q('SELECT id::text AS id, name FROM locations WHERE id = ANY($1::bigint[]) ORDER BY name', [me.locationIds]);
  if (locations.length === 0) return <><h1>🗓️ Attendance Register</h1><p className="sub">No locations are assigned to you yet. Ask Admin.</p></>;
  const loc = locations.find((l) => l.id === sp.location)?.id || locations[0].id;

  const emps = await q(
    `SELECT e.id::text AS id, e.employee_code AS code, e.full_name AS name, e.status, e.date_of_joining AS doj, e.date_of_leaving AS dol, v.name AS vendor, s.name AS shift
       FROM employees e LEFT JOIN vendors v ON v.id = e.vendor_id LEFT JOIN shifts s ON s.id = e.default_shift_id
      WHERE e.location_id = $1 AND e.status <> 'onboarding'
        AND (e.status IN ('active','on_notice','resigned')
             OR EXISTS (SELECT 1 FROM attendance_records a WHERE a.employee_id = e.id AND a.work_date >= $2::date AND a.work_date < $3::date))
      ORDER BY e.employee_code`, [loc, cyc.from, cyc.to]);
  const recs = isOt
    ? await q(`SELECT o.employee_id::text AS id, o.work_date AS d, o.hours::float8 AS v, o.is_locked FROM overtime_records o JOIN employees e ON e.id = o.employee_id WHERE e.location_id = $1 AND o.work_date >= $2::date AND o.work_date < $3::date`, [loc, cyc.from, cyc.to])
    : await q(`SELECT a.employee_id::text AS id, a.work_date AS d, a.status AS v, a.is_locked FROM attendance_records a JOIN employees e ON e.id = a.employee_id WHERE e.location_id = $1 AND a.work_date >= $2::date AND a.work_date < $3::date`, [loc, cyc.from, cyc.to]);
  const saved = {}, locked = {};
  for (const r of recs) { (saved[r.id] ||= {})[r.d] = isOt ? otCode(r.v) : BACK[r.v]; if (r.is_locked) (locked[r.id] ||= {})[r.d] = true; }

  const base = `month=${cyc.month}&year=${cyc.year}&location=${loc}`;
  const qs = `location_id=${loc}&month=${cyc.month}&year=${cyc.year}&type=${type}`;
  return (
    <>
      <h1>{isOt ? '⏱️ Overtime Register' : '🗓️ Attendance Register'}</h1>
      <p className="sub">Pay cycle <b>{rangeText(cyc)}</b> · {isOt ? 'Type P for 1 hour of overtime, or a number 1–9 for more hours.' : 'Type P, A or H in a day box.'}</p>
      <div className="reg-tabs" role="tablist">
        <Link href={`/attendance?${base}`} className={!isOt ? 'on' : ''} role="tab" aria-selected={!isOt}>🗓️ Attendance</Link>
        <Link href={`/attendance?${base}&type=ot`} className={isOt ? 'on' : ''} role="tab" aria-selected={isOt}>⏱️ Overtime</Link>
      </div>
      <form className="filters" method="get">
        {isOt && <input type="hidden" name="type" value="ot" />}
        <label>📍 Location<select name="location" defaultValue={loc}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>📅 Pay cycle ends in<select name="month" defaultValue={cyc.month}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></label>
        <label>🗓️ Year<select name="year" defaultValue={cyc.year}>{[cyc.year - 1, cyc.year, cyc.year + 1].map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <button className="btn">Load</button>
        <a className="btn ghost" href={`/api/attendance/export?${qs}`}>⬇️ Export CSV</a>
        <a className="btn ghost" href={`/api/attendance/template?${qs}`}>📄 Download template</a>
      </form>
      <ImportPanel locationId={loc} month={cyc.month} year={cyc.year} type={type} range={rangeText(cyc)} />
      <Grid key={`${loc}-${cyc.from}-${type}`} emps={emps} saved={saved} locked={locked} dates={cyc.dates} today={today} type={type} />
    </>
  );
}
