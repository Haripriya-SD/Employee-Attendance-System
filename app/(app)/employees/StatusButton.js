'use client';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';

export default function StatusButton({ id, status }) {
  const router = useRouter();
  const toast = useToast();
  async function flip() {
    await fetch('/api/employees', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status: status === 'active' ? 'inactive' : 'active' }) });
    toast.ok(status === 'active' ? '😴 Employee marked inactive.' : '✅ Employee marked active! 🎉');
    router.refresh();
  }
  return <button className="btn ghost" onClick={flip}>{status === 'active' ? 'Make inactive' : 'Make active'}</button>;
}
