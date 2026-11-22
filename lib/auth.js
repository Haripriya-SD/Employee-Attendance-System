import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { q } from './db';

const key = () => new TextEncoder().encode(process.env.SESSION_SECRET);

export async function createSession(userId) {
  const token = await new SignJWT({ uid: String(userId) })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('8h')
    .sign(key());
  (await cookies()).set('session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 8 * 3600,
  });
}

// Reads the user fresh from the database on every request, so deactivating
// a user or changing their locations takes effect immediately.
export async function currentUser() {
  const token = (await cookies()).get('session')?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const [u] = await q(
      `SELECT u.id, u.email, u.is_active, u.must_change_password, r.code AS role
         FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
      [payload.uid]
    );
    if (!u || !u.is_active) return null;
    const locs =
      u.role === 'admin'
        ? await q('SELECT id FROM locations WHERE is_active')
        : await q(
            `SELECT l.id FROM user_locations ul JOIN locations l ON l.id = ul.location_id
              WHERE ul.user_id = $1 AND l.is_active`,
            [u.id]
          );
    u.locationIds = locs.map((l) => l.id);
    return u;
  } catch {
    return null;
  }
}

export async function requireAdmin() {
  const u = await currentUser();
  return u && u.role === 'admin' ? u : null;
}
