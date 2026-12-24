import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-canvas px-4 py-16">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-8 text-center shadow-card">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-tint text-brand">
          <FileQuestion className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-ink">
          Không tìm thấy trang
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          Đề thi hoặc đường dẫn bạn yêu cầu không tồn tại trong hệ thống.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
        >
          Quay về kho đề
        </Link>
      </div>
    </div>
  );
}
