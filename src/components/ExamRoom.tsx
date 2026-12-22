"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Flag,
  ImagePlus,
  ListChecks,
  Lock,
  RotateCcw,
  Send,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import type {
  ClientEssayQuestion,
  ClientExam,
  ClientMcqQuestion,
  ClientShortAnswerQuestion,
  ClientSubQuestion,
  ClientTrueFalseQuestion,
  EssayUserAnswer,
  ExamAnswersMap,
  GradeExamResult,
  SectionPhase,
  TrueFalseStatementId,
  TrueFalseUserAnswer,
} from "@/types/exam";
import { MathText } from "@/components/MathText";
import { ResultView } from "@/components/ResultView";
import { compressEssayImage } from "@/lib/image-compress";
import { getSubjectName } from "@/lib/subjects";
import { displayExamTitle, getExamTypeBadge } from "@/lib/exam-labels";

interface ExamRoomProps {
  exam: ClientExam;
  isAuthenticated?: boolean;
}

interface PersistedExamState {
  answers: ExamAnswersMap;
  flags: Record<string, boolean>;
  remainingSeconds: number;
  phase: SectionPhase;
  objectiveLocked: boolean;
  updatedAt: number;
}

interface NavQuestionItem {
  id: string;
  number: number;
  phase: SectionPhase;
  type: "mcq" | "true_false" | "short_answer" | "essay";
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

function isQuestionAnswered(item: NavQuestionItem, answers: ExamAnswersMap): boolean {
  const val = answers[item.id];
  if (val === null || val === undefined) return false;

  switch (item.type) {
    case "mcq":
      return typeof val === "number";
    case "true_false": {
      if (typeof val !== "object" || Array.isArray(val)) return false;
      const rec = val as TrueFalseUserAnswer;
      return (["a", "b", "c", "d"] as TrueFalseStatementId[]).some(
        (k) => typeof rec[k] === "boolean"
      );
    }
    case "short_answer":
      return typeof val === "string" && val.trim().length > 0;
    case "essay": {
      if (typeof val === "string") return val.trim().length > 0;
      if (typeof val === "object" && !Array.isArray(val)) {
        const essay = val as EssayUserAnswer;
        return Boolean(
          (essay.text && essay.text.trim().length > 0) || essay.imageDataUrl
        );
      }
      return false;
    }
  }
}

interface MissingEntry {
  id: string;
  number: number;
  detail?: string;
}

const TF_IDS: TrueFalseStatementId[] = ["a", "b", "c", "d"];

/** Câu Trắc nghiệm / Đúng-Sai bắt buộc phải làm đủ trước khi nộp thủ công. */
function getMissingRequired(
  items: NavQuestionItem[],
  answers: ExamAnswersMap
): MissingEntry[] {
  const out: MissingEntry[] = [];
  for (const item of items) {
    const val = answers[item.id];
    if (item.type === "mcq") {
      if (typeof val !== "number") out.push({ id: item.id, number: item.number });
    } else if (item.type === "true_false") {
      const rec =
        val && typeof val === "object" && !Array.isArray(val)
          ? (val as TrueFalseUserAnswer)
          : {};
      const missingIds = TF_IDS.filter((k) => typeof rec[k] !== "boolean");
      if (missingIds.length > 0) {
        out.push({
          id: item.id,
          number: item.number,
          detail:
            missingIds.length === 4
              ? "chưa chọn ý nào"
              : `thiếu ý ${missingIds.join(", ")}`,
        });
      }
    }
  }
  return out;
}

function getStorageKey(examId: string): string {
  return `web_thi_thu_exam_state_v1_${examId}`;
}

export function ExamRoom({ exam, isAuthenticated = false }: ExamRoomProps) {
  const initialSeconds = Math.max(1, Math.round(exam.durationMinutes * 60));
  const hasEssaySection = useMemo(
    () => exam.sections.some((sec) => sec.phase === "ESSAY"),
    [exam.sections]
  );

  const navItems = useMemo<NavQuestionItem[]>(() => {
    const items: NavQuestionItem[] = [];
    for (const sec of exam.sections) {
      for (const q of sec.questions) {
        if (q.type === "passage_group") {
          for (const sub of q.subQuestions) {
            items.push({
              id: sub.id,
              number: sub.number,
              phase: sec.phase,
              type: sub.type,
            });
          }
        } else {
          items.push({
            id: q.id,
            number: q.number,
            phase: sec.phase,
            type: q.type,
          });
        }
      }
    }
    return items;
  }, [exam.sections]);

  const [answers, setAnswers] = useState<ExamAnswersMap>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(initialSeconds);
  const [phase, setPhase] = useState<SectionPhase>("OBJECTIVE");
  const [objectiveLocked, setObjectiveLocked] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const [showLockModal, setShowLockModal] = useState<boolean>(false);
  const [showSubmitModal, setShowSubmitModal] = useState<boolean>(false);
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [showMissingModal, setShowMissingModal] = useState<boolean>(false);
  const [missingContext, setMissingContext] = useState<"submit" | "essay">("submit");
  const [showNavDrawer, setShowNavDrawer] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<GradeExamResult | null>(null);
  const [submittedMeta, setSubmittedMeta] = useState<{
    attemptId: string | null;
    saved: boolean;
    isAuthenticated: boolean;
    saveError: string | null;
    durationSeconds: number | null;
    flaggedIds: string[];
  }>({
    attemptId: null,
    saved: false,
    isAuthenticated,
    saveError: null,
    durationSeconds: null,
    flaggedIds: [],
  });
  const [essayUploading, setEssayUploading] = useState<Record<string, boolean>>({});
  const [essayUploadError, setEssayUploadError] = useState<Record<string, string | null>>({});

  const submittingRef = useRef<boolean>(false);
  // Mốc hết giờ theo đồng hồ đơn điệu (performance.now) — không bị ảnh hưởng khi chỉnh giờ máy tính
  const deadlineRef = useRef<number | null>(null);
  const answersRef = useRef<ExamAnswersMap>(answers);
  answersRef.current = answers;
  const flagsRef = useRef<Record<string, boolean>>(flags);
  flagsRef.current = flags;
  const remainingRef = useRef<number>(remainingSeconds);
  remainingRef.current = remainingSeconds;

  // Ẩn Header/Footer của site khi đang trong phòng thi
  useEffect(() => {
    if (submittedResult) {
      delete document.body.dataset.exam;
      return;
    }
    document.body.dataset.exam = "1";
    return () => {
      delete document.body.dataset.exam;
    };
  }, [submittedResult]);

  // Hydrate state from localStorage on mount, rồi đồng bộ đồng hồ với máy chủ
  useEffect(() => {
    let cancelled = false;
    let localRemaining = initialSeconds;
    try {
      const raw = window.localStorage.getItem(getStorageKey(exam.id));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedExamState>;
        if (parsed.answers && typeof parsed.answers === "object") {
          setAnswers(parsed.answers);
        }
        if (parsed.flags && typeof parsed.flags === "object") {
          setFlags(parsed.flags);
        }
        if (
          typeof parsed.remainingSeconds === "number" &&
          parsed.remainingSeconds >= 0 &&
          parsed.remainingSeconds <= initialSeconds
        ) {
          localRemaining = parsed.remainingSeconds;
        }
        if (exam.lockObjectiveOnEssay && parsed.objectiveLocked === true) {
          setObjectiveLocked(true);
          setPhase("ESSAY");
        } else if (parsed.phase === "ESSAY" && !exam.lockObjectiveOnEssay) {
          setPhase("ESSAY");
        }
      }
    } catch {
      // Ignore malformed localStorage entries
    }

    void (async () => {
      let remaining = localRemaining;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(`/api/exams/${encodeURIComponent(exam.id)}/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start" }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { remainingSeconds?: number };
          if (typeof data.remainingSeconds === "number") {
            remaining = Math.max(0, Math.min(initialSeconds, data.remainingSeconds));
          }
        }
      } catch {
        // Không kết nối được máy chủ: tạm dùng thời gian còn lại đã lưu trên máy
      } finally {
        window.clearTimeout(timeoutId);
      }
      if (cancelled) return;
      deadlineRef.current = performance.now() + remaining * 1000;
      setRemainingSeconds(remaining);
      setHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [exam.id, exam.lockObjectiveOnEssay, initialSeconds]);

  // Persist to localStorage whenever state updates
  useEffect(() => {
    if (!hydrated || submittedResult) return;

    const payload: PersistedExamState = {
      answers,
      flags,
      remainingSeconds,
      phase,
      objectiveLocked,
      updatedAt: Date.now(),
    };

    try {
      window.localStorage.setItem(getStorageKey(exam.id), JSON.stringify(payload));
    } catch {
      // Fallback if large base64 image exceeds localStorage quota: save everything except imageDataUrl
      try {
        const compactAnswers: ExamAnswersMap = {};
        for (const [k, v] of Object.entries(answers)) {
          if (v && typeof v === "object" && !Array.isArray(v) && "imageDataUrl" in v) {
            const essayVal = v as EssayUserAnswer;
            compactAnswers[k] = {
              text: essayVal.text ?? "",
              imageDataUrl: null,
              imageName: essayVal.imageName ?? null,
            };
          } else {
            compactAnswers[k] = v;
          }
        }
        window.localStorage.setItem(
          getStorageKey(exam.id),
          JSON.stringify({ ...payload, answers: compactAnswers })
        );
      } catch {
        // Ignore storage errors silently
      }
    }
  }, [answers, flags, remainingSeconds, phase, objectiveLocked, hydrated, submittedResult, exam.id]);

  // Submit to server API /api/grade
  const submitExam = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    setShowSubmitModal(false);

    try {
      const elapsedSeconds = Math.max(0, initialSeconds - remainingRef.current);
      const response = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: exam.id,
          answers: answersRef.current,
          durationSeconds: elapsedSeconds,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        result?: GradeExamResult;
        attemptId?: string | null;
        saved?: boolean;
        isAuthenticated?: boolean;
        saveError?: string | null;
        durationSeconds?: number;
        error?: string;
      };

      if (!response.ok || !data.result) {
        throw new Error(
          data.error ??
            "Máy chủ đang bận, chưa chấm được bài. Bài làm của bạn vẫn được giữ nguyên, hãy bấm Nộp bài lại sau ít phút."
        );
      }

      try {
        window.localStorage.removeItem(getStorageKey(exam.id));
      } catch {
        // ignore
      }

      setSubmittedMeta({
        attemptId: data.attemptId ?? null,
        saved: Boolean(data.saved),
        isAuthenticated:
          typeof data.isAuthenticated === "boolean"
            ? data.isAuthenticated
            : isAuthenticated,
        saveError: data.saveError ?? null,
        durationSeconds:
          typeof data.durationSeconds === "number" ? data.durationSeconds : null,
        flaggedIds: Object.keys(flagsRef.current).filter((k) => flagsRef.current[k]),
      });
      setSubmittedResult(data.result);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const offline =
        (typeof navigator !== "undefined" && !navigator.onLine) ||
        err instanceof TypeError;
      setSubmitError(
        offline
          ? "Mất kết nối mạng nên chưa nộp được bài. Bài làm của bạn vẫn được giữ nguyên trên máy — hãy kiểm tra kết nối rồi bấm Nộp bài lại."
          : err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi nộp bài. Bài làm của bạn vẫn được giữ nguyên, hãy thử nộp lại."
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [exam.id, initialSeconds, isAuthenticated]);

  // Countdown timer (tính theo mốc hết giờ, không trôi khi tab chạy nền)
  useEffect(() => {
    if (!hydrated || submittedResult) return;

    const tick = () => {
      const deadline = deadlineRef.current;
      if (deadline === null) return;
      const rem = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      setRemainingSeconds((prev) => (prev === rem ? prev : rem));
    };

    tick();
    const timerId = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [hydrated, submittedResult]);

  // Hết giờ: tự động nộp ngay (bỏ qua kiểm tra bắt buộc); rớt mạng thì tự thử lại
  const timeUp = hydrated && remainingSeconds <= 0;
  useEffect(() => {
    if (!timeUp || submittedResult) return;
    void submitExam();
    const retryId = window.setInterval(() => {
      if (navigator.onLine) void submitExam();
    }, 5000);
    return () => window.clearInterval(retryId);
  }, [timeUp, submittedResult, submitExam]);

  const handleResetExam = () => {
    try {
      window.localStorage.removeItem(getStorageKey(exam.id));
    } catch {
      // ignore
    }
    setAnswers({});
    setFlags({});
    setRemainingSeconds(initialSeconds);
    deadlineRef.current = performance.now() + initialSeconds * 1000;
    void fetch(`/api/exams/${encodeURIComponent(exam.id)}/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    }).catch(() => undefined);
    setPhase("OBJECTIVE");
    setObjectiveLocked(false);
    setSubmittedResult(null);
    setSubmitError(null);
    setShowResetModal(false);
    setShowMissingModal(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleConfirmSwitchToEssay = () => {
    setObjectiveLocked(true);
    setPhase("ESSAY");
    setShowLockModal(false);

    // Scroll smoothly to first essay section after render
    window.setTimeout(() => {
      const essaySection = exam.sections.find((s) => s.phase === "ESSAY");
      if (essaySection) {
        const el = document.getElementById(`section-${essaySection.id}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 80);
  };

  const toggleFlag = (questionId: string) => {
    setFlags((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const handleMcqChange = (questionId: string, optionIndex: number) => {
    if (exam.lockObjectiveOnEssay && objectiveLocked) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
  };

  const handleTrueFalseChange = (
    questionId: string,
    statementId: TrueFalseStatementId,
    value: boolean
  ) => {
    if (exam.lockObjectiveOnEssay && objectiveLocked) return;
    setAnswers((prev) => {
      const existing =
        prev[questionId] &&
        typeof prev[questionId] === "object" &&
        !Array.isArray(prev[questionId])
          ? (prev[questionId] as TrueFalseUserAnswer)
          : {};
      return {
        ...prev,
        [questionId]: {
          ...existing,
          [statementId]: value,
        },
      };
    });
  };

  const handleShortAnswerChange = (
    questionId: string,
    value: string,
    maxLength: number
  ) => {
    if (exam.lockObjectiveOnEssay && objectiveLocked) return;
    const clipped = value.slice(0, maxLength);
    setAnswers((prev) => ({ ...prev, [questionId]: clipped }));
  };

  const handleEssayTextChange = (questionId: string, text: string) => {
    if (exam.lockObjectiveOnEssay && !objectiveLocked) return;
    setAnswers((prev) => {
      const existing =
        prev[questionId] &&
        typeof prev[questionId] === "object" &&
        !Array.isArray(prev[questionId])
          ? (prev[questionId] as EssayUserAnswer)
          : {};
      return {
        ...prev,
        [questionId]: {
          ...existing,
          text,
        },
      };
    });
  };

  const handleEssayImageUpload = async (questionId: string, file: File | null) => {
    if (exam.lockObjectiveOnEssay && !objectiveLocked) return;
    if (!file) return;

    setEssayUploading((prev) => ({ ...prev, [questionId]: true }));
    setEssayUploadError((prev) => ({ ...prev, [questionId]: null }));

    try {
      // Nén ảnh tự động bằng HTML Canvas xuống dưới 1MB trước khi gửi
      const compressed = await compressEssayImage(file);
      let imageStoragePath: string | null = null;
      let previewUrl = compressed.previewDataUrl;

      if (isAuthenticated) {
        const formData = new FormData();
        formData.append(
          "file",
          new File([compressed.blob], compressed.fileName, {
            type: compressed.blob.type,
          })
        );
        formData.append("examId", exam.id);
        formData.append("questionId", questionId);

        const res = await fetch("/api/upload-essay", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as {
          path?: string;
          signedUrl?: string | null;
          error?: string;
        };

        if (res.ok && data.path) {
          imageStoragePath = data.path;
          if (data.signedUrl) {
            previewUrl = data.signedUrl;
          }
        } else {
          setEssayUploadError((prev) => ({
            ...prev,
            [questionId]:
              data.error ??
              "Không thể tải ảnh lên Supabase Storage (đang giữ ảnh xem trước cục bộ).",
          }));
        }
      }

      setAnswers((prev) => {
        const existing =
          prev[questionId] &&
          typeof prev[questionId] === "object" &&
          !Array.isArray(prev[questionId])
            ? (prev[questionId] as EssayUserAnswer)
            : {};
        return {
          ...prev,
          [questionId]: {
            ...existing,
            imageDataUrl: previewUrl,
            imageName: compressed.fileName,
            imageStoragePath,
          },
        };
      });
    } catch (err) {
      setEssayUploadError((prev) => ({
        ...prev,
        [questionId]:
          err instanceof Error ? err.message : "Không thể xử lý ảnh bài viết tay.",
      }));
    } finally {
      setEssayUploading((prev) => ({ ...prev, [questionId]: false }));
    }
  };

  const handleRemoveEssayImage = (questionId: string) => {
    if (exam.lockObjectiveOnEssay && !objectiveLocked) return;
    setEssayUploadError((prev) => ({ ...prev, [questionId]: null }));
    setAnswers((prev) => {
      const existing =
        prev[questionId] &&
        typeof prev[questionId] === "object" &&
        !Array.isArray(prev[questionId])
          ? (prev[questionId] as EssayUserAnswer)
          : {};
      return {
        ...prev,
        [questionId]: {
          ...existing,
          imageDataUrl: null,
          imageName: null,
          imageStoragePath: null,
        },
      };
    });
  };

  const scrollToQuestion = (questionId: string) => {
    const el = document.getElementById(`q-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // Stats
  const totalCount = navItems.length;
  const answeredCount = useMemo(
    () => navItems.filter((item) => isQuestionAnswered(item, answers)).length,
    [navItems, answers]
  );
  const flaggedCount = useMemo(
    () => navItems.filter((item) => Boolean(flags[item.id])).length,
    [navItems, flags]
  );
  const objectiveItems = useMemo(
    () => navItems.filter((item) => item.phase === "OBJECTIVE"),
    [navItems]
  );
  const objectiveAnsweredCount = useMemo(
    () => objectiveItems.filter((item) => isQuestionAnswered(item, answers)).length,
    [objectiveItems, answers]
  );

  const missingRequired = useMemo(() => {
    // Phần Trắc nghiệm đã khóa (SPT) thì không thể sửa nữa -> không chặn nộp
    if (exam.lockObjectiveOnEssay && objectiveLocked) return [];
    return getMissingRequired(navItems, answers);
  }, [exam.lockObjectiveOnEssay, objectiveLocked, navItems, answers]);

  const unansweredOptional = useMemo(() => {
    let shortCount = 0;
    let essayCount = 0;
    for (const item of navItems) {
      if (isQuestionAnswered(item, answers)) continue;
      if (item.type === "short_answer") shortCount += 1;
      else if (item.type === "essay") essayCount += 1;
    }
    return { shortCount, essayCount };
  }, [navItems, answers]);

  const requestSubmit = () => {
    if (missingRequired.length > 0) {
      setMissingContext("submit");
      setShowMissingModal(true);
      return;
    }
    setShowSubmitModal(true);
  };

  const requestSwitchToEssay = () => {
    if (missingRequired.length > 0) {
      setMissingContext("essay");
      setShowMissingModal(true);
      return;
    }
    setShowLockModal(true);
  };

  const jumpToFirstMissing = () => {
    const first = missingRequired[0];
    setShowMissingModal(false);
    setShowNavDrawer(false);
    if (first) {
      window.setTimeout(() => scrollToQuestion(first.id), 50);
    }
  };

  const isLowTime = remainingSeconds < 300; // < 5 phút
  const isCriticalTime = remainingSeconds < 60; // < 1 phút

  // Show result screen after submission
  if (submittedResult) {
    return (
      <ResultView
        result={submittedResult}
        onRetake={handleResetExam}
        attemptId={submittedMeta.attemptId}
        saved={submittedMeta.saved}
        isAuthenticated={submittedMeta.isAuthenticated}
        saveError={submittedMeta.saveError}
        durationSeconds={submittedMeta.durationSeconds}
        flaggedQuestionIds={submittedMeta.flaggedIds}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Sticky Top Exam Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Thoát</span>
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {displayExamTitle(exam.title)}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{getSubjectName(exam.subject)}</span>
                <span>•</span>
                <span>{getExamTypeBadge(exam.examType)}</span>
                {exam.lockObjectiveOnEssay && (
                  <>
                    <span>•</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        objectiveLocked ? "text-amber-700" : "text-[#1D4ED8]"
                      }`}
                    >
                      {objectiveLocked ? (
                        <>
                          <Lock className="h-3 w-3" />
                          Đã khóa phần Trắc nghiệm
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" />
                          Pha 1: Đang làm Trắc nghiệm
                        </>
                      )}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Controls: Timer, Reset, Submit */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div
              role="timer"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold sm:text-base ${
                isCriticalTime
                  ? "animate-pulse border-rose-400 bg-rose-50 text-rose-700"
                  : isLowTime
                  ? "border-amber-400 bg-amber-50 text-amber-800"
                  : "border-slate-300 bg-slate-50 text-slate-900"
              }`}
            >
              <Clock
                className={`h-4 w-4 ${
                  isCriticalTime
                    ? "text-rose-600"
                    : isLowTime
                    ? "text-amber-600"
                    : "text-[#1D4ED8]"
                }`}
              />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              title="Làm lại từ đầu"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:px-3 sm:text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="hidden md:inline">Làm lại từ đầu</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={requestSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 sm:px-4 sm:text-sm"
            >
              <Send className="h-4 w-4" />
              <span>{isSubmitting ? "Đang nộp..." : "Nộp bài"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Error Banner */}
      {submitError && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <span>{submitError}</span>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              className="font-semibold underline"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Main 2-column Exam Layout */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        {/* Left Column: Exam Sections & Questions */}
        <main className="space-y-6">
          {exam.sections.map((section) => {
            const isObjectiveSection = section.phase === "OBJECTIVE";
            const isEssaySection = section.phase === "ESSAY";

            const sectionObjectiveLocked =
              exam.lockObjectiveOnEssay && isObjectiveSection && objectiveLocked;
            const sectionEssayLocked =
              exam.lockObjectiveOnEssay && isEssaySection && !objectiveLocked;

            return (
              <section
                key={section.id}
                id={`section-${section.id}`}
                className="space-y-4"
              >
                {/* Section Header */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                      {section.title}
                    </h2>
                    {sectionObjectiveLocked && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        <Lock className="h-3.5 w-3.5" />
                        Đã khóa phần Trắc nghiệm
                      </span>
                    )}
                    {sectionEssayLocked && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                        <Lock className="h-3.5 w-3.5" />
                        Chưa mở khóa
                      </span>
                    )}
                  </div>
                  {section.description && (
                    <p className="mt-1.5 text-sm text-slate-600">{section.description}</p>
                  )}
                </div>

                {/* Locked Essay Placeholder (SPT Phase 1) */}
                {sectionEssayLocked ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center">
                    <Lock className="mx-auto mb-3 h-8 w-8 text-amber-700" />
                    <h3 className="text-base font-bold text-slate-900">
                      Phần Tự luận đang được khóa theo quy chế SPT
                    </h3>
                    <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-700">
                      Hãy kiểm tra kỹ toàn bộ câu trả lời ở Phần Trắc nghiệm trước khi chuyển sang Phần Tự luận. Sau khi xác nhận chuyển phần, bạn{" "}
                      <strong>không thể quay lại chỉnh sửa Phần Trắc nghiệm</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={requestSwitchToEssay}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700"
                    >
                      <span>Chuyển sang phần Tự luận</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {section.questions.map((question) => {
                      if (question.type === "passage_group") {
                        return (
                          <div
                            key={question.id}
                            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
                          >
                            {/* Passage box */}
                            <div className="mb-5 rounded-lg border border-slate-300 bg-slate-50 p-4 sm:p-5">
                              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#1D4ED8]">
                                <FileText className="h-4 w-4" />
                                <span>{question.title ?? "Đoạn ngữ liệu chung"}</span>
                              </div>
                              <div className="text-sm leading-7 text-slate-800 sm:text-[15px]">
                                <MathText content={question.passage} />
                              </div>
                              {question.imageUrl && (
                                <div className="mt-3">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={question.imageUrl}
                                    alt={question.title ?? "Hình minh họa ngữ liệu"}
                                    className="max-h-80 rounded-lg border border-slate-200 object-contain"
                                  />
                                </div>
                              )}
                            </div>

                            {/* Sub-questions inside passage group */}
                            <div className="space-y-4">
                              {question.subQuestions.map((sub) => (
                                <SubQuestionCard
                                  key={sub.id}
                                  question={sub}
                                  answers={answers}
                                  isFlagged={Boolean(flags[sub.id])}
                                  locked={sectionObjectiveLocked}
                                  onToggleFlag={() => toggleFlag(sub.id)}
                                  onMcqChange={handleMcqChange}
                                  onTrueFalseChange={handleTrueFalseChange}
                                  onShortAnswerChange={handleShortAnswerChange}
                                  nested
                                />
                              ))}
                            </div>
                          </div>
                        );
                      }

                      if (question.type === "essay") {
                        return (
                          <EssayQuestionCard
                            key={question.id}
                            question={question}
                            answer={answers[question.id] as EssayUserAnswer | undefined}
                            isFlagged={Boolean(flags[question.id])}
                            isAuthenticated={isAuthenticated}
                            uploading={Boolean(essayUploading[question.id])}
                            uploadError={essayUploadError[question.id] ?? null}
                            onToggleFlag={() => toggleFlag(question.id)}
                            onTextChange={handleEssayTextChange}
                            onImageUpload={(id, file) => void handleEssayImageUpload(id, file)}
                            onRemoveImage={handleRemoveEssayImage}
                          />
                        );
                      }

                      return (
                        <SubQuestionCard
                          key={question.id}
                          question={question}
                          answers={answers}
                          isFlagged={Boolean(flags[question.id])}
                          locked={sectionObjectiveLocked}
                          onToggleFlag={() => toggleFlag(question.id)}
                          onMcqChange={handleMcqChange}
                          onTrueFalseChange={handleTrueFalseChange}
                          onShortAnswerChange={handleShortAnswerChange}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          {/* Convenience CTA at bottom of objective phase if SPT lock applies */}
          {exam.lockObjectiveOnEssay && hasEssaySection && !objectiveLocked && (
            <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-amber-300 bg-white p-5 shadow-sm sm:flex-row">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Hoàn thành Phần Trắc nghiệm?
                </h3>
                <p className="text-xs text-slate-600">
                  Bạn đã làm {objectiveAnsweredCount}/{objectiveItems.length} câu Trắc nghiệm. Bấm để khóa Trắc nghiệm và mở khóa Phần Tự luận.
                </p>
              </div>
              <button
                type="button"
                onClick={requestSwitchToEssay}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700"
              >
                <span>Chuyển sang phần Tự luận</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </main>

        {/* Right Column: Sticky Navigation Sidebar */}
        {showNavDrawer && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
            onClick={() => setShowNavDrawer(false)}
            aria-hidden="true"
          />
        )}
        <aside
          className={
            showNavDrawer
              ? "fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto p-3 lg:static lg:z-auto lg:max-h-none lg:overflow-visible lg:p-0 lg:sticky lg:top-20 lg:self-start"
              : "hidden lg:sticky lg:top-20 lg:block lg:self-start"
          }
        >
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">
                Bảng điều hướng câu hỏi
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700">
                  {answeredCount}/{totalCount} đã làm
                </span>
                <button
                  type="button"
                  onClick={() => setShowNavDrawer(false)}
                  aria-label="Đóng bảng câu hỏi"
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* SPT Phase Status Card */}
            {exam.lockObjectiveOnEssay && hasEssaySection && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  objectiveLocked
                    ? "border-amber-200 bg-amber-50 text-amber-950"
                    : "border-blue-200 bg-blue-50 text-blue-950"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {objectiveLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5 text-amber-700" />
                      <span>Đã khóa phần Trắc nghiệm</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      <span>Pha 1: Trắc nghiệm</span>
                    </>
                  )}
                </div>
                <p className="mt-1 leading-relaxed">
                  {objectiveLocked
                    ? "Phần Trắc nghiệm đã được cố định. Bạn đang làm Phần Tự luận."
                    : "Làm xong Trắc nghiệm rồi chuyển sang Phần Tự luận."}
                </p>
                {!objectiveLocked && (
                  <button
                    type="button"
                    onClick={requestSwitchToEssay}
                    className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <span>Chuyển sang phần Tự luận</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Question Grid */}
            <div>
              <div className="grid grid-cols-5 gap-2">
                {navItems.map((item) => {
                  const answered = isQuestionAnswered(item, answers);
                  const flagged = Boolean(flags[item.id]);
                  const lockedObj =
                    exam.lockObjectiveOnEssay &&
                    item.phase === "OBJECTIVE" &&
                    objectiveLocked;
                  const lockedEssay =
                    exam.lockObjectiveOnEssay &&
                    item.phase === "ESSAY" &&
                    !objectiveLocked;

                  let tileClasses =
                    "border-slate-300 bg-white text-slate-700 hover:border-[#1D4ED8]";
                  if (lockedEssay) {
                    tileClasses =
                      "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed";
                  } else if (flagged) {
                    tileClasses =
                      "border-amber-500 bg-amber-400 text-slate-900 hover:bg-amber-500";
                  } else if (answered) {
                    tileClasses =
                      "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700";
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={lockedEssay}
                      onClick={() => {
                        setShowNavDrawer(false);
                        scrollToQuestion(item.id);
                      }}
                      title={`Câu ${item.number}${answered ? " (Đã làm)" : " (Chưa làm)"}${
                        flagged ? " — Đang cắm cờ" : ""
                      }${lockedObj ? " — Đã khóa" : ""}`}
                      className={`relative flex h-10 items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${tileClasses}`}
                    >
                      <span>{item.number}</span>
                      {flagged && (
                        <span
                          aria-label="Đánh dấu cờ"
                          className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-[9px] text-white"
                        >
                          !
                        </span>
                      )}
                      {lockedObj && (
                        <Lock className="absolute bottom-0.5 right-0.5 h-2.5 w-2.5 opacity-80" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded border border-emerald-600 bg-emerald-600" />
                  <span>Đã làm ({answeredCount})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-white" />
                  <span>Chưa làm ({totalCount - answeredCount})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded border border-amber-500 bg-amber-400" />
                  <span>Cắm cờ ({flaggedCount})</span>
                </div>
                {exam.lockObjectiveOnEssay && (
                  <div className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-slate-500" />
                    <span>Đã khóa</span>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={requestSubmit}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{isSubmitting ? "Đang chấm điểm..." : "Nộp bài thi"}</span>
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500">
                Bài làm và thời gian được tự động lưu trên trình duyệt.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Nút nổi mở bảng câu hỏi (mobile) */}
      {!showNavDrawer && (
        <button
          type="button"
          onClick={() => setShowNavDrawer(true)}
          className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-blue-800 lg:hidden"
        >
          <ListChecks className="h-5 w-5" />
          <span>
            {answeredCount}/{totalCount}
          </span>
        </button>
      )}

      {/* Modal: Chặn nộp bài / chuyển phần vì còn câu bắt buộc chưa làm */}
      {showMissingModal && missingRequired.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="missing-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-md flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-3 flex items-center gap-2.5 text-amber-700">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 id="missing-modal-title" className="text-lg font-bold text-slate-900">
                {missingContext === "essay"
                  ? "Chưa thể chuyển sang phần Tự luận"
                  : "Chưa thể nộp bài"}
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Bạn cần hoàn thành <strong>tất cả câu Trắc nghiệm</strong> và chọn{" "}
              <strong>đủ 4 ý (a, b, c, d)</strong> của mọi câu Đúng/Sai.{" "}
              {missingContext === "essay"
                ? "Sau khi chuyển sang Tự luận, phần Trắc nghiệm sẽ bị khóa nên không thể quay lại làm tiếp."
                : "Câu Trả lời ngắn và Tự luận không bắt buộc."}
            </p>
            <p className="mt-3 text-sm font-semibold text-rose-700">
              Còn {missingRequired.length} câu chưa hoàn thành:
            </p>
            <ul className="mt-1.5 min-h-0 flex-1 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
              {missingRequired.map((m) => (
                <li key={m.id}>
                  <strong>Câu {m.number}</strong>
                  {m.detail ? <span className="text-slate-600"> — {m.detail}</span> : null}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowMissingModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={jumpToFirstMissing}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Đến câu chưa làm đầu tiên
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm SPT Objective Lock -> Essay */}
      {showLockModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lock-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-3 flex items-center gap-2.5 text-amber-700">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 id="lock-modal-title" className="text-lg font-bold text-slate-900">
                Xác nhận chuyển sang phần Tự luận
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Theo quy chế thi <strong>SPT</strong>, sau khi chuyển sang Phần Tự luận, toàn bộ{" "}
              <strong>Phần Trắc nghiệm sẽ bị khóa cứng</strong> và bạn{" "}
              <strong>không thể quay lại sửa đáp án</strong> (kể cả khi tải lại trang).
            </p>
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              Tiến độ Phần Trắc nghiệm hiện tại:{" "}
              <strong>
                {objectiveAnsweredCount}/{objectiveItems.length} câu đã trả lời
              </strong>
              .
              {objectiveAnsweredCount < objectiveItems.length && (
                <div className="mt-1 text-xs font-medium text-amber-800">
                  Còn {objectiveItems.length - objectiveAnsweredCount} câu Trắc nghiệm chưa trả lời.
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowLockModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Quay lại kiểm tra
              </button>
              <button
                type="button"
                onClick={handleConfirmSwitchToEssay}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                Khóa Trắc nghiệm &amp; Sang Tự luận
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Submit */}
      {showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 id="submit-modal-title" className="text-lg font-bold text-slate-900">
              Bạn có chắc chắn muốn nộp bài không?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Sau khi nộp, hệ thống chấm điểm trên máy chủ và hiển thị đáp án cùng lời giải chi tiết. Bạn không thể sửa bài sau khi nộp.
            </p>
            {(unansweredOptional.shortCount > 0 || unansweredOptional.essayCount > 0) && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Bạn còn bỏ trống{" "}
                {[
                  unansweredOptional.shortCount > 0
                    ? `${unansweredOptional.shortCount} câu Trả lời ngắn`
                    : null,
                  unansweredOptional.essayCount > 0
                    ? `${unansweredOptional.essayCount} câu Tự luận`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" và ")}
                .
              </div>
            )}
            <div className="mt-4 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Số câu đã trả lời:</span>
                <span className="font-bold text-emerald-700">
                  {answeredCount}/{totalCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Số câu chưa trả lời:</span>
                <span className="font-bold text-slate-800">
                  {totalCount - answeredCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Số câu đang cắm cờ:</span>
                <span className="font-bold text-amber-700">{flaggedCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Thời gian còn lại:</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatTimer(remainingSeconds)}
                </span>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Quay lại làm tiếp
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitExam()}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {isSubmitting ? "Đang chấm..." : "Chắc chắn nộp bài"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Reset */}
      {showResetModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 id="reset-modal-title" className="text-lg font-bold text-slate-900">
              Làm lại bài thi từ đầu?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Toàn bộ đáp án hiện tại sẽ bị xóa, cùng với cờ đánh dấu, trạng thái khóa phần và đồng hồ đếm ngược (đặt lại từ đầu). Thao tác này không thể hoàn tác.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleResetExam}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Đặt lại &amp; Làm lại
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Sub-components for each question type
// ============================================================

function SubQuestionCard({
  question,
  answers,
  isFlagged,
  locked,
  onToggleFlag,
  onMcqChange,
  onTrueFalseChange,
  onShortAnswerChange,
  nested = false,
}: {
  question: ClientSubQuestion;
  answers: ExamAnswersMap;
  isFlagged: boolean;
  locked: boolean;
  onToggleFlag: () => void;
  onMcqChange: (id: string, optionIndex: number) => void;
  onTrueFalseChange: (
    id: string,
    statementId: TrueFalseStatementId,
    value: boolean
  ) => void;
  onShortAnswerChange: (id: string, value: string, maxLength: number) => void;
  nested?: boolean;
}) {
  return (
    <article
      id={`q-${question.id}`}
      className={`scroll-mt-24 rounded-xl border transition-colors ${
        nested
          ? "border-slate-200 bg-white p-4"
          : "border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      } ${locked ? "bg-slate-50/80 opacity-85" : ""}`}
    >
      {/* Question Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
            Câu {question.number}
          </span>
          <span className="text-xs font-medium text-slate-500">
            {question.type === "mcq"
              ? `Trắc nghiệm (${question.points} đ)`
              : question.type === "true_false"
              ? "Đúng / Sai (tối đa 1 đ)"
              : `Trả lời ngắn (${question.points} đ)`}
          </span>
          {locked && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              <Lock className="h-3 w-3" />
              Đã khóa
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFlag}
          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
            isFlagged
              ? "border-amber-400 bg-amber-50 text-amber-800"
              : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700"
          }`}
        >
          <Flag className={`h-3.5 w-3.5 ${isFlagged ? "fill-amber-500 text-amber-600" : ""}`} />
          <span>{isFlagged ? "Đã cắm cờ" : "Cắm cờ"}</span>
        </button>
      </div>

      {/* Content */}
      <div className="mb-4 text-sm text-slate-900 sm:text-[15px]">
        <MathText content={question.content} />
      </div>

      {question.imageUrl && (
        <div className="mb-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={question.imageUrl}
            alt={`Hình minh họa câu ${question.number}`}
            className="max-h-72 rounded-lg border border-slate-200 object-contain"
          />
        </div>
      )}

      {/* Body by type */}
      {question.type === "mcq" && (
        <McqInput
          question={question}
          selected={typeof answers[question.id] === "number" ? (answers[question.id] as number) : null}
          locked={locked}
          onChange={(idx) => onMcqChange(question.id, idx)}
        />
      )}

      {question.type === "true_false" && (
        <TrueFalseInput
          question={question}
          value={
            answers[question.id] &&
            typeof answers[question.id] === "object" &&
            !Array.isArray(answers[question.id])
              ? (answers[question.id] as TrueFalseUserAnswer)
              : {}
          }
          locked={locked}
          onChange={(stId, val) => onTrueFalseChange(question.id, stId, val)}
        />
      )}

      {question.type === "short_answer" && (
        <ShortAnswerInput
          question={question}
          value={typeof answers[question.id] === "string" ? (answers[question.id] as string) : ""}
          locked={locked}
          onChange={(val) => onShortAnswerChange(question.id, val, question.maxLength)}
        />
      )}
    </article>
  );
}

function McqInput({
  question,
  selected,
  locked,
  onChange,
}: {
  question: ClientMcqQuestion;
  selected: number | null;
  locked: boolean;
  onChange: (idx: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {question.options.map((opt, idx) => {
        const isSelected = selected === idx;
        return (
          <button
            key={idx}
            type="button"
            disabled={locked}
            onClick={() => onChange(idx)}
            className={`flex items-start gap-3 rounded-lg border px-3.5 py-3 text-left text-sm transition-colors ${
              isSelected
                ? "border-[#1D4ED8] bg-blue-50 text-slate-900"
                : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
            } ${locked ? "cursor-not-allowed opacity-75" : ""}`}
          >
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                isSelected
                  ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                  : "border-slate-300 bg-slate-50 text-slate-700"
              }`}
            >
              {OPTION_LETTERS[idx] ?? idx + 1}
            </span>
            <div className="flex-1 pt-0.5">
              <MathText content={opt} inline />
            </div>
          </button>
        );
      })}
    </div>
  );
}

function TrueFalseInput({
  question,
  value,
  locked,
  onChange,
}: {
  question: ClientTrueFalseQuestion;
  value: TrueFalseUserAnswer;
  locked: boolean;
  onChange: (statementId: TrueFalseStatementId, choice: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      {question.statements.map((st) => {
        const choice = value[st.id];
        return (
          <div
            key={st.id}
            className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2 text-sm text-slate-800">
              <span className="font-bold text-slate-900">{st.id})</span>
              <MathText content={st.content} inline />
            </div>

            <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
              <button
                type="button"
                disabled={locked}
                onClick={() => onChange(st.id, true)}
                className={`w-16 rounded-md border py-1.5 text-xs font-semibold transition-colors ${
                  choice === true
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                } ${locked ? "cursor-not-allowed opacity-75" : ""}`}
              >
                Đúng
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => onChange(st.id, false)}
                className={`w-16 rounded-md border py-1.5 text-xs font-semibold transition-colors ${
                  choice === false
                    ? "border-rose-600 bg-rose-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                } ${locked ? "cursor-not-allowed opacity-75" : ""}`}
              >
                Sai
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ShortAnswerInput({
  question,
  value,
  locked,
  onChange,
}: {
  question: ClientShortAnswerQuestion;
  value: string;
  locked: boolean;
  onChange: (val: string) => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
      <label
        htmlFor={`short-${question.id}`}
        className="mb-1.5 block text-xs font-semibold text-slate-700"
      >
        Nhập đáp án (tối đa {question.maxLength} ký tự, gồm cả dấu âm &ldquo;-&rdquo; và dấu phẩy &ldquo;,&rdquo;)
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={`short-${question.id}`}
          type="text"
          disabled={locked}
          maxLength={question.maxLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="VD: 12,5 hoặc -2,5"
          className="w-48 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-base font-bold tracking-wider text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        />
        <span className="text-xs text-slate-500">
          {value.length}/{question.maxLength} ký tự (nhập dấu chấm &ldquo;.&rdquo; hay dấu phẩy &ldquo;,&rdquo; đều hợp lệ)
        </span>
      </div>
    </div>
  );
}

function EssayQuestionCard({
  question,
  answer,
  isFlagged,
  isAuthenticated,
  uploading,
  uploadError,
  onToggleFlag,
  onTextChange,
  onImageUpload,
  onRemoveImage,
}: {
  question: ClientEssayQuestion;
  answer?: EssayUserAnswer;
  isFlagged: boolean;
  isAuthenticated: boolean;
  uploading: boolean;
  uploadError: string | null;
  onToggleFlag: () => void;
  onTextChange: (id: string, text: string) => void;
  onImageUpload: (id: string, file: File | null) => void;
  onRemoveImage: (id: string) => void;
}) {
  const textValue = answer?.text ?? "";
  const imageDataUrl = answer?.imageDataUrl ?? null;
  const imageName = answer?.imageName ?? null;
  const imageStoragePath = answer?.imageStoragePath ?? null;

  return (
    <article
      id={`q-${question.id}`}
      className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
            Câu {question.number} (Tự luận)
          </span>
          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
            Tối đa {question.maxPoints} điểm
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleFlag}
          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
            isFlagged
              ? "border-amber-400 bg-amber-50 text-amber-800"
              : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700"
          }`}
        >
          <Flag className={`h-3.5 w-3.5 ${isFlagged ? "fill-amber-500 text-amber-600" : ""}`} />
          <span>{isFlagged ? "Đã cắm cờ" : "Cắm cờ"}</span>
        </button>
      </div>

      {/* Essay Prompt */}
      <div className="mb-4 text-sm text-slate-900 sm:text-[15px]">
        <MathText content={question.content} />
      </div>

      {question.imageUrl && (
        <div className="mb-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={question.imageUrl}
            alt={`Hình minh họa câu ${question.number}`}
            className="max-h-72 rounded-lg border border-slate-200 object-contain"
          />
        </div>
      )}

      {/* Text Input */}
      {question.allowTextInput && (
        <div className="mb-4">
          <label
            htmlFor={`essay-text-${question.id}`}
            className="mb-1.5 block text-xs font-semibold text-slate-700"
          >
            Trình bày bài làm trực tiếp
          </label>
          <textarea
            id={`essay-text-${question.id}`}
            rows={6}
            value={textValue}
            onChange={(e) => onTextChange(question.id, e.target.value)}
            placeholder="Nhập các bước giải chi tiết của bạn tại đây..."
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </div>
      )}

      {/* Image Upload & Preview */}
      {question.allowImageUpload && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                Hoặc tải ảnh chụp bài viết tay để đối chiếu Barem
              </div>
              <p className="text-[11px] text-slate-500">
                Ảnh JPG/PNG/WebP sẽ tự động nén dưới 1MB trước khi gửi.{" "}
                {isAuthenticated
                  ? "Ảnh được lưu riêng tư theo tài khoản của bạn để xem lại trong Lịch sử thi."
                  : "Đăng nhập để lưu ảnh bài làm cùng lịch sử thi."}
              </p>
            </div>
            <label
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${
                uploading ? "pointer-events-none opacity-60" : ""
              }`}
            >
              <ImagePlus className="h-4 w-4 text-[#1D4ED8]" />
              <span>
                {uploading
                  ? "Đang nén & tải lên..."
                  : imageDataUrl
                  ? "Đổi ảnh khác"
                  : "Chọn ảnh bài viết"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  onImageUpload(question.id, file);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          {uploadError && (
            <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {uploadError}
            </div>
          )}

          {imageDataUrl && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 truncate">
                  <span className="truncate font-medium">
                    {imageName ?? "Ảnh bài làm"}
                  </span>
                  {imageStoragePath && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Đã lưu lên hệ thống
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveImage(question.id)}
                  className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa ảnh</span>
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageDataUrl}
                alt={`Xem trước bài làm câu ${question.number}`}
                className="max-h-80 w-full rounded-md bg-slate-50 object-contain"
              />
            </div>
          )}
        </div>
      )}
    </article>
  );
}
