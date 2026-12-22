import { describe, expect, it } from "vitest";
import { analyzeExamForPublish } from "./exam-publish-check";
import { getExamById } from "./exams";
import type { Exam } from "@/types/exam";

describe("analyzeExamForPublish", () => {
  it("đề mẫu hợp lệ không có lỗi chặn xuất bản", () => {
    const exam = getExamById("thpt-toan-mau-01");
    expect(exam).not.toBeNull();
    const report = analyzeExamForPublish(exam as Exam);
    expect(report.errors).toEqual([]);
    expect(report.questionCount).toBeGreaterThan(0);
  });

  it("phát hiện câu thiếu đáp án và đề rỗng", () => {
    const base = getExamById("thpt-toan-mau-01") as Exam;
    const broken = JSON.parse(JSON.stringify(base)) as Exam;
    const first = broken.sections[0].questions[0];
    if (first.type === "mcq") {
      (first as unknown as { answer: number | null }).answer = null;
    }
    const report = analyzeExamForPublish(broken);
    expect(report.errors.some((e) => e.includes("đáp án"))).toBe(true);

    const empty = { ...base, sections: [] } as Exam;
    expect(analyzeExamForPublish(empty).errors).toContain("Đề chưa có câu hỏi nào.");
  });
});
