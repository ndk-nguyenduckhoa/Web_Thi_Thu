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
      <AlertTriangle className="mb-4 h-10 w-10 text-amber-600" />
      <h1 className="text-xl font-bold text-slate-900">Có lỗi xảy ra</h1>
      <p className="mt-2 text-sm text-slate-600">
        Trang không tải được. Nếu bạn đang làm bài, bài làm vẫn được lưu trên máy của bạn. Hãy thử
        tải lại hoặc quay về trang chủ.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Thử lại
        </button>
        <Link
          href="/"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
