import { q } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { EDITABLE, daysIn, canSee, csvLine, csvResponse } from '@/lib/attendance';

export async function GET(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const month = parseInt(sp.get('month'), 10), year = parseInt(sp.get('year'), 10), loc = sp.get('location_id');
  if (!(month >= 1 && month <= 12) || !year || !canSee(me, loc)) return Response.json({ error: 'Not allowed' }, { status: 403 });
  const emps = await q('SELECT employee_code, full_name FROM employees WHERE location_id = $1 AND status = ANY($2::employee_status[]) ORDER BY employee_code', [loc, EDITABLE]);
  const days = Array.from({ length: daysIn(year, month) }, (_, i) => i + 1);
  const lines = [csvLine(['Employee ID', 'Name', ...days]), ...emps.map((e) => csvLine([e.employee_code, e.full_name, ...days.map(() => '')]))];
  return csvResponse(lines, `attendance-template-${year}-${month}.csv`);
}
