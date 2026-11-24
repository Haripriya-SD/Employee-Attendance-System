'use client';
import { useState } from 'react';

export default function EmployeeForm({ isAdmin, locations, shifts, vendors, nextCode }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const res = await fetch('/api/employees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
    const data = await res.json();
    if (res.ok) window.location.href = `/employees?toast=${data.pending ? 'submitted' : 'added'}`;
    else { setError(data.error); setBusy(false); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
        <label>Employee ID<input name="employee_code" required defaultValue={nextCode} /></label>
        <label>Employee name<input name="full_name" required /></label>
        <label>Father&rsquo;s name<input name="father_name" /></label>
        <label>Date of birth<input name="date_of_birth" type="date" /></label>
        <label>Mobile no.<input name="phone" inputMode="numeric" maxLength={10} /></label>
        <label>Aadhaar number (required)<input name="aadhaar" inputMode="numeric" maxLength={14} autoComplete="off" required /></label>
        <label>Gender<select name="gender" defaultValue=""><option value="">Select</option><option value="male">Male</option><option value="female">Female</option></select></label>
        <label>Date of joining<input name="date_of_joining" type="date" required /></label>
        <label>Bank account number<input name="bank_account" inputMode="numeric" autoComplete="off" /></label>
        <label>Bank name<input name="bank_name" /></label>
        <label>IFSC code<input name="ifsc" maxLength={11} /></label>
        <label>Vendor (leave empty for direct employee)
          <select name="vendor_id" defaultValue=""><option value="">No vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        </label>
        <label>Location
          <select name="location_id" required defaultValue=""><option value="" disabled>Select a location</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        </label>
        <label>Assigned work shift
          <select name="shift_id" required defaultValue=""><option value="" disabled>Select a shift</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>
        {isAdmin && <label>Current status<select name="status" defaultValue="active"><option value="active">Active</option><option value="inactive">Inactive</option></select></label>}
      </div>
      <p style={{ margin: '1.25rem 0 0' }}><button className="btn" disabled={busy}>{busy ? 'Saving…' : isAdmin ? 'Save employee' : 'Submit for approval'}</button></p>
      <p className={error.startsWith('⛔') ? 'blocked-box' : 'err'} role="alert">{error}</p>
    </form>
  );
}
