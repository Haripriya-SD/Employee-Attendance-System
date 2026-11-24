'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

export default function LocationsClient({ rows }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    const form = e.target;
    const f = Object.fromEntries(new FormData(form));
    const res = await fetch('/api/locations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    const data = await res.json();
    if (res.ok) { toast.ok(`📍 ${f.name} added successfully! 🎉`); form.reset(); setError(''); router.refresh(); } else setError(data.error);
  }
  async function toggle(r) {
    await fetch('/api/locations', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, is_active: !r.is_active }) });
    toast.ok(r.is_active ? `😴 ${r.name} deactivated successfully.` : `✅ ${r.name} activated successfully! 🎉`);
    router.refresh();
  }

  return (
    <>
      <form className="card grid" onSubmit={add}>
        <label>Code<input name="code" required maxLength={20} placeholder="e.g. PUN" /></label>
        <label>Name<input name="name" required placeholder="e.g. Pune" /></label>
        <label>City<input name="city" /></label>
        <label>State<input name="state" /></label>
        <button className="btn">Add location</button>
        <p className="err" role="alert" style={{ gridColumn: '1 / -1' }}>{error}</p>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>City</th><th>State</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.is_active ? '' : 'off'}>
                <td>{r.code}</td><td>{r.name}</td><td>{r.city}</td><td>{r.state}</td>
                <td><span className={r.is_active ? 'tag' : 'tag gray'}>{r.is_active ? 'Active' : 'Inactive'}</span></td>
                <td><button className="btn ghost" onClick={() => toggle(r)}>{r.is_active ? 'Deactivate' : 'Activate'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
