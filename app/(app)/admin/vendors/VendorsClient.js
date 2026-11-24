'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

const send = (method, body) => fetch('/api/vendors', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export default function VendorsClient({ rows }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    const form = e.target;
    const res = await send('POST', Object.fromEntries(new FormData(form)));
    const data = await res.json();
    if (res.ok) { toast.ok('🏢 Vendor added successfully! 🎉'); form.reset(); setError(''); router.refresh(); } else setError(data.error);
  }
  async function toggle(r) {
    await send('PATCH', { id: r.id, is_active: !r.is_active });
    toast.ok(r.is_active ? `😴 ${r.name} deactivated successfully.` : `✅ ${r.name} activated successfully! 🎉`);
    router.refresh();
  }

  return (
    <>
      <form className="card grid" onSubmit={add}>
        <label>Vendor name<input name="name" required /></label>
        <label>Contact person<input name="contact_person" /></label>
        <label>Phone<input name="phone" /></label>
        <label>Email<input name="email" type="email" /></label>
        <label>GSTIN<input name="gstin" maxLength={15} /></label>
        <label>Service charge (%)<input name="service_charge_pct" type="number" min="0" max="100" step="0.01" defaultValue="0" /></label>
        <button className="btn">Add vendor</button>
        <p className="err" role="alert" style={{ gridColumn: '1 / -1' }}>{error}</p>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Vendor</th><th>Contact</th><th>GSTIN</th><th>Service charge</th><th>Workers</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="off">No vendors yet. Add one above.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={r.is_active ? '' : 'off'}>
                <td>{r.name}</td>
                <td>{[r.contact_person, r.phone].filter(Boolean).join(' · ') || '—'}</td>
                <td>{r.gstin || '—'}</td><td>{Number(r.pct)}%</td><td>{r.workers}</td>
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
