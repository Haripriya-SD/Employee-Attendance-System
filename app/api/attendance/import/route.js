import { pool, audit } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { check, apply, parseCsv, daysIn, pad, canSee } from '@/lib/attendance';

// Bulk upload: first call previews (confirm = false), second call applies (confirm = true)
export async function POST(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const month = parseInt(b.month, 10), year = parseInt(b.year, 10);
  if (!(month >= 1 && month <= 12) || !(year >= 2000 && year <= 2100)) return Response.json({ error: 'Choose a month and year.' }, { status: 400 });
  if (!canSee(me, b.location_id)) return Response.json({ error: 'You cannot upload for this location.' }, { status: 403 });
  if (typeof b.csv !== 'string' || b.csv.length > 3_000_000) return Response.json({ error: 'File is empty or too large.' }, { status: 400 });

  const rows = parseCsv(b.csv);
  if (rows.length < 2) return Response.json({ error: 'The file has no data rows.' }, { status: 400 });
  const header = rows[0].map((h) => h.trim());
  const dayCols = header.map((h, i) => ({ d: /^\d{1,2}$/.test(h) ? parseInt(h, 10) : 0, i })).filter((x) => x.d >= 1 && x.d <= 31);
  if (dayCols.length === 0) return Response.json({ error: 'Header must contain day numbers 1, 2, 3 ... Use the downloaded template.' }, { status: 400 });
  const maxDay = daysIn(year, month);

  const c = await pool.connect();
  try {
    const { rows: emps } = await c.query('SELECT id, employee_code FROM employees WHERE location_id = $1', [b.location_id]);
    const byCode = new Map(emps.map((e) => [e.employee_code.toUpperCase(), String(e.id)]));
    const data = rows.slice(1).map((cells, n) => ({ n: n + 2, code: (cells[0] || '').trim().toUpperCase(), cells }));
    const seen = new Map();
    data.forEach((r) => seen.set(r.code, (seen.get(r.code) || 0) + 1));

    const rejected = [], changes = [], rowOf = new Map();
    for (const r of data) {
      const fail = (error) => rejected.push({ row: r.n, employee: r.code || '(blank)', error });
      if (!r.code) continue;
      if (seen.get(r.code) > 1) { fail('Employee appears more than once in the file.'); continue; }
      const id = byCode.get(r.code);
      if (!id) { fail('Employee ID not found in the selected location.'); continue; }
      const mine = []; let bad = null;
      for (const { d, i } of dayCols) {
        const v = (r.cells[i] || '').trim().toUpperCase();
        if (!v) continue;
        if (d > maxDay) { bad = `Day ${d} does not exist in this month.`; break; }
        if (!['P', 'A', 'H'].includes(v)) { bad = `Day ${d}: "${v}" is not P, A or H.`; break; }
        mine.push({ employee_id: id, date: `${year}-${pad(month)}-${pad(d)}`, code: v });
      }
      if (bad) { fail(bad); continue; }
      rowOf.set(id, r); changes.push(...mine);
    }

    const { errors, ops: allOps } = await check(c, me, changes);
    const badIds = new Set();
    for (const e of errors) {
      if (badIds.has(e.employee_id)) continue;
      badIds.add(e.employee_id);
      const r = rowOf.get(e.employee_id);
      rejected.push({ row: r.n, employee: r.code, error: `${e.date.slice(8)}: ${e.error}` });
    }
    const ops = allOps.filter((o) => !badIds.has(o.employee_id));
    const summary = {
      rows_total: data.filter((r) => r.code).length,
      rows_rejected: rejected.length,
      rows_accepted: data.filter((r) => r.code).length - rejected.length,
      cells_new: ops.filter((o) => !o.old).length,
      cells_changed: ops.filter((o) => o.old).length,
      rejected: rejected.slice(0, 300),
    };
    if (!b.confirm) return Response.json({ preview: true, ...summary });

    const reason = (b.reason || '').trim();
    if (summary.cells_changed > 0 && reason.length < 5) {
      return Response.json({ error: 'A reason is required because this upload changes values that were already saved.', ...summary }, { status: 400 });
    }
    await c.query('BEGIN');
    const imp = await c.query(
      `INSERT INTO attendance_imports(location_id, month, year, file_name, rows_total, rows_accepted, rows_rejected, error_report, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [b.location_id, month, year, String(b.file_name || 'upload.csv').slice(0, 200), summary.rows_total, summary.rows_accepted, summary.rows_rejected, JSON.stringify(rejected.slice(0, 300)), me.id]
    );
    await apply(c, me, ops, reason, imp.rows[0].id);
    await c.query('COMMIT');
    await audit(me.id, 'attendance_import', 'attendance_import', imp.rows[0].id, { cells: ops.length, rejected: rejected.length });
    return Response.json({ preview: false, ...summary });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
