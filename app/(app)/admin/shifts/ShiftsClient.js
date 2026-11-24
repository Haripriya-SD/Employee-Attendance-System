'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

const send = (method, body) => fetch('/api/shifts', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export default function ShiftsClient({ rows }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  async function add(e) {
    e.preventDefault();
    const form = e.target;
    const res = await send('POST', Object.fromEntries(new FormData(form)));
    const data = await res.json();
    if (res.ok) { toast.ok('⏰ Shift added successfully! 🎉'); form.reset(); setError(''); router.refresh(); } else setError(data.error);
  }
  async function toggle(r) {
    await send('PATCH', { id: r.id, is_active: !r.is_active });
    toast.ok(r.is_active ? `😴 ${r.name} deactivated successfully.` : `✅ ${r.name} activated successfully! 🎉`);
    router.refresh();
  }
  async function saveTimes(e, r) {
    e.preventDefault();
    const f = new FormData(e.target);
    const res = await send('PATCH', { id: r.id, start_time: f.get('start_time'), end_time: f.get('end_time') });
    const data = await res.json();
    if (res.ok) { toast.ok('🕒 Shift timings updated successfully!'); setEditing(null); setError(''); router.refresh(); } else setError(data.error);
  }

  return (
    <>
      <form className="card grid" onSubmit={add}>
        <label>Shift name<input name="name" required placeholder="e.g. Split Shift" /></label>
        <label>Start time (optional)<input name="start_time" type="time" /></label>
        <label>End time (optional)<input name="end_time" type="time" /></label>
        <label>Break (minutes)<input name="break_minutes" type="number" min="0" defaultValue="0" /></label>
        <label>Grace (minutes)<input name="grace_minutes" type="number" min="0" defaultValue="0" /></label>
        <button className="btn">Add shift</button>
        <p className="err" role="alert" style={{ gridColumn: '1 / -1' }}>{error}</p>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Shift</th><th>Timing</th><th>Break</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.is_active ? '' : 'off'}>
                <td>{r.name}</td>
                <td>
                  {editing === r.id ? (
                    <form onSubmit={(e) => saveTimes(e, r)} style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
                      <input name="start_time" type="time" defaultValue={r.start_time} /> to <input name="end_time" type="time" defaultValue={r.end_time} />
                      <button className="btn ghost">Save</button>
                      <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  ) : r.start_time ? `${r.start_time} – ${r.end_time}` : <span className="off">Not set</span>}
                </td>
                <td>{r.break_minutes} min</td>
                <td><span className={r.is_active ? 'tag' : 'tag gray'}>{r.is_active ? 'Active' : 'Inactive'}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn ghost" onClick={() => setEditing(r.id)}>Edit times</button>{' '}
                  <button className="btn ghost" onClick={() => toggle(r)}>{r.is_active ? 'Deactivate' : 'Activate'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
