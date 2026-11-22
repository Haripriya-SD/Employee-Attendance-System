'use client';
import { useEffect, useRef } from 'react';

// Counts smoothly from 0 to `value`. Respects "reduce motion" settings.
export default function CountUp({ value, suffix = '', duration = 1000, delay = 0 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !value) { el.textContent = `${value}${suffix}`; return; }
    let raf;
    const t0 = performance.now() + delay;
    el.textContent = `0${suffix}`;
    const tick = (now) => {
      if (now < t0) { raf = requestAnimationFrame(tick); return; }
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 4); // fast start, soft landing
      el.textContent = `${Math.round(value * eased)}${suffix}`;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, suffix, duration, delay]);
  return <span ref={ref}>{`${value}${suffix}`}</span>;
}
