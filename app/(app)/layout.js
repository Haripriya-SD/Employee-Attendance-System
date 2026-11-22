import { redirect } from 'next/navigation';
import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import LogoutButton from './LogoutButton';
import { ToastProvider } from '@/components/Toast';

export default async function AppLayout({ children }) {
  const me = await currentUser();
  if (!me) redirect('/login');
  const isAdmin = me.role === 'admin';
  const pending = isAdmin ? Number((await q("SELECT (SELECT count(*) FROM onboarding_requests WHERE status = 'pending') + (SELECT count(*) FROM change_requests WHERE status = 'pending' AND request_type = 'employee_edit') AS n"))[0].n) : 0;
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">✨ HRMS</div>
        <Link href="/dashboard">🏠 Dashboard</Link>
        <div className="group">Attendance</div>
        <Link href="/attendance">🗓️ Attendance Register</Link>
        <div className="group">Employee Hub</div>
        <Link href="/employees">👥 Employee List</Link>
        <Link href="/employees/new">➕ Add Employee</Link>
        <Link href="/requests">📬 {isAdmin ? 'All Requests' : 'My Requests'}</Link>
        {isAdmin && (
          <>
            <div className="group">Administration</div>
            <Link href="/admin/approvals">✅ Approvals{pending > 0 && <span className="badge">{pending}</span>}</Link>
            <Link href="/admin/shifts">⏰ Shifts</Link>
            <Link href="/admin/vendors">🏢 Vendors</Link>
            <Link href="/admin/vendor-summary">💼 Vendor Summary</Link>
            <Link href="/admin/locations">📍 Locations</Link>
            <Link href="/admin/users">🔑 Users</Link>
          </>
        )}
        <div className="group">Account</div>
        <Link href="/account/password">🔐 Change password</Link>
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
