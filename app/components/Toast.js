'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const Ctx = createContext(null);

const LOOK = {
  success: { emoji: '✅', bg: 'linear-gradient(135deg,#10b981,#059669)' },
  deleted: { emoji: '🗑️', bg: 'linear-gradient(135deg,#f43f5e,#be123c)' },
  error:   { emoji: '❌', bg: 'linear-gradient(135deg,#ef4444,#b91c1c)' },
  info:    { emoji: '💡', bg: 'linear-gradient(135deg,#3b82f6,#6366f1)' },
  warning: { emoji: '⚠️', bg: 'linear-gradient(135deg,#f59e0b,#d97706)' },
};

// Words used in messages, keyed by the first part of the /api/ path.
const NAMES = {
  users: 'User', locations: 'Location', employees: 'Employee', employee: 'Employee',
  vendors: 'Vendor', shifts: 'Shift', onboarding: 'Onboarding request',
  attendance: 'Attendance', holidays: 'Holiday', leave: 'Leave request',
};
const SKIP = /login|logout|preview|validate|dry|check|export|template|download|search/i;

function describe(method, path, body) {
  const seg = path.replace(/^\/api\//, '').split('/').filter(Boolean);
  const first = seg[0] || '';
  const name = NAMES[first] || (first ? first.charAt(0).toUpperCase() + first.slice(1).replace(/s$/, '') : 'Record');
  if (/password/.test(path)) return ['success', 'Password changed successfully!', '🔐'];
  if (body && body.password && first === 'users' && method !== 'POST') return ['success', 'Password reset successfully!', '🔑'];
  if (/approve/.test(path)) return ['success', `${name} approved successfully!`, '👍'];
  if (/reject/.test(path)) return ['deleted', `${name} rejected.`, '🚫'];
  if (/upload|import|bulk/.test(path)) return ['success', 'Bulk upload completed successfully!', '📤'];
  if (first === 'attendance') return ['success', 'Attendance saved successfully!', '📝'];
  if (method === 'DELETE') return ['deleted', `${name} deleted successfully!`, '🗑️'];
  if (body && typeof body.is_active === 'boolean') {
    return body.is_active ? ['success', `${name} activated successfully!`, '🟢'] : ['warning', `${name} deactivated.`, '🔴'];
  }
  if (method === 'POST') return ['success', `${name} added successfully!`, '🎉'];
  return ['success', `${name} updated successfully!`, '✏️'];
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const dismiss = useCallback((id) => {
    setItems((l) => l.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 280);
  }, []);
  const show = useCallback((type, message, emoji) => {
    const id = Date.now() + Math.random();
    setItems((l) => [...l.filter((t) => !t.leaving).slice(-3), { id, type, message, emoji }]);
    setTimeout(() => dismiss(id), 3600);
  }, [dismiss]);
  const showRef = useRef(show);
  showRef.current = show;

  // Shows a pop-up automatically for every save/add/delete the app sends to /api/,
  // so every screen gets one without editing each page.
  useEffect(() => {
    if (window.__hrmsFetchPatched) return;
    window.__hrmsFetchPatched = true;
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const res = await orig(input, init);
      try {
        const method = (init?.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
        const url = typeof input === 'string' ? input : input.url || String(input);
        const path = new URL(url, window.location.origin).pathname;
        if (method === 'GET' || !path.startsWith('/api/') || SKIP.test(path)) return res;
        let body = null;
        if (typeof init?.body === 'string') { try { body = JSON.parse(init.body); } catch {} }
        if (body && (body.preview === true || body.dryRun === true || body.confirm === false)) return res;
        if (res.ok) {
          const [type, msg, emoji] = describe(method, path, body);
          showRef.current(type, msg, emoji);
        } else {
          res.clone().json().then(
            (d) => showRef.current('error', d?.error || 'Something went wrong. Please try again.'),
            () => showRef.current('error', 'Something went wrong. Please try again.')
          );
        }
      } catch {}
      return res;
    };
  }, []);

  const api = {
    success: (m, e) => show('success', m, e),
    deleted: (m, e) => show('deleted', m, e),
    error: (m, e) => show('error', m, e),
    info: (m, e) => show('info', m, e),
    warning: (m, e) => show('warning', m, e),
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <style>{`
        @keyframes toastIn{0%{transform:translateX(120%) scale(.85);opacity:0}100%{transform:none;opacity:1}}
        @keyframes toastOut{to{transform:translateX(120%) scale(.9);opacity:0}}
        @keyframes toastPop{0%{transform:scale(0) rotate(-30deg)}60%{transform:scale(1.4) rotate(8deg)}100%{transform:scale(1) rotate(0)}}
        @keyframes toastBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
        @keyframes toastShine{from{transform:translateX(-120%)}to{transform:translateX(220%)}}
      `}</style>
      <div aria-live="polite" style={{ position: 'fixed', top: 18, right: 18, zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.map((t) => {
          const s = LOOK[t.type] || LOOK.info;
          return (
            <div key={t.id} role="status" onClick={() => dismiss(t.id)}
              style={{ position: 'relative', overflow: 'hidden', cursor: 'pointer', background: s.bg, color: '#fff',
                padding: '14px 20px 17px', borderRadius: 18, minWidth: 260, maxWidth: 380, fontWeight: 600,
                border: '1px solid rgba(255,255,255,.25)',
                boxShadow: '0 16px 34px -8px rgba(0,0,0,.4)', display: 'flex', gap: 12, alignItems: 'center',
                animation: t.leaving ? 'toastOut .28s ease-in forwards' : 'toastIn .45s cubic-bezier(.34,1.56,.64,1)' }}>
              <span style={{ position: 'absolute', top: 0, bottom: 0, width: '35%', background: 'linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent)', animation: 'toastShine .9s ease .15s both', pointerEvents: 'none' }} />
              <span style={{ fontSize: 26, display: 'inline-block', animation: 'toastPop .6s cubic-bezier(.34,1.56,.64,1) .1s both' }}>{t.emoji || s.emoji}</span>
              <span>{t.message}</span>
              <span style={{ position: 'absolute', left: 0, bottom: 0, height: 4, width: '100%', transformOrigin: 'left', background: 'rgba(255,255,255,.6)', animation: 'toastBar 3.6s linear forwards' }} />
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

// Manual use in any client component: const toast = useToast(); toast.success('Saved!', '🎉');
export const useToast = () => useContext(Ctx);
