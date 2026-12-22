"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileCode2,
  FileUp,
  ImagePlus,
  ListChecks,
  Plus,
  Save,
  Shield,
  Trash2,
  UploadCloud,
} from "lucide-react";
import type {
  AdminExamRecord,
  Exam,
  ExamType,
  SubjectCode,
} from "@/types/exam";
import { validateExamPayload } from "@/lib/exam-validator";
import { SUBJECTS, getSubjectName } from "@/lib/subjects";
import { displayExamTitle } from "@/lib/exam-labels";
import { analyzeExamForPublish, type ExamPublishReport } from "@/lib/exam-publish-check";

function PublishReportPanel({ report }: { report: ExamPublishReport }) {
  const blocked = report.errors.length > 0;
  return (
    <div
      className={`mt-4 rounded-lg border p-4 text-sm ${
        blocked ? "border-rose-200 bg-rose-50" : "border-emerald-200 bg-emerald-50"
      }`}
    >
      <div className={`font-bold ${blocked ? "text-rose-900" : "text-emerald-900"}`}>
        {blocked
          ? "Chưa đủ điều kiện xuất bản công khai"
          : "Đề đủ điều kiện xuất bản"}
      </div>
      <div className="mt-1 text-xs text-slate-700">
        {report.questionCount} câu ({report.objectiveCount} trắc nghiệm/đúng-sai/trả lời ngắn
        {report.essayCount > 0 ? ` + ${report.essayCount} tự luận` : ""}) • Tổng điểm:{" "}
        <strong>{report.totalPoints}</strong>
      </div>
      {report.errors.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-rose-800">
          {report.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {report.warnings.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-amber-800">
          {report.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
import { ExamPreviewPanel } from "@/components/ExamPreviewPanel";

interface AdminDashboardProps {
  initialExams: AdminExamRecord[];
  adminEmail: string;
  supabaseConfigured: boolean;
  initialError?: string | null;
}

type AdminTab = "list" | "editor" | "assets";

interface UploadedAsset {
  path: string;
  publicUrl: string;
  fileName: string;
}

const STARTER_JSON_TEMPLATE = JSON.stringify(
  {
    id: "thpt-toan-de-moi-01",
    title: "Đề thi thử Tốt nghiệp THPT — Môn Toán (Đề mới)",
    examType: "THPT",
    subject: "TOAN",
    sourceType: "SO_TRUONG",
    sourceLabel: "Đề luyện tập hàng tuần",
    durationMinutes: 90,
    lockObjectiveOnEssay: false,
    sections: [
      {
        id: "sec-1",
        title: "Phần I. Trắc nghiệm nhiều phương án lựa chọn",
        description: "Mỗi câu hỏi chỉ chọn một phương án đúng.",
        phase: "OBJECTIVE",
        questions: [
          {
            id: "q1",
            number: 1,
            type: "mcq",
            content: "Đạo hàm của hàm số $y = x^3 - 3x$ là:",
            imageUrl: null,
            options: ["$y' = 3x^2 - 3$", "$y' = 3x^2 + 3$", "$y' = x^2 - 3$", "$y' = 3x - 3$"],
            answer: 0,
            points: 0.25,
            explanation: "Ta có $(x^3)' = 3x^2$ và $(-3x)' = -3$, suy ra $y' = 3x^2 - 3$.",
          },
        ],
      },
    ],
  },
  null,
  2
);

function formatDate(iso: string): string {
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

export function AdminDashboard({
  initialExams,
  adminEmail,
  supabaseConfigured,
  initialError = null,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("list");
  const [exams, setExams] = useState<AdminExamRecord[]>(initialExams);
  const [globalError, setGlobalError] = useState<string | null>(initialError);
  const [globalSuccess, setGlobalSuccess] = useState<string | null>(null);

  // List filters
  const [filterType, setFilterType] = useState<"ALL" | ExamType>("ALL");
  const [filterSubject, setFilterSubject] = useState<"ALL" | SubjectCode>("ALL");
  const [busyExamId, setBusyExamId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminExamRecord | null>(null);

  // JSON Editor state
  const [jsonText, setJsonText] = useState<string>(STARTER_JSON_TEMPLATE);
  const [publishOnSave, setPublishOnSave] = useState<boolean>(true);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [validatedExam, setValidatedExam] = useState<Exam | null>(null);
  const [showPreview, setShowPreview] = useState<boolean>(false);
  const [savingExam, setSavingExam] = useState<boolean>(false);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);

  // Asset uploader state
  const [uploadedAssets, setUploadedAssets] = useState<UploadedAsset[]>([]);
  const [uploadingAsset, setUploadingAsset] = useState<boolean>(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const filteredExams = useMemo(() => {
    return exams.filter((e) => {
      if (filterType !== "ALL" && e.examType !== filterType) return false;
      if (filterSubject !== "ALL" && e.subject !== filterSubject) return false;
      return true;
    });
  }, [exams, filterType, filterSubject]);

  const refreshExamsList = async () => {
    const res = await fetch("/api/admin/exams");
    const data = (await res.json()) as {
      exams?: AdminExamRecord[];
      error?: string;
    };
    if (res.ok && data.exams) {
      setExams(data.exams);
    }
  };

  const handleTogglePublish = async (exam: AdminExamRecord) => {
    setBusyExamId(exam.id);
    setGlobalError(null);
    setGlobalSuccess(null);
    try {
      const res = await fetch(`/api/admin/exams/${encodeURIComponent(exam.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !exam.isPublished }),
      });
      const data = (await res.json()) as {
        exam?: AdminExamRecord;
        error?: string;
      };
      if (!res.ok || !data.exam) {
        throw new Error(data.error ?? "Không thể cập nhật trạng thái xuất bản.");
      }
      setExams((prev) =>
        prev.map((item) => (item.id === exam.id ? data.exam! : item))
      );
      setGlobalSuccess(
        data.exam.isPublished
          ? `Đã xuất bản đề "${data.exam.title}".`
          : `Đã chuyển đề "${data.exam.title}" về Bản nháp.`
      );
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : "Lỗi cập nhật trạng thái."
      );
    } finally {
      setBusyExamId(null);
    }
  };

  const handleEditExam = async (exam: AdminExamRecord) => {
    setLoadingEditId(exam.id);
    setGlobalError(null);
    setGlobalSuccess(null);
    try {
      const res = await fetch(`/api/admin/exams/${encodeURIComponent(exam.id)}`);
      const data = (await res.json()) as {
        exam?: Exam;
        isPublished?: boolean;
        error?: string;
      };
      if (!res.ok || !data.exam) {
        throw new Error(data.error ?? "Không thể tải JSON của đề thi.");
      }
      setJsonText(JSON.stringify(data.exam, null, 2));
      setPublishOnSave(Boolean(data.isPublished));
      setValidatedExam(data.exam);
      setValidationErrors([]);
      setShowPreview(false);
      setActiveTab("editor");
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : "Lỗi tải nội dung JSON đề thi."
      );
    } finally {
      setLoadingEditId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyExamId(deleteTarget.id);
    setGlobalError(null);
    setGlobalSuccess(null);

    try {
      const res = await fetch(
        `/api/admin/exams/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Không thể xóa đề thi.");
      }
      setExams((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setGlobalSuccess(`Đã xóa vĩnh viễn đề "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Lỗi khi xóa đề.");
    } finally {
      setBusyExamId(null);
    }
  };

  const runValidation = (): Exam | null => {
    setGlobalError(null);
    setGlobalSuccess(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      setValidatedExam(null);
      setShowPreview(false);
      setValidationErrors([
        `Cú pháp JSON không hợp lệ: ${
          err instanceof Error ? err.message : "Kiểm tra lại dấu ngoặc và dấu phẩy."
        }`,
      ]);
      return null;
    }

    const result = validateExamPayload(parsed);
    if (!result.success) {
      setValidatedExam(null);
      setShowPreview(false);
      setValidationErrors(result.errors);
      return null;
    }

    setValidationErrors([]);
    setValidatedExam(result.data);
    return result.data;
  };

  const handleValidateClick = () => {
    const ok = runValidation();
    if (ok) {
      setGlobalSuccess(
        `JSON hợp lệ 100% theo EXAM_SCHEMA.json! (${ok.sections.length} phần, sẵn sàng xem trước hoặc lưu).`
      );
    }
  };

  const handlePreviewClick = () => {
    const ok = runValidation();
    if (ok) {
      setShowPreview(true);
    }
  };

  const handleImportJsonFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      setJsonText(text);
      setValidationErrors([]);
      setValidatedExam(null);
      setShowPreview(false);
    } catch {
      setValidationErrors(["Không thể đọc tệp .json từ máy tính."]);
    }
  };

  const handleSaveExam = async () => {
    const valid = runValidation();
    if (!valid) return;

    setSavingExam(true);
    setGlobalError(null);
    setGlobalSuccess(null);
    try {
      const res = await fetch("/api/admin/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam: valid,
          isPublished: publishOnSave,
        }),
      });
      const data = (await res.json()) as {
        exam?: AdminExamRecord;
        validationErrors?: string[];
        error?: string;
      };

      if (!res.ok) {
        if (data.validationErrors?.length) {
          setValidationErrors(data.validationErrors);
        }
        throw new Error(data.error ?? "Không thể lưu đề thi.");
      }

      await refreshExamsList();
      setGlobalSuccess(
        publishOnSave
          ? `Đã lưu & xuất bản đề "${valid.title}" (ID: ${valid.id}) thành công!`
          : `Đã lưu bản nháp đề "${valid.title}" (ID: ${valid.id}) thành công!`
      );
      setActiveTab("list");
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Lỗi khi lưu đề.");
    } finally {
      setSavingExam(false);
    }
  };

  const handleUploadAssetFile = async (file: File | null) => {
    if (!file) return;
    setUploadingAsset(true);
    setAssetError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/admin/upload-asset", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        path?: string;
        publicUrl?: string;
        fileName?: string;
        error?: string;
      };

      if (!res.ok || !data.publicUrl || !data.path) {
        throw new Error(data.error ?? "Tải ảnh thất bại.");
      }

      setUploadedAssets((prev) => [
        {
          path: data.path!,
          publicUrl: data.publicUrl!,
          fileName: data.fileName ?? file.name,
        },
        ...prev,
      ]);
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : "Lỗi tải ảnh đề thi.");
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      setAssetError("Trình duyệt chặn tự động sao chép. Hãy chọn và copy thủ công.");
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Admin Header */}
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Trang Quản Trị Đề Thi (/admin)
            </h1>
            <p className="text-sm text-slate-600">
              Đăng nhập quyền Admin: <strong>{adminEmail}</strong> • Quản lý kho đề, kiểm tra JSON &amp; nạp ảnh đề thi
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setJsonText(STARTER_JSON_TEMPLATE);
            setValidationErrors([]);
            setValidatedExam(null);
            setShowPreview(false);
            setPublishOnSave(true);
            setActiveTab("editor");
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
        >
          <Plus className="h-4 w-4" />
          <span>Nạp đề mới</span>
        </button>
      </div>

      {!supabaseConfigured && (
        <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Chưa cấu hình biến môi trường Supabase (`NEXT_PUBLIC_SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`). Bạn vẫn có thể kiểm thử Validate &amp; Xem trước JSON, nhưng cần cấu hình `.env.local` để lưu lên cơ sở dữ liệu.
        </div>
      )}

      {globalError && (
        <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{globalError}</span>
          </div>
          <button
            type="button"
            onClick={() => setGlobalError(null)}
            className="text-xs font-semibold underline"
          >
            Đóng
          </button>
        </div>
      )}

      {globalSuccess && (
        <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{globalSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setGlobalSuccess(null)}
            className="text-xs font-semibold underline"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: "list", label: `Quản lý kho đề (${exams.length})`, icon: ListChecks },
            { id: "editor", label: "Nạp / Sửa đề JSON & Preview", icon: FileCode2 },
            { id: "assets", label: "Tải ảnh đề thi (exam-assets)", icon: ImagePlus },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Manage Exam Catalog */}
      {activeTab === "list" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Lọc kỳ thi:
              </span>
              {(["ALL", "THPT", "SPT"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                    filterType === t
                      ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t === "ALL" ? "Tất cả" : t === "SPT" ? "SPT" : "THPT"}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="admin-subject-filter"
                className="text-xs font-semibold uppercase text-slate-500"
              >
                Môn:
              </label>
              <select
                id="admin-subject-filter"
                value={filterSubject}
                onChange={(e) =>
                  setFilterSubject(e.target.value as "ALL" | SubjectCode)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="ALL">Tất cả 12 môn</option>
                {SUBJECTS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredExams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-600">
              Chưa có đề thi nào trong bộ lọc này. Hãy chạy `npm run seed` hoặc bấm{" "}
              <strong>Nạp đề mới</strong>.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-600">
                      <th className="px-4 py-3 font-semibold">Đề thi / ID</th>
                      <th className="px-4 py-3 font-semibold">Kỳ thi &amp; Môn</th>
                      <th className="px-4 py-3 font-semibold">Cấu trúc</th>
                      <th className="px-4 py-3 font-semibold">Trạng thái</th>
                      <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredExams.map((exam) => {
                      const isBusy =
                        busyExamId === exam.id || loadingEditId === exam.id;
                      return (
                        <tr key={exam.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-slate-900">
                              {displayExamTitle(exam.title)}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono">{exam.id}</span>
                              <span>•</span>
                              <span>Cập nhật: {formatDate(exam.updatedAt)}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap gap-1.5">
                              <span
                                className={`rounded px-2 py-0.5 text-xs font-semibold ${
                                  exam.examType === "SPT"
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-blue-100 text-blue-900"
                                }`}
                              >
                                {exam.examType === "SPT" ? "SPT" : "THPT"}
                              </span>
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                                {getSubjectName(exam.subject)}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-700">
                            <div>
                              <strong>{exam.durationMinutes}</strong> phút •{" "}
                              <strong>{exam.questionCount}</strong> câu
                            </div>
                            <div className="text-slate-500">
                              {exam.objectiveCount} TN
                              {exam.essayCount > 0 ? ` + ${exam.essayCount} TL` : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTogglePublish(exam)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                exam.isPublished
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                  : "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  exam.isPublished ? "bg-emerald-600" : "bg-slate-400"
                                }`}
                              />
                              <span>
                                {exam.isPublished ? "Đang xuất bản" : "Bản nháp"}
                              </span>
                            </button>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {exam.isPublished && (
                                <Link
                                  href={`/exam/${exam.id}`}
                                  target="_blank"
                                  title="Mở phòng thi"
                                  className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-slate-300 hover:text-slate-900"
                                >
                                  <ExternalLink className="h-4 w-4" />
                                </Link>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleEditExam(exam)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-50"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Sửa JSON</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setDeleteTarget(exam)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: JSON Editor + Zod Validator + Live KaTeX Preview */}
      {activeTab === "editor" && (
        <section className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Soạn thảo hoặc tải tệp JSON chuẩn EXAM_SCHEMA.json
                </h2>
                <p className="text-xs text-slate-600">
                  Nếu trùng `id` với đề đã có, hệ thống sẽ tự động cập nhật đề đó.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <FileUp className="h-4 w-4 text-[#1D4ED8]" />
                  <span>Tải file .json từ máy</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      void handleImportJsonFile(f);
                      e.target.value = "";
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setJsonText(STARTER_JSON_TEMPLATE);
                    setValidationErrors([]);
                    setValidatedExam(null);
                    setShowPreview(false);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Nạp khung mẫu
                </button>
              </div>
            </div>

            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setShowPreview(false);
              }}
              rows={18}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-300 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-200"
            />

            {/* Validation Errors */}
            {validationErrors.length > 0 && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-bold text-rose-900">
                  <AlertCircle className="h-4 w-4" />
                  <span>
                    Phát hiện {validationErrors.length} lỗi cấu trúc JSON:
                  </span>
                </div>
                <ul className="list-disc space-y-1 pl-5 text-xs text-rose-800">
                  {validationErrors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Tự kiểm tra trước khi xuất bản */}
            {validatedExam && validationErrors.length === 0 && (
              <PublishReportPanel report={analyzeExamForPublish(validatedExam)} />
            )}

            {/* Action bar */}
            <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={publishOnSave}
                  onChange={(e) => setPublishOnSave(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                />
                <span>Xuất bản ngay lên Kho đề sau khi lưu</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleValidateClick}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Kiểm tra hợp lệ (Validate)</span>
                </button>

                <button
                  type="button"
                  onClick={handlePreviewClick}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2 text-sm font-semibold text-[#1D4ED8] hover:bg-blue-100"
                >
                  <Eye className="h-4 w-4" />
                  <span>Xem trước đề (Preview)</span>
                </button>

                <button
                  type="button"
                  disabled={savingExam || !supabaseConfigured}
                  onClick={() => void handleSaveExam()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingExam
                      ? "Đang lưu..."
                      : publishOnSave
                      ? "Lưu & Xuất bản"
                      : "Lưu bản nháp"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {showPreview && validatedExam && (
            <ExamPreviewPanel exam={validatedExam} />
          )}
        </section>
      )}

      {/* TAB 3: Upload Exam Assets to exam-assets bucket */}
      {activeTab === "assets" && (
        <section className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              Tải hình vẽ / đồ thị đề thi lên bucket công khai `exam-assets`
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Sau khi tải lên, bấm <strong>Copy URL</strong> để dán trực tiếp vào trường `imageUrl` trong file JSON đề thi.
            </p>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const droppedFile = e.dataTransfer.files?.[0] ?? null;
                void handleUploadAssetFile(droppedFile);
              }}
              className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                isDragging
                  ? "border-[#1D4ED8] bg-blue-50"
                  : "border-slate-300 bg-slate-50"
              }`}
            >
              <UploadCloud className="mb-3 h-10 w-10 text-[#1D4ED8]" />
              <p className="text-sm font-semibold text-slate-800">
                Kéo thả hình ảnh vào đây hoặc chọn từ máy tính
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Hỗ trợ JPG, PNG, WebP, GIF, SVG — dung lượng tối đa 5MB
              </p>
              <label
                className={`mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 ${
                  uploadingAsset || !supabaseConfigured
                    ? "pointer-events-none opacity-60"
                    : ""
                }`}
              >
                <ImagePlus className="h-4 w-4" />
                <span>{uploadingAsset ? "Đang tải lên..." : "Chọn ảnh tải lên"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                  disabled={uploadingAsset || !supabaseConfigured}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    void handleUploadAssetFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            {assetError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {assetError}
              </div>
            )}

            {uploadedAssets.length > 0 && (
              <div className="mt-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-800">
                  Ảnh vừa tải lên trong phiên này ({uploadedAssets.length})
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {uploadedAssets.map((asset) => {
                    const isCopied = copiedUrl === asset.publicUrl;
                    return (
                      <div
                        key={asset.path}
                        className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={asset.publicUrl}
                          alt={asset.fileName}
                          className="h-16 w-16 shrink-0 rounded-md border border-slate-200 bg-white object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-slate-900">
                            {asset.fileName}
                          </div>
                          <input
                            type="text"
                            readOnly
                            value={asset.publicUrl}
                            className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-700"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(asset.publicUrl)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                            isCopied
                              ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>Đã copy</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy URL</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              Xác nhận xóa đề thi?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa đề <strong>{deleteTarget.title}</strong> (
              <span className="font-mono">{deleteTarget.id}</span>)? Mọi lượt làm bài liên quan đến đề này cũng sẽ bị xóa theo khóa ngoại cascade.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyExamId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {busyExamId === deleteTarget.id ? "Đang xóa..." : "Xóa đề thi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
