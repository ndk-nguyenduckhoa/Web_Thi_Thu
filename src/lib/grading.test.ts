import { describe, expect, it } from "vitest";
import {
  getAllExamSummaries,
  getExamById,
  sanitizeExamForClient,
} from "@/lib/exams";
import {
  gradeExam,
  normalizeShortAnswer,
  scoreTrueFalseCount,
} from "@/lib/grading";
import type { Exam, GradedTrueFalseItem } from "@/types/exam";

const FORBIDDEN_CLIENT_KEYS = new Set([
  "answer",
  "acceptedAnswers",
  "explanation",
  "rubric",
  "sampleAnswer",
]);

function findForbiddenKeys(value: unknown, currentPath = "root"): string[] {
  const found: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      found.push(...findForbiddenKeys(item, `${currentPath}[${index}]`));
    });
    return found;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const nextPath = `${currentPath}.${key}`;
      if (FORBIDDEN_CLIENT_KEYS.has(key)) {
        found.push(nextPath);
      }
      found.push(...findForbiddenKeys(nested, nextPath));
    }
  }
  return found;
}

describe("scoreTrueFalseCount & true_false progressive grading (THPT GDPT 2018)", () => {
  it("maps 0, 1, 2, 3, 4 correct statements to 0, 0.1, 0.25, 0.5, 1.0 exactly", () => {
    expect(scoreTrueFalseCount(0)).toBe(0);
    expect(scoreTrueFalseCount(1)).toBe(0.1);
    expect(scoreTrueFalseCount(2)).toBe(0.25);
    expect(scoreTrueFalseCount(3)).toBe(0.5);
    expect(scoreTrueFalseCount(4)).toBe(1.0);
  });

  it("grades true_false question accurately across all 5 tiers (0..4 correct)", () => {
    const tfExam: Exam = {
      id: "unit-tf",
      title: "Unit TF",
      examType: "THPT",
      subject: "TOAN",
      durationMinutes: 15,
      sections: [
        {
          id: "s1",
          title: "Phần II",
          phase: "OBJECTIVE",
          questions: [
            {
              id: "tf1",
              number: 1,
              type: "true_false",
              content: "Mệnh đề kiểm thử",
              statements: [
                { id: "a", content: "a", answer: true },
                { id: "b", content: "b", answer: true },
                { id: "c", content: "c", answer: false },
                { id: "d", content: "d", answer: false },
              ],
            },
          ],
        },
      ],
    };

    const cases: Array<{
      label: string;
      input: Partial<Record<"a" | "b" | "c" | "d", boolean>>;
      expectedCorrect: number;
      expectedPoints: number;
    }> = [
      {
        label: "0 ý đúng",
        input: { a: false, b: false, c: true, d: true },
        expectedCorrect: 0,
        expectedPoints: 0,
      },
      {
        label: "1 ý đúng (còn lại sai)",
        input: { a: true, b: false, c: true, d: true },
        expectedCorrect: 1,
        expectedPoints: 0.1,
      },
      {
        label: "2 ý đúng (kể cả khi 2 ý còn lại bỏ trống)",
        input: { a: true, b: true },
        expectedCorrect: 2,
        expectedPoints: 0.25,
      },
      {
        label: "3 ý đúng",
        input: { a: true, b: true, c: false, d: true },
        expectedCorrect: 3,
        expectedPoints: 0.5,
      },
      {
        label: "4 ý đúng trọn vẹn",
        input: { a: true, b: true, c: false, d: false },
        expectedCorrect: 4,
        expectedPoints: 1.0,
      },
    ];

    for (const tc of cases) {
      const res = gradeExam(tfExam, { tf1: tc.input });
      const item = res.objectiveItems[0] as GradedTrueFalseItem;
      expect(item.correctStatementCount, tc.label).toBe(tc.expectedCorrect);
      expect(item.pointsEarned, tc.label).toBe(tc.expectedPoints);
      expect(res.objectiveScore, tc.label).toBe(tc.expectedPoints);
    }
  });
});

describe("normalizeShortAnswer & short_answer grading", () => {
  it("strips all spaces and converts dot to comma", () => {
    expect(normalizeShortAnswer("12.5")).toBe("12,5");
    expect(normalizeShortAnswer(" 12,5 ")).toBe("12,5");
    expect(normalizeShortAnswer("  12 . 5  ")).toBe("12,5");
    expect(normalizeShortAnswer("-2.5")).toBe("-2,5");
    expect(normalizeShortAnswer(" - 2 , 5 ")).toBe("-2,5");
    expect(normalizeShortAnswer("   ")).toBe("");
  });

  it("grades positive decimal, negative decimal, spaces, empty string, and wrong sign properly", () => {
    const exam = getExamById("thpt-toan-mau-01");
    expect(exam).not.toBeNull();
    if (!exam) return;

    // q7 acceptedAnswers: ["12,5"] (0.5đ), q8 acceptedAnswers: ["-2,5"] (0.5đ)
    const resDotAndSpaces = gradeExam(exam, {
      "thpt-toan-q7": "12.5",
      "thpt-toan-q8": "-2.5",
    });
    const q7a = resDotAndSpaces.objectiveItems.find((i) => i.questionId === "thpt-toan-q7");
    const q8a = resDotAndSpaces.objectiveItems.find((i) => i.questionId === "thpt-toan-q8");
    expect(q7a?.isCorrect).toBe(true);
    expect(q7a?.pointsEarned).toBe(0.5);
    expect(q8a?.isCorrect).toBe(true);
    expect(q8a?.pointsEarned).toBe(0.5);

    const resSpaces = gradeExam(exam, {
      "thpt-toan-q7": " 12,5 ",
      "thpt-toan-q8": " -2,5 ",
    });
    expect(
      resSpaces.objectiveItems.find((i) => i.questionId === "thpt-toan-q7")?.isCorrect
    ).toBe(true);
    expect(
      resSpaces.objectiveItems.find((i) => i.questionId === "thpt-toan-q8")?.isCorrect
    ).toBe(true);

    // Empty string & wrong sign must score 0
    const resInvalid = gradeExam(exam, {
      "thpt-toan-q7": "   ",
      "thpt-toan-q8": "2,5", // thiếu dấu âm
    });
    const q7Invalid = resInvalid.objectiveItems.find((i) => i.questionId === "thpt-toan-q7");
    const q8Invalid = resInvalid.objectiveItems.find((i) => i.questionId === "thpt-toan-q8");
    expect(q7Invalid?.isAnswered).toBe(false);
    expect(q7Invalid?.isCorrect).toBe(false);
    expect(q7Invalid?.pointsEarned).toBe(0);
    expect(q8Invalid?.isAnswered).toBe(true);
    expect(q8Invalid?.isCorrect).toBe(false);
    expect(q8Invalid?.pointsEarned).toBe(0);
  });
});

describe("passage_group grading", () => {
  it("grades all subQuestions inside passage_group in thpt-anh-mau-01", () => {
    const exam = getExamById("thpt-anh-mau-01");
    expect(exam).not.toBeNull();
    if (!exam) return;

    // Independent: q1 -> 1, q2 -> 2
    // Passage subQuestions: q3 -> 1, q4 -> 0, q5 -> 3
    const result = gradeExam(exam, {
      "thpt-anh-q1": 1,
      "thpt-anh-q2": 2,
      "thpt-anh-q3": 1,
      "thpt-anh-q4": 0,
      "thpt-anh-q5": 3,
    });

    expect(result.objectiveItems).toHaveLength(5);
    expect(result.objectiveScore).toBe(1.25);
    expect(result.objectiveMaxScore).toBe(1.25);
    expect(result.summary.correctObjectiveQuestions).toBe(5);

    const subQ3 = result.objectiveItems.find((i) => i.questionId === "thpt-anh-q3");
    expect(subQ3?.passageContext?.groupId).toBe("thpt-anh-pg1");
    expect(subQ3?.passageContext?.passage.length).toBeGreaterThan(50);

    // Partial accuracy inside passage_group
    const partial = gradeExam(exam, {
      "thpt-anh-q3": 1, // đúng (0.25)
      "thpt-anh-q4": 2, // sai (0)
      // q5 bỏ trống (0)
    });
    expect(partial.objectiveScore).toBe(0.25);
    expect(partial.summary.correctObjectiveQuestions).toBe(1);
    expect(partial.summary.incorrectObjectiveQuestions).toBe(1);
    expect(partial.summary.unansweredObjectiveQuestions).toBe(3);
  });
});

describe("SPT 2027 essay & objective separation", () => {
  it("separates exact objective score from essay self-check items with rubric and sampleAnswer", () => {
    const exam = getExamById("spt-toan-mau-01");
    expect(exam).not.toBeNull();
    if (!exam) return;

    const result = gradeExam(exam, {
      "spt-toan-q1": 2, // 0.5
      "spt-toan-q2": 0, // 0.5
      "spt-toan-q3": { a: true, b: true, c: false, d: true }, // 1.0
      "spt-toan-q4": "-8", // 1.0
      "spt-toan-q5": { text: "y' = x^2 - 2mx + m^2 - 4...", imageDataUrl: null },
    });

    expect(result.hasEssay).toBe(true);
    expect(result.lockObjectiveOnEssay).toBe(true);
    expect(result.objectiveScore).toBe(3.0);
    expect(result.objectiveMaxScore).toBe(3.0);
    expect(result.essayMaxScore).toBe(7.0);
    expect(result.essayItems).toHaveLength(2);
    expect(result.essayItems[0].userAnswer.text).toContain("y' = x^2");
    expect(result.essayItems[0].rubric.length).toBeGreaterThan(0);
    expect(result.essayItems[0].sampleAnswer.length).toBeGreaterThan(0);
  });
});

describe("sanitizeExamForClient anti-cheating guarantee", () => {
  it("strips all answer, acceptedAnswers, explanation, rubric, and sampleAnswer fields across every sample exam", () => {
    const summaries = getAllExamSummaries();
    expect(summaries.length).toBeGreaterThanOrEqual(3);

    for (const summary of summaries) {
      const rawExam = getExamById(summary.id);
      expect(rawExam).not.toBeNull();
      if (!rawExam) continue;

      // Raw exam MUST contain sensitive keys before sanitization
      const rawForbidden = findForbiddenKeys(rawExam);
      expect(rawForbidden.length).toBeGreaterThan(0);

      // Sanitized exam MUST contain ZERO sensitive keys anywhere
      const sanitized = sanitizeExamForClient(rawExam);
      const leakedPaths = findForbiddenKeys(sanitized);
      expect(leakedPaths, `Leaked keys in ${summary.id}: ${leakedPaths.join(", ")}`).toEqual([]);

      // Also verify raw JSON serialization does not contain forbidden property names
      const serialized = JSON.stringify(sanitized);
      for (const forbidden of FORBIDDEN_CLIENT_KEYS) {
        expect(serialized).not.toContain(`"${forbidden}":`);
      }
    }
  });
});
