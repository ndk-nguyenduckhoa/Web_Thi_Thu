"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import {
  createSupabaseBrowserClient,
  isSupabasePublicConfigured,
} from "@/lib/supabase/client";

export function ResetPasswordForm() {
  const router = useRouter();
  const [ready, setReady] = useState<"checking" | "ok" | "no-session">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!isSupabasePublicConfigured()) {
      setReady("no-session");
      return;
    }
    createSupabaseBrowserClient()
      .auth.getUser()
      .then(({ data }) => setReady(data.user ? "ok" : "no-session"))
      .catch(() => setReady("no-session"));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Mật khẩu phải có ít nhất 6 ký tự.");
      return;
    }
    if (password !== confirm) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setLoading(true);
    try {
      const { error: err } = await createSupabaseBrowserClient().auth.updateUser({ password });
      if (err) {
        const lower = err.message.toLowerCase();
        setError(
          lower.includes("different from the old")
            ? "Mật khẩu mới phải khác mật khẩu cũ."
            : lower.includes("at least")
            ? "Mật khẩu phải có ít nhất 6 ký tự."
            : "Không thể đổi mật khẩu. Liên kết có thể đã hết hạn — hãy yêu cầu liên kết mới."
        );
        return;
      }
      setDone(true);
      window.setTimeout(() => {
        router.push("/");
        router.refresh();
      }, 1800);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md items-center px-4 py-10">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-bold text-slate-900">Đặt mật khẩu mới</h1>

        {ready === "checking" && (
          <p className="mt-4 flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang xác thực liên kết...
          </p>
        )}

        {ready === "no-session" && (
          <div className="mt-4 space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.</span>
            </div>
            <Link
              href="/forgot-password"
              className="inline-block text-sm font-semibold text-[#1D4ED8] hover:underline"
            >
              Yêu cầu liên kết mới
            </Link>
          </div>
        )}

        {ready === "ok" && done && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Đã đổi mật khẩu thành công. Đang chuyển về trang chủ...</span>
          </div>
        )}

        {ready === "ok" && !done && (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div>
              <label htmlFor="new-password" className="mb-1 block text-xs font-semibold text-slate-700">
                Mật khẩu mới
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className="mb-1 block text-xs font-semibold text-slate-700">
                Nhập lại mật khẩu mới
              </label>
              <input
                id="confirm-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              <span>{loading ? "Đang lưu..." : "Đổi mật khẩu"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
