"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  History,
  LogIn,
  LogOut,
  Shield,
  User,
  UserPlus,
} from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import {
  createSupabaseBrowserClient,
  isSupabasePublicConfigured,
} from "@/lib/supabase/client";

interface NavbarProps {
  user: CurrentUser | null;
}

export function Navbar({ user }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      if (isSupabasePublicConfigured()) {
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
      }
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const navLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-blue-50 text-[#1D4ED8]"
        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
    }`;

  return (
    <nav
      aria-label="Điều hướng chính"
      className="site-chrome sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
        {/* Brand + Primary Nav */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            <span>Web Thi Thử 12</span>
          </Link>

          <div className="flex items-center gap-1">
            <Link href="/" className={navLinkClass(pathname === "/")}>
              Kho đề
            </Link>

            {user && (
              <Link
                href="/history"
                className={navLinkClass(
                  pathname === "/history" || pathname.startsWith("/history/")
                )}
              >
                <History className="h-4 w-4" />
                <span>Lịch sử thi</span>
              </Link>
            )}

            {user?.isAdmin && (
              <Link
                href="/admin"
                className={navLinkClass(
                  pathname === "/admin" || pathname.startsWith("/admin/")
                )}
              >
                <Shield className="h-4 w-4" />
                <span>Quản trị</span>
              </Link>
            )}
          </div>
        </div>

        {/* Auth Area */}
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 sm:inline-flex">
                <User className="h-3.5 w-3.5 text-[#1D4ED8]" />
                <span className="max-w-[160px] truncate">{user.fullName}</span>
                {user.isAdmin && (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                    Admin
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
              >
                <LogOut className="h-4 w-4" />
                <span>{signingOut ? "Đang thoát..." : "Đăng xuất"}</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
              >
                <LogIn className="h-4 w-4" />
                <span>Đăng nhập</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 sm:text-sm"
              >
                <UserPlus className="h-4 w-4" />
                <span>Đăng ký</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
