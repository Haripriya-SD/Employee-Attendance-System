import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { BACK, MONTHS, daysIn, monthRange, todayIST } from '@/lib/attendance';
import Grid from './Grid';
import ImportPanel from './ImportPanel';

export default async function Attendance({ searchParams }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  const sp = await searchParams;
  const today = todayIST();
  const year = parseInt(sp.year, 10) || parseInt(today.slice(0, 4), 10);
  const month = parseInt(sp.month, 10) >= 1 && parseInt(sp.month, 10) <= 12 ? parseInt(sp.month, 10) : parseInt(today.slice(5, 7), 10);

  const locations = me.role === 'admin'
    ? await q('SELECT id::text AS id, name FROM locations WHERE is_active ORDER BY name')
    : await q('SELECT id::text AS id, name FROM locations WHERE id = ANY($1::bigint[]) ORDER BY name', [me.locationIds]);
  if (locations.length === 0) return <><h1>Attendance Register</h1><p className="sub">No locations are assigned to you yet. Ask Admin.</p></>;
  const loc = locations.find((l) => l.id === sp.location)?.id || locations[0].id;

  const [from, to] = monthRange(year, month);
  const emps = await q(
    `SELECT e.id::text AS id, e.employee_code AS code, e.full_name AS name, e.status, e.date_of_joining AS doj, e.date_of_leaving AS dol,
            v.name AS vendor, s.name AS shift
       FROM employees e LEFT JOIN vendors v ON v.id = e.vendor_id LEFT JOIN shifts s ON s.id = e.default_shift_id
      WHERE e.location_id = $1 AND e.status <> 'onboarding'
        AND (e.status IN ('active','on_notice','resigned')
             OR EXISTS (SELECT 1 FROM attendance_records a WHERE a.employee_id = e.id AND a.work_date >= $2::date AND a.work_date < $3::date))
      ORDER BY e.employee_code`, [loc, from, to]);
  const recs = await q(
    `SELECT a.employee_id::text AS id, extract(day FROM a.work_date)::int AS d, a.status, a.is_locked
       FROM attendance_records a JOIN employees e ON e.id = a.employee_id
      WHERE e.location_id = $1 AND a.work_date >= $2::date AND a.work_date < $3::date`, [loc, from, to]);
  const saved = {}, locked = {};
  for (const r of recs) { (saved[r.id] ||= {})[r.d] = BACK[r.status]; if (r.is_locked) (locked[r.id] ||= {})[r.d] = true; }

  const years = [year - 1, year, year + 1];
  const qs = `location_id=${loc}&month=${month}&year=${year}`;
  return (
    <>
      <h1>🗓️ Attendance Register</h1>
      <p className="sub">Staff Register – {MONTHS[month - 1]} {year}. Type P, A or H in a day box.</p>
      <form className="filters" method="get">
        <label>Location<select name="location" defaultValue={loc}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>Month<select name="month" defaultValue={month}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></label>
        <label>Year<select name="year" defaultValue={year}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <button className="btn">Load</button>
        <a className="btn ghost" href={`/api/attendance/export?${qs}`}>Export CSV</a>
        <a className="btn ghost" href={`/api/attendance/template?${qs}`}>Download template</a>
      </form>
      <ImportPanel locationId={loc} month={month} year={year} />
      <Grid key={`${loc}-${year}-${month}`} emps={emps} saved={saved} locked={locked} year={year} month={month} days={daysIn(year, month)} today={today} locationId={loc} />
    </>
  );
}
