import bcrypt from 'bcryptjs';
import { q, audit } from '@/lib/db';
import { currentUser } from '@/lib/auth';

export async function POST(req) {
  const me = await currentUser();
  if (!me) return Response.json({ error: 'Not signed in' }, { status: 401 });
  const { current = '', next = '' } = await req.json().catch(() => ({}));
  if (next.length < 8) return Response.json({ error: 'New password must be at least 8 characters.' }, { status: 400 });
  const [row] = await q('SELECT password_hash FROM users WHERE id = $1', [me.id]);
  if (!(await bcrypt.compare(current, row.password_hash))) {
    return Response.json({ error: 'Current password is incorrect.' }, { status: 400 });
  }
  await q('UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE id = $2', [await bcrypt.hash(next, 12), me.id]);
  await audit(me.id, 'password_change', 'user', me.id, null);
  return Response.json({ ok: true });
}
