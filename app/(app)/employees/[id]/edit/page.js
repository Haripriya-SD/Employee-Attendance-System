import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { canSee } from '@/lib/attendance';
import EditForm from './EditForm';
import TerminateBox from './TerminateBox';
import { todayIST } from '@/lib/attendance';

export default async function EditEmployee({ params }) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) redirect('/login');
  if (!/^\d+$/.test(id)) notFound();
  const [e] = await q(
    `SELECT id::text AS id, employee_code, status::text AS status, full_name, father_name, date_of_birth, phone, gender::text AS gender,
            date_of_joining, date_of_leaving, location_id::text AS location_id, vendor_id::text AS vendor_id, default_shift_id::text AS default_shift_id,
            (aadhaar_hash IS NOT NULL) AS has_aadhaar
       FROM employees WHERE id = $1`, [id]);
  if (!e || !canSee(me, e.location_id)) notFound();
  if (e.status === 'onboarding') redirect('/employees');
  const isAdmin = me.role === 'admin';
  const [locations, shifts, vendors, [pending]] = await Promise.all([
    q('SELECT id::text AS id, name FROM locations WHERE is_active OR id = $1 ORDER BY name', [e.location_id]),
    q('SELECT id::text AS id, name FROM shifts WHERE is_active OR id = $1 ORDER BY id', [e.default_shift_id || 0]),
    q('SELECT id::text AS id, name FROM vendors WHERE is_active OR id = $1 ORDER BY name', [e.vendor_id || 0]),
    q(`SELECT count(*)::int AS n FROM change_requests WHERE entity = 'employee' AND entity_id = $1 AND status = 'pending' AND request_type = 'employee_edit'`, [id]),
  ]);
  return (
    <>
      <h1>✏️ Edit {e.employee_code}</h1>
      <p className="sub">{isAdmin ? 'Changes are saved immediately.' : 'Your changes go to Admin for approval. Nothing changes until Admin approves.'}</p>
      {e.status === 'terminated' && <div className="banner">🛑 This employee was terminated{e.date_of_leaving ? ` on ${e.date_of_leaving}` : ''}.</div>}
      {pending.n > 0 && !isAdmin && <div className="banner">A change for this employee is already waiting for Admin. You can send another once it is reviewed.</div>}
      <EditForm e={e} isAdmin={isAdmin} locations={locations} shifts={shifts} vendors={vendors} blocked={pending.n > 0 && !isAdmin} />
      {isAdmin && e.status !== 'terminated' && <TerminateBox id={e.id} code={e.employee_code} hasAadhaar={e.has_aadhaar} today={todayIST()} />}
    </>
  );
}
