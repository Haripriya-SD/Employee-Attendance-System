import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import StatusButton from './StatusButton';

const PAGE = 50;
const LABEL = { active: 'Active', inactive: 'Inactive', onboarding: 'Pending approval', on_notice: 'On notice', resigned: 'Resigned', terminated: 'Terminated' };

export default async function Employees({ searchParams }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  const sp = await searchParams;
  const search = (sp.q || '').trim(), loc = sp.location || '', status = sp.status || '';
  const page = Math.max(1, parseInt(sp.page || '1', 10) || 1);
  const isAdmin = me.role === 'admin';
  const scope = isAdmin ? null : me.locationIds;

  const where = `($1::bigint[] IS NULL OR e.location_id = ANY($1::bigint[]))
    AND ($2::text = '' OR e.employee_code ILIKE $3 OR e.full_name ILIKE $3)
    AND ($4::text = '' OR e.location_id::text = $4) AND ($5::text = '' OR e.status::text = $5)`;
  const like = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
  const args = [scope, search, like, loc, status];
  const [{ count }] = await q(`SELECT count(*) FROM employees e WHERE ${where}`, args);
  const rows = await q(
    `SELECT e.id, e.employee_code, e.full_name, e.status, e.date_of_joining, l.name AS location, s.name AS shift, v.name AS vendor
       FROM employees e JOIN locations l ON l.id = e.location_id
       LEFT JOIN shifts s ON s.id = e.default_shift_id LEFT JOIN vendors v ON v.id = e.vendor_id
      WHERE ${where} ORDER BY e.employee_code LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`, args);
  const locations = isAdmin ? await q('SELECT id, name FROM locations ORDER BY name') : await q('SELECT id, name FROM locations WHERE id = ANY($1::bigint[]) ORDER BY name', [me.locationIds]);

  const total = Number(count);
  const link = (p) => `/employees?${new URLSearchParams({ q: search, location: loc, status, page: String(p) })}`;
  return (
    <>
      <h1>👥 Employee List</h1>
      <p className="sub">{isAdmin ? 'All locations' : 'Your locations only'}</p>
      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={search} placeholder="ID or name" /></label>
        <label>Location
          <select name="location" defaultValue={loc}><option value="">All</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        </label>
        <label>Status
          <select name="status" defaultValue={status}><option value="">All</option>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <button className="btn">Apply filters</button>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>ID</th><th>Name</th><th>Vendor</th><th>Shift</th><th>Location</th><th>Joined</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="off">No employees match. {total === 0 && !search ? 'Use Add Employee to create the first one.' : ''}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.employee_code}</td><td>{r.full_name}</td><td>{r.vendor || <span className="off">Direct</span>}</td>
                <td>{r.shift}</td><td>{r.location}</td><td>{r.date_of_joining}</td>
                <td><span className={r.status === 'active' ? 'tag' : r.status === 'onboarding' ? 'tag warn' : 'tag gray'}>{LABEL[r.status]}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>{r.status !== 'onboarding' && <Link className="btn ghost" href={`/employees/${r.id}/edit`}>✏️ Edit</Link>}{' '}{isAdmin && ['active', 'inactive'].includes(r.status) && <StatusButton id={r.id} status={r.status} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pager">
          <span>{total === 0 ? '0 employees' : `Showing ${(page - 1) * PAGE + 1}–${Math.min(page * PAGE, total)} of ${total}`}</span>
          <span>{page > 1 && <Link href={link(page - 1)}>Previous</Link>}{page > 1 && page * PAGE < total && ' · '}{page * PAGE < total && <Link href={link(page + 1)}>Next</Link>}</span>
        </div>
      </div>
    </>
  );
}
