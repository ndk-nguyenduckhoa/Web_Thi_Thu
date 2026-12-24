"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  History,
  LogIn,
  LogOut,
  Menu,
  Shield,
  User,
  UserPlus,
  X,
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
  const [mobileOpen, setMobileOpen] = useState(false);

  // Tự động đóng menu mobile khi chuyển trang
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      if (isSupabasePublicConfigured()) {
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
      }
      setMobileOpen(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const isCatalogActive = pathname === "/";
  const isHistoryActive =
    pathname === "/history" || pathname.startsWith("/history/");
  const isAdminActive = pathname === "/admin" || pathname.startsWith("/admin/");

  const desktopLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm transition-colors ${
      active
        ? "bg-brand-tint font-semibold text-brand"
        : "font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
    }`;

  const mobileLinkClass = (active: boolean) =>
    `flex min-h-[44px] items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm transition-colors ${
      active
        ? "bg-brand-tint font-semibold text-brand"
        : "font-medium text-ink hover:bg-subtle"
    }`;

  return (
    <header className="site-chrome sticky top-0 z-40 border-b border-slate-200 bg-surface/95 backdrop-blur-sm">
      <nav
        aria-label="Điều hướng chính"
        className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6"
      >
        {/* Left: Brand Wordmark + Desktop Links */}
        <div className="flex min-w-0 items-center gap-6">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-2.5 text-base font-bold tracking-tight text-ink sm:text-[17px]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white shadow-card">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Web Thi Thử 12</span>
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            <Link href="/" className={desktopLinkClass(isCatalogActive)}>
              Kho đề
            </Link>

            {user && (
              <Link
                href="/history"
                className={desktopLinkClass(isHistoryActive)}
              >
                <History className="h-4 w-4" aria-hidden="true" />
                <span>Lịch sử thi</span>
              </Link>
            )}

            {user?.isAdmin && (
              <Link href="/admin" className={desktopLinkClass(isAdminActive)}>
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>Quản trị</span>
              </Link>
            )}
          </div>
        </div>

        {/* Right: Desktop Auth Area */}
        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <>
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-canvas px-3 py-1.5 text-sm font-medium text-ink">
                <User className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                <span className="max-w-[170px] truncate">{user.fullName}</span>
                {user.isAdmin && (
                  <span className="rounded-md border border-brand-border bg-brand-tint px-1.5 py-0.5 text-xs font-semibold text-brand">
                    Admin
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{signingOut ? "Đang thoát..." : "Đăng xuất"}</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Đăng nhập</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Đăng ký</span>
              </Link>
            </>
          )}
        </div>

        {/* Mobile Right Controls (Always single-line, no wrap) */}
        <div className="flex items-center gap-2 md:hidden">
          {!user && (
            <Link
              href="/login"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-subtle"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đăng nhập</span>
            </Link>
          )}
          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-surface text-ink transition-colors hover:bg-subtle"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile Dropdown Panel */}
      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          className="border-t border-slate-200 bg-surface px-4 pb-4 pt-3 shadow-elevated md:hidden"
        >
          <div className="space-y-1">
            <Link href="/" className={mobileLinkClass(isCatalogActive)}>
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Kho đề</span>
            </Link>

            {user && (
              <Link href="/history" className={mobileLinkClass(isHistoryActive)}>
                <History className="h-4 w-4" aria-hidden="true" />
                <span>Lịch sử thi</span>
              </Link>
            )}

            {user?.isAdmin && (
              <Link href="/admin" className={mobileLinkClass(isAdminActive)}>
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>Quản trị</span>
              </Link>
            )}
          </div>

          <div className="mt-3 border-t border-slate-200 pt-3">
            {user ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-sm text-ink">
                  <div className="flex min-w-0 items-center gap-2">
                    <User className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                    <span className="truncate font-medium">{user.fullName}</span>
                  </div>
                  {user.isAdmin && (
                    <span className="shrink-0 rounded-md border border-brand-border bg-brand-tint px-1.5 py-0.5 text-xs font-semibold text-brand">
                      Admin
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{signingOut ? "Đang thoát..." : "Đăng xuất"}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Đăng nhập</span>
                </Link>
                <Link
                  href="/register"
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Đăng ký</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
