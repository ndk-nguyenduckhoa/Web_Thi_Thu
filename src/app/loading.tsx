export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6" role="status" aria-label="Đang tải">
      <div className="mb-6 h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
      <div className="mb-4 h-12 animate-pulse rounded-xl bg-slate-200" />
      <div className="mb-6 h-11 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
      <span className="sr-only">Đang tải dữ liệu…</span>
    </div>
  );
}
