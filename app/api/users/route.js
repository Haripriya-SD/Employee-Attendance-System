import bcrypt from 'bcryptjs';
import { pool, q, audit } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

const deny = () => Response.json({ error: 'Only Admin can manage users.' }, { status: 403 });

export async function POST(req) {
  const me = await requireAdmin();
  if (!me) return deny();
  const { email = '', password = '', role = '', locationIds = [] } = await req.json().catch(() => ({}));
  const mail = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return Response.json({ error: 'Enter a valid email.' }, { status: 400 });
  if (password.length < 8) return Response.json({ error: 'Temporary password must be at least 8 characters.' }, { status: 400 });
  if (!['admin', 'location_hr'].includes(role)) return Response.json({ error: 'Choose a role.' }, { status: 400 });
  if (role === 'location_hr' && locationIds.length === 0) {
    return Response.json({ error: 'Location HR needs at least one location.' }, { status: 400 });
  }
  const hash = await bcrypt.hash(password, 12);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      'INSERT INTO users(email, password_hash, role_id, created_by) SELECT $1,$2,id,$4 FROM roles WHERE code=$3 RETURNING id',
      [mail, hash, role, me.id]
    );
    const uid = r.rows[0].id;
    if (role === 'location_hr') {
      await c.query('INSERT INTO user_locations(user_id, location_id) SELECT $1, unnest($2::bigint[])', [uid, locationIds]);
    }
    await c.query('COMMIT');
    await audit(me.id, 'create', 'user', uid, { email: mail, role, locationIds });
    return Response.json({ ok: true });
  } catch (e) {
    await c.query('ROLLBACK');
    if (e.code === '23505') return Response.json({ error: 'A user with this email already exists.' }, { status: 409 });
    throw e;
  } finally {
    c.release();
  }
}

// Deactivate/reactivate a user, or reset their password
export async function PATCH(req) {
  const me = await requireAdmin();
  if (!me) return deny();
  const { id, is_active, password } = await req.json().catch(() => ({}));
  if (String(id) === String(me.id) && is_active === false) {
    return Response.json({ error: 'You cannot deactivate your own account.' }, { status: 400 });
  }
  if (typeof is_active === 'boolean') {
    await q('UPDATE users SET is_active = $1 WHERE id = $2', [is_active, id]);
    await audit(me.id, is_active ? 'activate' : 'deactivate', 'user', id, null);
  }
  if (password !== undefined) {
    if (password.length < 8) return Response.json({ error: 'Password must be at least 8 characters.' }, { status: 400 });
    await q('UPDATE users SET password_hash = $1, must_change_password = TRUE, failed_logins = 0, locked_until = NULL WHERE id = $2', [
      await bcrypt.hash(password, 12), id,
    ]);
    await audit(me.id, 'password_reset', 'user', id, null);
  }
  return Response.json({ ok: true });
}
