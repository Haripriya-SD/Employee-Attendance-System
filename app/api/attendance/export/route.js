import { q } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { BACK, canSee, csvLine, csvResponse } from '@/lib/attendance';
import { cycleFor, getStartDay, ddmmyyyy } from '@/lib/cycle';
import { otCode } from '@/lib/overtime';

export async function GET(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const month = parseInt(sp.get('month'), 10), year = parseInt(sp.get('year'), 10), loc = sp.get('location_id');
  if (!(month >= 1 && month <= 12) || !year || !canSee(me, loc)) return Response.json({ error: 'Not allowed' }, { status: 403 });
  const isOt = sp.get('type') === 'overtime';
  const cyc = cycleFor(year, month, await getStartDay(q));
  const emps = await q(
    `SELECT e.id::text AS id, e.employee_code, e.full_name, v.name AS vendor, s.name AS shift FROM employees e LEFT JOIN vendors v ON v.id = e.vendor_id LEFT JOIN shifts s ON s.id = e.default_shift_id
      WHERE e.location_id = $1 AND e.status <> 'onboarding' ORDER BY e.employee_code`, [loc]);
  const recs = isOt
    ? await q(`SELECT o.employee_id::text AS id, o.work_date AS d, o.hours::float8 AS v FROM overtime_records o JOIN employees e ON e.id = o.employee_id WHERE e.location_id = $1 AND o.work_date >= $2::date AND o.work_date < $3::date`, [loc, cyc.from, cyc.to])
    : await q(`SELECT a.employee_id::text AS id, a.work_date AS d, a.status AS v FROM attendance_records a JOIN employees e ON e.id = a.employee_id WHERE e.location_id = $1 AND a.work_date >= $2::date AND a.work_date < $3::date`, [loc, cyc.from, cyc.to]);
  const map = {};
  for (const r of recs) (map[r.id] ||= {})[r.d] = isOt ? otCode(r.v) : BACK[r.v];
  const head = ['Emp Code', 'Name', 'Contract', 'Shift', ...cyc.dates.map(ddmmyyyy), ...(isOt ? ['OT days', 'OT hours'] : ['P', 'A', 'H', 'Paid days'])];
  const lines = [csvLine(head)];
  for (const e of emps) {
    const m = map[e.id] || {}, vals = cyc.dates.map((d) => m[d] || '');
    let tail;
    if (isOt) { const hrs = vals.reduce((n, v) => n + (v === 'P' ? 1 : /^[1-9]$/.test(v) ? Number(v) : 0), 0); tail = [vals.filter(Boolean).length, hrs]; }
    else { const p = vals.filter((v) => v === 'P').length, a = vals.filter((v) => v === 'A').length, h = vals.filter((v) => v === 'H').length; tail = [p, a, h, p + h / 2]; }
    lines.push(csvLine([e.employee_code, e.full_name, e.vendor || '', e.shift || '', ...vals, ...tail]));
  }
  return csvResponse(lines, `${isOt ? 'overtime' : 'attendance'}-${cyc.from}-to-${cyc.last}.csv`);
}
