"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  FileText,
  Filter,
  Lock,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { ExamSummary, ExamType, SourceType, SubjectCode } from "@/types/exam";
import {
  SUBJECTS,
  getSourceLabel,
  getSubjectName,
} from "@/lib/subjects";
import {
  displayExamTitle,
  getExamTypeBadge,
  normalizeExamLabel,
} from "@/lib/exam-labels";
import { matchesSearch } from "@/lib/search";

interface ExamCatalogProps {
  exams: ExamSummary[];
  notice?: string;
}

type SubjectFilter = "ALL" | SubjectCode;
type SourceFilter = "ALL" | SourceType;

const SOURCE_FILTER_LABELS: Record<SourceType, string> = {
  BO_GD: "Bộ GD&ĐT",
  DHSP_HN: "ĐHSP Hà Nội",
  SO_TRUONG: "Trường / Sở GD&ĐT",
  AI_WEEKLY: "Đề luyện tập",
};

const SOURCE_ORDER: SourceType[] = ["BO_GD", "DHSP_HN", "SO_TRUONG", "AI_WEEKLY"];

export function ExamCatalog({ exams, notice }: ExamCatalogProps) {
  const thptCount = useMemo(
    () => exams.filter((e) => e.examType === "THPT").length,
    [exams]
  );
  const sptCount = useMemo(
    () => exams.filter((e) => e.examType === "SPT").length,
    [exams]
  );

  const [tab, setTab] = useState<ExamType>(
    thptCount === 0 && sptCount > 0 ? "SPT" : "THPT"
  );
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>("ALL");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("ALL");
  const [query, setQuery] = useState("");

  const examsByTab = useMemo(
    () => exams.filter((e) => e.examType === tab),
    [exams, tab]
  );

  // Chỉ hiện lọc nguồn đề nếu trong tab hiện tại có từ 2 nhóm nguồn dữ liệu trở lên
  const availableSources = useMemo(() => {
    const present = new Set<SourceType>();
    for (const exam of examsByTab) {
      if (exam.sourceType) {
        present.add(exam.sourceType);
      }
    }
    return SOURCE_ORDER.filter((s) => present.has(s));
  }, [examsByTab]);

  const effectiveSource: SourceFilter =
    sourceFilter !== "ALL" && !availableSources.includes(sourceFilter)
      ? "ALL"
      : sourceFilter;

  const examsBySourceAndSearch = useMemo(() => {
    return examsByTab.filter((e) => {
      if (effectiveSource !== "ALL" && e.sourceType !== effectiveSource) {
        return false;
      }
      if (!query.trim()) return true;
      return matchesSearch(
        [
          displayExamTitle(e.title),
          getSubjectName(e.subject),
          SUBJECTS.find((s) => s.code === e.subject)?.shortName ?? "",
          getSourceLabel(e.sourceType, e.sourceLabel),
        ].join(" "),
        query
      );
    });
  }, [examsByTab, effectiveSource, query]);

  // Chỉ hiện các môn thực sự có đề trong tab (và khớp từ khóa / nguồn đề)
  const subjectCounts = useMemo(() => {
    const counts: Partial<Record<SubjectCode, number>> = {};
    for (const exam of examsBySourceAndSearch) {
      counts[exam.subject] = (counts[exam.subject] ?? 0) + 1;
    }
    return counts;
  }, [examsBySourceAndSearch]);

  const availableSubjects = useMemo(
    () => SUBJECTS.filter((s) => (subjectCounts[s.code] ?? 0) > 0),
    [subjectCounts]
  );

  const effectiveSubject: SubjectFilter =
    subjectFilter !== "ALL" && (subjectCounts[subjectFilter] ?? 0) === 0
      ? "ALL"
      : subjectFilter;

  const filteredExams = useMemo(() => {
    if (effectiveSubject === "ALL") return examsBySourceAndSearch;
    return examsBySourceAndSearch.filter((e) => e.subject === effectiveSubject);
  }, [examsBySourceAndSearch, effectiveSubject]);

  const hasActiveFilter =
    query.trim().length > 0 ||
    effectiveSubject !== "ALL" ||
    effectiveSource !== "ALL";

  const switchTab = (next: ExamType) => {
    setTab(next);
    setSubjectFilter("ALL");
    setSourceFilter("ALL");
  };

  const resetFilters = () => {
    setQuery("");
    setSubjectFilter("ALL");
    setSourceFilter("ALL");
  };

  const tabs: {
    id: ExamType;
    label: string;
    subtitle: string;
    count: number;
  }[] = [
    {
      id: "THPT",
      label: "Tốt nghiệp THPT",
      subtitle: "Trắc nghiệm, Đúng/Sai & Trả lời ngắn",
      count: thptCount,
    },
    {
      id: "SPT",
      label: "Đánh giá năng lực SPT",
      subtitle: "ĐHSP Hà Nội · Có phần Tự luận",
      count: sptCount,
    },
  ];

  const isSptTab = tab === "SPT";

  return (
    <div className="bg-canvas text-ink">
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Heading — vào thẳng nội dung chọn đề, không banner thừa */}
        <section className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">
            Kho đề thi thử lớp 12
          </h1>
          <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-ink-secondary sm:text-[15px]">
            Chọn kỳ thi THPT hoặc SPT, lọc theo môn học và vào phòng thi chấm điểm tự động ngay.
          </p>
        </section>

        {notice && (
          <div className="mb-5 rounded-xl border border-spt-border bg-spt-tint px-4 py-3 text-sm text-amber-950">
            {normalizeExamLabel(notice)}
          </div>
        )}

        {/* Bộ chuyển đổi kỳ thi THPT / SPT (WCAG AA contrast) */}
        <section aria-label="Chọn kỳ thi" className="mb-5">
          <div
            role="tablist"
            aria-label="Chọn loại đề"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-surface p-1.5 shadow-card"
          >
            {tabs.map((t) => {
              const active = tab === t.id;
              const activeCls =
                t.id === "SPT"
                  ? "bg-spt text-white shadow-card"
                  : "bg-brand text-white shadow-card";

              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchTab(t.id)}
                  className={`flex flex-col items-start rounded-lg px-3.5 py-2.5 text-left transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3 ${
                    active
                      ? activeCls
                      : "text-ink hover:bg-subtle"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-snug sm:text-base">
                      {t.label}
                    </div>
                    <div
                      className={`mt-0.5 hidden text-xs sm:block ${
                        active ? "text-white/85" : "text-ink-muted"
                      }`}
                    >
                      {t.subtitle}
                    </div>
                  </div>
                  <span
                    className={`mt-1 inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums sm:mt-0 sm:text-sm ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-subtle text-ink-secondary"
                    }`}
                  >
                    {t.count} đề
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Thanh tìm kiếm & lọc nguồn đề (chỉ hiện lọc nguồn khi có >= 2 nguồn) */}
        <section aria-label="Tìm kiếm và lọc đề" className="mb-5 space-y-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm đề theo tên, môn học, trường hoặc sở… (gõ không dấu cũng được)"
                aria-label="Tìm kiếm đề thi"
                className="h-11 w-full rounded-xl border border-slate-300 bg-surface pl-10 pr-10 text-sm text-ink shadow-card placeholder:text-ink-muted transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {availableSources.length >= 2 && (
              <div className="relative sm:w-56">
                <Filter
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <select
                  value={effectiveSource}
                  onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
                  aria-label="Lọc theo nguồn đề"
                  className="h-11 w-full appearance-none rounded-xl border border-slate-300 bg-surface pl-10 pr-8 text-sm font-medium text-ink shadow-card transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                >
                  <option value="ALL">Tất cả nguồn đề</option>
                  {availableSources.map((src) => (
                    <option key={src} value={src}>
                      {SOURCE_FILTER_LABELS[src]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Bộ lọc môn: cuộn ngang 1 hàng mượt trên mobile, tự xuống dòng trên desktop */}
          {availableSubjects.length > 0 && (
            <div
              role="group"
              aria-label="Lọc theo môn học"
              className="scrollbar-subtle -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
            >
              <SubjectChip
                active={effectiveSubject === "ALL"}
                accent={isSptTab ? "spt" : "brand"}
                onClick={() => setSubjectFilter("ALL")}
                label="Tất cả môn"
                count={examsBySourceAndSearch.length}
              />
              {availableSubjects.map((s) => (
                <SubjectChip
                  key={s.code}
                  active={effectiveSubject === s.code}
                  accent={isSptTab ? "spt" : "brand"}
                  onClick={() => setSubjectFilter(s.code)}
                  label={s.shortName}
                  count={subjectCounts[s.code] ?? 0}
                />
              ))}
            </div>
          )}
        </section>

        {/* Thanh tổng kết danh sách */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-base font-bold text-ink sm:text-lg">
              Danh sách đề {getExamTypeBadge(tab)}
            </h2>
            <span className="text-sm text-ink-secondary tabular-nums">
              ({filteredExams.length} đề)
            </span>
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-brand transition-colors hover:bg-brand-tint sm:text-sm"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>

        {/* Danh sách đề */}
        {filteredExams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-14 text-center">
            <FileText
              className="mx-auto mb-3 h-9 w-9 text-ink-muted"
              aria-hidden="true"
            />
            <h3 className="text-base font-semibold text-ink">
              {hasActiveFilter
                ? "Không tìm thấy đề phù hợp"
                : "Chưa có đề trong mục này"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-secondary">
              {query.trim()
                ? `Không có đề ${getExamTypeBadge(tab)} nào khớp với “${query.trim()}”. Hãy thử từ khóa khác hoặc xóa bộ lọc.`
                : hasActiveFilter
                ? `Không có đề ${getExamTypeBadge(tab)} nào khớp với bộ lọc đang chọn.`
                : `Hiện chưa có đề ${getExamTypeBadge(tab)} nào được đăng. Bạn quay lại sau nhé.`}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
              >
                Xóa tìm kiếm &amp; bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredExams.map((exam) => {
              const isSpt = exam.examType === "SPT";
              const sourceText = normalizeExamLabel(
                getSourceLabel(exam.sourceType, exam.sourceLabel)
              );

              return (
                <article
                  key={exam.id}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-surface p-5 shadow-card transition-[border-color,box-shadow] duration-150 hover:border-slate-300 hover:shadow-elevated"
                >
                  <div>
                    {/* Hàng định danh gọn: 1 badge kỳ thi + tên môn dạng chữ */}
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            isSpt
                              ? "border-spt-border bg-spt-tint text-spt"
                              : "border-brand-border bg-brand-tint text-brand"
                          }`}
                        >
                          {getExamTypeBadge(exam.examType)}
                        </span>
                        <span className="text-sm font-semibold text-ink-secondary">
                          {getSubjectName(exam.subject)}
                        </span>
                      </div>

                      {exam.hasEssay && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>AI chấm tự luận</span>
                        </span>
                      )}
                    </div>

                    {/* Tiêu đề đề thi */}
                    <h3 className="line-clamp-3 text-base font-bold leading-snug text-ink">
                      {displayExamTitle(exam.title)}
                    </h3>

                    {/* Nguồn đề */}
                    <p className="mt-1.5 text-sm text-ink-muted">{sourceText}</p>

                    {/* Thông số đề phẳng (không lồng card-in-card) */}
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3.5 text-sm text-ink-secondary tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock
                          className="h-4 w-4 text-ink-muted"
                          aria-hidden="true"
                        />
                        <span>
                          <strong className="font-semibold text-ink">
                            {exam.durationMinutes}
                          </strong>{" "}
                          phút
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <FileText
                          className="h-4 w-4 text-ink-muted"
                          aria-hidden="true"
                        />
                        <span>
                          <strong className="font-semibold text-ink">
                            {exam.questionCount}
                          </strong>{" "}
                          câu
                          {exam.hasEssay
                            ? ` (${exam.objectiveCount} TN + ${exam.essayCount} TL)`
                            : ""}
                        </span>
                      </span>
                    </div>

                    {exam.lockObjectiveOnEssay && (
                      <p className="mt-2.5 flex items-start gap-1.5 text-xs font-medium leading-relaxed text-spt">
                        <Lock
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Khóa phần Trắc nghiệm khi chuyển sang Tự luận.</span>
                      </p>
                    )}
                  </div>

                  {/* CTA thanh thoát — không tạo button wall chói mắt */}
                  <div className="mt-5 pt-1">
                    <Link
                      href={`/exam/${exam.id}`}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-brand-border bg-brand-tint px-4 py-2 text-sm font-semibold text-brand transition-colors hover:border-brand hover:bg-brand hover:text-white group-hover:border-brand group-hover:bg-brand group-hover:text-white"
                    >
                      <span>Vào làm bài</span>
                      <ArrowRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

function SubjectChip({
  active,
  accent,
  onClick,
  label,
  count,
}: {
  active: boolean;
  accent: "brand" | "spt";
  onClick: () => void;
  label: string;
  count: number;
}) {
  const activeClasses =
    accent === "spt"
      ? "border-spt bg-spt-tint font-semibold text-spt"
      : "border-brand bg-brand-tint font-semibold text-brand";

  const activeCountClasses =
    accent === "spt"
      ? "bg-spt text-white"
      : "bg-brand text-white";

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
        active
          ? activeClasses
          : "border-slate-200 bg-surface font-medium text-ink-secondary hover:border-slate-300 hover:text-ink"
      }`}
    >
      <span>{label}</span>
      <span
        className={`rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none tabular-nums ${
          active ? activeCountClasses : "bg-subtle text-ink-muted"
        }`}
      >
        {count}
      </span>
    </button>
  );
}
