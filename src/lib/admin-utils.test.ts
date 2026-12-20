import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { isAdminEmail } from "@/lib/auth";
import { validateExamPayload } from "@/lib/exam-validator";

describe("validateExamPayload (Zod EXAM_SCHEMA validator)", () => {
  it("accepts all 3 official sample exam JSON files in data/samples/", () => {
    const samplesDir = path.join(process.cwd(), "data", "samples");
    const files = fs
      .readdirSync(samplesDir)
      .filter((f) => f.endsWith(".json"))
      .sort();

    expect(files.length).toBeGreaterThanOrEqual(3);

    for (const file of files) {
      const raw = fs.readFileSync(path.join(samplesDir, file), "utf-8");
      const parsed: unknown = JSON.parse(raw);
      const res = validateExamPayload(parsed);
      expect(
        res.success,
        res.success ? "" : `File ${file} failed: ${res.errors.join("; ")}`
      ).toBe(true);
    }
  });

  it("rejects exam JSON missing required top-level fields", () => {
    const invalid = {
      id: "missing-title-exam",
      examType: "THPT",
      subject: "TOAN",
      durationMinutes: 90,
      sections: [],
    };

    const res = validateExamPayload(invalid);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.errors.length).toBeGreaterThanOrEqual(2);
      expect(res.errors.some((e) => e.includes("title"))).toBe(true);
      expect(res.errors.some((e) => e.includes("sections"))).toBe(true);
    }
  });

  it("rejects invalid question data types (mcq options/answer, true_false statements, duplicate IDs)", () => {
    const invalidExam = {
      id: "bad-exam-01",
      title: "Đề lỗi cấu trúc",
      examType: "THPT",
      subject: "TOAN",
      durationMinutes: 60,
      sections: [
        {
          id: "s1",
          title: "Phần I",
          phase: "OBJECTIVE",
          questions: [
            {
              id: "dup-id",
              number: 1,
              type: "mcq",
              content: "Câu 1",
              options: ["A", "B", "C"], // thiếu phương án D
              answer: 5, // ngoài 0..3
              points: 0.25,
            },
            {
              id: "dup-id", // trùng id
              number: 1, // trùng số câu
              type: "true_false",
              content: "Câu 2",
              statements: [
                { id: "a", content: "Ý a", answer: true },
                { id: "a", content: "Trùng a", answer: false },
                { id: "c", content: "Ý c", answer: true },
                { id: "d", content: "Ý d", answer: false },
              ],
            },
          ],
        },
      ],
    };

    const res = validateExamPayload(invalidExam);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.errors.some((e) => e.includes("4 phương án"))).toBe(true);
      expect(res.errors.some((e) => e.includes("0..3"))).toBe(true);
      expect(res.errors.some((e) => e.includes("Trùng mã câu hỏi"))).toBe(true);
      expect(res.errors.some((e) => e.includes("Trùng số thứ tự"))).toBe(true);
      expect(res.errors.some((e) => e.includes("a, b, c, d"))).toBe(true);
    }
  });

  it("rejects essay question placed inside OBJECTIVE section or missing rubric", () => {
    const invalidEssay = {
      id: "bad-essay-01",
      title: "Đề tự luận sai pha",
      examType: "SPT",
      subject: "TOAN",
      durationMinutes: 90,
      sections: [
        {
          id: "s1",
          title: "Phần I",
          phase: "OBJECTIVE",
          questions: [
            {
              id: "e1",
              number: 1,
              type: "essay",
              content: "Giải phương trình",
              maxPoints: 2,
              rubric: [],
              sampleAnswer: "",
            },
          ],
        },
      ],
    };

    const res = validateExamPayload(invalidEssay);
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.errors.some((e) => e.includes("rubric"))).toBe(true);
      expect(res.errors.some((e) => e.includes("sampleAnswer"))).toBe(true);
      expect(res.errors.some((e) => e.includes("OBJECTIVE"))).toBe(true);
    }
  });
});

describe("isAdminEmail", () => {
  const adminList = "  admin@school.edu.vn , NguyenDucKhoa411@Gmail.com,  boss@example.com  ";

  it("matches case-insensitively and trims whitespace across multiple emails", () => {
    expect(isAdminEmail("admin@school.edu.vn", adminList)).toBe(true);
    expect(isAdminEmail("nguyenduckhoa411@gmail.com", adminList)).toBe(true);
    expect(isAdminEmail("  NGUYENDUCKHOA411@GMAIL.COM  ", adminList)).toBe(true);
    expect(isAdminEmail("BOSS@EXAMPLE.COM", adminList)).toBe(true);
  });

  it("rejects non-admin emails, partial matches, and empty inputs", () => {
    expect(isAdminEmail("student@gmail.com", adminList)).toBe(false);
    expect(isAdminEmail("khoa411@gmail.com", adminList)).toBe(false);
    expect(isAdminEmail("admin@school.edu", adminList)).toBe(false);
    expect(isAdminEmail("", adminList)).toBe(false);
    expect(isAdminEmail(null, adminList)).toBe(false);
    expect(isAdminEmail(undefined, adminList)).toBe(false);
    expect(isAdminEmail("nguyenduckhoa411@gmail.com", "")).toBe(false);
    expect(isAdminEmail("nguyenduckhoa411@gmail.com", undefined)).toBe(false);
  });
});
