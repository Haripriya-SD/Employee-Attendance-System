'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const Ctx = createContext({ ok() {}, err() {}, info() {} });
export const useToast = () => useContext(Ctx);

// Messages that survive a page redirect (?toast=added)
const FROM_URL = {
  added: ['ok', '🎉 Employee added successfully!'],
  submitted: ['ok', '📨 Submitted! Admin will review it soon. ✨'],
  updated: ['ok', '✏️ Employee updated successfully! ✨'],
  requested: ['ok', '📨 Change sent to Admin for approval! 🕊️'],
  terminated: ['ok', '🛑 Employee terminated successfully.'],
  blacklisted: ['ok', '⛔ Employee terminated and added to the blacklist.'],
  pwchanged: ['ok', '🔐 Password changed successfully! You are all set.'],
};

export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const n = useRef(0);

  const push = useCallback((type, text) => {
    const id = ++n.current;
    setList((l) => [...l.slice(-3), { id, type, text }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 5000);
  }, []);
  const api = useMemo(() => ({ ok: (t) => push('ok', t), err: (t) => push('err', t), info: (t) => push('info', t) }), [push]);

  useEffect(() => {
    const u = new URL(window.location.href);
    const key = u.searchParams.get('toast');
    if (key && FROM_URL[key]) {
      push(...FROM_URL[key]);
      u.searchParams.delete('toast');
      window.history.replaceState(null, '', u.pathname + u.search);
    }
  }, [push]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <div className="toast-text">{t.text}</div>
            <button aria-label="Dismiss message" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}>×</button>
            <span className="toast-bar" />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
