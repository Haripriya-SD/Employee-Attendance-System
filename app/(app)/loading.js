// Shown instantly while a page is loading, so the app feels fast
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="sk sk-title" />
      <div className="sk-row"><div className="sk sk-card" /><div className="sk sk-card" /><div className="sk sk-card" /></div>
      <div className="sk sk-block" />
    </div>
  );
}
