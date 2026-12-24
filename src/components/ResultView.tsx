"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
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
import { ZoomableImage } from "@/components/ImageLightbox";
import { LeaderboardCard } from "@/components/LeaderboardCard";
import { getExamTypeLabel, getSubjectName } from "@/lib/subjects";
import { displayExamTitle, getExamTypeBadge } from "@/lib/exam-labels";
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
        <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
          Đạt
        </span>
      );
    case "MOT_PHAN":
      return (
        <span className="inline-flex items-center rounded-md bg-spt-tint px-2 py-0.5 text-xs font-semibold text-spt">
          Một phần
        </span>
      );
    case "CHUA_DAT":
      return (
        <span className="inline-flex items-center rounded-md bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">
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

  const jumpToQuestion = (questionId: string) => {
    const isCurrentlyVisible = filteredObjective.some(
      (item) => item.questionId === questionId
    );
    if (!isCurrentlyVisible) {
      setFilter("ALL");
      window.setTimeout(() => {
        document
          .getElementById(`res-q-${questionId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
      return;
    }
    document
      .getElementById(`res-q-${questionId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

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
  const isSptExam = result.examType === "SPT";

  let lastPassageId: string | null = null;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Page Action Header (Không dùng sticky top-0 để tránh bị Navbar đè khi cuộn) */}
      <div className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={backHref}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink sm:text-sm"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{backLabel}</span>
              </Link>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  isSptExam
                    ? "border-spt-border bg-spt-tint text-spt"
                    : "border-brand-border bg-brand-tint text-brand"
                }`}
              >
                {getExamTypeBadge(result.examType)}
              </span>
              <span className="text-xs font-medium text-ink-secondary sm:text-sm">
                {getSubjectName(result.subject)}
              </span>
            </div>
            <h1 className="mt-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
              Kết quả: {displayExamTitle(result.examTitle)}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              disabled={downloadingImage}
              onClick={() => void handleDownloadImage()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-subtle disabled:opacity-60 sm:text-sm"
            >
              {downloadingImage ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Tải ảnh kết quả</span>
            </button>

            {saved && attemptId && backHref === "/" && (
              <Link
                href={`/history/${attemptId}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 sm:text-sm"
              >
                <History className="h-4 w-4" aria-hidden="true" />
                <span>Đã lưu lịch sử</span>
              </Link>
            )}

            {onRetake ? (
              <button
                type="button"
                onClick={onRetake}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover sm:text-sm"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Làm lại đề</span>
              </button>
            ) : retakeHref ? (
              <Link
                href={retakeHref}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover sm:text-sm"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Thi lại đề này</span>
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {/* Guest prompt banner */}
        {!isAuthenticated && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-brand-border bg-brand-tint px-4 py-3.5 text-sm text-blue-950 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <span className="leading-relaxed">
                Bạn đang thi ở chế độ khách nên kết quả này chưa được lưu vào hệ thống. Đăng nhập để
                lưu lịch sử làm bài và ghi danh trên bảng xếp hạng.
              </span>
            </div>
            <Link
              href={`/login?next=${encodeURIComponent(`/exam/${result.examId}`)}`}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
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
          <div className="rounded-xl border border-spt-border bg-spt-tint px-4 py-3 text-sm text-amber-950">
            {saveError}
          </div>
        )}

        {/* Score Summary Cards (Tách riêng tuyệt đối Điểm Trắc nghiệm & Phần Tự luận) */}
        <section
          aria-label="Tổng quan điểm số"
          className={`grid grid-cols-1 gap-4 ${result.hasEssay ? "md:grid-cols-2" : ""}`}
        >
          {/* Objective Score Card — 100% chấm bằng code, không lặp số liệu */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-surface p-5 shadow-card sm:p-6">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink sm:text-lg">
                    Điểm Trắc nghiệm (Chính xác)
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Chấm tự động phía máy chủ · {getExamTypeLabel(result.examType)}
                  </p>
                  {durationSeconds !== null && durationSeconds !== undefined && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                      <span>Thời gian làm: {formatDuration(durationSeconds)}</span>
                    </div>
                  )}
                </div>

                <div className="text-right tabular-nums">
                  <div className="text-3xl font-bold tracking-tight text-brand sm:text-4xl">
                    {formatPoints(result.objectiveScore)}
                    <span className="text-lg font-semibold text-ink-muted">
                      {" "}
                      / {formatPoints(result.objectiveMaxScore)}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-ink-muted">điểm trắc nghiệm</div>
                </div>
              </div>

              {/* 4 chỉ số tổng quan gọn */}
              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 text-xs tabular-nums sm:grid-cols-4">
                <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900">
                  <div className="text-lg font-bold">
                    {result.summary.correctObjectiveQuestions}
                  </div>
                  <div className="text-emerald-800">Đúng trọn điểm</div>
                </div>
                <div className="rounded-lg bg-spt-tint p-2.5 text-amber-950">
                  <div className="text-lg font-bold">
                    {result.summary.partialObjectiveQuestions}
                  </div>
                  <div className="text-spt">Đúng một phần</div>
                </div>
                <div className="rounded-lg bg-rose-50 p-2.5 text-rose-900">
                  <div className="text-lg font-bold">
                    {result.summary.incorrectObjectiveQuestions}
                  </div>
                  <div className="text-rose-800">Làm sai</div>
                </div>
                <div className="rounded-lg bg-subtle p-2.5 text-ink-secondary">
                  <div className="text-lg font-bold text-ink">
                    {result.summary.unansweredObjectiveQuestions}
                  </div>
                  <div>Bỏ trống</div>
                </div>
              </div>
            </div>

            {/* Bảng chi tiết theo từng dạng câu (gộp gọn trong cùng card, bỏ lặp) */}
            {breakdown.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <table className="w-full border-collapse text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-semibold text-ink-muted">
                      <th className="pb-2 pr-3">Dạng câu hỏi</th>
                      <th className="px-3 pb-2 text-center">Đúng trọn</th>
                      <th className="pb-2 pl-3 text-right">Điểm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {breakdown.map((row) => (
                      <tr key={row.type}>
                        <td className="py-2 pr-3 font-medium text-ink">{row.label}</td>
                        <td className="px-3 py-2 text-center text-ink-secondary">
                          {row.correct}/{row.count}
                        </td>
                        <td className="py-2 pl-3 text-right font-semibold text-ink">
                          {formatPoints(Math.round(row.score * 10000) / 10000)} /{" "}
                          {formatPoints(Math.round(row.max * 10000) / 10000)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Essay Score Card — Tách riêng hoàn toàn */}
          {result.hasEssay && (
            <div className="flex flex-col justify-between rounded-xl border border-spt-border bg-spt-tint/50 p-5 shadow-card sm:p-6">
              {essayGrading ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center gap-1 rounded-md border border-spt-border bg-surface px-2 py-0.5 text-xs font-semibold text-spt">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        AI đối chiếu theo barem
                      </span>
                      <h2 className="mt-2 text-base font-bold text-ink sm:text-lg">
                        Điểm Tự luận (Tham khảo)
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-amber-950/90">
                        {essayGrading.disclaimer}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-3xl font-bold tracking-tight text-spt sm:text-4xl">
                        {formatPoints(essayGrading.totalEstimatedScore)}
                        <span className="text-lg font-semibold text-spt/70">
                          {" "}
                          / {formatPoints(essayGrading.totalMaxScore)}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-spt">
                        tham khảo ({result.summary.totalEssayQuestions} câu)
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 rounded-lg border border-spt-border bg-surface px-3.5 py-3 text-xs leading-relaxed text-ink-secondary">
                    <ClipboardCheck
                      className="mr-1.5 inline h-4 w-4 text-emerald-700"
                      aria-hidden="true"
                    />
                    Đã lưu kết quả chấm tự luận AI vào lịch sử.{" "}
                    <a
                      href="#essay-review-section"
                      className="font-semibold text-brand hover:underline"
                    >
                      Xem chi tiết từng ý barem và đáp án mẫu ↓
                    </a>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center rounded-md border border-spt-border bg-surface px-2 py-0.5 text-xs font-semibold text-spt">
                        Tự đối chiếu Barem / AI tham khảo
                      </span>
                      <h2 className="mt-2 text-base font-bold text-ink sm:text-lg">
                        Phần Tự luận
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-amber-950/90">
                        Tự đối chiếu bài làm với Barem chuẩn bên dưới hoặc bấm chấm bằng AI để xem
                        nhận xét chi tiết theo từng ý.
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-3xl font-bold tracking-tight text-spt sm:text-4xl">
                        {formatPoints(result.essayMaxScore)}
                      </div>
                      <div className="text-xs font-medium text-spt">
                        điểm tối đa ({result.summary.totalEssayQuestions} câu)
                      </div>
                    </div>
                  </div>

                  {/* Single clear AI Action Area */}
                  {!isAuthenticated ? (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-spt-border bg-surface px-3.5 py-3 text-xs text-ink-secondary">
                      <span>
                        Đăng nhập để lưu bài và sử dụng{" "}
                        <strong className="text-ink">AI chấm tự luận tham khảo</strong>.
                      </span>
                      <Link
                        href={`/login?next=${encodeURIComponent(`/exam/${result.examId}`)}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 font-semibold text-white transition-colors hover:bg-brand-hover"
                      >
                        <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Đăng nhập</span>
                      </Link>
                    </div>
                  ) : attemptId ? (
                    <div className="mt-5 space-y-2.5 rounded-lg border border-spt-border bg-surface p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={gradingAi || quotaExhausted}
                          onClick={() => void handleGradeEssayWithAi()}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {gradingAi ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              <span>AI đang đối chiếu barem...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-4 w-4" aria-hidden="true" />
                              <span>Chấm tự luận bằng AI (Tham khảo)</span>
                            </>
                          )}
                        </button>

                        <span className="text-xs font-medium text-ink-muted tabular-nums">
                          {quotaLoading
                            ? "Đang kiểm tra lượt..."
                            : quota
                            ? quota.isAdmin
                              ? `Admin · Đã dùng ${quota.usedToday} lượt hôm nay`
                              : `Còn ${quota.remaining}/${quota.limit} lượt hôm nay`
                            : null}
                        </span>
                      </div>

                      {aiError && (
                        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                          <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{aiError}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-5 rounded-lg border border-spt-border bg-surface px-3.5 py-3 text-xs text-ink-secondary">
                      <ClipboardCheck
                        className="mr-1.5 inline h-4 w-4 text-spt"
                        aria-hidden="true"
                      />
                      <a
                        href="#essay-review-section"
                        className="font-semibold text-brand hover:underline"
                      >
                        Kéo xuống mục Phần Tự luận để đối chiếu Barem &amp; Đáp án mẫu ↓
                      </a>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* Leaderboard */}
        <LeaderboardCard examId={result.examId} highlightAttemptId={attemptId} />

        {/* Objective Review Section */}
        {result.objectiveItems.length > 0 && (
          <section aria-label="Chi tiết phần trắc nghiệm" className="space-y-4">
            {/* Thanh nhảy nhanh câu hỏi kết quả + Bộ lọc */}
            <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-card sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink">
                  Xem lại bài làm &amp; lời giải chi tiết
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAllExplanations(true)}
                    className="rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
                  >
                    Mở tất cả lời giải
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllExplanations(false)}
                    className="rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
                  >
                    Thu gọn
                  </button>
                </div>
              </div>

              {/* Result Question Strip — nhảy nhanh thẳng tới câu sai / bỏ trống / cắm cờ */}
              <div
                aria-label="Nhảy nhanh tới câu hỏi"
                className="mb-4 flex flex-wrap gap-1.5 border-b border-slate-100 pb-4"
              >
                {result.objectiveItems.map((item) => {
                  const isFlagged = flaggedSet.has(item.questionId);
                  let tileCls =
                    "border-slate-200 bg-subtle text-ink-muted hover:border-slate-400";
                  let stateLabel = "Bỏ trống";

                  if (item.isCorrect) {
                    tileCls =
                      "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-500";
                    stateLabel = "Đúng";
                  } else if (item.isAnswered && item.pointsEarned > 0) {
                    tileCls =
                      "border-spt-border bg-spt-tint text-spt hover:border-spt";
                    stateLabel = "Đúng một phần";
                  } else if (item.isAnswered) {
                    tileCls =
                      "border-rose-200 bg-rose-50 text-rose-800 hover:border-rose-500";
                    stateLabel = "Sai";
                  }

                  return (
                    <button
                      key={item.questionId}
                      type="button"
                      onClick={() => jumpToQuestion(item.questionId)}
                      title={`Câu ${item.number} (${stateLabel})${
                        isFlagged ? " — Đã cắm cờ" : ""
                      }`}
                      className={`relative flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-semibold tabular-nums transition-colors ${tileCls}`}
                    >
                      <span>{item.number}</span>
                      {isFlagged && (
                        <span
                          aria-label="Đã cắm cờ"
                          className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Filter Tabs */}
              <div className="scrollbar-subtle -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
                {(
                  [
                    { id: "ALL", label: `Tất cả (${result.objectiveItems.length})` },
                    {
                      id: "INCORRECT",
                      label: `Câu sai & thiếu điểm (${
                        result.summary.incorrectObjectiveQuestions +
                        result.summary.partialObjectiveQuestions
                      })`,
                    },
                    ...(flaggedSet.size > 0
                      ? [
                          {
                            id: "FLAGGED" as const,
                            label: `Đã cắm cờ (${
                              result.objectiveItems.filter((i) =>
                                flaggedSet.has(i.questionId)
                              ).length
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
                    aria-pressed={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors sm:text-sm ${
                      filter === tab.id
                        ? "border-brand bg-brand text-white"
                        : "border-slate-200 bg-surface text-ink-secondary hover:border-slate-300 hover:text-ink"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredObjective.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-surface p-8 text-center text-sm text-ink-secondary">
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
                        <div className="rounded-xl border border-slate-200 border-l-4 border-l-brand bg-subtle/60 p-4 sm:p-5">
                          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-brand">
                            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              {item.passageContext.title ?? "Ngữ liệu chung"}
                            </span>
                          </div>
                          <div className="max-w-[70ch] text-[15px] leading-relaxed text-ink">
                            <MathText content={item.passageContext.passage} />
                          </div>
                          {item.passageContext.imageUrl && (
                            <div className="mt-3">
                              <ZoomableImage
                                src={item.passageContext.imageUrl}
                                alt={item.passageContext.title ?? "Hình minh họa ngữ liệu"}
                                className="max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
                              />
                            </div>
                          )}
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
            id="essay-review-section"
            aria-label="Phần tự luận đối chiếu barem"
            className="scroll-mt-20 space-y-4 pt-2"
          >
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-lg font-bold tracking-tight text-ink">
                Phần Tự luận — Đối chiếu Barem &amp; Đáp án mẫu
              </h2>
              <p className="mt-1 max-w-[70ch] text-sm text-ink-secondary">
                {essayGrading
                  ? essayGrading.disclaimer
                  : "So sánh bài làm của bạn với Barem từng ý và Đáp án mẫu chuẩn, hoặc dùng nút AI chấm tự luận ở khung tổng quan phía trên."}
              </p>
            </div>

            {result.essayItems.map((essay) => {
              const aiGrade = essayAiByQuestionId.get(essay.questionId) ?? null;

              return (
                <div
                  key={essay.questionId}
                  className="rounded-xl border border-slate-200 bg-surface p-5 shadow-card sm:p-6"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-ink px-2.5 py-1 text-xs font-bold tabular-nums text-white">
                        Câu {essay.number} (Tự luận)
                      </span>
                      <span className="text-xs font-medium text-ink-muted">
                        {essay.sectionTitle}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                      {aiGrade && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-tint px-2.5 py-1 text-xs font-bold text-brand">
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          AI ước lượng: {formatPoints(aiGrade.estimatedScore)} /{" "}
                          {formatPoints(aiGrade.maxPoints)} điểm
                        </span>
                      )}
                      <span className="rounded-md border border-spt-border bg-spt-tint px-2.5 py-1 text-xs font-semibold text-spt">
                        Tối đa {formatPoints(essay.maxPoints)} điểm
                      </span>
                    </div>
                  </div>

                  {/* Question prompt */}
                  <div className="mb-5 rounded-lg bg-canvas p-4 text-[15px] leading-relaxed text-ink">
                    <MathText content={essay.content} />
                    {essay.imageUrl && (
                      <div className="mt-3">
                        <ZoomableImage
                          src={essay.imageUrl}
                          alt={`Hình minh họa câu ${essay.number}`}
                          className="max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
                        />
                      </div>
                    )}
                  </div>

                  {/* AI Grading Breakdown (hiển thị ngay khi đã có kết quả AI) */}
                  {aiGrade && (
                    <div className="mb-5 space-y-4 rounded-xl border border-brand-border bg-brand-tint/35 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                          <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
                          <span>Bảng đối chiếu từng bước trong Barem (AI tham khảo)</span>
                        </h3>
                        <span className="text-xs font-semibold text-brand tabular-nums">
                          Ước lượng: {formatPoints(aiGrade.estimatedScore)} /{" "}
                          {formatPoints(aiGrade.maxPoints)} điểm
                        </span>
                      </div>

                      {/* 1. Rubric breakdown table */}
                      <div className="scrollbar-subtle overflow-x-auto rounded-lg border border-slate-200 bg-surface">
                        <table className="w-full border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 bg-subtle text-left text-xs font-semibold text-ink-secondary">
                              <th className="px-3 py-2.5">Ý trong Barem</th>
                              <th className="w-24 px-3 py-2.5 text-center">Điểm</th>
                              <th className="w-24 px-3 py-2.5 text-center">Trạng thái</th>
                              <th className="px-3 py-2.5">Nhận xét</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {aiGrade.rubricBreakdown.map((row, idx) => (
                              <tr key={idx}>
                                <td className="px-3 py-2.5 align-top text-ink">
                                  <MathText content={row.step} inline />
                                </td>
                                <td className="px-3 py-2.5 text-center align-top font-semibold tabular-nums text-ink">
                                  {formatPoints(row.awardedPoints)} /{" "}
                                  {formatPoints(row.maxPoints)}
                                </td>
                                <td className="px-3 py-2.5 text-center align-top">
                                  {renderStatusBadge(row.status)}
                                </td>
                                <td className="px-3 py-2.5 align-top text-ink-secondary">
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
                          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                            <CheckCircle2
                              className="h-4 w-4 text-emerald-700"
                              aria-hidden="true"
                            />
                            <span>Ý đã đạt</span>
                          </div>
                          {aiGrade.strengths.length > 0 ? (
                            <ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed text-emerald-950">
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

                        <div className="rounded-lg border border-spt-border bg-spt-tint/80 p-3.5">
                          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-950">
                            <AlertTriangle
                              className="h-4 w-4 text-spt"
                              aria-hidden="true"
                            />
                            <span>Ý còn thiếu / Lỗi sai</span>
                          </div>
                          {aiGrade.missingOrErrors.length > 0 ? (
                            <ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed text-amber-950">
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
                      <div className="rounded-lg border border-slate-200 bg-surface p-3.5">
                        <div className="mb-1 text-xs font-bold text-ink-secondary">
                          Nhận xét tổng quan
                        </div>
                        <div className="text-sm leading-relaxed text-ink">
                          <MathText content={aiGrade.overallFeedback} />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 2-column comparison: Student work vs Official Rubric & Sample Answer */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {/* Left: Student submission */}
                    <div className="rounded-lg border border-slate-200 bg-surface p-4">
                      <h3 className="mb-3 text-sm font-bold text-ink">
                        Bài làm của thí sinh
                      </h3>
                      {essay.userAnswer.text && essay.userAnswer.text.trim().length > 0 ? (
                        <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-canvas p-3.5 text-sm leading-relaxed text-ink">
                          {essay.userAnswer.text}
                        </div>
                      ) : (
                        <p className="text-sm italic text-ink-muted">
                          (Thí sinh không nhập văn bản cho câu này)
                        </p>
                      )}

                      {essay.userAnswer.imageDataUrl && (
                        <div className="mt-4">
                          <p className="mb-2 text-xs font-semibold text-ink-secondary">
                            Ảnh bài viết tay đã nộp
                            {essay.userAnswer.imageName
                              ? `: ${essay.userAnswer.imageName}`
                              : ""}
                          </p>
                          <ZoomableImage
                            src={essay.userAnswer.imageDataUrl}
                            alt={`Bài viết tay câu ${essay.number}`}
                            buttonClassName="w-full"
                            className="max-h-96 w-full rounded-lg border border-slate-200 bg-canvas object-contain"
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
                                <tr className="border-b border-emerald-200 text-left text-xs font-semibold text-emerald-900">
                                  <th className="py-2 pr-3">Ý cần đạt</th>
                                  <th className="w-20 py-2 text-right">Điểm</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-emerald-100">
                                {essay.rubric.map((row, idx) => (
                                  <tr key={idx}>
                                    <td className="py-2 pr-3 align-top text-ink">
                                      <MathText content={row.step} inline />
                                    </td>
                                    <td className="py-2 text-right align-top font-semibold tabular-nums text-emerald-800">
                                      +{formatPoints(row.points)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      <div className="rounded-lg border border-brand-border bg-brand-tint/40 p-4">
                        <h3 className="mb-2.5 text-sm font-bold text-blue-950">
                          Đáp án mẫu chuẩn
                        </h3>
                        <div className="text-sm leading-relaxed text-ink">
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
    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-800">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      Đúng (+{formatPoints(item.pointsEarned)}/{formatPoints(item.maxPoints)} đ)
    </span>
  ) : !item.isAnswered ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-subtle px-2.5 py-1 text-xs font-semibold tabular-nums text-ink-secondary">
      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      Bỏ trống (0/{formatPoints(item.maxPoints)} đ)
    </span>
  ) : item.pointsEarned > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-spt-tint px-2.5 py-1 text-xs font-semibold tabular-nums text-spt">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      Đúng một phần (+{formatPoints(item.pointsEarned)}/{formatPoints(item.maxPoints)} đ)
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-rose-800">
      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
      Sai (0/{formatPoints(item.maxPoints)} đ)
    </span>
  );

  const useSingleColumnMcq =
    item.type === "mcq" &&
    item.options.some((opt) => opt.length > 58 || opt.includes("$$") || opt.includes("\n"));

  return (
    <article
      id={`res-q-${item.questionId}`}
      className="scroll-mt-20 rounded-xl border border-slate-200 bg-surface p-4 shadow-card sm:p-6"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-ink px-2.5 py-1 text-xs font-bold tabular-nums text-white">
            Câu {item.number}
          </span>
          <span className="text-xs text-ink-muted">{item.sectionTitle}</span>
        </div>
        {statusBadge}
      </div>

      <div className="mb-4 text-[15px] leading-relaxed text-ink sm:text-base">
        <MathText content={item.content} />
      </div>

      {item.imageUrl && (
        <div className="mb-4">
          <ZoomableImage
            src={item.imageUrl}
            alt={`Hình minh họa câu ${item.number}`}
            className="max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
          />
        </div>
      )}

      {item.type === "mcq" && (
        <div
          className={`grid grid-cols-1 gap-2.5 ${
            useSingleColumnMcq ? "" : "sm:grid-cols-2"
          }`}
        >
          {item.options.map((opt, idx) => {
            const isCorrectOpt = idx === item.correctAnswer;
            const isUserSelected = idx === item.userAnswer;
            let styleClass = "border-slate-200 bg-surface text-ink-secondary";

            if (isCorrectOpt) {
              styleClass = "border-emerald-500 bg-emerald-50 text-emerald-950 font-medium";
            } else if (isUserSelected && !isCorrectOpt) {
              styleClass = "border-rose-400 bg-rose-50 text-rose-950";
            }

            return (
              <div
                key={idx}
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-[15px] ${styleClass}`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isCorrectOpt
                      ? "bg-emerald-700 text-white"
                      : isUserSelected
                      ? "bg-rose-700 text-white"
                      : "bg-subtle text-ink-secondary"
                  }`}
                >
                  {OPTION_LETTERS[idx] ?? idx + 1}
                </span>
                <div className="min-w-0 flex-1 leading-relaxed">
                  <MathText content={opt} inline />
                  <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                    {isUserSelected && (
                      <span className="inline-block rounded bg-slate-900/10 px-1.5 py-0.5 text-xs font-semibold">
                        Bạn chọn
                      </span>
                    )}
                    {isCorrectOpt && (
                      <span className="inline-block rounded bg-emerald-700/15 px-1.5 py-0.5 text-xs font-semibold text-emerald-900">
                        Đáp án đúng
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {item.type === "true_false" && (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          {/* Mobile stacked view — không phải cuộn ngang bảng */}
          <div className="divide-y divide-slate-200 sm:hidden">
            {item.statements.map((st) => (
              <div
                key={st.id}
                className={`p-3.5 ${st.isCorrect ? "bg-emerald-50/35" : "bg-rose-50/25"}`}
              >
                <div className="text-[15px] leading-relaxed text-ink">
                  <span className="mr-1.5 font-bold">{st.id})</span>
                  <MathText content={st.content} inline />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
                    <span>
                      Bạn chọn:{" "}
                      <strong className="text-ink">
                        {st.userAnswer === null
                          ? "Bỏ trống"
                          : st.userAnswer
                          ? "Đúng"
                          : "Sai"}
                      </strong>
                    </span>
                    <span>
                      Đáp án:{" "}
                      <strong className="text-ink">
                        {st.correctAnswer ? "Đúng" : "Sai"}
                      </strong>
                    </span>
                  </div>
                  {st.isCorrect ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Đúng
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Sai
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table view */}
          <div className="hidden sm:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-subtle text-left text-xs font-semibold text-ink-secondary">
                  <th className="px-3.5 py-2.5">Mệnh đề</th>
                  <th className="w-24 px-3 py-2.5 text-center">Bạn chọn</th>
                  <th className="w-24 px-3 py-2.5 text-center">Đáp án</th>
                  <th className="w-20 px-3 py-2.5 text-center">Kết quả</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {item.statements.map((st) => (
                  <tr
                    key={st.id}
                    className={st.isCorrect ? "bg-emerald-50/35" : "bg-rose-50/20"}
                  >
                    <td className="px-3.5 py-2.5 text-ink">
                      <span className="mr-1.5 font-bold">{st.id})</span>
                      <MathText content={st.content} inline />
                    </td>
                    <td className="px-3 py-2.5 text-center font-medium text-ink-secondary">
                      {st.userAnswer === null ? (
                        <span className="text-ink-muted">—</span>
                      ) : st.userAnswer ? (
                        "Đúng"
                      ) : (
                        "Sai"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center font-semibold text-ink">
                      {st.correctAnswer ? "Đúng" : "Sai"}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {st.isCorrect ? (
                        <CheckCircle2
                          className="mx-auto h-4 w-4 text-emerald-700"
                          aria-label="Đúng"
                        />
                      ) : (
                        <XCircle
                          className="mx-auto h-4 w-4 text-rose-600"
                          aria-label="Sai"
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 bg-canvas px-3.5 py-2 text-xs text-ink-secondary tabular-nums">
            Đúng <strong className="text-ink">{item.correctStatementCount}/4</strong> ý → nhận{" "}
            <strong className="text-ink">{formatPoints(item.pointsEarned)}</strong> điểm (thang lũy
            tiến 0 / 0.1 / 0.25 / 0.5 / 1.0).
          </div>
        </div>
      )}

      {item.type === "short_answer" && (
        <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-canvas p-4 text-sm">
          <div className="min-w-[180px] flex-1">
            <div className="text-xs font-medium text-ink-muted">Câu trả lời của bạn</div>
            <div
              className={`mt-1 font-mono text-base font-bold ${
                item.isCorrect
                  ? "text-emerald-700"
                  : item.isAnswered
                  ? "text-rose-700"
                  : "text-ink-muted"
              }`}
            >
              {item.isAnswered ? item.userAnswer : "(Bỏ trống)"}
            </div>
          </div>
          <div className="min-w-[180px] flex-1">
            <div className="text-xs font-medium text-ink-muted">Đáp án chuẩn</div>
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
            aria-expanded={isExplanationOpen}
            onClick={onToggleExplanation}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand transition-colors hover:text-brand-hover hover:underline"
          >
            {isExplanationOpen ? (
              <>
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
                <span>Ẩn lời giải chi tiết</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <span>Xem lời giải chi tiết</span>
              </>
            )}
          </button>

          {isExplanationOpen && (
            <div className="mt-3 rounded-lg border border-brand-border bg-brand-tint/45 p-4 text-[15px] leading-relaxed text-ink">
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
