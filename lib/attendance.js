// Shared attendance rules (used by the register screen and the bulk upload)
export const CODE = { P: 'present', A: 'absent', H: 'half_day' };
export const BACK = { present: 'P', absent: 'A', half_day: 'H' };
export const EDITABLE = ['active', 'on_notice', 'resigned'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const pad = (n) => String(n).padStart(2, '0');
export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const canSee = (me, locId) => me.role === 'admin' || me.locationIds.map(String).includes(String(locId));
export const monthRange = (y, m) => [`${y}-${pad(m)}-01`, m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`];

// Checks every requested change. Nothing is written here.
export async function check(db, me, changes) {
  const ids = [...new Set(changes.map((c) => String(c.employee_id)))];
  const dates = [...new Set(changes.map((c) => c.date))];
  const emps = new Map((await db.query(
    'SELECT id, location_id, date_of_joining, date_of_leaving, status, default_shift_id FROM employees WHERE id = ANY($1::bigint[])', [ids]
  )).rows.map((r) => [String(r.id), r]));
  const old = new Map((await db.query(
    'SELECT employee_id, work_date, status, is_locked FROM attendance_records WHERE employee_id = ANY($1::bigint[]) AND work_date = ANY($2::date[])',
    [ids, dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))]
  )).rows.map((r) => [`${r.employee_id}|${r.work_date}`, r]));
  const today = todayIST();
  const errors = [], ops = [];
  for (const c of changes) {
    const id = String(c.employee_id), e = emps.get(id);
    const bad = (error) => errors.push({ employee_id: id, date: c.date, error });
    if (!CODE[c.code]) { bad('Status must be P, A or H.'); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || Number.isNaN(Date.parse(c.date))) { bad('Invalid date.'); continue; }
    if (!e) { bad('Employee not found.'); continue; }
    if (!canSee(me, e.location_id)) { bad('Employee is not in your locations.'); continue; }
    if (!EDITABLE.includes(e.status)) { bad('Employee is not active.'); continue; }
    if (c.date < e.date_of_joining) { bad('Date is before the date of joining.'); continue; }
    if (e.date_of_leaving && c.date > e.date_of_leaving) { bad('Date is after the date of leaving.'); continue; }
    if (c.date > today) { bad('Future dates cannot be marked.'); continue; }
    const prev = old.get(`${id}|${c.date}`);
    if (prev?.is_locked) { bad('This day is locked (payroll processed).'); continue; }
    const status = CODE[c.code];
    if (prev && prev.status === status) continue; // already has this value
    ops.push({ employee_id: id, date: c.date, status, old: prev?.status || null, shift_id: e.default_shift_id });
  }
  return { errors, ops };
}

// Writes checked changes in bulk. Corrections of existing values are saved in attendance_edits with the reason.
export async function apply(db, me, ops, reason, importId = null) {
  if (!ops.length) return;
  const col = (k) => ops.map((o) => o[k]);
  await db.query(
    `INSERT INTO attendance_records(employee_id, work_date, shift_id, status, is_manual, entered_by, import_id)
     SELECT u.e, u.d, u.s, u.st::attendance_status, TRUE, $5::bigint, $6::bigint
       FROM unnest($1::bigint[], $2::date[], $3::bigint[], $4::text[]) AS u(e, d, s, st)
     ON CONFLICT (employee_id, work_date) DO UPDATE
       SET status = EXCLUDED.status, entered_by = EXCLUDED.entered_by, import_id = EXCLUDED.import_id, is_manual = TRUE
       WHERE NOT attendance_records.is_locked`,
    [col('employee_id'), col('date'), col('shift_id'), col('status'), me.id, importId]
  );
  const fixes = ops.filter((o) => o.old);
  if (fixes.length) {
    await db.query(
      `INSERT INTO attendance_edits(attendance_id, edited_by, old_values, new_values, reason)
       SELECT ar.id, $1, jsonb_build_object('status', x.old_s), jsonb_build_object('status', x.new_s), $2
         FROM unnest($3::bigint[], $4::date[], $5::text[], $6::text[]) AS x(e, d, old_s, new_s)
         JOIN attendance_records ar ON ar.employee_id = x.e AND ar.work_date = x.d`,
      [me.id, reason, fixes.map((o) => o.employee_id), fixes.map((o) => o.date), fixes.map((o) => o.old), fixes.map((o) => o.status)]
    );
  }
}

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', quoted = false;
  const endRow = () => { row.push(cur); cur = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cur += ch;
  }
  endRow();
  return rows;
}
export const csvLine = (cells) => cells.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',');
export const csvResponse = (lines, filename) =>
  new Response('\uFEFF' + lines.join('\r\n') + '\r\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` } });
