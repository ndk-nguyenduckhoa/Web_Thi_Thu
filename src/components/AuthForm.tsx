"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, LogIn, Mail, UserPlus } from "lucide-react";
import {
  createSupabaseBrowserClient,
  isSupabasePublicConfigured,
} from "@/lib/supabase/client";

interface AuthFormProps {
  mode: "login" | "register";
  nextPath?: string;
  initialError?: string;
}

function getSafeNext(nextPath?: string): string {
  if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    return nextPath;
  }
  return "/";
}

function mapSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.";
  }
  if (lower.includes("email not confirmed")) {
    return "Tài khoản chưa xác nhận email. Vui lòng kiểm tra hộp thư của bạn.";
  }
  if (lower.includes("user already registered")) {
    return "Email này đã được đăng ký tài khoản. Vui lòng chuyển sang Đăng nhập.";
  }
  if (lower.includes("password should be at least")) {
    return "Mật khẩu phải có ít nhất 6 ký tự.";
  }
  if (
    lower.includes("provider is not enabled") ||
    lower.includes("unsupported provider")
  ) {
    return "Đăng nhập bằng Google chưa được kích hoạt trên dự án Supabase này. Vui lòng dùng Email và Mật khẩu.";
  }
  return message;
}

export function AuthForm({ mode, nextPath, initialError }: AuthFormProps) {
  const router = useRouter();
  const safeNext = getSafeNext(nextPath);
  const configured = isSupabasePublicConfigured();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ?? null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg(
        "Hệ thống chưa cấu hình kết nối Supabase (.env.local). Vui lòng liên hệ quản trị viên."
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg("Vui lòng nhập đầy đủ Email và Mật khẩu.");
      return;
    }

    if (mode === "register") {
      if (!fullName.trim()) {
        setErrorMsg("Vui lòng nhập họ và tên hiển thị.");
        return;
      }
      if (password.length < 6) {
        setErrorMsg("Mật khẩu phải có ít nhất 6 ký tự.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Mật khẩu xác nhận không khớp.");
        return;
      }
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMsg(mapSupabaseAuthError(error.message));
          return;
        }
        router.push(safeNext);
        router.refresh();
      } else {
        const origin =
          typeof window !== "undefined"
            ? window.location.origin
            : process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
            },
            emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(
              safeNext
            )}`,
          },
        });

        if (error) {
          setErrorMsg(mapSupabaseAuthError(error.message));
          return;
        }

        if (data.session) {
          router.push(safeNext);
          router.refresh();
        } else {
          setInfoMsg(
            "Đăng ký thành công! Vui lòng kiểm tra hộp thư email để xác nhận tài khoản trước khi đăng nhập."
          );
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? mapSupabaseAuthError(err.message)
          : "Có lỗi xảy ra khi kết nối máy chủ xác thực."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg(
        "Hệ thống chưa cấu hình Supabase (.env.local) nên chưa thể đăng nhập bằng Google."
      );
      return;
    }

    setGoogleLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          skipBrowserRedirect: true,
        },
      });

      if (error || !data?.url) {
        setErrorMsg(
          mapSupabaseAuthError(
            error?.message ??
              "Đăng nhập bằng Google chưa được kích hoạt trên Supabase. Vui lòng đăng nhập bằng Email và Mật khẩu."
          )
        );
        return;
      }

      window.location.href = data.url;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? mapSupabaseAuthError(err.message)
          : "Không thể khởi tạo đăng nhập Google. Vui lòng dùng Email và Mật khẩu."
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const isLogin = mode === "login";

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center px-4 py-10">
      <div className="w-full rounded-xl border border-slate-200 bg-surface p-6 shadow-card sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            {isLogin ? "Đăng nhập tài khoản" : "Đăng ký tài khoản mới"}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
            {isLogin
              ? "Đăng nhập để lưu lịch sử thi, xem lại bài làm và tham gia bảng xếp hạng."
              : "Tạo tài khoản miễn phí để lưu kết quả luyện thi THPT & SPT."}
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label
                htmlFor="full-name"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Họ và tên
              </label>
              <input
                id="full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Văn An"
                className="h-11 w-full rounded-lg border border-slate-300 bg-surface px-3.5 text-sm text-ink transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hocsinh@example.com"
              className="h-11 w-full rounded-lg border border-slate-300 bg-surface px-3.5 text-sm text-ink transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-ink"
              >
                Mật khẩu
              </label>
              {isLogin && (
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  Quên mật khẩu?
                </Link>
              )}
            </div>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="h-11 w-full rounded-lg border border-slate-300 bg-surface px-3.5 text-sm text-ink transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          </div>

          {!isLogin && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Nhập lại mật khẩu
              </label>
              <input
                id="auth-confirm-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu"
                className="h-11 w-full rounded-lg border border-slate-300 bg-surface px-3.5 text-sm text-ink transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {isLogin ? (
              <LogIn className="h-4 w-4" aria-hidden="true" />
            ) : (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {loading
                ? "Đang xử lý..."
                : isLogin
                ? "Đăng nhập"
                : "Tạo tài khoản"}
            </span>
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs text-ink-muted">hoặc</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          type="button"
          disabled={googleLoading}
          onClick={() => void handleGoogleLogin()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-subtle disabled:opacity-60"
        >
          <Mail className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
          <span>
            {googleLoading ? "Đang chuyển hướng..." : "Đăng nhập bằng Google"}
          </span>
        </button>

        <p className="mt-6 text-center text-sm text-ink-secondary">
          {isLogin ? (
            <>
              Chưa có tài khoản?{" "}
              <Link
                href={
                  safeNext !== "/"
                    ? `/register?next=${encodeURIComponent(safeNext)}`
                    : "/register"
                }
                className="font-semibold text-brand hover:underline"
              >
                Đăng ký ngay
              </Link>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <Link
                href={
                  safeNext !== "/"
                    ? `/login?next=${encodeURIComponent(safeNext)}`
                    : "/login"
                }
                className="font-semibold text-brand hover:underline"
              >
                Đăng nhập
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
