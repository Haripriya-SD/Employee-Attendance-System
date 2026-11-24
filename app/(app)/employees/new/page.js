import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import EmployeeForm from './EmployeeForm';

const PREFIX = 'KCHS';

export default async function AddEmployee() {
  const me = await currentUser();
  if (!me) redirect('/login');
  const isAdmin = me.role === 'admin';
  const locations = isAdmin
    ? await q('SELECT id, name FROM locations WHERE is_active ORDER BY name')
    : await q('SELECT id, name FROM locations WHERE id = ANY($1::bigint[]) ORDER BY name', [me.locationIds]);
  const shifts = await q('SELECT id, name FROM shifts WHERE is_active ORDER BY id');
  const vendors = await q('SELECT id, name FROM vendors WHERE is_active ORDER BY name');
  const [{ n }] = await q(`SELECT COALESCE(MAX(substring(employee_code from '[0-9]+$')::int), 1000) + 1 AS n FROM employees WHERE employee_code ~ $1`, [`^${PREFIX}-?[0-9]+$`]);
  return (
    <>
      <h1>➕ Add New Employee</h1>
      <p className="sub">{isAdmin ? 'The employee is created immediately.' : 'Your request goes to Admin. The employee becomes active once approved.'}</p>
      <EmployeeForm isAdmin={isAdmin} locations={locations} shifts={shifts} vendors={vendors} nextCode={`${PREFIX}${n}`} />
    </>
  );
}
