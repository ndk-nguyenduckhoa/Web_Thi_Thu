import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getCurrentUser } from "@/lib/auth";
import { fetchAllExamsForAdmin } from "@/lib/exams";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import type { AdminExamRecord } from "@/types/exam";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?next=/admin");
  }

  if (!user.isAdmin) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-lg items-center px-4 py-12">
        <div className="w-full rounded-xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-600" />
          <h1 className="text-xl font-bold text-slate-900">
            403 — Không có quyền truy cập
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Tài khoản <strong>{user.email}</strong> không nằm trong danh sách quản trị viên (`ADMIN_EMAILS`).
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Quay về Kho đề
          </Link>
        </div>
      </main>
    );
  }

  const supabaseConfigured = isSupabaseAdminConfigured();
  let initialExams: AdminExamRecord[] = [];
  let initialError: string | null = null;

  if (supabaseConfigured) {
    try {
      initialExams = await fetchAllExamsForAdmin();
    } catch (err) {
      initialError =
        err instanceof Error ? err.message : "Không thể tải danh sách đề thi.";
    }
  }

  return (
    <AdminDashboard
      initialExams={initialExams}
      adminEmail={user.email}
      supabaseConfigured={supabaseConfigured}
      initialError={initialError}
    />
  );
}
