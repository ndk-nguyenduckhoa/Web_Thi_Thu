export default function Loading() {
  return (
    <div
      className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8"
      role="status"
      aria-label="Đang tải kho đề"
    >
      <div className="mb-6 space-y-2">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-slate-200/80" />
      </div>

      {/* Segmented tabs skeleton */}
      <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-surface p-1.5">
        <div className="h-14 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
      </div>

      {/* Search + chips skeleton */}
      <div className="mb-5 space-y-3">
        <div className="h-11 animate-pulse rounded-xl bg-slate-200/80" />
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-9 w-24 shrink-0 animate-pulse rounded-lg bg-slate-200/70"
            />
          ))}
        </div>
      </div>

      {/* Cards skeleton */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-60 animate-pulse rounded-xl border border-slate-200 bg-surface"
          />
        ))}
      </div>
      <span className="sr-only">Đang tải dữ liệu…</span>
    </div>
  );
}
