'use client';
import { useState } from 'react';

export default function EditForm({ e, isAdmin, locations, shifts, vendors, blocked }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(ev) {
    ev.preventDefault();
    setBusy(true); setError('');
    const f = Object.fromEntries(new FormData(ev.target));
    const { reason, ...changes } = f;
    const res = await fetch(`/api/employees/${e.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes, reason }) });
    const data = await res.json();
    if (res.ok) window.location.href = data.pending ? '/requests?toast=requested' : '/employees?toast=updated';
    else { setError(data.error); setBusy(false); }
  }
  const opts = (list) => list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);

  return (
    <form className="card" onSubmit={submit}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
        <label>Employee ID<input value={e.employee_code} disabled /></label>
        <label>Employee name<input name="full_name" defaultValue={e.full_name} required /></label>
        <label>Father&rsquo;s name<input name="father_name" defaultValue={e.father_name || ''} /></label>
        <label>Date of birth<input name="date_of_birth" type="date" defaultValue={e.date_of_birth || ''} /></label>
        <label>Mobile no.<input name="phone" inputMode="numeric" maxLength={10} defaultValue={e.phone || ''} /></label>
        <label>Gender<select name="gender" defaultValue={e.gender || ''}><option value="">Not set</option><option value="male">Male</option><option value="female">Female</option></select></label>
        <label>Date of joining<input name="date_of_joining" type="date" defaultValue={e.date_of_joining} required /></label>
        <label>Date of leaving<input name="date_of_leaving" type="date" defaultValue={e.date_of_leaving || ''} /></label>
        <label>Vendor<select name="vendor_id" defaultValue={e.vendor_id || ''}><option value="">No vendor (direct employee)</option>{opts(vendors)}</select></label>
        <label>Assigned work shift<select name="default_shift_id" defaultValue={e.default_shift_id || ''} required>{opts(shifts)}</select></label>
        {isAdmin && <label>Location<select name="location_id" defaultValue={e.location_id} required>{opts(locations)}</select></label>}
        <label>{isAdmin ? 'Reason (optional)' : 'Reason for Admin (required)'}<input name="reason" required={!isAdmin} placeholder="Why is this change needed?" /></label>
      </div>
      <p className="off" style={{ marginBottom: 0 }}>Aadhaar and bank details can&rsquo;t be edited here yet.{!isAdmin && ' Location can only be changed by Admin.'}</p>
      <p style={{ margin: '1.25rem 0 0' }}><button className="btn" disabled={busy || blocked}>{busy ? 'Saving…' : isAdmin ? 'Save changes' : 'Send to Admin'}</button></p>
      <p className="err" role="alert">{error}</p>
    </form>
  );
}
