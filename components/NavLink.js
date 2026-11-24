'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Sidebar link that highlights the page you are on
export default function NavLink({ href, children }) {
  const path = usePathname();
  const active = path === href
    || (href === '/employees' && /^\/employees\/\d+/.test(path))
    || (!['/employees', '/dashboard'].includes(href) && path.startsWith(href + '/'));
  return <Link href={href} className={active ? 'active' : undefined} aria-current={active ? 'page' : undefined}>{children}</Link>;
}
