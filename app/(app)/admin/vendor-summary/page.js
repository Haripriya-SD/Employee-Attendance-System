import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { MONTHS, monthRange, todayIST } from '@/lib/attendance';

export default async function VendorSummary({ searchParams }) {
  if (!(await requireAdmin())) redirect('/dashboard');
  const sp = await searchParams;
  const today = todayIST();
  const year = parseInt(sp.year, 10) || parseInt(today.slice(0, 4), 10);
  const m = parseInt(sp.month, 10);
  const month = m >= 1 && m <= 12 ? m : parseInt(today.slice(5, 7), 10);
  const loc = sp.location || '';
  const [from, to] = monthRange(year, month);
  const locations = await q('SELECT id::text AS id, name FROM locations ORDER BY name');
  const rows = await q(
    `SELECT v.name AS vendor, l.name AS location,
            count(DISTINCT e.id) FILTER (WHERE e.status IN ('active','on_notice','resigned'))::int AS workers,
            count(a.id) FILTER (WHERE a.status = 'present')::int AS p, count(a.id) FILTER (WHERE a.status = 'half_day')::int AS h,
            count(a.id) FILTER (WHERE a.status = 'absent')::int AS a
       FROM employees e JOIN vendors v ON v.id = e.vendor_id JOIN locations l ON l.id = e.location_id
       LEFT JOIN attendance_records a ON a.employee_id = e.id AND a.work_date >= $1::date AND a.work_date < $2::date
      WHERE ($3::text = '' OR e.location_id::text = $3) AND e.status <> 'onboarding'
      GROUP BY v.name, l.name ORDER BY v.name, l.name`, [from, to, loc]);
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const paid = (r) => r.p + r.h / 2;
  return (
    <>
      <h1>💼 Vendor Summary</h1>
      <p className="sub">Contract worker attendance per vendor. Paid days = P + ½ × H. Use this to check the vendor&rsquo;s invoice.</p>
      <form className="filters" method="get">
        <label>📍 Location<select name="location" defaultValue={loc}><option value="">All locations</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>📅 Month<select name="month" defaultValue={month}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></label>
        <label>🗓️ Year<select name="year" defaultValue={year}>{[year - 1, year, year + 1].map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <button className="btn">Show</button>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Vendor</th><th>Location</th><th>Workers</th><th>Present</th><th>Half day</th><th>Absent</th><th>Paid days</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="off">No contract workers yet. 🤝</td></tr>}
            {rows.map((r) => <tr key={r.vendor + r.location}><td>{r.vendor}</td><td>{r.location}</td><td>{r.workers}</td><td>{r.p}</td><td>{r.h}</td><td>{r.a}</td><td><b>{paid(r)}</b></td></tr>)}
            {rows.length > 0 && <tr><td colSpan={2}><b>Total</b></td><td><b>{sum('workers')}</b></td><td><b>{sum('p')}</b></td><td><b>{sum('h')}</b></td><td><b>{sum('a')}</b></td><td><b>{rows.reduce((n, r) => n + paid(r), 0)}</b></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
