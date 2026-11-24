import { pool, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { hash, hasKey } from '@/lib/crypto';

const bad = (error, status = 400) => Response.json({ error }, { status });

// Admin only: end an employee's service, and optionally blacklist them
export async function POST(req, { params }) {
  const { id } = await params;
  const me = await requireAdmin();
  if (!me) return bad('Only Admin can terminate an employee.', 403);
  if (!/^\d+$/.test(id)) return bad('Employee not found.', 404);
  if (!hasKey()) return bad('Server setting ENCRYPTION_KEY is missing.', 500);
  const b = await req.json().catch(() => ({}));
  const date = String(b.date || '').trim(), reason = String(b.reason || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return bad('Choose the termination date.');
  if (reason.length < 5) return bad('Please write the reason (at least 5 characters).');

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      `SELECT e.id, e.employee_code, e.full_name, e.phone, e.status::text AS status, e.date_of_joining, e.aadhaar_hash, e.aadhaar_last4, l.name AS location
         FROM employees e JOIN locations l ON l.id = e.location_id WHERE e.id = $1 FOR UPDATE OF e`, [id]);
    const e = r.rows[0];
    if (!e) { await c.query('ROLLBACK'); return bad('Employee not found.', 404); }
    if (['terminated', 'onboarding'].includes(e.status)) { await c.query('ROLLBACK'); return bad(e.status === 'terminated' ? 'This employee is already terminated.' : 'This employee is still waiting for approval.'); }
    if (date < e.date_of_joining) { await c.query('ROLLBACK'); return bad('Termination date cannot be before the date of joining.'); }
    const att = await c.query('SELECT count(*)::int AS n FROM attendance_records WHERE employee_id = $1 AND work_date > $2::date', [id, date]);
    if (att.rows[0].n > 0) { await c.query('ROLLBACK'); return bad('This employee has attendance after that date. Choose a later date.'); }

    if (b.blacklist) {
      let h = e.aadhaar_hash, last4 = e.aadhaar_last4;
      if (!h) {
        const a = String(b.aadhaar || '').replace(/[\s-]/g, '');
        if (!/^\d{12}$/.test(a)) { await c.query('ROLLBACK'); return bad('This employee has no Aadhaar on file. Enter the 12-digit Aadhaar to blacklist.'); }
        h = hash(a); last4 = a.slice(-4);
      }
      try {
        await c.query(
          `INSERT INTO blacklist(aadhaar_hash, aadhaar_last4, full_name, phone, employee_code, location_name, blacklisted_on, reason, added_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [h, last4, e.full_name, e.phone, e.employee_code, e.location, date, reason, me.id]);
      } catch (err) {
        await c.query('ROLLBACK');
        if (err.code === '23505') return bad('This person is already on the blacklist.', 409);
        throw err;
      }
    }
    await c.query("UPDATE employees SET status = 'terminated', date_of_leaving = $2 WHERE id = $1", [id, date]);
    await c.query('COMMIT');
    await audit(me.id, b.blacklist ? 'terminate_blacklist' : 'terminate', 'employee', id, { date, reason });
    return Response.json({ ok: true, blacklisted: !!b.blacklist });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
