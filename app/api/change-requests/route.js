import { pool, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { LABELS, cleanFields, loadEmployee, diff, applyEdit } from '@/lib/employee';

const bad = (error, status = 400) => Response.json({ error }, { status });

export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return bad('Only Admin can review requests.', 403);
  const { id, action, note = '' } = await req.json().catch(() => ({}));
  if (!['approve', 'reject'].includes(action)) return bad('Invalid action.');
  if (action === 'reject' && note.trim().length < 3) return bad('Please give a short reason for rejecting.');

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(`SELECT id, entity_id, payload FROM change_requests WHERE id = $1 AND status = 'pending' AND request_type = 'employee_edit' FOR UPDATE`, [id]);
    if (!r.rowCount) { await c.query('ROLLBACK'); return bad('This request was already reviewed.', 409); }
    const req0 = r.rows[0];
    if (action === 'approve') {
      const cur = await loadEmployee(c, req0.entity_id);
      if (!cur) { await c.query('ROLLBACK'); return bad('The employee no longer exists.', 409); }
      const clean = cleanFields(req0.payload.new, Object.keys(LABELS));
      if (clean.error) { await c.query('ROLLBACK'); return bad(clean.error, 409); }
      const d = diff(cur, clean.values);
      if (d.n) {
        const err = await applyEdit(c, req0.entity_id, cur, d.new);
        if (err) { await c.query('ROLLBACK'); return bad(`Cannot approve: ${err}`, 409); }
      }
    }
    await c.query(`UPDATE change_requests SET status = $1, reviewed_by = $2, reviewed_at = now(), review_note = $3 WHERE id = $4`,
      [action === 'approve' ? 'approved' : 'rejected', me.id, note.trim() || null, id]);
    await c.query('COMMIT');
    await audit(me.id, action === 'approve' ? 'approve_change' : 'reject_change', 'employee', req0.entity_id, { request: id, note });
    return Response.json({ ok: true });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
