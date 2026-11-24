import { pool, q, audit } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { check, apply, parseCsv, canSee } from '@/lib/attendance';
import { checkOt, applyOt, otHours } from '@/lib/overtime';
import { cycleFor, getStartDay, rangeText, fmtShort, parseHeaderDate, findHeader, idColumn, normId } from '@/lib/cycle';

// Bulk upload for attendance or overtime. First call previews (confirm = false), second call applies (confirm = true).
export async function POST(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const bad = (error, status = 400, extra = {}) => Response.json({ error, ...extra }, { status });
  const type = b.type === 'overtime' ? 'overtime' : 'attendance';
  const month = parseInt(b.month, 10), year = parseInt(b.year, 10);
  if (!(month >= 1 && month <= 12) || !(year >= 2000 && year <= 2100)) return bad('Choose a month and year.');
  if (!canSee(me, b.location_id)) return bad('You cannot upload for this location.', 403);

  let rows = Array.isArray(b.rows) ? b.rows : typeof b.csv === 'string' && b.csv.length < 3_000_000 ? parseCsv(b.csv) : null;
  if (!rows || rows.length < 2) return bad('The file is empty or could not be read.');
  if (rows.length > 5000) return bad('The file has too many rows.');
  rows = rows.map((r) => (Array.isArray(r) ? r.slice(0, 80).map((c) => (c == null ? '' : String(c))) : []));

  const cyc = cycleFor(year, month, await getStartDay(q));
  const hi = findHeader(rows), header = rows[hi], idc = idColumn(header);
  const cols = [], outside = [], seen = new Set(), dup = [];
  header.forEach((h, i) => {
    if (i === idc) return;
    const p = parseHeaderDate(h, cyc);
    if (!p) return;
    if (p.iso === null) { cols.push({ i, missing: p.day }); return; }
    if (!cyc.dates.includes(p.iso)) { if (p.explicit) outside.push(fmtShort(p.iso) + ' ' + p.iso.slice(0, 4)); return; }
    if (seen.has(p.iso)) dup.push(fmtShort(p.iso));
    seen.add(p.iso);
    cols.push({ i, iso: p.iso });
  });
  if (outside.length) return bad(`These dates are outside the selected pay cycle (${rangeText(cyc)}): ${outside.slice(0, 5).join(', ')}. Choose the matching month and year, or fix the sheet.`);
  if (dup.length) return bad(`The date ${dup[0]} appears in two columns.`);
  if (!cols.length) return bad('No date columns were found. The heading row needs dates like 26-10-2026 (or day numbers 26, 27 ...).');

  const c = await pool.connect();
  try {
    const { rows: emps } = await c.query('SELECT id, employee_code FROM employees WHERE location_id = $1', [b.location_id]);
    const byCode = new Map(emps.map((e) => [normId(e.employee_code), String(e.id)]));
    const data = rows.slice(hi + 1).map((cells, n) => ({ n: hi + 2 + n, raw: (cells[idc] || '').trim(), key: normId(cells[idc]), cells })).filter((r) => /\d/.test(r.raw));
    const count = new Map();
    data.forEach((r) => count.set(r.key, (count.get(r.key) || 0) + 1));

    const rejected = [], changes = [], rowOf = new Map();
    for (const r of data) {
      const fail = (error) => rejected.push({ row: r.n, employee: r.raw, error });
      if (count.get(r.key) > 1) { fail('Employee appears more than once in the file.'); continue; }
      const id = byCode.get(r.key);
      if (!id) { fail('Employee ID not found in the selected location.'); continue; }
      const mine = []; let problem = null;
      for (const col of cols) {
        const v = (r.cells[col.i] || '').trim().toUpperCase();
        if (!v) continue;
        if (col.missing) { problem = `Day ${col.missing} does not exist in this pay cycle.`; break; }
        const okCode = type === 'overtime' ? otHours(v) !== null : ['P', 'A', 'H'].includes(v);
        if (!okCode) { problem = `${fmtShort(col.iso)}: "${v}" is not ${type === 'overtime' ? 'P, A or a number 1-9' : 'P, A or H'}.`; break; }
        mine.push({ employee_id: id, date: col.iso, code: v });
      }
      if (problem) { fail(problem); continue; }
      rowOf.set(id, r); changes.push(...mine);
    }

    const { errors, ops: allOps } = type === 'overtime' ? await checkOt(c, me, changes) : await check(c, me, changes);
    const badIds = new Set();
    for (const e of errors) {
      if (badIds.has(e.employee_id)) continue;
      badIds.add(e.employee_id);
      const r = rowOf.get(e.employee_id);
      rejected.push({ row: r.n, employee: r.raw, error: `${fmtShort(e.date)}: ${e.error}` });
    }
    const ops = allOps.filter((o) => !badIds.has(o.employee_id));
    const accepted = data.length - rejected.length;
    const summary = {
      cycle: rangeText(cyc), rows_total: data.length, rows_rejected: rejected.length, rows_accepted: accepted,
      cells_new: ops.filter((o) => o.old === null).length, cells_changed: ops.filter((o) => o.old !== null).length, rejected: rejected.slice(0, 300),
    };
    if (!b.confirm) return Response.json({ preview: true, ...summary });

    const reason = (b.reason || '').trim();
    if (summary.cells_changed > 0 && reason.length < 5) return bad('A reason is required because this upload changes values that were already saved.', 400, summary);
    await c.query('BEGIN');
    const imp = await c.query(
      `INSERT INTO attendance_imports(location_id, month, year, file_name, rows_total, rows_accepted, rows_rejected, error_report, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [b.location_id, month, year, `${type === 'overtime' ? '[OT] ' : ''}${String(b.file_name || 'upload').slice(0, 190)}`, summary.rows_total, summary.rows_accepted, summary.rows_rejected, JSON.stringify(rejected.slice(0, 300)), me.id]);
    if (type === 'overtime') await applyOt(c, me, ops, imp.rows[0].id); else await apply(c, me, ops, reason, imp.rows[0].id);
    await c.query('COMMIT');
    await audit(me.id, `${type}_import`, 'attendance_import', imp.rows[0].id, { cells: ops.length, rejected: rejected.length, reason: reason || null });
    return Response.json({ preview: false, ...summary });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
