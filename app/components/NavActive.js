'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

// Highlights the sidebar link for the page you are on (works on every page).
export default function NavActive() {
  const pathname = usePathname();
  useEffect(() => {
    const links = [...document.querySelectorAll('.side a[href]')];
    let best = null, bestLen = -1;
    for (const a of links) {
      const href = a.getAttribute('href').split('?')[0].replace(/\/$/, '') || '/';
      const hit = pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
      if (hit && href.length > bestLen) { best = a; bestLen = href.length; }
    }
    links.forEach((a) => a.classList.toggle('active', a === best));
  }, [pathname]);
  return null;
}
