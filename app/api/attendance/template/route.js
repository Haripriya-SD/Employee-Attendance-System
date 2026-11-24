import { q } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { EDITABLE, canSee, csvLine, csvResponse } from '@/lib/attendance';
import { cycleFor, getStartDay, ddmmyyyy } from '@/lib/cycle';

// Empty sheet for the pay cycle: Emp Code, Name, Contract, Shift, then one column per date (26-10-2026 ... 25-11-2026)
export async function GET(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const month = parseInt(sp.get('month'), 10), year = parseInt(sp.get('year'), 10), loc = sp.get('location_id');
  if (!(month >= 1 && month <= 12) || !year || !canSee(me, loc)) return Response.json({ error: 'Not allowed' }, { status: 403 });
  const cyc = cycleFor(year, month, await getStartDay(q));
  const emps = await q(
    `SELECT e.employee_code, e.full_name, v.name AS vendor, s.name AS shift FROM employees e LEFT JOIN vendors v ON v.id = e.vendor_id LEFT JOIN shifts s ON s.id = e.default_shift_id
      WHERE e.location_id = $1 AND e.status = ANY($2::employee_status[]) ORDER BY e.employee_code`, [loc, EDITABLE]);
  const lines = [csvLine(['Emp Code', 'Name', 'Contract', 'Shift', ...cyc.dates.map(ddmmyyyy)]), ...emps.map((e) => csvLine([e.employee_code, e.full_name, e.vendor || '', e.shift || '', ...cyc.dates.map(() => '')]))];
  const kind = sp.get('type') === 'overtime' ? 'overtime' : 'attendance';
  return csvResponse(lines, `${kind}-template-${cyc.from}-to-${cyc.last}.csv`);
}
