import type { Exam, SubQuestion } from "@/types/exam";

export interface ExamPublishReport {
  questionCount: number;
  objectiveCount: number;
  essayCount: number;
  totalPoints: number;
  /** Lỗi chặn xuất bản (thiếu đáp án, câu hỏng...). */
  errors: string[];
  /** Cảnh báo, vẫn cho xuất bản (vd: tổng điểm khác 10). */
  warnings: string[];
}

const round = (v: number) => Math.round(v * 10000) / 10000;

function checkSub(q: SubQuestion, label: string, errors: string[]): number {
  switch (q.type) {
    case "mcq": {
      if (!Array.isArray(q.options) || q.options.length !== 4) {
        errors.push(`${label}: câu trắc nghiệm phải có đúng 4 phương án.`);
      }
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) {
        errors.push(`${label}: thiếu hoặc sai đáp án đúng (A–D).`);
      }
      return Number(q.points) || 0;
    }
    case "true_false": {
      if (!Array.isArray(q.statements) || q.statements.length !== 4) {
        errors.push(`${label}: câu Đúng/Sai phải có đủ 4 ý a, b, c, d.`);
      } else {
        const missing = q.statements
          .filter((s) => typeof s.answer !== "boolean")
          .map((s) => s.id);
        if (missing.length > 0) {
          errors.push(`${label}: thiếu đáp án Đúng/Sai cho ý ${missing.join(", ")}.`);
        }
      }
      return 1;
    }
    case "short_answer": {
      const ok =
        Array.isArray(q.acceptedAnswers) &&
        q.acceptedAnswers.some((a) => typeof a === "string" && a.trim().length > 0);
      if (!ok) errors.push(`${label}: câu trả lời ngắn chưa có đáp án.`);
      return Number(q.points) || 0;
    }
  }
}

/** Tự kiểm tra đề trước khi cho phép xuất bản công khai. */
export function analyzeExamForPublish(exam: Exam): ExamPublishReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let objectiveCount = 0;
  let essayCount = 0;
  let totalPoints = 0;
  const seen = new Set<string>();

  const noteId = (id: string, label: string) => {
    if (seen.has(id)) errors.push(`${label}: mã câu "${id}" bị trùng.`);
    seen.add(id);
  };

  for (const section of exam.sections ?? []) {
    for (const q of section.questions ?? []) {
      if (q.type === "passage_group") {
        for (const sub of q.subQuestions ?? []) {
          const label = `Câu ${sub.number}`;
          noteId(sub.id, label);
          objectiveCount += 1;
          totalPoints += checkSub(sub, label, errors);
        }
      } else if (q.type === "essay") {
        const label = `Câu ${q.number} (Tự luận)`;
        noteId(q.id, label);
        essayCount += 1;
        totalPoints += Number(q.maxPoints) || 0;
        if (!Array.isArray(q.rubric) || q.rubric.length === 0) {
          errors.push(`${label}: chưa có barem chấm.`);
        } else {
          const sum = q.rubric.reduce((s, r) => s + (Number(r.points) || 0), 0);
          if (Math.abs(sum - q.maxPoints) > 0.01) {
            warnings.push(
              `${label}: tổng điểm barem (${round(sum)}) khác điểm tối đa (${q.maxPoints}).`
            );
          }
        }
        if (!q.sampleAnswer || !q.sampleAnswer.trim()) {
          warnings.push(`${label}: chưa có đáp án mẫu.`);
        }
      } else {
        const label = `Câu ${q.number}`;
        noteId(q.id, label);
        objectiveCount += 1;
        totalPoints += checkSub(q, label, errors);
      }
    }
  }

  const questionCount = objectiveCount + essayCount;
  if (questionCount === 0) errors.push("Đề chưa có câu hỏi nào.");

  totalPoints = round(totalPoints);
  if (questionCount > 0 && Math.abs(totalPoints - 10) > 0.01) {
    warnings.push(`Tổng điểm của đề là ${totalPoints} (thang chuẩn thường là 10).`);
  }

  return { questionCount, objectiveCount, essayCount, totalPoints, errors, warnings };
}
