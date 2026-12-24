"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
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
import { ZoomableImage } from "@/components/ImageLightbox";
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
  sectionId: string;
  sectionTitle: string;
  phase: SectionPhase;
  type: "mcq" | "true_false" | "short_answer" | "essay";
}

type QuestionProgressStatus = "unanswered" | "partial" | "complete";
type PaletteFilter = "ALL" | "INCOMPLETE" | "FLAGGED";

const OPTION_LETTERS = ["A", "B", "C", "D"];
const TF_IDS: TrueFalseStatementId[] = ["a", "b", "c", "d"];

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

function getQuestionStatus(
  item: NavQuestionItem,
  answers: ExamAnswersMap
): QuestionProgressStatus {
  const val = answers[item.id];
  if (val === null || val === undefined) return "unanswered";

  switch (item.type) {
    case "mcq":
      return typeof val === "number" ? "complete" : "unanswered";
    case "true_false": {
      if (typeof val !== "object" || Array.isArray(val)) return "unanswered";
      const rec = val as TrueFalseUserAnswer;
      const chosenCount = TF_IDS.filter((k) => typeof rec[k] === "boolean").length;
      if (chosenCount === 0) return "unanswered";
      if (chosenCount === TF_IDS.length) return "complete";
      return "partial";
    }
    case "short_answer":
      return typeof val === "string" && val.trim().length > 0
        ? "complete"
        : "unanswered";
    case "essay": {
      if (typeof val === "string") {
        return val.trim().length > 0 ? "complete" : "unanswered";
      }
      if (typeof val === "object" && !Array.isArray(val)) {
        const essay = val as EssayUserAnswer;
        return (essay.text && essay.text.trim().length > 0) || essay.imageDataUrl
          ? "complete"
          : "unanswered";
      }
      return "unanswered";
    }
  }
}

function isQuestionAnswered(item: NavQuestionItem, answers: ExamAnswersMap): boolean {
  return getQuestionStatus(item, answers) !== "unanswered";
}

interface MissingEntry {
  id: string;
  number: number;
  detail?: string;
}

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
              sectionId: sec.id,
              sectionTitle: sec.title,
              phase: sec.phase,
              type: sub.type,
            });
          }
        } else {
          items.push({
            id: q.id,
            number: q.number,
            sectionId: sec.id,
            sectionTitle: sec.title,
            phase: sec.phase,
            type: q.type,
          });
        }
      }
    }
    return items;
  }, [exam.sections]);

  const navSections = useMemo(() => {
    const groups: {
      sectionId: string;
      sectionTitle: string;
      phase: SectionPhase;
      items: NavQuestionItem[];
    }[] = [];
    const byId = new Map<string, (typeof groups)[number]>();
    for (const item of navItems) {
      let group = byId.get(item.sectionId);
      if (!group) {
        group = {
          sectionId: item.sectionId,
          sectionTitle: item.sectionTitle,
          phase: item.phase,
          items: [],
        };
        byId.set(item.sectionId, group);
        groups.push(group);
      }
      group.items.push(item);
    }
    return groups;
  }, [navItems]);

  const [answers, setAnswers] = useState<ExamAnswersMap>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(initialSeconds);
  const [phase, setPhase] = useState<SectionPhase>("OBJECTIVE");
  const [objectiveLocked, setObjectiveLocked] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
    navItems[0]?.id ?? null
  );
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>("ALL");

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

  // Theo dõi câu hỏi đang ở vùng nhìn thấy để đánh dấu trên Bảng điều hướng
  useEffect(() => {
    if (submittedResult || typeof IntersectionObserver === "undefined") return;

    const elements = navItems
      .map((item) => document.getElementById(`q-${item.id}`))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.id.replace(/^q-/, "");
          setActiveQuestionId(id);
        }
      },
      {
        rootMargin: "-15% 0px -65% 0px",
        threshold: 0,
      }
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [navItems, submittedResult, objectiveLocked]);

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
  }, [
    answers,
    flags,
    remainingSeconds,
    phase,
    objectiveLocked,
    hydrated,
    submittedResult,
    exam.id,
  ]);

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
    setShowNavDrawer(false);
    setPaletteFilter("ALL");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleConfirmSwitchToEssay = () => {
    setObjectiveLocked(true);
    setPhase("ESSAY");
    setShowLockModal(false);
    setShowNavDrawer(false);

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
    setActiveQuestionId(questionId);
    const el = document.getElementById(`q-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // Stats
  const totalCount = navItems.length;
  const statusCounts = useMemo(() => {
    let complete = 0;
    let partial = 0;
    let unanswered = 0;
    for (const item of navItems) {
      const st = getQuestionStatus(item, answers);
      if (st === "complete") complete += 1;
      else if (st === "partial") partial += 1;
      else unanswered += 1;
    }
    return { complete, partial, unanswered };
  }, [navItems, answers]);

  const answeredCount = statusCounts.complete + statusCounts.partial;
  const incompleteCount = statusCounts.unanswered + statusCounts.partial;
  const progressPercent =
    totalCount > 0 ? Math.round((statusCounts.complete / totalCount) * 100) : 0;

  const flaggedCount = useMemo(
    () => navItems.filter((item) => Boolean(flags[item.id])).length,
    [navItems, flags]
  );

  const objectiveItems = useMemo(
    () => navItems.filter((item) => item.phase === "OBJECTIVE"),
    [navItems]
  );
  const objectiveCompleteCount = useMemo(
    () =>
      objectiveItems.filter(
        (item) => getQuestionStatus(item, answers) === "complete"
      ).length,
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

  const effectivePaletteFilter: PaletteFilter =
    paletteFilter === "FLAGGED" && flaggedCount === 0 ? "ALL" : paletteFilter;

  const isLowTime = remainingSeconds < 300; // < 5 phút
  const isCriticalTime = remainingSeconds < 60; // < 1 phút
  const isSptExam = exam.examType === "SPT";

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
    <div className="min-h-screen bg-canvas text-ink">
      {/* Sticky Top Exam Bar — luôn 1 dòng gọn gàng trên cả mobile và desktop */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:h-16 sm:px-6">
          {/* Left: Exit + Exam Title */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link
              href="/"
              aria-label="Thoát về kho đề"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink sm:px-3"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Thoát</span>
            </Link>

            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight text-ink sm:text-base">
                {displayExamTitle(exam.title)}
              </h1>
              <div className="mt-0.5 hidden items-center gap-2 text-xs text-ink-muted sm:flex">
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.2 font-semibold ${
                    isSptExam
                      ? "border-spt-border bg-spt-tint text-spt"
                      : "border-brand-border bg-brand-tint text-brand"
                  }`}
                >
                  {getExamTypeBadge(exam.examType)}
                </span>
                <span className="font-medium text-ink-secondary">
                  {getSubjectName(exam.subject)}
                </span>
                {exam.lockObjectiveOnEssay && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        objectiveLocked ? "text-spt" : "text-brand"
                      }`}
                    >
                      {objectiveLocked ? (
                        <>
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Đã khóa Trắc nghiệm (Đang làm Tự luận)
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" aria-hidden="true" />
                          Pha 1: Trắc nghiệm
                        </>
                      )}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right: Timer + Desktop Submit (Làm lại được tách vào bảng điều hướng để tránh bấm nhầm) */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div
              role="timer"
              aria-live="polite"
              aria-label="Thời gian còn lại"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-bold tabular-nums sm:h-10 sm:px-3.5 sm:text-base ${
                isCriticalTime
                  ? "animate-pulse border-rose-300 bg-rose-50 text-rose-700"
                  : isLowTime
                  ? "border-spt-border bg-spt-tint text-spt"
                  : "border-slate-200 bg-canvas text-ink"
              }`}
            >
              <Clock
                className={`h-4 w-4 ${
                  isCriticalTime
                    ? "text-rose-600"
                    : isLowTime
                    ? "text-spt"
                    : "text-brand"
                }`}
                aria-hidden="true"
              />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={requestSubmit}
              className="hidden h-10 items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60 lg:inline-flex"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{isSubmitting ? "Đang nộp..." : "Nộp bài"}</span>
            </button>
          </div>
        </div>

        {/* Thanh tiến độ mảnh dưới mép header */}
        <div
          className="h-1 w-full bg-slate-100"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Tiến độ hoàn thành bài thi"
        >
          <div
            className={`h-full transition-[width] duration-200 ${
              progressPercent === 100 ? "bg-emerald-600" : "bg-brand"
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Error Banner */}
      {submitError && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <span>{submitError}</span>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              className="shrink-0 font-semibold underline hover:text-rose-950"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Main 2-column Exam Layout (pb-24 trên mobile để thanh hành động đáy không che câu cuối) */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 pb-24 pt-5 sm:px-6 sm:pt-6 lg:grid-cols-[minmax(0,1fr)_304px] lg:pb-10">
        {/* Left Column: Exam Sections & Questions */}
        <main className="space-y-8">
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
                className="scroll-mt-20 space-y-4"
              >
                {/* Section Header — phẳng, rõ phân cấp, không nặng khung */}
                <div className="border-b border-slate-200 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">
                      {section.title}
                    </h2>
                    {sectionObjectiveLocked && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-spt-border bg-spt-tint px-2.5 py-1 text-xs font-semibold text-spt">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Đã khóa phần Trắc nghiệm
                      </span>
                    )}
                    {sectionEssayLocked && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Chưa mở khóa
                      </span>
                    )}
                  </div>
                  {section.description && (
                    <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-ink-secondary">
                      {section.description}
                    </p>
                  )}
                </div>

                {/* Locked Essay Placeholder (SPT Phase 1) */}
                {sectionEssayLocked ? (
                  <div className="rounded-xl border border-spt-border bg-spt-tint/70 p-6 text-center sm:p-8">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-spt/10 text-spt">
                      <Lock className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-ink">
                      Phần Tự luận đang được khóa theo quy chế SPT
                    </h3>
                    <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-ink-secondary">
                      Hãy kiểm tra kỹ toàn bộ câu trả lời ở Phần Trắc nghiệm trước khi chuyển sang
                      Phần Tự luận. Sau khi xác nhận chuyển phần, bạn{" "}
                      <strong className="text-ink">
                        không thể quay lại chỉnh sửa Phần Trắc nghiệm
                      </strong>
                      .
                    </p>
                    <button
                      type="button"
                      onClick={requestSwitchToEssay}
                      className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-spt px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-spt-hover"
                    >
                      <span>Chuyển sang phần Tự luận</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {section.questions.map((question) => {
                      if (question.type === "passage_group") {
                        return (
                          <div
                            key={question.id}
                            className="rounded-xl border border-slate-200 bg-surface shadow-card"
                          >
                            {/* Split-view trên màn rộng (xl:), xếp dọc gọn trên mobile/tablet */}
                            <div className="xl:grid xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] xl:items-start">
                              {/* Passage panel — sticky trên desktop để không phải kéo lên xuống */}
                              <div className="border-b border-slate-200 bg-subtle/60 p-4 sm:p-5 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6.5rem)] xl:overflow-y-auto xl:border-b-0 xl:border-r xl:scrollbar-subtle">
                                <div className="mb-2.5 flex items-center gap-2 text-sm font-bold text-brand">
                                  <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>{question.title ?? "Ngữ liệu chung"}</span>
                                </div>
                                <div className="max-w-[70ch] text-[15px] leading-relaxed text-ink">
                                  <MathText content={question.passage} />
                                </div>
                                {question.imageUrl && (
                                  <div className="mt-3.5">
                                    <ZoomableImage
                                      src={question.imageUrl}
                                      alt={question.title ?? "Hình minh họa ngữ liệu"}
                                      className="max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
                                    />
                                  </div>
                                )}
                              </div>

                              {/* Sub-questions ngăn cách bằng divide-y phẳng (bỏ lồng card-in-card) */}
                              <div className="divide-y divide-slate-200">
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
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-spt-border bg-spt-tint/60 p-5 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-sm font-bold text-ink sm:text-base">
                  Hoàn thành Phần Trắc nghiệm?
                </h3>
                <p className="mt-0.5 text-sm text-ink-secondary tabular-nums">
                  Bạn đã hoàn thành{" "}
                  <strong className="text-ink">
                    {objectiveCompleteCount}/{objectiveItems.length}
                  </strong>{" "}
                  câu Trắc nghiệm. Bấm để khóa Trắc nghiệm và mở khóa Phần Tự luận.
                </p>
              </div>
              <button
                type="button"
                onClick={requestSwitchToEssay}
                className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-lg bg-spt px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-spt-hover"
              >
                <span>Chuyển sang phần Tự luận</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </main>

        {/* Right Column: Sticky Navigation Sidebar (Desktop) & Bottom Sheet (Mobile) */}
        {showNavDrawer && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-[1px] lg:hidden"
            onClick={() => setShowNavDrawer(false)}
            aria-hidden="true"
          />
        )}
        <aside
          aria-label="Bảng điều hướng câu hỏi"
          className={
            showNavDrawer
              ? "fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col rounded-t-2xl border-t border-slate-200 bg-surface shadow-elevated lg:static lg:z-auto lg:block lg:max-h-[calc(100vh-5.5rem)] lg:rounded-xl lg:border lg:shadow-card lg:sticky lg:top-20 lg:self-start"
              : "hidden lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100vh-5.5rem)] lg:flex-col lg:self-start lg:rounded-xl lg:border lg:border-slate-200 lg:bg-surface lg:shadow-card"
          }
        >
          {/* Sidebar Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-ink">Bảng câu hỏi</h2>
              <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                Đã xong{" "}
                <strong className="text-emerald-700">
                  {statusCounts.complete}/{totalCount}
                </strong>
                {statusCounts.partial > 0 && (
                  <span className="text-spt">
                    {" "}
                    · {statusCounts.partial} làm dở
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNavDrawer(false)}
              aria-label="Đóng bảng câu hỏi"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-subtle hover:text-ink lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Palette Content */}
          <div className="scrollbar-subtle min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {/* SPT Phase Status Card */}
            {exam.lockObjectiveOnEssay && hasEssaySection && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  objectiveLocked
                    ? "border-spt-border bg-spt-tint text-amber-950"
                    : "border-brand-border bg-brand-tint text-blue-950"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {objectiveLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5 text-spt" aria-hidden="true" />
                      <span>Đã khóa phần Trắc nghiệm</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                      <span>Pha 1: Đang làm Trắc nghiệm</span>
                    </>
                  )}
                </div>
                <p className="mt-1 leading-relaxed text-ink-secondary">
                  {objectiveLocked
                    ? "Phần Trắc nghiệm đã được cố định. Bạn đang làm Phần Tự luận."
                    : "Làm đủ phần Trắc nghiệm rồi chuyển sang Phần Tự luận."}
                </p>
                {!objectiveLocked && (
                  <button
                    type="button"
                    onClick={requestSwitchToEssay}
                    className="mt-2.5 inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-spt px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-spt-hover"
                  >
                    <span>Chuyển sang Tự luận</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {/* Quick Filter Tabs inside Palette */}
            <div
              role="group"
              aria-label="Lọc ô câu hỏi"
              className="grid grid-cols-3 gap-1 rounded-lg bg-subtle p-1 text-xs"
            >
              <button
                type="button"
                onClick={() => setPaletteFilter("ALL")}
                className={`rounded-md px-2 py-1.5 font-semibold tabular-nums transition-colors ${
                  effectivePaletteFilter === "ALL"
                    ? "bg-surface text-ink shadow-card"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Tất cả ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => setPaletteFilter("INCOMPLETE")}
                className={`rounded-md px-2 py-1.5 font-semibold tabular-nums transition-colors ${
                  effectivePaletteFilter === "INCOMPLETE"
                    ? "bg-surface text-ink shadow-card"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Chưa xong ({incompleteCount})
              </button>
              <button
                type="button"
                disabled={flaggedCount === 0}
                onClick={() => setPaletteFilter("FLAGGED")}
                className={`rounded-md px-2 py-1.5 font-semibold tabular-nums transition-colors disabled:opacity-45 ${
                  effectivePaletteFilter === "FLAGGED"
                    ? "bg-surface text-spt shadow-card"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Cắm cờ ({flaggedCount})
              </button>
            </div>

            {/* Section-grouped Question Grid */}
            <div className="space-y-4">
              {navSections.map((group) => {
                const visibleItems = group.items.filter((item) => {
                  if (effectivePaletteFilter === "INCOMPLETE") {
                    return getQuestionStatus(item, answers) !== "complete";
                  }
                  if (effectivePaletteFilter === "FLAGGED") {
                    return Boolean(flags[item.id]);
                  }
                  return true;
                });

                if (visibleItems.length === 0) return null;

                return (
                  <div key={group.sectionId}>
                    {navSections.length > 1 && (
                      <div className="mb-2 truncate text-xs font-semibold text-ink-secondary">
                        {group.sectionTitle}
                      </div>
                    )}
                    <div className="grid grid-cols-5 gap-2">
                      {visibleItems.map((item) => {
                        const status = getQuestionStatus(item, answers);
                        const flagged = Boolean(flags[item.id]);
                        const isActive = activeQuestionId === item.id;
                        const lockedObj =
                          exam.lockObjectiveOnEssay &&
                          item.phase === "OBJECTIVE" &&
                          objectiveLocked;
                        const lockedEssay =
                          exam.lockObjectiveOnEssay &&
                          item.phase === "ESSAY" &&
                          !objectiveLocked;

                        let tileClasses =
                          "border-slate-200 bg-surface text-ink hover:border-brand hover:text-brand";
                        if (lockedEssay) {
                          tileClasses =
                            "border-slate-200 bg-subtle text-ink-muted cursor-not-allowed";
                        } else if (status === "complete") {
                          tileClasses =
                            "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700";
                        } else if (status === "partial") {
                          tileClasses =
                            "border-spt-border bg-spt-tint text-spt hover:border-spt";
                        }

                        const statusLabel =
                          status === "complete"
                            ? "Đã làm đủ"
                            : status === "partial"
                            ? "Làm dở (thiếu ý)"
                            : "Chưa làm";

                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={lockedEssay}
                            onClick={() => {
                              setShowNavDrawer(false);
                              scrollToQuestion(item.id);
                            }}
                            title={`Câu ${item.number} (${statusLabel})${
                              flagged ? " — Đang cắm cờ" : ""
                            }${lockedObj ? " — Đã khóa" : ""}`}
                            className={`relative flex h-9 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums transition-colors ${tileClasses} ${
                              isActive && !lockedEssay
                                ? "ring-2 ring-brand ring-offset-2"
                                : ""
                            }`}
                          >
                            <span>{item.number}</span>
                            {/* Dấu cờ góc trên phải — không đè mất màu trạng thái Đã làm */}
                            {flagged && (
                              <span
                                aria-label="Đang cắm cờ"
                                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white"
                              />
                            )}
                            {lockedObj && (
                              <Lock
                                className="absolute bottom-0.5 right-0.5 h-2.5 w-2.5 opacity-80"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {effectivePaletteFilter !== "ALL" &&
                navSections.every(
                  (g) =>
                    g.items.filter((item) =>
                      effectivePaletteFilter === "INCOMPLETE"
                        ? getQuestionStatus(item, answers) !== "complete"
                        : Boolean(flags[item.id])
                    ).length === 0
                ) && (
                  <p className="rounded-lg bg-subtle px-3 py-4 text-center text-xs text-ink-secondary">
                    Không còn câu nào trong mục lọc này.
                  </p>
                )}
            </div>

            {/* Legend */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-xs text-ink-secondary tabular-nums">
              <div className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 shrink-0 rounded border border-emerald-600 bg-emerald-600" />
                <span>Đã xong ({statusCounts.complete})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 shrink-0 rounded border border-slate-300 bg-surface" />
                <span>Chưa làm ({statusCounts.unanswered})</span>
              </div>
              {statusCounts.partial > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 shrink-0 rounded border border-spt-border bg-spt-tint" />
                  <span>Làm dở ({statusCounts.partial})</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-slate-300 bg-surface">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                </span>
                <span>Cắm cờ ({flaggedCount})</span>
              </div>
              {exam.lockObjectiveOnEssay && (
                <div className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span>Đã khóa</span>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar Footer: Submit + Safely Separated Reset */}
          <div className="shrink-0 space-y-2 border-t border-slate-200 bg-canvas/60 p-4">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={requestSubmit}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{isSubmitting ? "Đang chấm điểm..." : "Nộp bài thi"}</span>
            </button>

            <div className="flex items-center justify-between pt-0.5 text-xs text-ink-muted">
              <span>Tự động lưu trên máy</span>
              <button
                type="button"
                onClick={() => setShowResetModal(true)}
                className="inline-flex items-center gap-1 font-medium text-ink-secondary transition-colors hover:text-rose-700"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Làm lại từ đầu</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Fixed Bottom Action Bar (Thay nút nổi dễ che đáp án) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-surface/95 px-4 py-2.5 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowNavDrawer(true)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-surface px-3.5 text-sm font-semibold text-ink tabular-nums transition-colors hover:bg-subtle"
          >
            <ListChecks className="h-4 w-4 text-brand" aria-hidden="true" />
            <span>
              Bảng câu ({statusCounts.complete}/{totalCount})
            </span>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={requestSubmit}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? "Đang nộp..." : "Nộp bài"}</span>
          </button>
        </div>
      </div>

      {/* Modal: Chặn nộp bài / chuyển phần vì còn câu bắt buộc chưa làm */}
      {showMissingModal && missingRequired.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="missing-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-md flex-col rounded-xl border border-slate-200 bg-surface p-6 shadow-elevated">
            <div className="mb-3 flex items-center gap-2.5 text-spt">
              <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <h3 id="missing-modal-title" className="text-lg font-bold text-ink">
                {missingContext === "essay"
                  ? "Chưa thể chuyển sang phần Tự luận"
                  : "Chưa thể nộp bài"}
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Bạn cần hoàn thành <strong className="text-ink">tất cả câu Trắc nghiệm</strong> và
              chọn <strong className="text-ink">đủ 4 ý (a, b, c, d)</strong> của mọi câu
              Đúng/Sai.{" "}
              {missingContext === "essay"
                ? "Sau khi chuyển sang Tự luận, phần Trắc nghiệm sẽ bị khóa nên không thể quay lại làm tiếp."
                : "Câu Trả lời ngắn và Tự luận không bắt buộc."}
            </p>
            <p className="mt-3 text-sm font-semibold text-rose-700 tabular-nums">
              Còn {missingRequired.length} câu chưa hoàn thành:
            </p>
            <ul className="scrollbar-subtle mt-1.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-canvas p-3 text-sm text-ink">
              {missingRequired.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMissingModal(false);
                      setShowNavDrawer(false);
                      window.setTimeout(() => scrollToQuestion(m.id), 50);
                    }}
                    className="w-full rounded px-1.5 py-0.5 text-left transition-colors hover:bg-brand-tint"
                  >
                    <strong className="text-brand">Câu {m.number}</strong>
                    {m.detail ? (
                      <span className="text-ink-secondary"> — {m.detail}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowMissingModal(false)}
                className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={jumpToFirstMissing}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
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
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-6 shadow-elevated">
            <div className="mb-3 flex items-center gap-2.5 text-spt">
              <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <h3 id="lock-modal-title" className="text-lg font-bold text-ink">
                Xác nhận chuyển sang phần Tự luận
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Theo quy chế thi <strong className="text-ink">SPT</strong>, sau khi chuyển sang Phần
              Tự luận, toàn bộ <strong className="text-ink">Phần Trắc nghiệm sẽ bị khóa cứng</strong>{" "}
              và bạn <strong className="text-ink">không thể quay lại sửa đáp án</strong> (kể cả khi
              tải lại trang).
            </p>
            <div className="mt-4 rounded-lg border border-slate-200 bg-canvas p-3.5 text-sm text-ink-secondary tabular-nums">
              Tiến độ Phần Trắc nghiệm hiện tại:{" "}
              <strong className="text-ink">
                {objectiveCompleteCount}/{objectiveItems.length} câu đã hoàn thành
              </strong>
              .
              {objectiveCompleteCount < objectiveItems.length && (
                <div className="mt-1 text-xs font-medium text-spt">
                  Còn {objectiveItems.length - objectiveCompleteCount} câu Trắc nghiệm chưa xong.
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowLockModal(false)}
                className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
              >
                Quay lại kiểm tra
              </button>
              <button
                type="button"
                onClick={handleConfirmSwitchToEssay}
                className="rounded-lg bg-spt px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-spt-hover"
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
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-6 shadow-elevated">
            <h3 id="submit-modal-title" className="text-lg font-bold text-ink">
              Bạn có chắc chắn muốn nộp bài không?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Sau khi nộp, hệ thống chấm điểm trên máy chủ và hiển thị đáp án cùng lời giải chi
              tiết. Bạn không thể sửa bài sau khi nộp.
            </p>
            {(unansweredOptional.shortCount > 0 || unansweredOptional.essayCount > 0) && (
              <div className="mt-3 rounded-lg border border-spt-border bg-spt-tint px-3.5 py-2.5 text-sm text-amber-950">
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
            <div className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-canvas p-3.5 text-sm tabular-nums">
              <div className="flex justify-between">
                <span className="text-ink-secondary">Số câu đã trả lời:</span>
                <span className="font-bold text-emerald-700">
                  {answeredCount}/{totalCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Số câu chưa trả lời:</span>
                <span className="font-bold text-ink">{totalCount - answeredCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Số câu đang cắm cờ:</span>
                <span className="font-bold text-spt">{flaggedCount}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <span className="text-ink-secondary">Thời gian còn lại:</span>
                <span className="font-bold text-ink">{formatTimer(remainingSeconds)}</span>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
              >
                Quay lại làm tiếp
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitExam()}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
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
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-6 shadow-elevated">
            <h3 id="reset-modal-title" className="text-lg font-bold text-ink">
              Làm lại bài thi từ đầu?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Toàn bộ đáp án hiện tại sẽ bị xóa, cùng với cờ đánh dấu, trạng thái khóa phần và đồng
              hồ đếm ngược (đặt lại từ đầu). Thao tác này không thể hoàn tác.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleResetExam}
                className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-800"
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
  const tfValue: TrueFalseUserAnswer =
    question.type === "true_false" &&
    answers[question.id] &&
    typeof answers[question.id] === "object" &&
    !Array.isArray(answers[question.id])
      ? (answers[question.id] as TrueFalseUserAnswer)
      : {};

  const tfChosenCount =
    question.type === "true_false"
      ? TF_IDS.filter((k) => typeof tfValue[k] === "boolean").length
      : 0;

  return (
    <article
      id={`q-${question.id}`}
      className={`scroll-mt-24 transition-colors ${
        nested
          ? "p-4 sm:p-5"
          : "rounded-xl border border-slate-200 bg-surface p-4 shadow-card sm:p-6"
      } ${locked ? "bg-subtle/50 opacity-85" : ""}`}
    >
      {/* Question Header */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-ink px-2.5 py-1 text-xs font-bold tabular-nums text-white">
            Câu {question.number}
          </span>
          <span className="text-xs font-medium text-ink-muted">
            {question.type === "mcq"
              ? `Trắc nghiệm · ${question.points} điểm`
              : question.type === "true_false"
              ? "Đúng / Sai · tối đa 1 điểm"
              : `Trả lời ngắn · ${question.points} điểm`}
          </span>
          {question.type === "true_false" && tfChosenCount > 0 && tfChosenCount < 4 && (
            <span className="rounded-md border border-spt-border bg-spt-tint px-2 py-0.5 text-xs font-semibold tabular-nums text-spt">
              Đã chọn {tfChosenCount}/4 ý
            </span>
          )}
          {locked && (
            <span className="inline-flex items-center gap-1 rounded-md border border-spt-border bg-spt-tint px-2 py-0.5 text-xs font-semibold text-spt">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Đã khóa
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFlag}
          aria-pressed={isFlagged}
          className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
            isFlagged
              ? "border-amber-400 bg-spt-tint text-spt"
              : "border-slate-200 bg-surface text-ink-secondary hover:border-slate-300 hover:text-ink"
          }`}
        >
          <Flag
            className={`h-3.5 w-3.5 ${isFlagged ? "fill-amber-500 text-amber-600" : ""}`}
            aria-hidden="true"
          />
          <span>{isFlagged ? "Đã cắm cờ" : "Cắm cờ"}</span>
        </button>
      </div>

      {/* Content */}
      <div className="mb-4 text-[15px] leading-relaxed text-ink sm:text-base">
        <MathText content={question.content} />
      </div>

      {question.imageUrl && (
        <div className="mb-4">
          <ZoomableImage
            src={question.imageUrl}
            alt={`Hình minh họa câu ${question.number}`}
            className="max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
          />
        </div>
      )}

      {/* Body by type */}
      {question.type === "mcq" && (
        <McqInput
          question={question}
          selected={
            typeof answers[question.id] === "number"
              ? (answers[question.id] as number)
              : null
          }
          locked={locked}
          onChange={(idx) => onMcqChange(question.id, idx)}
        />
      )}

      {question.type === "true_false" && (
        <TrueFalseInput
          question={question}
          value={tfValue}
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
  // Phương án dài hoặc có công thức khối -> 1 cột để không bị bóp vỡ dòng
  const useSingleColumn = question.options.some(
    (opt) => opt.length > 58 || opt.includes("$$") || opt.includes("\n")
  );

  return (
    <div
      className={`grid grid-cols-1 gap-2.5 ${
        useSingleColumn ? "" : "sm:grid-cols-2"
      }`}
    >
      {question.options.map((opt, idx) => {
        const isSelected = selected === idx;
        return (
          <button
            key={idx}
            type="button"
            disabled={locked}
            aria-pressed={isSelected}
            onClick={() => onChange(idx)}
            className={`flex min-h-[48px] items-start gap-3 rounded-lg border px-3.5 py-3 text-left text-[15px] transition-colors ${
              isSelected
                ? "border-brand bg-brand-tint text-ink ring-1 ring-brand"
                : "border-slate-200 bg-surface text-ink hover:border-slate-300 hover:bg-canvas"
            } ${locked ? "cursor-not-allowed opacity-75" : ""}`}
          >
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                isSelected
                  ? "border-brand bg-brand text-white"
                  : "border-slate-300 bg-canvas text-ink-secondary"
              }`}
            >
              {OPTION_LETTERS[idx] ?? idx + 1}
            </span>
            <div className="min-w-0 flex-1 pt-0.5 leading-relaxed">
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
    <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-surface">
      {question.statements.map((st) => {
        const choice = value[st.id];
        return (
          <div
            key={st.id}
            className={`flex flex-col justify-between gap-3 p-3.5 transition-colors sm:flex-row sm:items-center ${
              typeof choice === "boolean" ? "bg-canvas/70" : "bg-surface"
            }`}
          >
            <div className="flex min-w-0 items-start gap-2 text-[15px] leading-relaxed text-ink">
              <span className="shrink-0 font-bold text-ink">{st.id})</span>
              <div className="min-w-0 flex-1">
                <MathText content={st.content} inline />
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                disabled={locked}
                aria-pressed={choice === true}
                onClick={() => onChange(st.id, true)}
                className={`min-h-[40px] min-w-[74px] rounded-lg border px-3 text-sm font-semibold transition-colors ${
                  choice === true
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-slate-300 bg-surface text-ink-secondary hover:border-emerald-600 hover:text-emerald-700"
                } ${locked ? "cursor-not-allowed opacity-75" : ""}`}
              >
                Đúng
              </button>
              <button
                type="button"
                disabled={locked}
                aria-pressed={choice === false}
                onClick={() => onChange(st.id, false)}
                className={`min-h-[40px] min-w-[74px] rounded-lg border px-3 text-sm font-semibold transition-colors ${
                  choice === false
                    ? "border-rose-700 bg-rose-700 text-white"
                    : "border-slate-300 bg-surface text-ink-secondary hover:border-rose-600 hover:text-rose-700"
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
    <div className="rounded-lg border border-slate-200 bg-canvas p-4">
      <label
        htmlFor={`short-${question.id}`}
        className="mb-2 block text-xs font-semibold text-ink-secondary"
      >
        Nhập đáp án (tối đa {question.maxLength} ký tự, gồm cả dấu âm &ldquo;-&rdquo; và dấu phẩy
        &ldquo;,&rdquo;)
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
          className="h-11 w-48 rounded-lg border border-slate-300 bg-surface px-3.5 font-mono text-base font-bold tracking-wider text-ink transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-muted"
        />
        <span className="text-xs text-ink-muted tabular-nums">
          {value.length}/{question.maxLength} ký tự · Nhập dấu &ldquo;.&rdquo; hay &ldquo;,&rdquo; đều
          hợp lệ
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
      className="scroll-mt-24 rounded-xl border border-slate-200 bg-surface p-4 shadow-card sm:p-6"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-ink px-2.5 py-1 text-xs font-bold tabular-nums text-white">
            Câu {question.number} (Tự luận)
          </span>
          <span className="rounded-md border border-spt-border bg-spt-tint px-2 py-0.5 text-xs font-semibold tabular-nums text-spt">
            Tối đa {question.maxPoints} điểm
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleFlag}
          aria-pressed={isFlagged}
          className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
            isFlagged
              ? "border-amber-400 bg-spt-tint text-spt"
              : "border-slate-200 bg-surface text-ink-secondary hover:border-slate-300 hover:text-ink"
          }`}
        >
          <Flag
            className={`h-3.5 w-3.5 ${isFlagged ? "fill-amber-500 text-amber-600" : ""}`}
            aria-hidden="true"
          />
          <span>{isFlagged ? "Đã cắm cờ" : "Cắm cờ"}</span>
        </button>
      </div>

      {/* Essay Prompt */}
      <div className="mb-4 text-[15px] leading-relaxed text-ink sm:text-base">
        <MathText content={question.content} />
      </div>

      {question.imageUrl && (
        <div className="mb-4">
          <ZoomableImage
            src={question.imageUrl}
            alt={`Hình minh họa câu ${question.number}`}
            className="max-h-80 rounded-lg border border-slate-200 bg-white object-contain"
          />
        </div>
      )}

      {/* Text Input */}
      {question.allowTextInput && (
        <div className="mb-4">
          <label
            htmlFor={`essay-text-${question.id}`}
            className="mb-1.5 block text-xs font-semibold text-ink-secondary"
          >
            Trình bày bài làm trực tiếp
          </label>
          <textarea
            id={`essay-text-${question.id}`}
            rows={6}
            value={textValue}
            onChange={(e) => onTextChange(question.id, e.target.value)}
            placeholder="Nhập các bước giải chi tiết của bạn tại đây..."
            className="w-full rounded-lg border border-slate-300 bg-surface p-3.5 text-[15px] leading-relaxed text-ink transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
        </div>
      )}

      {/* Image Upload & Preview */}
      {question.allowImageUpload && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-canvas p-4">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-semibold text-ink">
                Hoặc tải ảnh chụp bài viết tay để đối chiếu Barem
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Ảnh JPG/PNG/WebP tự động nén dưới 1MB trước khi gửi.{" "}
                {isAuthenticated
                  ? "Ảnh được lưu riêng tư theo tài khoản của bạn."
                  : "Đăng nhập để lưu ảnh bài làm cùng lịch sử thi."}
              </p>
            </div>
            <label
              className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-subtle ${
                uploading ? "pointer-events-none opacity-60" : ""
              }`}
            >
              <ImagePlus className="h-4 w-4 text-brand" aria-hidden="true" />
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
            <div className="mt-3 rounded-lg border border-spt-border bg-spt-tint px-3 py-2 text-xs text-amber-950">
              {uploadError}
            </div>
          )}

          {imageDataUrl && (
            <div className="mt-3.5 rounded-lg border border-slate-200 bg-surface p-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-ink">
                    {imageName ?? "Ảnh bài làm"}
                  </span>
                  {imageStoragePath && (
                    <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                      Đã lưu lên hệ thống
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveImage(question.id)}
                  className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xóa ảnh</span>
                </button>
              </div>
              <ZoomableImage
                src={imageDataUrl}
                alt={`Xem trước bài làm câu ${question.number}`}
                buttonClassName="w-full"
                className="max-h-80 w-full rounded-md border border-slate-200 bg-canvas object-contain"
              />
            </div>
          )}
        </div>
      )}
    </article>
  );
}
