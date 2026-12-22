"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileText,
  Lock,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { ExamSummary, ExamType, SubjectCode } from "@/types/exam";
import {
  SUBJECTS,
  getExamTypeLabel,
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

export function ExamCatalog({ exams, notice }: ExamCatalogProps) {
  const thptCount = useMemo(() => exams.filter((e) => e.examType === "THPT").length, [exams]);
  const sptCount = useMemo(() => exams.filter((e) => e.examType === "SPT").length, [exams]);

  const [tab, setTab] = useState<ExamType>(
    thptCount === 0 && sptCount > 0 ? "SPT" : "THPT"
  );
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>("ALL");
  const [query, setQuery] = useState("");

  const examsByTab = useMemo(() => exams.filter((e) => e.examType === tab), [exams, tab]);

  const examsBySearch = useMemo(() => {
    if (!query.trim()) return examsByTab;
    return examsByTab.filter((e) =>
      matchesSearch(
        [
          displayExamTitle(e.title),
          getSubjectName(e.subject),
          SUBJECTS.find((s) => s.code === e.subject)?.shortName ?? "",
          getSourceLabel(e.sourceType, e.sourceLabel),
        ].join(" "),
        query
      )
    );
  }, [examsByTab, query]);

  // Chỉ hiện các môn thực sự có đề trong tab (và khớp từ khóa)
  const subjectCounts = useMemo(() => {
    const counts: Partial<Record<SubjectCode, number>> = {};
    for (const exam of examsBySearch) {
      counts[exam.subject] = (counts[exam.subject] ?? 0) + 1;
    }
    return counts;
  }, [examsBySearch]);

  const availableSubjects = useMemo(
    () => SUBJECTS.filter((s) => (subjectCounts[s.code] ?? 0) > 0),
    [subjectCounts]
  );

  const effectiveSubject: SubjectFilter =
    subjectFilter !== "ALL" && (subjectCounts[subjectFilter] ?? 0) === 0
      ? "ALL"
      : subjectFilter;

  const filteredExams = useMemo(() => {
    if (effectiveSubject === "ALL") return examsBySearch;
    return examsBySearch.filter((e) => e.subject === effectiveSubject);
  }, [examsBySearch, effectiveSubject]);

  const switchTab = (next: ExamType) => {
    setTab(next);
    setSubjectFilter("ALL");
  };

  const tabs: { id: ExamType; label: string; count: number }[] = [
    { id: "THPT", label: "Đề THPT", count: thptCount },
    { id: "SPT", label: "Đề SPT", count: sptCount },
  ];

  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Intro */}
        <section className="mb-5 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Kho Đề Thi Thử Lớp 12
            </h1>
            <p className="text-sm text-slate-600">
              Đề Tốt nghiệp THPT và Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT) — chấm điểm tự động,
              xem lời giải chi tiết.
            </p>
          </div>
        </section>

        {notice && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {normalizeExamLabel(notice)}
          </div>
        )}

        {/* Tabs THPT / SPT */}
        <div
          role="tablist"
          aria-label="Chọn loại đề"
          className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            const activeCls =
              t.id === "SPT" ? "bg-amber-500 text-white" : "bg-[#1D4ED8] text-white";
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchTab(t.id)}
                className={`rounded-lg px-4 py-2.5 text-sm font-bold transition-colors sm:text-base ${
                  active ? activeCls : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {t.label} ({t.count})
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm đề theo tên, môn, nguồn đề… (gõ không dấu cũng được)"
            aria-label="Tìm kiếm đề thi"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Xóa từ khóa"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Subject filter (chỉ các môn có đề) */}
        {availableSubjects.length > 0 && (
          <div className="mb-5 flex flex-wrap gap-2" aria-label="Lọc theo môn học">
            <SubjectChip
              active={effectiveSubject === "ALL"}
              onClick={() => setSubjectFilter("ALL")}
              label="Tất cả môn"
              count={examsBySearch.length}
            />
            {availableSubjects.map((s) => (
              <SubjectChip
                key={s.code}
                active={effectiveSubject === s.code}
                onClick={() => setSubjectFilter(s.code)}
                label={s.shortName}
                count={subjectCounts[s.code] ?? 0}
              />
            ))}
          </div>
        )}

        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Danh sách đề thi</h2>
          <span className="text-sm text-slate-600">
            <strong>{filteredExams.length}</strong> đề
          </span>
        </div>

        {filteredExams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <FileText className="mx-auto mb-3 h-9 w-9 text-slate-400" />
            <h3 className="text-base font-semibold text-slate-800">
              {query.trim() ? "Không tìm thấy đề phù hợp" : "Chưa có đề trong mục này"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
              {query.trim()
                ? `Không có đề ${getExamTypeBadge(tab)} nào khớp với “${query.trim()}”. Hãy thử từ khóa khác hoặc xóa bộ lọc.`
                : `Hiện chưa có đề ${getExamTypeBadge(tab)} nào được đăng. Bạn quay lại sau nhé.`}
            </p>
            {(query.trim() || subjectFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSubjectFilter("ALL");
                }}
                className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Xóa tìm kiếm &amp; bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredExams.map((exam) => (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-slate-300"
              >
                <div>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                        exam.examType === "SPT"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-blue-100 text-blue-900"
                      }`}
                    >
                      {getExamTypeBadge(exam.examType)}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {getSubjectName(exam.subject)}
                    </span>
                    {exam.hasEssay && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                        <Sparkles className="h-3 w-3" />
                        AI chấm tự luận
                      </span>
                    )}
                  </div>

                  <h3 className="line-clamp-3 min-h-[3.75rem] text-base font-bold leading-snug text-slate-900">
                    {displayExamTitle(exam.title)}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {getExamTypeLabel(exam.examType)} ·{" "}
                    {normalizeExamLabel(getSourceLabel(exam.sourceType, exam.sourceLabel))}
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-slate-500" />
                      <span>
                        <strong>{exam.durationMinutes}</strong> phút
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <FileText className="h-4 w-4 text-slate-500" />
                      <span>
                        <strong>{exam.questionCount}</strong> câu
                        {exam.hasEssay
                          ? ` (${exam.objectiveCount} TN + ${exam.essayCount} TL)`
                          : ""}
                      </span>
                    </div>
                  </div>

                  {exam.lockObjectiveOnEssay && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>Khóa phần Trắc nghiệm khi chuyển sang Tự luận.</span>
                    </div>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-3">
                  <Link
                    href={`/exam/${exam.id}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
                  >
                    <span>Vào thi ngay</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function SubjectChip({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
        active
          ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
          : "border-slate-300 bg-white text-slate-800 hover:border-[#1D4ED8]"
      }`}
    >
      <span>{label}</span>
      <span
        className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
          active ? "bg-[#1D4ED8] text-white" : "bg-slate-100 text-slate-600"
        }`}
      >
        {count}
      </span>
    </button>
  );
}
