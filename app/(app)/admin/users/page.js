import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import UsersClient from './UsersClient';

export default async function Users() {
  const me = await requireAdmin();
  if (!me) redirect('/dashboard');
  const users = await q(`
    SELECT u.id, u.email, u.is_active, r.code AS role, u.last_login_at,
           COALESCE(string_agg(l.name, ', ' ORDER BY l.name) FILTER (WHERE l.id IS NOT NULL), '') AS locations
      FROM users u JOIN roles r ON r.id = u.role_id
      LEFT JOIN user_locations ul ON ul.user_id = u.id
      LEFT JOIN locations l ON l.id = ul.location_id
     GROUP BY u.id, r.code ORDER BY u.id`);
  const locations = await q('SELECT id, name FROM locations WHERE is_active ORDER BY name');
  const rows = users.map((u) => ({ ...u, last_login_at: u.last_login_at ? u.last_login_at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Never' }));
  return (
    <>
      <h1>🔑 Users</h1>
      <p className="sub">Admins see every location. Location HR sees only the locations you assign.</p>
      <UsersClient rows={rows} locations={locations} myId={String(me.id)} />
    </>
  );
}
