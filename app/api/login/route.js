import bcrypt from 'bcryptjs';
import { q, audit } from '@/lib/db';
import { createSession } from '@/lib/auth';

const DUMMY = bcrypt.hashSync('not-a-real-password', 12); // keeps timing the same for unknown emails

export async function POST(req) {
  const { email = '', password = '' } = await req.json().catch(() => ({}));
  const [u] = await q(
    'SELECT id, password_hash, is_active, failed_logins, locked_until, must_change_password FROM users WHERE email = $1',
    [email.trim()]
  );
  const fail = () => Response.json({ error: 'Email or password is incorrect.' }, { status: 401 });

  if (u?.locked_until && new Date(u.locked_until) > new Date()) {
    return Response.json({ error: 'Too many failed attempts. Try again in 15 minutes.' }, { status: 429 });
  }
  const ok = await bcrypt.compare(password, u?.password_hash || DUMMY);
  if (!u || !u.is_active || !ok) {
    if (u) {
      await q(
        `UPDATE users SET failed_logins = failed_logins + 1,
                locked_until = CASE WHEN failed_logins + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END
          WHERE id = $1`,
        [u.id]
      );
    }
    return fail();
  }
  await q('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
  await createSession(u.id);
  await audit(u.id, 'login', 'user', u.id, null);
  return Response.json({ ok: true, mustChange: u.must_change_password });
}
