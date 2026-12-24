"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-spt-border bg-spt-tint text-spt">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-bold tracking-tight text-ink">Có lỗi xảy ra</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        Trang không tải được. Nếu bạn đang làm bài, bài làm vẫn được lưu trên máy của bạn. Hãy thử
        tải lại hoặc quay về trang chủ.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
        >
          Thử lại
        </button>
        <Link
          href="/"
          className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
        >
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
