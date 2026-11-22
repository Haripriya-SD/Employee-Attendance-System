import { q } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { BACK, daysIn, canSee, csvLine, csvResponse, monthRange } from '@/lib/attendance';

export async function GET(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const month = parseInt(sp.get('month'), 10), year = parseInt(sp.get('year'), 10), loc = sp.get('location_id');
  if (!(month >= 1 && month <= 12) || !year || !canSee(me, loc)) return Response.json({ error: 'Not allowed' }, { status: 403 });
  const [from, to] = monthRange(year, month);
  const emps = await q(
    `SELECT e.id::text AS id, e.employee_code, e.full_name, v.name AS vendor, s.name AS shift
       FROM employees e LEFT JOIN vendors v ON v.id = e.vendor_id LEFT JOIN shifts s ON s.id = e.default_shift_id
      WHERE e.location_id = $1 AND e.status <> 'onboarding' ORDER BY e.employee_code`, [loc]);
  const recs = await q(
    `SELECT a.employee_id::text AS id, extract(day FROM a.work_date)::int AS d, a.status FROM attendance_records a
       JOIN employees e ON e.id = a.employee_id WHERE e.location_id = $1 AND a.work_date >= $2::date AND a.work_date < $3::date`, [loc, from, to]);
  const map = {};
  for (const r of recs) (map[r.id] ||= {})[r.d] = BACK[r.status];
  const days = Array.from({ length: daysIn(year, month) }, (_, i) => i + 1);
  const lines = [csvLine(['Employee ID', 'Name', 'Vendor', 'Shift', ...days, 'P', 'A', 'H', 'Paid days'])];
  for (const e of emps) {
    const m = map[e.id] || {}, vals = days.map((d) => m[d] || '');
    const p = vals.filter((v) => v === 'P').length, a = vals.filter((v) => v === 'A').length, h = vals.filter((v) => v === 'H').length;
    lines.push(csvLine([e.employee_code, e.full_name, e.vendor || '', e.shift || '', ...vals, p, a, h, p + h / 2]));
  }
  return csvResponse(lines, `attendance-${year}-${month}.csv`);
}
