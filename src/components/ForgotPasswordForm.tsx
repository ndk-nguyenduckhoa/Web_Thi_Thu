"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react";
import {
  createSupabaseBrowserClient,
  isSupabasePublicConfigured,
} from "@/lib/supabase/client";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Vui lòng nhập email đã đăng ký.");
      return;
    }
    if (!isSupabasePublicConfigured()) {
      setError("Hệ thống chưa cấu hình xác thực. Vui lòng liên hệ quản trị viên.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: err } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          "/reset-password"
        )}`,
      });
      if (err) {
        const lower = err.message.toLowerCase();
        setError(
          lower.includes("rate limit") || lower.includes("security purposes")
            ? "Bạn vừa yêu cầu quá nhiều lần. Vui lòng đợi ít phút rồi thử lại."
            : "Không thể gửi email đặt lại mật khẩu. Vui lòng kiểm tra địa chỉ email và thử lại."
        );
        return;
      }
      // Luôn báo thành công kể cả khi email chưa đăng ký (không lộ email nào có tài khoản)
      setSent(true);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md items-center px-4 py-10">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-bold text-slate-900">Quên mật khẩu</h1>
        <p className="mt-1 text-sm text-slate-600">
          Nhập email đã đăng ký, chúng mình sẽ gửi liên kết để bạn đặt mật khẩu mới.
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {sent ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Nếu email này đã đăng ký, bạn sẽ nhận được thư hướng dẫn đặt lại mật khẩu trong ít
              phút. Hãy kiểm tra cả mục Thư rác (Spam).
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="forgot-email" className="mb-1 block text-xs font-semibold text-slate-700">
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hocsinh@example.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              <span>{loading ? "Đang gửi..." : "Gửi liên kết đặt lại mật khẩu"}</span>
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          <Link href="/login" className="font-semibold text-[#1D4ED8] hover:underline">
            ← Quay lại đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
