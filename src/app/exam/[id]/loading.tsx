export default function ExamLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6" role="status" aria-label="Đang tải đề thi">
      <div className="mb-6 h-10 w-80 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="hidden h-72 animate-pulse rounded-xl border border-slate-200 bg-white lg:block" />
      </div>
      <p className="mt-6 text-center text-sm text-slate-500">Đang chuẩn bị phòng thi…</p>
    </div>
  );
}
