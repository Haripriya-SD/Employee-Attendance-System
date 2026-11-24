import { pool, audit } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { check, apply } from '@/lib/attendance';

// Save changes from the register grid (all or nothing)
export async function PUT(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const { changes = [], reason = '' } = await req.json().catch(() => ({}));
  if (!Array.isArray(changes) || changes.length === 0) return Response.json({ error: 'Nothing to save.' }, { status: 400 });
  if (changes.length > 10000) return Response.json({ error: 'Too many changes in one save.' }, { status: 400 });

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { errors, ops } = await check(c, me, changes);
    if (errors.length) {
      await c.query('ROLLBACK');
      return Response.json({ error: `${errors.length} change(s) were rejected, so nothing was saved.`, details: errors.slice(0, 50) }, { status: 422 });
    }
    if (ops.some((o) => o.old) && reason.trim().length < 5) {
      await c.query('ROLLBACK');
      return Response.json({ error: 'A reason (at least 5 characters) is required when changing saved values.' }, { status: 400 });
    }
    await apply(c, me, ops, reason.trim());
    await c.query('COMMIT');
    await audit(me.id, 'attendance_save', 'attendance', null, { cells: ops.length, corrections: ops.filter((o) => o.old).length });
    return Response.json({ ok: true, saved: ops.length });
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
