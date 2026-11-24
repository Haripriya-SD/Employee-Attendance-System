import { pool, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { blockedText } from '@/lib/blacklist';

export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return Response.json({ error: 'Only Admin can review onboarding requests.' }, { status: 403 });
  const { id, action, note = '' } = await req.json().catch(() => ({}));
  if (!['approve', 'reject'].includes(action)) return Response.json({ error: 'Invalid action.' }, { status: 400 });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      `UPDATE onboarding_requests SET status = $1, reviewed_by = $2, reviewed_at = now(), remarks = $3
        WHERE id = $4 AND status = 'pending' RETURNING employee_id, requested_by`,
      [action === 'approve' ? 'approved' : 'rejected', me.id, note || null, id]
    );
    if (r.rowCount === 0) { await c.query('ROLLBACK'); return Response.json({ error: 'This request was already reviewed.' }, { status: 409 }); }
    const empId = r.rows[0].employee_id, requestedBy = r.rows[0].requested_by;
    if (action === 'approve') {
      const bl = await c.query('SELECT b.full_name, b.blacklisted_on, b.reason FROM blacklist b JOIN employees e ON e.aadhaar_hash = b.aadhaar_hash WHERE e.id = $1 AND b.removed_at IS NULL', [empId]);
      if (bl.rowCount) { await c.query('ROLLBACK'); return Response.json({ error: blockedText(bl.rows[0]) }, { status: 409 }); }
      await c.query("UPDATE employees SET status = 'active' WHERE id = $1", [empId]);
    } else {
      // A rejected employee was never active, so the draft record is removed (details kept in the audit log)
      const e = await c.query('SELECT employee_code, full_name, location_id FROM employees WHERE id = $1', [empId]);
      await c.query('INSERT INTO audit_logs(user_id, action, entity, entity_id, old_values) VALUES ($1,$2,$3,$4,$5)',
        [me.id, 'reject_onboarding', 'employee', empId, JSON.stringify({ ...e.rows[0], note })]);
      await c.query(`INSERT INTO change_requests(location_id, request_type, entity, payload, reason, status, requested_by, reviewed_by, reviewed_at, review_note)
        VALUES ($1, 'onboarding', 'employee', $2, 'New employee request', 'rejected', $3, $4, now(), $5)`,
        [e.rows[0].location_id, JSON.stringify({ code: e.rows[0].employee_code, name: e.rows[0].full_name }), requestedBy, me.id, note || null]);
      await c.query('DELETE FROM employees WHERE id = $1', [empId]);
    }
    await c.query('COMMIT');
    if (action === 'approve') await audit(me.id, 'approve_onboarding', 'employee', empId, { note });
    return Response.json({ ok: true });
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
