import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Calendar, Clock, FileText, History } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import { getSubjectName } from "@/lib/subjects";
import { displayExamTitle } from "@/lib/exam-labels";
import type { AttemptSummary, ExamType, GradeExamResult, SubjectCode } from "@/types/exam";

export const dynamic = "force-dynamic";

interface AttemptDbRow {
  id: string;
  exam_id: string;
  objective_score: number | string;
  max_objective_score: number | string;
  duration_seconds: number;
  result_json: GradeExamResult | null;
  created_at: string;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function formatPoints(value: number): string {
  return Number.isInteger(value)
    ? value.toString()
    : value.toFixed(2).replace(/\.?0+$/, "");
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default async function HistoryPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/history");
  }

  let attempts: AttemptSummary[] = [];
  let loadError: string | null = null;

  if (!isSupabaseAdminConfigured()) {
    loadError = "Hệ thống Supabase chưa được cấu hình nên chưa có dữ liệu lịch sử thi.";
  } else {
    try {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin
        .from("attempts")
        .select(
          "id, exam_id, objective_score, max_objective_score, duration_seconds, result_json, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) {
        loadError = `Không thể tải lịch sử làm bài: ${error.message}`;
      } else {
        const rows = (data ?? []) as AttemptDbRow[];
        attempts = rows.map((row) => ({
          id: row.id,
          examId: row.exam_id,
          examTitle: row.result_json?.examTitle ?? row.exam_id,
          examType: (row.result_json?.examType ?? "THPT") as ExamType,
          subject: (row.result_json?.subject ?? "TOAN") as SubjectCode,
          objectiveScore: Number(row.objective_score),
          maxObjectiveScore: Number(row.max_objective_score),
          durationSeconds: Number(row.duration_seconds),
          createdAt: row.created_at,
          hasEssay: Boolean(row.result_json?.hasEssay),
        }));
      }
    } catch (err) {
      loadError =
        err instanceof Error ? err.message : "Lỗi khi tải lịch sử làm bài.";
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8]">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Lịch sử bài thi của tôi</h1>
            <p className="text-sm text-slate-600">
              Tài khoản: <strong>{user.fullName}</strong> ({user.email})
            </p>
          </div>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          <span>Làm thêm đề mới</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {loadError}
        </div>
      ) : attempts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <FileText className="mx-auto mb-3 h-9 w-9 text-slate-400" />
          <h2 className="text-base font-semibold text-slate-800">
            Bạn chưa có lượt nộp bài nào
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Hãy chọn một đề thi trong Kho đề để bắt đầu làm bài. Kết quả trắc nghiệm, lời giải chi tiết và ảnh tự luận sẽ được lưu tại đây.
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <span>Vào Kho đề</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-600">
                  <th className="px-4 py-3 font-semibold">Đề thi</th>
                  <th className="px-4 py-3 font-semibold">Kỳ thi / Môn</th>
                  <th className="px-4 py-3 text-right font-semibold">Điểm TN</th>
                  <th className="px-4 py-3 text-right font-semibold">Thời gian làm</th>
                  <th className="px-4 py-3 text-right font-semibold">Ngày thi</th>
                  <th className="px-4 py-3 text-right font-semibold">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attempts.map((attempt) => (
                  <tr key={attempt.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {displayExamTitle(attempt.examTitle)}
                      </div>
                      {attempt.hasEssay && (
                        <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                          Có phần Tự luận
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            attempt.examType === "SPT"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-blue-100 text-blue-900"
                          }`}
                        >
                          {attempt.examType === "SPT" ? "SPT" : "THPT"}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {getSubjectName(attempt.subject)}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold text-[#1D4ED8]">
                      {formatPoints(attempt.objectiveScore)}
                      <span className="font-normal text-slate-400">
                        /{formatPoints(attempt.maxObjectiveScore)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatDuration(attempt.durationSeconds)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {formatDateTime(attempt.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/history/${attempt.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        <span>Xem bài làm</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
