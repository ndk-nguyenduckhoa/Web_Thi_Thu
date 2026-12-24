export default function ExamLoading() {
  return (
    <div
      className="min-h-screen bg-canvas"
      role="status"
      aria-label="Đang tải phòng thi"
    >
      {/* Top exam bar skeleton */}
      <div className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="h-9 w-16 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-5 w-56 animate-pulse rounded-md bg-slate-200 sm:w-80" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-200" />
            <div className="hidden h-10 w-24 animate-pulse rounded-lg bg-slate-200 lg:block" />
          </div>
        </div>
      </div>

      {/* Main 2-column skeleton */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_304px]">
        <div className="space-y-4">
          <div className="h-7 w-72 animate-pulse rounded-lg bg-slate-200" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-xl border border-slate-200 bg-surface"
            />
          ))}
        </div>
        <div className="hidden h-80 animate-pulse rounded-xl border border-slate-200 bg-surface lg:block" />
      </div>
      <p className="pb-8 text-center text-sm text-ink-muted">
        Đang chuẩn bị phòng thi…
      </p>
    </div>
  );
}
