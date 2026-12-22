"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileText,
  HelpCircle,
  History,
  Info,
  Loader2,
  LogIn,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  AiEssayQuotaInfo,
  AttemptEssayGradingResult,
  EssayQuestionAiGrade,
  EssayRubricStatus,
  GradeExamResult,
  GradedObjectiveItem,
} from "@/types/exam";
import { MathText } from "@/components/MathText";
import { LeaderboardCard } from "@/components/LeaderboardCard";
import { getExamTypeLabel, getSubjectName } from "@/lib/subjects";
import { displayExamTitle } from "@/lib/exam-labels";
import { ReportQuestionButton } from "@/components/ReportQuestionButton";
import { formatDuration, renderResultImage } from "@/lib/result-image";

interface ResultViewProps {
  result: GradeExamResult;
  onRetake?: () => void;
  retakeHref?: string;
  backHref?: string;
  backLabel?: string;
  attemptId?: string | null;
  saved?: boolean;
  isAuthenticated?: boolean;
  saveError?: string | null;
  initialEssayGrading?: AttemptEssayGradingResult | null;
  initialAiQuota?: AiEssayQuotaInfo | null;
  /** Thời gian làm bài (giây) theo máy chủ, nếu có */
  durationSeconds?: number | null;
  /** Các câu học sinh đã cắm cờ trong phòng thi (chỉ có ngay sau khi nộp) */
  flaggedQuestionIds?: string[];
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

type ReviewFilter = "ALL" | "INCORRECT" | "CORRECT" | "UNANSWERED" | "FLAGGED";

function formatPoints(value: number): string {
  return Number.isInteger(value)
    ? value.toString()
    : value.toFixed(2).replace(/\.?0+$/, "");
}

function renderStatusBadge(status: EssayRubricStatus) {
  switch (status) {
    case "DAT":
      return (
        <span className="inline-flex items-center rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          Đạt
        </span>
      );
    case "MOT_PHAN":
      return (
        <span className="inline-flex items-center rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          Một phần
        </span>
      );
    case "CHUA_DAT":
      return (
        <span className="inline-flex items-center rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
          Chưa đạt
        </span>
      );
  }
}

export function ResultView({
  result,
  onRetake,
  retakeHref,
  backHref = "/",
  backLabel = "Danh sách đề",
  attemptId = null,
  saved = false,
  isAuthenticated = true,
  saveError = null,
  initialEssayGrading = null,
  initialAiQuota = null,
  durationSeconds = null,
  flaggedQuestionIds,
}: ResultViewProps) {
  const [filter, setFilter] = useState<ReviewFilter>("ALL");
  const [downloadingImage, setDownloadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const flaggedSet = useMemo(() => new Set(flaggedQuestionIds ?? []), [flaggedQuestionIds]);

  const breakdown = useMemo(() => {
    const rows = [
      { type: "mcq", label: "Trắc nghiệm", count: 0, correct: 0, score: 0, max: 0 },
      { type: "true_false", label: "Đúng / Sai", count: 0, correct: 0, score: 0, max: 0 },
      { type: "short_answer", label: "Trả lời ngắn", count: 0, correct: 0, score: 0, max: 0 },
    ];
    for (const item of result.objectiveItems) {
      const row = rows.find((r) => r.type === item.type);
      if (!row) continue;
      row.count += 1;
      if (item.isCorrect) row.correct += 1;
      row.score += item.pointsEarned;
      row.max += item.maxPoints;
    }
    return rows.filter((r) => r.count > 0);
  }, [result.objectiveItems]);

  const handleDownloadImage = async () => {
    setDownloadingImage(true);
    setImageError(null);
    try {
      const blob = await renderResultImage({
        examTitle: result.examTitle,
        examType: result.examType,
        subjectName: getSubjectName(result.subject),
        score: result.objectiveScore,
        maxScore: result.objectiveMaxScore,
        scoreLabel: result.hasEssay ? "Điểm phần Trắc nghiệm" : "Tổng điểm",
        durationSeconds,
        correct: result.summary.correctObjectiveQuestions,
        partial: result.summary.partialObjectiveQuestions,
        incorrect: result.summary.incorrectObjectiveQuestions,
        unanswered: result.summary.unansweredObjectiveQuestions,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ket-qua-${result.examId}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Không thể tạo ảnh kết quả. Vui lòng thử lại."
      );
    } finally {
      setDownloadingImage(false);
    }
  };
  const [openExplanations, setOpenExplanations] = useState<Record<string, boolean>>({});

  // Phase 3: AI Essay Grading state (chỉ dành cho câu type === "essay")
  const [essayGrading, setEssayGrading] = useState<AttemptEssayGradingResult | null>(
    initialEssayGrading
  );
  const [quota, setQuota] = useState<AiEssayQuotaInfo | null>(initialAiQuota);
  const [quotaLoading, setQuotaLoading] = useState<boolean>(false);
  const [gradingAi, setGradingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!result.hasEssay || !isAuthenticated || !attemptId || essayGrading || quota) {
      return;
    }

    let active = true;
    setQuotaLoading(true);
    fetch("/api/ai/quota")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AiEssayQuotaInfo;
      })
      .then((data) => {
        if (active && data) {
          setQuota(data);
        }
      })
      .catch(() => {
        // Không làm crash trang kết quả nếu quota chưa lấy được
      })
      .finally(() => {
        if (active) setQuotaLoading(false);
      });

    return () => {
      active = false;
    };
  }, [result.hasEssay, isAuthenticated, attemptId, essayGrading, quota]);

  const handleGradeEssayWithAi = async () => {
    if (!attemptId || gradingAi) return;
    setGradingAi(true);
    setAiError(null);

    try {
      const res = await fetch(
        `/api/attempts/${encodeURIComponent(attemptId)}/grade-essay`,
        {
          method: "POST",
        }
      );
      const data = (await res.json()) as {
        grading?: AttemptEssayGradingResult;
        quota?: AiEssayQuotaInfo;
        error?: string;
      };

      if (data.quota) {
        setQuota(data.quota);
      }

      if (!res.ok || !data.grading) {
        setAiError(
          data.error ?? "Không thể chấm phần tự luận bằng AI. Vui lòng thử lại."
        );
        return;
      }

      setEssayGrading(data.grading);
    } catch {
      setAiError(
        "Không thể kết nối máy chủ để chấm tự luận. Lượt chấm của bạn chưa bị trừ — vui lòng thử lại."
      );
    } finally {
      setGradingAi(false);
    }
  };

  const essayAiByQuestionId = useMemo(() => {
    const map = new Map<string, EssayQuestionAiGrade>();
    if (essayGrading) {
      for (const item of essayGrading.questions) {
        map.set(item.questionId, item);
      }
    }
    return map;
  }, [essayGrading]);

  const filteredObjective = useMemo(() => {
    return result.objectiveItems.filter((item) => {
      if (filter === "ALL") return true;
      if (filter === "CORRECT") return item.isCorrect;
      if (filter === "UNANSWERED") return !item.isAnswered;
      if (filter === "FLAGGED") return flaggedSet.has(item.questionId);
      return item.isAnswered && !item.isCorrect;
    });
  }, [result.objectiveItems, filter, flaggedSet]);

  const toggleExplanation = (id: string) => {
    setOpenExplanations((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllExplanations = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const item of result.objectiveItems) {
      next[item.questionId] = open;
    }
    setOpenExplanations(next);
  };

  const quotaExhausted = Boolean(quota && !quota.isAdmin && quota.remaining <= 0);

  let lastPassageId: string | null = null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Sub-header Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{backLabel}</span>
            </Link>
            <div>
              <h1 className="text-base font-bold text-slate-900 sm:text-lg">
                Kết quả bài thi
              </h1>
              <p className="text-xs text-slate-600">{displayExamTitle(result.examTitle)}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingImage}
              onClick={() => void handleDownloadImage()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
            >
              {downloadingImage ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Tải ảnh kết quả</span>
            </button>
            {saved && attemptId && backHref === "/" && (
              <Link
                href={`/history/${attemptId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 sm:text-sm"
              >
                <History className="h-4 w-4" />
                <span>Đã lưu lịch sử</span>
              </Link>
            )}

            {onRetake ? (
              <button
                type="button"
                onClick={onRetake}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Làm lại đề này</span>
              </button>
            ) : retakeHref ? (
              <Link
                href={retakeHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Thi lại đề này</span>
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {/* Guest prompt banner */}
        {!isAuthenticated && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3.5 text-sm text-blue-950 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
              <span>
                Bạn đang thi ở chế độ khách nên kết quả này chưa được lưu vào hệ thống. Hãy đăng nhập để lưu lịch sử làm bài và ghi danh trên bảng xếp hạng.
              </span>
            </div>
            <Link
              href={`/login?next=${encodeURIComponent(`/exam/${result.examId}`)}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Đăng nhập ngay</span>
            </Link>
          </div>
        )}

        {imageError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {imageError}
          </div>
        )}

        {saveError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {saveError}
          </div>
        )}

        {/* Score Summary Cards (Tách riêng tuyệt đối Điểm Trắc nghiệm & Điểm Tự luận) */}
        <section
          aria-label="Tổng quan điểm số"
          className={`grid grid-cols-1 gap-4 ${result.hasEssay ? "md:grid-cols-2" : ""}`}
        >
          {/* Objective Score Card — 100% chấm bằng code, không bao giờ có nút AI */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#1D4ED8]">
                  Chấm tự động phía máy chủ
                </span>
                <h2 className="mt-2 text-lg font-bold text-slate-900">
                  Điểm Trắc nghiệm (Chính xác)
                </h2>
                <p className="text-xs text-slate-500">
                  {getSubjectName(result.subject)} • {getExamTypeLabel(result.examType)}
                </p>
              </div>
              <div className="text-right">
                <div className="text-3xl font-extrabold text-[#1D4ED8]">
                  {formatPoints(result.objectiveScore)}
                  <span className="text-lg font-semibold text-slate-400">
                    {" "}
                    / {formatPoints(result.objectiveMaxScore)}
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-500">điểm</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900">
                <div className="text-base font-bold">
                  {result.summary.correctObjectiveQuestions}
                </div>
                <div>Đúng trọn điểm</div>
              </div>
              <div className="rounded-lg bg-amber-50 p-2.5 text-amber-900">
                <div className="text-base font-bold">
                  {result.summary.partialObjectiveQuestions}
                </div>
                <div>Đúng một phần</div>
              </div>
              <div className="rounded-lg bg-rose-50 p-2.5 text-rose-900">
                <div className="text-base font-bold">
                  {result.summary.incorrectObjectiveQuestions}
                </div>
                <div>Làm sai</div>
              </div>
              <div className="rounded-lg bg-slate-100 p-2.5 text-slate-700">
                <div className="text-base font-bold">
                  {result.summary.unansweredObjectiveQuestions}
                </div>
                <div>Bỏ trống</div>
              </div>
            </div>
          </div>

          {/* Essay Score Card — Tách riêng hoàn toàn */}
          {result.hasEssay && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm">
              {essayGrading ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        <Sparkles className="h-3.5 w-3.5" />
                        AI đối chiếu theo barem
                      </span>
                      <h2 className="mt-2 text-lg font-bold text-slate-900">
                        Điểm Tự luận (AI chấm tham khảo)
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-amber-950">
                        {essayGrading.disclaimer}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-3xl font-extrabold text-amber-900">
                        {formatPoints(essayGrading.totalEstimatedScore)}
                        <span className="text-lg font-semibold text-amber-700/70">
                          {" "}
                          / {formatPoints(essayGrading.totalMaxScore)}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-amber-800">
                        điểm tham khảo ({result.summary.totalEssayQuestions} câu)
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 rounded-lg border border-amber-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
                    <ClipboardCheck className="mr-1.5 inline h-4 w-4 text-emerald-700" />
                    Đã lưu kết quả chấm tự luận AI vào lịch sử. Kéo xuống phần{" "}
                    <strong>Phần Tự luận</strong> để xem chi tiết từng ý barem, lỗi sai và đáp án mẫu.
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center rounded-md bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        Tự đối chiếu Barem / AI tham khảo
                      </span>
                      <h2 className="mt-2 text-lg font-bold text-slate-900">
                        Phần Tự luận
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-amber-950">
                        Bạn có thể tự đối chiếu với Barem bên dưới hoặc yêu cầu AI chấm tham khảo theo barem chuẩn.
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-3xl font-extrabold text-amber-900">
                        {formatPoints(result.essayMaxScore)}
                      </div>
                      <div className="text-xs font-medium text-amber-800">
                        điểm tối đa ({result.summary.totalEssayQuestions} câu)
                      </div>
                    </div>
                  </div>

                  {/* Action area inside Essay Summary Card */}
                  {!isAuthenticated ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3.5 py-3 text-xs text-slate-700">
                      <span>
                        Đăng nhập để lưu bài và sử dụng <strong>AI chấm tự luận tham khảo</strong>.
                      </span>
                      <Link
                        href={`/login?next=${encodeURIComponent(`/exam/${result.examId}`)}`}
                        className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Đăng nhập</span>
                      </Link>
                    </div>
                  ) : attemptId ? (
                    <div className="mt-4 space-y-2.5 rounded-lg border border-amber-200 bg-white p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={gradingAi || quotaExhausted}
                          onClick={() => void handleGradeEssayWithAi()}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {gradingAi ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>AI đang đọc bài làm và đối chiếu barem...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-4 w-4" />
                              <span>Chấm tự luận bằng AI (Tham khảo)</span>
                            </>
                          )}
                        </button>

                        <span className="text-xs font-medium text-slate-600">
                          {quotaLoading
                            ? "Đang kiểm tra lượt..."
                            : quota
                            ? quota.isAdmin
                              ? `Admin • Đã dùng ${quota.usedToday} lượt hôm nay`
                              : `Còn ${quota.remaining}/${quota.limit} lượt hôm nay`
                            : null}
                        </span>
                      </div>

                      {aiError && (
                        <div className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{aiError}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-white px-3.5 py-3 text-xs text-slate-700">
                      <ClipboardCheck className="mr-1.5 inline h-4 w-4 text-amber-700" />
                      Kéo xuống mục <strong>Phần Tự luận — Đối chiếu Barem &amp; Đáp án mẫu</strong> để tự đối chiếu bài làm của bạn.
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* Tổng quan điểm theo từng phần */}
        <section
          aria-label="Điểm theo từng phần"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Điểm theo từng phần</h2>
            {durationSeconds !== null && durationSeconds !== undefined && (
              <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                Thời gian làm bài: {formatDuration(durationSeconds)}
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Phần</th>
                  <th className="px-3 py-2 text-center font-semibold">Số câu đúng</th>
                  <th className="py-2 pl-3 text-right font-semibold">Điểm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {breakdown.map((row) => (
                  <tr key={row.type}>
                    <td className="py-2.5 pr-3 font-medium text-slate-800">{row.label}</td>
                    <td className="px-3 py-2.5 text-center text-slate-700">
                      {row.correct}/{row.count}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-semibold text-slate-900">
                      {formatPoints(Math.round(row.score * 10000) / 10000)} /{" "}
                      {formatPoints(Math.round(row.max * 10000) / 10000)}
                    </td>
                  </tr>
                ))}
                {result.hasEssay && (
                  <tr>
                    <td className="py-2.5 pr-3 font-medium text-slate-800">Tự luận (AI tham khảo)</td>
                    <td className="px-3 py-2.5 text-center text-slate-500">
                      {result.summary.totalEssayQuestions} câu
                    </td>
                    <td className="py-2.5 pl-3 text-right font-semibold text-amber-900">
                      {essayGrading
                        ? `${formatPoints(essayGrading.totalEstimatedScore)} / ${formatPoints(
                            essayGrading.totalMaxScore
                          )}`
                        : `Chưa chấm / ${formatPoints(result.essayMaxScore)}`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Câu: đúng {result.summary.correctObjectiveQuestions} • đúng một phần{" "}
            {result.summary.partialObjectiveQuestions} • sai {result.summary.incorrectObjectiveQuestions} •
            bỏ qua {result.summary.unansweredObjectiveQuestions}
          </p>
        </section>

        {/* Leaderboard */}
        <LeaderboardCard
          examId={result.examId}
          highlightAttemptId={attemptId}
        />

        {/* Objective Review Section */}
        {result.objectiveItems.length > 0 && (
          <section aria-label="Chi tiết phần trắc nghiệm" className="space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "ALL", label: `Tất cả (${result.objectiveItems.length})` },
                    {
                      id: "INCORRECT",
                      label: `Chỉ xem câu sai (${
                        result.summary.incorrectObjectiveQuestions +
                        result.summary.partialObjectiveQuestions
                      })`,
                    },
                    ...(flaggedSet.size > 0
                      ? [
                          {
                            id: "FLAGGED" as const,
                            label: `Câu đã cắm cờ (${
                              result.objectiveItems.filter((i) => flaggedSet.has(i.questionId)).length
                            })`,
                          },
                        ]
                      : []),
                    {
                      id: "CORRECT",
                      label: `Đúng (${result.summary.correctObjectiveQuestions})`,
                    },
                    {
                      id: "UNANSWERED",
                      label: `Bỏ trống (${result.summary.unansweredObjectiveQuestions})`,
                    },
                  ] as { id: ReviewFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                      filter === tab.id
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllExplanations(true)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Mở tất cả lời giải
                </button>
                <button
                  type="button"
                  onClick={() => setAllExplanations(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Thu gọn
                </button>
              </div>
            </div>

            {filteredObjective.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                Không có câu hỏi nào trong bộ lọc này.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredObjective.map((item) => {
                  const showPassage =
                    item.passageContext && item.passageContext.groupId !== lastPassageId;
                  if (item.passageContext) {
                    lastPassageId = item.passageContext.groupId;
                  } else {
                    lastPassageId = null;
                  }

                  return (
                    <React.Fragment key={item.questionId}>
                      {showPassage && item.passageContext && (
                        <div className="rounded-xl border border-slate-300 bg-slate-50 p-5">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                            <FileText className="h-4 w-4 text-[#1D4ED8]" />
                            <span>
                              {item.passageContext.title ?? "Ngữ liệu chung"}
                            </span>
                          </div>
                          <div className="text-sm text-slate-800">
                            <MathText content={item.passageContext.passage} />
                          </div>
                        </div>
                      )}

                      <ObjectiveResultCard
                        examId={result.examId}
                        item={item}
                        isExplanationOpen={Boolean(openExplanations[item.questionId])}
                        onToggleExplanation={() => toggleExplanation(item.questionId)}
                      />
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Essay Review & AI Breakdown Section */}
        {result.essayItems.length > 0 && (
          <section
            aria-label="Phần tự luận đối chiếu barem"
            className="space-y-4 pt-2"
          >
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Phần Tự luận — Đối chiếu Barem &amp; Đáp án mẫu
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {essayGrading
                    ? essayGrading.disclaimer
                    : "So sánh bài làm của bạn với Barem từng ý và Đáp án mẫu chuẩn, hoặc bấm nút chấm tự luận bằng AI để xem nhận xét chi tiết."}
                </p>
              </div>

              {isAuthenticated && attemptId && !essayGrading && (
                <div className="flex flex-col items-start gap-1 sm:items-end">
                  <button
                    type="button"
                    disabled={gradingAi || quotaExhausted}
                    onClick={() => void handleGradeEssayWithAi()}
                    className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {gradingAi ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>AI đang chấm...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>Chấm tự luận bằng AI (Tham khảo)</span>
                      </>
                    )}
                  </button>
                  {quota && (
                    <span className="text-xs text-slate-500">
                      {quota.isAdmin
                        ? `Admin • Đã dùng ${quota.usedToday} lượt hôm nay`
                        : `Còn ${quota.remaining}/${quota.limit} lượt hôm nay`}
                    </span>
                  )}
                </div>
              )}
            </div>

            {result.essayItems.map((essay) => {
              const aiGrade = essayAiByQuestionId.get(essay.questionId) ?? null;

              return (
                <div
                  key={essay.questionId}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                        Câu {essay.number} (Tự luận)
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {essay.sectionTitle}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {aiGrade && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1D4ED8]">
                          <Sparkles className="h-3.5 w-3.5" />
                          AI ước lượng: {formatPoints(aiGrade.estimatedScore)} /{" "}
                          {formatPoints(aiGrade.maxPoints)} điểm
                        </span>
                      )}
                      <span className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        Tối đa {formatPoints(essay.maxPoints)} điểm
                      </span>
                    </div>
                  </div>

                  {/* Question prompt */}
                  <div className="mb-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-900">
                    <MathText content={essay.content} />
                  </div>

                  {/* AI Grading Breakdown (hiển thị ngay khi đã có kết quả AI) */}
                  {aiGrade && (
                    <div className="mb-5 space-y-4 rounded-xl border border-blue-200 bg-blue-50/30 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                          <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
                          <span>Bảng đối chiếu từng bước trong Barem (AI tham khảo)</span>
                        </h3>
                        <span className="text-xs font-semibold text-[#1D4ED8]">
                          Ước lượng: {formatPoints(aiGrade.estimatedScore)} /{" "}
                          {formatPoints(aiGrade.maxPoints)} điểm
                        </span>
                      </div>

                      {/* 1. Rubric breakdown table */}
                      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                        <table className="w-full border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-600">
                              <th className="px-3 py-2 font-semibold">Ý trong Barem</th>
                              <th className="w-24 px-3 py-2 text-center font-semibold">
                                Điểm
                              </th>
                              <th className="w-24 px-3 py-2 text-center font-semibold">
                                Trạng thái
                              </th>
                              <th className="px-3 py-2 font-semibold">Nhận xét</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {aiGrade.rubricBreakdown.map((row, idx) => (
                              <tr key={idx}>
                                <td className="px-3 py-2.5 align-top text-slate-800">
                                  <MathText content={row.step} inline />
                                </td>
                                <td className="px-3 py-2.5 text-center align-top font-semibold text-slate-900">
                                  {formatPoints(row.awardedPoints)} /{" "}
                                  {formatPoints(row.maxPoints)}
                                </td>
                                <td className="px-3 py-2.5 text-center align-top">
                                  {renderStatusBadge(row.status)}
                                </td>
                                <td className="px-3 py-2.5 align-top text-slate-700">
                                  <MathText content={row.comment} inline />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* 2. Strengths & Missing/Errors */}
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-900">
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                            <span>Ý đã đạt</span>
                          </div>
                          {aiGrade.strengths.length > 0 ? (
                            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-emerald-950 sm:text-sm">
                              {aiGrade.strengths.map((s, idx) => (
                                <li key={idx}>
                                  <MathText content={s} inline />
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs italic text-emerald-900/70">
                              Chưa có ý nào đạt trọn vẹn.
                            </p>
                          )}
                        </div>

                        <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3.5">
                          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-amber-950">
                            <AlertTriangle className="h-4 w-4 text-amber-700" />
                            <span>Ý còn thiếu / Lỗi sai</span>
                          </div>
                          {aiGrade.missingOrErrors.length > 0 ? (
                            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-950 sm:text-sm">
                              {aiGrade.missingOrErrors.map((m, idx) => (
                                <li key={idx}>
                                  <MathText content={m} inline />
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs italic text-amber-900/70">
                              Không phát hiện lỗi sai đáng kể.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* 3. Overall feedback */}
                      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                        <div className="mb-1 text-xs font-bold uppercase text-slate-600">
                          Nhận xét tổng quan
                        </div>
                        <div className="text-sm text-slate-800">
                          <MathText content={aiGrade.overallFeedback} />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 2-column comparison: Student work vs Official Rubric & Sample Answer */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {/* Left: Student submission */}
                    <div className="rounded-lg border border-slate-200 bg-white p-4">
                      <h3 className="mb-3 text-sm font-bold text-slate-800">
                        Bài làm của thí sinh
                      </h3>
                      {essay.userAnswer.text && essay.userAnswer.text.trim().length > 0 ? (
                        <div className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">
                          {essay.userAnswer.text}
                        </div>
                      ) : (
                        <p className="text-sm italic text-slate-500">
                          (Thí sinh không nhập văn bản cho câu này)
                        </p>
                      )}

                      {essay.userAnswer.imageDataUrl && (
                        <div className="mt-4">
                          <p className="mb-2 text-xs font-semibold text-slate-600">
                            Ảnh bài viết tay đã nộp
                            {essay.userAnswer.imageName
                              ? `: ${essay.userAnswer.imageName}`
                              : ""}
                          </p>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={essay.userAnswer.imageDataUrl}
                            alt={`Bài viết tay câu ${essay.number}`}
                            className="max-h-96 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
                          />
                        </div>
                      )}
                    </div>

                    {/* Right: Official Rubric + Sample Answer */}
                    <div className="space-y-4">
                      {!aiGrade && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
                          <h3 className="mb-3 text-sm font-bold text-emerald-950">
                            Barem chấm điểm chi tiết
                          </h3>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-sm">
                              <thead>
                                <tr className="border-b border-emerald-200 text-left text-xs uppercase text-emerald-900">
                                  <th className="py-2 pr-3 font-semibold">Ý cần đạt</th>
                                  <th className="w-20 py-2 text-right font-semibold">Điểm</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-emerald-100">
                                {essay.rubric.map((row, idx) => (
                                  <tr key={idx}>
                                    <td className="py-2 pr-3 align-top text-slate-800">
                                      <MathText content={row.step} inline />
                                    </td>
                                    <td className="py-2 text-right align-top font-semibold text-emerald-800">
                                      +{formatPoints(row.points)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
                        <h3 className="mb-2.5 text-sm font-bold text-blue-950">
                          Đáp án mẫu chuẩn
                        </h3>
                        <div className="text-sm text-slate-800">
                          <MathText content={essay.sampleAnswer} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}

function ObjectiveResultCard({
  examId,
  item,
  isExplanationOpen,
  onToggleExplanation,
}: {
  examId: string;
  item: GradedObjectiveItem;
  isExplanationOpen: boolean;
  onToggleExplanation: () => void;
}) {
  const statusBadge = item.isCorrect ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
      <CheckCircle2 className="h-3.5 w-3.5" />
      Đúng (+{formatPoints(item.pointsEarned)}/{formatPoints(item.maxPoints)} đ)
    </span>
  ) : !item.isAnswered ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
      <HelpCircle className="h-3.5 w-3.5" />
      Bỏ trống (0/{formatPoints(item.maxPoints)} đ)
    </span>
  ) : item.pointsEarned > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
      <CheckCircle2 className="h-3.5 w-3.5" />
      Đúng một phần (+{formatPoints(item.pointsEarned)}/{formatPoints(item.maxPoints)} đ)
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800">
      <XCircle className="h-3.5 w-3.5" />
      Sai (0/{formatPoints(item.maxPoints)} đ)
    </span>
  );

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
            Câu {item.number}
          </span>
          <span className="text-xs text-slate-500">{item.sectionTitle}</span>
        </div>
        {statusBadge}
      </div>

      <div className="mb-4 text-sm text-slate-900 sm:text-base">
        <MathText content={item.content} />
      </div>

      {item.imageUrl && (
        <div className="mb-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.imageUrl}
            alt={`Hình minh họa câu ${item.number}`}
            className="max-h-72 rounded-lg border border-slate-200 object-contain"
          />
        </div>
      )}

      {item.type === "mcq" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {item.options.map((opt, idx) => {
            const isCorrectOpt = idx === item.correctAnswer;
            const isUserSelected = idx === item.userAnswer;
            let styleClass = "border-slate-200 bg-white text-slate-700";

            if (isCorrectOpt) {
              styleClass = "border-emerald-500 bg-emerald-50 text-emerald-950 font-medium";
            } else if (isUserSelected && !isCorrectOpt) {
              styleClass = "border-rose-400 bg-rose-50 text-rose-950";
            }

            return (
              <div
                key={idx}
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${styleClass}`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isCorrectOpt
                      ? "bg-emerald-600 text-white"
                      : isUserSelected
                      ? "bg-rose-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {OPTION_LETTERS[idx] ?? idx + 1}
                </span>
                <div className="flex-1">
                  <MathText content={opt} inline />
                  {isUserSelected && (
                    <span className="ml-2 inline-block rounded bg-slate-900/10 px-1.5 py-0.5 text-[11px] font-semibold">
                      Bạn chọn
                    </span>
                  )}
                  {isCorrectOpt && (
                    <span className="ml-2 inline-block rounded bg-emerald-600/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Đáp án đúng
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {item.type === "true_false" && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-600">
                <th className="px-3 py-2 font-semibold">Mệnh đề</th>
                <th className="w-24 px-3 py-2 text-center font-semibold">Bạn chọn</th>
                <th className="w-24 px-3 py-2 text-center font-semibold">Đáp án</th>
                <th className="w-20 px-3 py-2 text-center font-semibold">Kết quả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {item.statements.map((st) => (
                <tr key={st.id} className={st.isCorrect ? "bg-emerald-50/30" : "bg-rose-50/20"}>
                  <td className="px-3 py-2.5 text-slate-800">
                    <span className="mr-1.5 font-bold">{st.id})</span>
                    <MathText content={st.content} inline />
                  </td>
                  <td className="px-3 py-2.5 text-center font-medium">
                    {st.userAnswer === null ? (
                      <span className="text-slate-400">—</span>
                    ) : st.userAnswer ? (
                      "Đúng"
                    ) : (
                      "Sai"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center font-semibold text-slate-900">
                    {st.correctAnswer ? "Đúng" : "Sai"}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {st.isCorrect ? (
                      <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                    ) : (
                      <XCircle className="mx-auto h-4 w-4 text-rose-500" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Đúng <strong>{item.correctStatementCount}/4</strong> ý → nhận{" "}
            <strong>{formatPoints(item.pointsEarned)}</strong> điểm (thang lũy tiến 0 / 0.1 / 0.25 / 0.5 / 1.0).
          </div>
        </div>
      )}

      {item.type === "short_answer" && (
        <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <div className="min-w-[180px] flex-1">
            <div className="text-xs font-medium text-slate-500">Câu trả lời của bạn</div>
            <div
              className={`mt-1 font-mono text-base font-bold ${
                item.isCorrect
                  ? "text-emerald-700"
                  : item.isAnswered
                  ? "text-rose-700"
                  : "text-slate-400"
              }`}
            >
              {item.isAnswered ? item.userAnswer : "(Bỏ trống)"}
            </div>
          </div>
          <div className="min-w-[180px] flex-1">
            <div className="text-xs font-medium text-slate-500">Đáp án chuẩn</div>
            <div className="mt-1 font-mono text-base font-bold text-emerald-800">
              {item.acceptedAnswers.join(" hoặc ")}
            </div>
          </div>
        </div>
      )}

      {item.explanation && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onToggleExplanation}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline sm:text-sm"
          >
            {isExplanationOpen ? (
              <>
                <ChevronUp className="h-4 w-4" />
                <span>Ẩn lời giải chi tiết</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" />
                <span>Xem lời giải chi tiết</span>
              </>
            )}
          </button>

          {isExplanationOpen && (
            <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4 text-sm text-slate-800">
              <MathText content={item.explanation} />
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap justify-end border-t border-slate-100 pt-3">
        <ReportQuestionButton
          examId={examId}
          questionId={item.questionId}
          questionNumber={item.number}
        />
      </div>
    </article>
  );
}
