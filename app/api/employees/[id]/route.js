import { pool, audit } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { canSee } from '@/lib/attendance';
import { LABELS, cleanFields, loadEmployee, diff, applyEdit, checkRefs } from '@/lib/employee';

const bad = (error, status = 400) => Response.json({ error }, { status });

// Admin: saves the change straight away. Location HR: sends it to Admin as a request.
export async function PATCH(req, { params }) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) return bad('Not signed in', 401);
  if (!/^\d+$/.test(id)) return bad('Employee not found.', 404);
  const body = await req.json().catch(() => ({}));
  const input = body.changes || {};
  const isAdmin = me.role === 'admin';
  if (!isAdmin && 'location_id' in input) return bad('Only Admin can change an employee\u2019s location.', 403);
  const clean = cleanFields(input, Object.keys(LABELS));
  if (clean.error) return bad(clean.error);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const cur = await loadEmployee(c, id);
    if (!cur) { await c.query('ROLLBACK'); return bad('Employee not found.', 404); }
    if (!canSee(me, cur.location_id)) { await c.query('ROLLBACK'); return bad('This employee is not in your locations.', 403); }
    if (cur.status === 'onboarding') { await c.query('ROLLBACK'); return bad('This employee is still waiting for onboarding approval.'); }
    const d = diff(cur, clean.values);
    if (d.n === 0) { await c.query('ROLLBACK'); return bad('Nothing was changed.'); }

    if (isAdmin) {
      const err = await applyEdit(c, id, cur, d.new);
      if (err) { await c.query('ROLLBACK'); return bad(err); }
      await c.query('COMMIT');
      await audit(me.id, 'employee_edit', 'employee', id, { old: d.old, new: d.new, reason: body.reason || null });
      return Response.json({ ok: true, applied: d.n });
    }

    const reason = String(body.reason || '').trim();
    if (reason.length < 5) { await c.query('ROLLBACK'); return bad('Please give a reason (at least 5 characters) for Admin.'); }
    const refErr = await checkRefs(c, d.new);
    if (refErr) { await c.query('ROLLBACK'); return bad(refErr); }
    const pending = await c.query(`SELECT 1 FROM change_requests WHERE entity = 'employee' AND entity_id = $1 AND status = 'pending' AND request_type = 'employee_edit'`, [id]);
    if (pending.rowCount) { await c.query('ROLLBACK'); return bad('A change for this employee is already waiting for Admin. Please wait for the reply.', 409); }
    await c.query(
      `INSERT INTO change_requests(location_id, request_type, entity, entity_id, payload, reason, requested_by)
       VALUES ($1, 'employee_edit', 'employee', $2, $3, $4, $5)`,
      [cur.location_id, id, JSON.stringify({ old: d.old, new: d.new }), reason, me.id]);
    await c.query('COMMIT');
    await audit(me.id, 'submit_change', 'employee', id, { fields: Object.keys(d.new) });
    return Response.json({ ok: true, pending: true });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
