"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileText,
  Filter,
  Lock,
  ShieldCheck,
} from "lucide-react";
import type { ExamSummary, ExamType, SubjectCode } from "@/types/exam";
import {
  SUBJECTS,
  getExamTypeLabel,
  getSourceLabel,
  getSubjectName,
} from "@/lib/subjects";

interface ExamCatalogProps {
  exams: ExamSummary[];
  notice?: string;
}

type ExamFilter = "ALL" | ExamType;
type SubjectFilter = "ALL" | SubjectCode;

export function ExamCatalog({ exams, notice }: ExamCatalogProps) {
  const [examFilter, setExamFilter] = useState<ExamFilter>("ALL");
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>("ALL");

  const examsByType = useMemo(() => {
    if (examFilter === "ALL") return exams;
    return exams.filter((exam) => exam.examType === examFilter);
  }, [exams, examFilter]);

  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const exam of examsByType) {
      counts[exam.subject] = (counts[exam.subject] ?? 0) + 1;
    }
    return counts;
  }, [examsByType]);

  const filteredExams = useMemo(() => {
    if (subjectFilter === "ALL") return examsByType;
    return examsByType.filter((exam) => exam.subject === subjectFilter);
  }, [examsByType, subjectFilter]);

  const selectedSubjectMeta =
    subjectFilter === "ALL"
      ? null
      : SUBJECTS.find((s) => s.code === subjectFilter) ?? null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Page Intro Banner */}
        <section className="mb-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Kho Đề Thi Thử Lớp 12
              </h1>
              <p className="text-sm text-slate-600">
                Chuẩn cấu trúc Tốt nghiệp THPT (GDPT 2018) &amp; Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT 2027)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" />
            <span>Chấm điểm phía máy chủ • Hỗ trợ đủ 12 môn</span>
          </div>
        </section>

        {notice && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {notice}
          </div>
        )}
        {/* Filter Panel */}
        <section
          aria-label="Bộ lọc kỳ thi và môn học"
          className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          {/* Exam Type Filter */}
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Filter className="h-4 w-4 text-[#1D4ED8]" />
              <span>Chọn kỳ thi</span>
            </div>
            <div className="inline-flex flex-wrap gap-2">
              {(
                [
                  { id: "ALL", label: `Tất cả (${exams.length})` },
                  {
                    id: "THPT",
                    label: `THPT GDPT 2018 (${exams.filter((e) => e.examType === "THPT").length})`,
                  },
                  {
                    id: "SPT",
                    label: `SPT 2027 (${exams.filter((e) => e.examType === "SPT").length})`,
                  },
                ] as const
              ).map((tab) => {
                const active = examFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setExamFilter(tab.id)}
                    className={`rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="my-4 border-slate-200" />

          {/* 12 Subjects Filter */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800">
                Danh mục 12 môn học
              </span>
              {subjectFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setSubjectFilter("ALL")}
                  className="text-xs font-medium text-[#1D4ED8] hover:underline"
                >
                  Xem tất cả môn
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSubjectFilter("ALL")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                  subjectFilter === "ALL"
                    ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white"
                }`}
              >
                Tất cả môn ({examsByType.length})
              </button>

              {SUBJECTS.map((subj) => {
                const count = subjectCounts[subj.code] ?? 0;
                const active = subjectFilter === subj.code;
                return (
                  <button
                    key={subj.code}
                    type="button"
                    onClick={() => setSubjectFilter(subj.code)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                      active
                        ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                        : count > 0
                        ? "border-slate-300 bg-white text-slate-800 hover:border-[#1D4ED8]"
                        : "border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300"
                    }`}
                  >
                    <span>{subj.shortName}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                        active
                          ? "bg-[#1D4ED8] text-white"
                          : count > 0
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Results Count */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Danh sách đề thi
            {selectedSubjectMeta ? ` — ${selectedSubjectMeta.name}` : ""}
          </h2>
          <span className="text-sm text-slate-600">
            Hiển thị <strong>{filteredExams.length}</strong> đề
          </span>
        </div>

        {/* Exam Cards or Empty State */}
        {filteredExams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <FileText className="mx-auto mb-3 h-9 w-9 text-slate-400" />
            <h3 className="text-base font-semibold text-slate-800">
              Chưa có đề mẫu
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
              {selectedSubjectMeta
                ? `Môn ${selectedSubjectMeta.name} hiện chưa có đề mẫu trong bộ lọc đang chọn.`
                : "Không có đề thi nào khớp với bộ lọc hiện tại."}{" "}
              Bạn có thể chuyển sang bộ lọc &ldquo;Tất cả&rdquo; để thi thử các đề mẫu chuẩn THPT &amp; SPT 2027.
            </p>
            <button
              type="button"
              onClick={() => {
                setExamFilter("ALL");
                setSubjectFilter("ALL");
              }}
              className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hiển thị toàn bộ đề mẫu
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredExams.map((exam) => (
              <article
                key={exam.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-slate-300"
              >
                <div>
                  {/* Badges row */}
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                        exam.examType === "SPT"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-blue-100 text-blue-900"
                      }`}
                    >
                      {exam.examType === "SPT" ? "SPT 2027" : "THPT 2018"}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {getSubjectName(exam.subject)}
                    </span>
                    <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600">
                      {getSourceLabel(exam.sourceType, exam.sourceLabel)}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-base font-bold leading-snug text-slate-900">
                    {exam.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {getExamTypeLabel(exam.examType)}
                  </p>

                  {/* Meta info */}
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
                          : " (Trắc nghiệm)"}
                      </span>
                    </div>
                  </div>

                  {exam.lockObjectiveOnEssay && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Cơ chế SPT 2027: khóa cứng phần Trắc nghiệm khi chuyển sang Tự luận.
                      </span>
                    </div>
                  )}
                </div>

                {/* Action button */}
                <div className="mt-5 pt-3 border-t border-slate-100">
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
