'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

const post = (method, body) =>
  fetch('/api/users', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export default function UsersClient({ rows, locations, myId }) {
  const router = useRouter();
  const toast = useToast();
  const [role, setRole] = useState('location_hr');
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    const res = await post('POST', {
      email: f.get('email'), password: f.get('password'), role,
      locationIds: f.getAll('loc'),
    });
    const data = await res.json();
    if (res.ok) { toast.ok(`👤 User ${f.get('email')} created successfully! 🎉`); form.reset(); setError(''); router.refresh(); } else setError(data.error);
  }
  async function toggle(u) {
    const r = await post('PATCH', { id: u.id, is_active: !u.is_active });
    if (!r.ok) setError((await r.json()).error); else toast.ok(u.is_active ? `😴 ${u.email} deactivated successfully.` : `✅ ${u.email} activated successfully! 🎉`);
    router.refresh();
  }
  async function reset(u) {
    const password = window.prompt(`New temporary password for ${u.email} (min 8 characters):`);
    if (!password) return;
    const r = await post('PATCH', { id: u.id, password });
    setError(r.ok ? '' : (await r.json()).error);
    if (r.ok) toast.ok('🔑 Password reset successfully! The user must change it at next login.');
  }

  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Create user</h2>
        <div className="grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '.9rem' }}>
          <label>Email<input name="email" type="email" required /></label>
          <label>Temporary password<input name="password" type="text" required minLength={8} autoComplete="off" /></label>
          <label>Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="location_hr">Location HR</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
        {role === 'location_hr' && (
          <fieldset style={{ border: 0, padding: 0, margin: '1rem 0 0' }}>
            <legend style={{ color: 'var(--muted)', fontSize: '.88rem', marginBottom: '.4rem' }}>Locations this user can access</legend>
            <div className="checks">
              {locations.map((l) => <label key={l.id}><input type="checkbox" name="loc" value={l.id} />{l.name}</label>)}
            </div>
          </fieldset>
        )}
        <p style={{ margin: '1rem 0 0' }}><button className="btn">Create user</button></p>
        <p className="err" role="alert">{error}</p>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Email</th><th>Role</th><th>Locations</th><th>Last login</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className={u.is_active ? '' : 'off'}>
                <td>{u.email}</td>
                <td>{u.role === 'admin' ? 'Admin' : 'Location HR'}</td>
                <td>{u.role === 'admin' ? 'All' : u.locations || '—'}</td>
                <td>{u.last_login_at}</td>
                <td><span className={u.is_active ? 'tag' : 'tag gray'}>{u.is_active ? 'Active' : 'Inactive'}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn ghost" onClick={() => reset(u)}>Reset password</button>{' '}
                  {String(u.id) !== myId && <button className="btn ghost" onClick={() => toggle(u)}>{u.is_active ? 'Deactivate' : 'Activate'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
