"use client";

import React from "react";
import { CheckCircle2, FileText, Lock } from "lucide-react";
import type { Exam, SubQuestion } from "@/types/exam";
import { MathText } from "@/components/MathText";
import { getExamTypeLabel, getSourceLabel, getSubjectName } from "@/lib/subjects";
import { displayExamTitle } from "@/lib/exam-labels";

interface ExamPreviewPanelProps {
  exam: Exam;
}

const LETTERS = ["A", "B", "C", "D"];

export function ExamPreviewPanel({ exam }: ExamPreviewPanelProps) {
  return (
    <div className="space-y-5 rounded-xl border border-blue-200 bg-slate-50 p-4 sm:p-6">
      {/* Preview Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="rounded bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-900">
            Xem trước đề (Admin Preview)
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            {getExamTypeLabel(exam.examType)}
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            {getSubjectName(exam.subject)}
          </span>
          <span className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600">
            {getSourceLabel(exam.sourceType, exam.sourceLabel)}
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            {exam.durationMinutes} phút
          </span>
          {exam.lockObjectiveOnEssay && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
              <Lock className="h-3 w-3" />
              Khóa Trắc nghiệm khi sang Tự luận
            </span>
          )}
        </div>
        <h3 className="text-lg font-bold text-slate-900">{displayExamTitle(exam.title)}</h3>
        <p className="mt-0.5 font-mono text-xs text-slate-500">ID: {exam.id}</p>
      </div>

      {/* Sections */}
      {exam.sections.map((section) => (
        <div key={section.id} className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-base font-bold text-slate-900">{section.title}</h4>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                {section.phase}
              </span>
            </div>
            {section.description && (
              <p className="mt-1 text-sm text-slate-600">{section.description}</p>
            )}
          </div>

          {section.questions.map((q) => {
            if (q.type === "passage_group") {
              return (
                <div
                  key={q.id}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="rounded-lg border border-slate-300 bg-slate-50 p-4">
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase text-[#1D4ED8]">
                      <FileText className="h-4 w-4" />
                      <span>{q.title ?? "Ngữ liệu chung"}</span>
                    </div>
                    <div className="text-sm text-slate-800">
                      <MathText content={q.passage} />
                    </div>
                    {q.imageUrl && (
                      <div className="mt-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={q.imageUrl}
                          alt={q.title ?? "Ảnh ngữ liệu"}
                          className="max-h-72 rounded-lg border border-slate-200 object-contain"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    {q.subQuestions.map((sub) => (
                      <PreviewSubQuestion key={sub.id} q={sub} />
                    ))}
                  </div>
                </div>
              );
            }

            if (q.type === "essay") {
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">
                      Câu {q.number} (Tự luận • {q.id})
                    </span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      Tối đa {q.maxPoints} điểm
                    </span>
                  </div>
                  <div className="text-sm text-slate-900">
                    <MathText content={q.content} />
                  </div>
                  {q.imageUrl && (
                    <div className="mt-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={q.imageUrl}
                        alt={`Ảnh câu ${q.number}`}
                        className="max-h-72 rounded-lg border border-slate-200 object-contain"
                      />
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs">
                      <div className="mb-1.5 font-bold text-emerald-950">Barem:</div>
                      <ul className="space-y-1">
                        {q.rubric.map((r, i) => (
                          <li key={i} className="flex justify-between gap-2">
                            <span className="text-slate-800">
                              <MathText content={r.step} inline />
                            </span>
                            <span className="shrink-0 font-bold text-emerald-800">
                              +{r.points}đ
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 text-xs">
                      <div className="mb-1.5 font-bold text-blue-950">Đáp án mẫu:</div>
                      <MathText content={q.sampleAnswer} />
                    </div>
                  </div>
                </div>
              );
            }

            return <PreviewSubQuestion key={q.id} q={q} />;
          })}
        </div>
      ))}
    </div>
  );
}

function PreviewSubQuestion({ q }: { q: SubQuestion }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="rounded bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">
          Câu {q.number} ({q.type} • {q.id})
        </span>
        <span className="text-xs text-slate-500">
          {q.type === "true_false" ? "Thang lũy tiến 1.0đ" : `${q.points} điểm`}
        </span>
      </div>

      <div className="mb-3 text-sm text-slate-900">
        <MathText content={q.content} />
      </div>

      {q.imageUrl && (
        <div className="mb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={q.imageUrl}
            alt={`Ảnh câu ${q.number}`}
            className="max-h-72 rounded-lg border border-slate-200 object-contain"
          />
        </div>
      )}

      {q.type === "mcq" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {q.options.map((opt, idx) => {
            const correct = idx === q.answer;
            return (
              <div
                key={idx}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                  correct
                    ? "border-emerald-500 bg-emerald-50 font-medium text-emerald-950"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <span className="font-bold">{LETTERS[idx]}.</span>
                <div className="flex-1">
                  <MathText content={opt} inline />
                </div>
                {correct && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
              </div>
            );
          })}
        </div>
      )}

      {q.type === "true_false" && (
        <div className="space-y-1.5 text-sm">
          {q.statements.map((st) => (
            <div
              key={st.id}
              className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5"
            >
              <div>
                <span className="mr-1.5 font-bold">{st.id})</span>
                <MathText content={st.content} inline />
              </div>
              <span
                className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold ${
                  st.answer
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {st.answer ? "Đúng" : "Sai"}
              </span>
            </div>
          ))}
        </div>
      )}

      {q.type === "short_answer" && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          Đáp án chấp nhận (tối đa {q.maxLength ?? 4} ký tự):{" "}
          <strong className="font-mono text-sm">
            {q.acceptedAnswers.join(" | ")}
          </strong>
        </div>
      )}

      {q.explanation && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3 text-xs text-slate-800">
          <div className="mb-1 font-bold text-blue-950">Lời giải:</div>
          <MathText content={q.explanation} />
        </div>
      )}
    </div>
  );
}
