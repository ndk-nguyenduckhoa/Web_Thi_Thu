import { describe, expect, it, vi } from "vitest";
import {
  AI_ESSAY_DISCLAIMER,
  evaluateEssayQuota,
  extractEssayQuestions,
  getVietnamDayRangeUtc,
  hasEssaySubmission,
  normalizeEssayScore,
  orchestrateAttemptEssayGrading,
  type GradeEssayQuestionInput,
} from "@/lib/ai-essay-grader";
import { getExamById } from "@/lib/exams";
import type {
  AttemptEssayGradingResult,
  EssayQuestionAiGrade,
} from "@/types/exam";

describe("extractEssayQuestions", () => {
  it("extracts ONLY type === 'essay' questions and ignores mcq, true_false, short_answer, and passage_group", () => {
    const thptToan = getExamById("thpt-toan-mau-01");
    const thptAnh = getExamById("thpt-anh-mau-01");
    const sptToan = getExamById("spt-toan-mau-01");

    expect(thptToan).not.toBeNull();
    expect(thptAnh).not.toBeNull();
    expect(sptToan).not.toBeNull();

    expect(extractEssayQuestions(thptToan!)).toHaveLength(0);
    expect(extractEssayQuestions(thptAnh!)).toHaveLength(0);

    const sptEssays = extractEssayQuestions(sptToan!);
    expect(sptEssays).toHaveLength(2);
    expect(sptEssays.every((q) => q.type === "essay")).toBe(true);
    expect(sptEssays.map((q) => q.id)).toEqual(["spt-toan-q5", "spt-toan-q6"]);
  });
});

describe("normalizeEssayScore", () => {
  it("clamps into [0, maxPoints] and rounds accurately to nearest 0.25", () => {
    expect(normalizeEssayScore(-1.5, 3.5)).toBe(0);
    expect(normalizeEssayScore(Number.NaN, 3.5)).toBe(0);
    expect(normalizeEssayScore(0, 3.5)).toBe(0);
    expect(normalizeEssayScore(1.12, 3.5)).toBe(1);
    expect(normalizeEssayScore(1.13, 3.5)).toBe(1.25);
    expect(normalizeEssayScore(1.63, 3.5)).toBe(1.75);
    expect(normalizeEssayScore(2.88, 3.5)).toBe(3);
    expect(normalizeEssayScore(5.0, 3.5)).toBe(3.5);
  });
});

describe("hasEssaySubmission", () => {
  it("returns false for blank or whitespace-only text without images, true when text or image exists", () => {
    expect(hasEssaySubmission("", [])).toBe(false);
    expect(hasEssaySubmission("   \n\t  ", [])).toBe(false);
    expect(hasEssaySubmission(null, null)).toBe(false);
    expect(hasEssaySubmission("   ", ["", "  ", null])).toBe(false);

    expect(hasEssaySubmission("y' = x^2 - 2mx", [])).toBe(true);
    expect(hasEssaySubmission("", ["user-1/spt-toan-mau-01/170000.webp"])).toBe(
      true
    );
    expect(
      hasEssaySubmission("Lời giải", ["user-1/spt-toan-mau-01/170000.webp"])
    ).toBe(true);
  });
});

describe("evaluateEssayQuota & Vietnam timezone day range", () => {
  it("blocks non-admin users once daily limit is reached and exempts admins", () => {
    const allowedUser = evaluateEssayQuota(2, 3, false);
    expect(allowedUser.allowed).toBe(true);
    expect(allowedUser.quota.remaining).toBe(1);

    const blockedUser = evaluateEssayQuota(3, 3, false);
    expect(blockedUser.allowed).toBe(false);
    expect(blockedUser.quota.remaining).toBe(0);

    const adminOverLimit = evaluateEssayQuota(10, 3, true);
    expect(adminOverLimit.allowed).toBe(true);
    expect(adminOverLimit.quota.isAdmin).toBe(true);
  });

  it("computes exact 24h UTC window for Asia/Ho_Chi_Minh (+07:00)", () => {
    // 2026-12-20 02:30:00+07:00 == 2026-12-19T19:30:00.000Z
    const { startIso, endIso } = getVietnamDayRangeUtc(
      new Date("2026-12-19T19:30:00.000Z")
    );
    expect(startIso).toBe("2026-12-19T17:00:00.000Z");
    expect(endIso).toBe("2026-12-20T17:00:00.000Z");
  });
});

describe("orchestrateAttemptEssayGrading (cache, blank skip, quota, selective AI calls)", () => {
  it("returns cached result immediately without calling Gemini or logging usage", async () => {
    const sptExam = getExamById("spt-toan-mau-01")!;
    const cached: AttemptEssayGradingResult = {
      examId: sptExam.id,
      totalEstimatedScore: 5.25,
      totalMaxScore: 7,
      gradedAt: "2026-12-20T10:00:00.000Z",
      model: "gemini-2.5-flash",
      disclaimer: AI_ESSAY_DISCLAIMER,
      questions: [],
    };
    const mockGradeFn = vi.fn();

    const outcome = await orchestrateAttemptEssayGrading({
      exam: sptExam,
      answers: { "spt-toan-q5": { text: "Bài làm cũ" } },
      essayImageRefs: [],
      cachedGrading: cached,
      usedToday: 3, // kể cả khi đã hết lượt vẫn phải trả cache!
      dailyLimit: 3,
      isAdmin: false,
      gradeQuestionFn: mockGradeFn,
    });

    expect(outcome.status).toBe("cached");
    if (outcome.status === "cached") {
      expect(outcome.grading).toBe(cached);
      expect(outcome.shouldPersist).toBe(false);
      expect(outcome.shouldLogUsage).toBe(false);
    }
    expect(mockGradeFn).not.toHaveBeenCalled();
  });

  it("short-circuits blank essay submissions with 0 points without calling Gemini or deducting quota", async () => {
    const sptExam = getExamById("spt-toan-mau-01")!;
    const mockGradeFn = vi.fn();

    const outcome = await orchestrateAttemptEssayGrading({
      exam: sptExam,
      answers: {
        "spt-toan-q5": { text: "   ", imageDataUrl: null, imageStoragePath: null },
        "spt-toan-q6": { text: "" },
      },
      essayImageRefs: [],
      cachedGrading: null,
      usedToday: 0,
      dailyLimit: 3,
      isAdmin: false,
      gradeQuestionFn: mockGradeFn,
    });

    expect(outcome.status).toBe("graded_blank");
    if (outcome.status === "graded_blank") {
      expect(outcome.grading.totalEstimatedScore).toBe(0);
      expect(outcome.grading.questions).toHaveLength(2);
      expect(outcome.grading.questions[0].overallFeedback).toContain(
        "chưa nộp bài làm"
      );
      expect(outcome.shouldPersist).toBe(true);
      expect(outcome.shouldLogUsage).toBe(false);
    }
    expect(mockGradeFn).not.toHaveBeenCalled();
  });

  it("enforces daily quota for regular users and allows admins to bypass", async () => {
    const sptExam = getExamById("spt-toan-mau-01")!;
    const mockGradeFn = vi.fn(
      async ({ question }: GradeEssayQuestionInput): Promise<EssayQuestionAiGrade> => ({
        questionId: question.id,
        number: question.number,
        estimatedScore: 2.5,
        maxPoints: question.maxPoints,
        rubricBreakdown: question.rubric.map((r) => ({
          step: r.step,
          maxPoints: r.points,
          awardedPoints: r.points,
          status: "DAT",
          comment: "Đúng.",
        })),
        strengths: ["Lập luận rõ ràng"],
        missingOrErrors: [],
        overallFeedback: "Tốt.",
      })
    );

    const answers = {
      "spt-toan-q5": { text: "Ta có y' = x^2 - 2mx + m^2 - 4..." },
    };

    // Regular user at limit -> rejected without calling Gemini
    const rejected = await orchestrateAttemptEssayGrading({
      exam: sptExam,
      answers,
      essayImageRefs: [],
      cachedGrading: null,
      usedToday: 3,
      dailyLimit: 3,
      isAdmin: false,
      gradeQuestionFn: mockGradeFn,
    });
    expect(rejected.status).toBe("quota_exceeded");
    expect(mockGradeFn).not.toHaveBeenCalled();

    // Admin over limit -> allowed, and only calls AI for answered q5 (skips blank q6!)
    const adminOutcome = await orchestrateAttemptEssayGrading({
      exam: sptExam,
      answers,
      essayImageRefs: [],
      cachedGrading: null,
      usedToday: 10,
      dailyLimit: 3,
      isAdmin: true,
      gradeQuestionFn: mockGradeFn,
    });
    expect(adminOutcome.status).toBe("graded_ai");
    expect(mockGradeFn).toHaveBeenCalledTimes(1);
    if (adminOutcome.status === "graded_ai") {
      expect(adminOutcome.grading.totalEstimatedScore).toBe(2.5);
      expect(adminOutcome.grading.questions[0].estimatedScore).toBe(2.5);
      expect(adminOutcome.grading.questions[1].estimatedScore).toBe(0);
      expect(adminOutcome.grading.questions[1].skippedNoSubmission).toBe(true);
      expect(adminOutcome.shouldPersist).toBe(true);
      expect(adminOutcome.shouldLogUsage).toBe(true);
    }
  });
});
