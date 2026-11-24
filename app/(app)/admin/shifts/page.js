import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import ShiftsClient from './ShiftsClient';

export default async function Shifts() {
  if (!(await requireAdmin())) redirect('/dashboard');
  const rows = await q('SELECT id, name, start_time, end_time, break_minutes, grace_minutes, is_active FROM shifts ORDER BY id');
  const shifts = rows.map((r) => ({ ...r, start_time: r.start_time?.slice(0, 5) || '', end_time: r.end_time?.slice(0, 5) || '' }));
  return (
    <>
      <h1>⏰ Shifts</h1>
      <p className="sub">Shifts you add here appear for every location. Times are optional and can be added or changed later.</p>
      <ShiftsClient rows={shifts} />
    </>
  );
}
