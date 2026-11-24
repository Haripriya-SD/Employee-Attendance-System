import { EDITABLE, canSee, todayIST } from './attendance';

// P = 1 hour of overtime, a digit 1-9 = that many hours, A (or empty) = no overtime
export function otHours(code) {
  const c = String(code ?? '').trim().toUpperCase();
  if (c === 'P') return 1;
  if (c === 'A' || c === '0' || c === '') return 0;
  return /^[1-9]$/.test(c) ? Number(c) : null;
}
export const otCode = (h) => (Number(h) === 1 ? 'P' : String(Number(h)));

export async function checkOt(db, me, changes) {
  const ids = [...new Set(changes.map((c) => String(c.employee_id)))];
  const dates = [...new Set(changes.map((c) => c.date))].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const emps = new Map((await db.query('SELECT id, location_id, date_of_joining, date_of_leaving, status FROM employees WHERE id = ANY($1::bigint[])', [ids])).rows.map((r) => [String(r.id), r]));
  const old = new Map((await db.query('SELECT employee_id, work_date, hours::float8 AS hours, is_locked FROM overtime_records WHERE employee_id = ANY($1::bigint[]) AND work_date = ANY($2::date[])', [ids, dates])).rows.map((r) => [`${r.employee_id}|${r.work_date}`, r]));
  const absent = new Set((await db.query("SELECT employee_id, work_date FROM attendance_records WHERE status = 'absent' AND employee_id = ANY($1::bigint[]) AND work_date = ANY($2::date[])", [ids, dates])).rows.map((r) => `${r.employee_id}|${r.work_date}`));
  const today = todayIST();
  const errors = [], ops = [];
  for (const c of changes) {
    const id = String(c.employee_id), e = emps.get(id), hours = otHours(c.code);
    const bad = (error) => errors.push({ employee_id: id, date: c.date, error });
    if (hours === null) { bad('Overtime must be P (1 hour), a number 1-9, or A.'); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || Number.isNaN(Date.parse(c.date))) { bad('Invalid date.'); continue; }
    if (!e) { bad('Employee not found.'); continue; }
    if (!canSee(me, e.location_id)) { bad('Employee is not in your locations.'); continue; }
    if (!EDITABLE.includes(e.status)) { bad('Employee is not active.'); continue; }
    if (c.date < e.date_of_joining) { bad('Date is before the date of joining.'); continue; }
    if (e.date_of_leaving && c.date > e.date_of_leaving) { bad('Date is after the date of leaving.'); continue; }
    if (c.date > today) { bad('Future dates cannot be marked.'); continue; }
    const prev = old.get(`${id}|${c.date}`);
    if (prev?.is_locked) { bad('This day is locked (payroll processed).'); continue; }
    if (hours > 0 && absent.has(`${id}|${c.date}`)) { bad('Marked absent on this day, so overtime is not possible.'); continue; }
    if ((prev ? prev.hours : 0) === hours) continue; // nothing to change
    ops.push({ employee_id: id, date: c.date, hours, old: prev ? prev.hours : null });
  }
  return { errors, ops };
}

export async function applyOt(db, me, ops, importId = null) {
  const up = ops.filter((o) => o.hours > 0), del = ops.filter((o) => o.hours === 0);
  if (up.length) {
    await db.query(
      `INSERT INTO overtime_records(employee_id, work_date, hours, entered_by, import_id)
       SELECT u.e, u.d, u.h, $4::bigint, $5::bigint FROM unnest($1::bigint[], $2::date[], $3::numeric[]) AS u(e, d, h)
       ON CONFLICT (employee_id, work_date) DO UPDATE SET hours = EXCLUDED.hours, entered_by = EXCLUDED.entered_by, import_id = EXCLUDED.import_id, updated_at = now()
       WHERE NOT overtime_records.is_locked`,
      [up.map((o) => o.employee_id), up.map((o) => o.date), up.map((o) => o.hours), me.id, importId]);
  }
  if (del.length) {
    await db.query('DELETE FROM overtime_records o USING unnest($1::bigint[], $2::date[]) AS x(e, d) WHERE o.employee_id = x.e AND o.work_date = x.d AND NOT o.is_locked',
      [del.map((o) => o.employee_id), del.map((o) => o.date)]);
  }
}
