import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Calendar, Clock, FileText } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import { getSubjectName } from "@/lib/subjects";
import { displayExamTitle, getExamTypeBadge } from "@/lib/exam-labels";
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
      <div className="mb-6 flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Lịch sử bài thi của tôi
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Tài khoản: <strong className="text-ink">{user.fullName}</strong> ({user.email})
            {attempts.length > 0 && (
              <span className="tabular-nums"> · {attempts.length} lượt thi gần nhất</span>
            )}
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
        >
          <span>Làm thêm đề mới</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {loadError}
        </div>
      ) : attempts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-14 text-center">
          <FileText className="mx-auto mb-3 h-9 w-9 text-ink-muted" aria-hidden="true" />
          <h2 className="text-base font-semibold text-ink">
            Bạn chưa có lượt nộp bài nào
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-secondary">
            Hãy chọn một đề thi trong Kho đề để bắt đầu làm bài. Kết quả trắc nghiệm, lời giải chi
            tiết và ảnh tự luận sẽ được lưu tại đây.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            <span>Vào Kho đề</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          {/* Mobile Card List (tránh phải vuốt ngang bảng trên điện thoại) */}
          <div className="space-y-3 md:hidden">
            {attempts.map((attempt) => {
              const isSpt = attempt.examType === "SPT";
              return (
                <article
                  key={attempt.id}
                  className="rounded-xl border border-slate-200 bg-surface p-4 shadow-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            isSpt
                              ? "border-spt-border bg-spt-tint text-spt"
                              : "border-brand-border bg-brand-tint text-brand"
                          }`}
                        >
                          {getExamTypeBadge(attempt.examType)}
                        </span>
                        <span className="text-xs font-semibold text-ink-secondary">
                          {getSubjectName(attempt.subject)}
                        </span>
                        {attempt.hasEssay && (
                          <span className="text-xs font-medium text-spt">· Có tự luận</span>
                        )}
                      </div>
                      <h2 className="text-sm font-bold leading-snug text-ink">
                        {displayExamTitle(attempt.examTitle)}
                      </h2>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-lg font-bold text-brand">
                        {formatPoints(attempt.objectiveScore)}
                        <span className="text-xs font-normal text-ink-muted">
                          /{formatPoints(attempt.maxObjectiveScore)}
                        </span>
                      </div>
                      <div className="text-xs text-ink-muted">điểm TN</div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-ink-muted tabular-nums">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatDuration(attempt.durationSeconds)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatDateTime(attempt.createdAt)}
                      </span>
                    </div>
                    <Link
                      href={`/history/${attempt.id}`}
                      className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                    >
                      <span>Xem bài làm</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-card md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 bg-subtle text-left text-xs font-semibold text-ink-secondary">
                    <th className="px-4 py-3">Đề thi</th>
                    <th className="px-4 py-3">Kỳ thi &amp; Môn</th>
                    <th className="px-4 py-3 text-right">Điểm TN</th>
                    <th className="px-4 py-3 text-right">Thời gian</th>
                    <th className="px-4 py-3 text-right">Ngày thi</th>
                    <th className="px-4 py-3 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attempts.map((attempt) => {
                    const isSpt = attempt.examType === "SPT";
                    return (
                      <tr key={attempt.id} className="transition-colors hover:bg-canvas">
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-ink">
                            {displayExamTitle(attempt.examTitle)}
                          </div>
                          {attempt.hasEssay && (
                            <span className="mt-0.5 inline-block text-xs font-medium text-spt">
                              Có phần Tự luận
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                                isSpt
                                  ? "border-spt-border bg-spt-tint text-spt"
                                  : "border-brand-border bg-brand-tint text-brand"
                              }`}
                            >
                              {getExamTypeBadge(attempt.examType)}
                            </span>
                            <span className="text-sm text-ink-secondary">
                              {getSubjectName(attempt.subject)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-brand">
                          {formatPoints(attempt.objectiveScore)}
                          <span className="font-normal text-ink-muted">
                            /{formatPoints(attempt.maxObjectiveScore)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs text-ink-secondary">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                            {formatDuration(attempt.durationSeconds)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                            {formatDateTime(attempt.createdAt)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <Link
                            href={`/history/${attempt.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary transition-colors hover:border-brand hover:text-brand"
                          >
                            <span>Xem bài làm</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
