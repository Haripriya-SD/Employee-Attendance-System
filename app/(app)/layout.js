import { redirect } from 'next/navigation';
import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import LogoutButton from './LogoutButton';
import { ToastProvider } from '@/components/Toast';
import NavLink from '@/components/NavLink';

export default async function AppLayout({ children }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  const isAdmin = me.role === 'admin';
  const pending = isAdmin ? Number((await q("SELECT (SELECT count(*) FROM onboarding_requests WHERE status = 'pending') + (SELECT count(*) FROM change_requests WHERE status = 'pending' AND request_type = 'employee_edit') AS n"))[0].n) : 0;
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">✨ HRMS</div>
        <NavLink href="/dashboard">🏠 Dashboard</NavLink>
        <div className="group">Attendance</div>
        <NavLink href="/attendance">🗓️ Attendance Register</NavLink>
        <div className="group">Employee Hub</div>
        <NavLink href="/employees">👥 Employee List</NavLink>
        <NavLink href="/employees/new">➕ Add Employee</NavLink>
        <NavLink href="/requests">📬 {isAdmin ? 'All Requests' : 'My Requests'}</NavLink>
        {isAdmin && (
          <>
            <div className="group">Administration</div>
            <NavLink href="/admin/approvals">✅ Approvals{pending > 0 && <span className="badge">{pending}</span>}</NavLink>
            <NavLink href="/admin/shifts">⏰ Shifts</NavLink>
            <NavLink href="/admin/vendors">🏢 Vendors</NavLink>
            <NavLink href="/admin/vendor-summary">💼 Vendor Summary</NavLink>
            <NavLink href="/admin/blacklist">⛔ Blacklist</NavLink>
            <NavLink href="/admin/locations">📍 Locations</NavLink>
            <NavLink href="/admin/users">🔑 Users</NavLink>
          </>
        )}
        <div className="group">Account</div>
        <NavLink href="/account/password">🔐 Change password</NavLink>
        <LogoutButton />
        <div className="who">{me.email}<br />{isAdmin ? 'Admin' : 'Location HR'}</div>
      </nav>
      <ToastProvider>
      <main className="main">
        {me.must_change_password && (
          <div className="banner">You are using a temporary password. <Link href="/account/password"><u>Change it now.</u></Link></div>
        )}
        {children}
      </main>
      </ToastProvider>
    </div>
  );
}
