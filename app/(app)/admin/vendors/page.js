import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import VendorsClient from './VendorsClient';

export default async function Vendors() {
  if (!(await requireAdmin())) redirect('/dashboard');
  const rows = await q(`SELECT v.id, v.name, v.contact_person, v.phone, v.email, v.gstin, v.service_charge_pct::text AS pct, v.is_active,
      (SELECT count(*) FROM employees e WHERE e.vendor_id = v.id)::int AS workers FROM vendors v ORDER BY v.name`);
  return (
    <>
      <h1>🏢 Vendors</h1>
      <p className="sub">Agencies that supply contract workers. Contract workers are paid through the vendor, so they never get payslips.</p>
      <VendorsClient rows={rows} />
    </>
  );
}
