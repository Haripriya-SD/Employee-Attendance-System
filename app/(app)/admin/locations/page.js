import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import LocationsClient from './LocationsClient';

export default async function Locations() {
  if (!(await requireAdmin())) redirect('/dashboard');
  const rows = await q('SELECT id, code, name, city, state, is_active FROM locations ORDER BY name');
  return (
    <>
      <h1>📍 Locations</h1>
      <p className="sub">Every location you add appears for assignment to Location HR users.</p>
      <LocationsClient rows={rows} />
    </>
  );
}
