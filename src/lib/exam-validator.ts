import { z } from "zod";
import type { Exam } from "@/types/exam";

const ExamTypeSchema = z.enum(["THPT", "SPT"]);

const SubjectCodeSchema = z.enum([
  "TOAN",
  "VAN",
  "ANH",
  "LY",
  "HOA",
  "SINH",
  "SU",
  "DIA",
  "GDKTPL",
  "TIN",
  "CONG_NGHE_CN",
  "CONG_NGHE_NN",
]);

const SourceTypeSchema = z.enum(["SO_TRUONG", "BO_GD", "DHSP_HN", "AI_WEEKLY"]);

const SectionPhaseSchema = z.enum(["OBJECTIVE", "ESSAY"]);

const OptionalImageUrlSchema = z.string().nullable().optional();

const McqQuestionSchema = z.object({
  id: z.string().trim().min(1, "Mã câu hỏi (id) không được để trống"),
  number: z.number().int("Số thứ tự câu phải là số nguyên").positive("Số thứ tự câu phải > 0"),
  type: z.literal("mcq"),
  content: z.string().trim().min(1, "Nội dung câu hỏi không được để trống"),
  imageUrl: OptionalImageUrlSchema,
  options: z
    .array(z.string().trim().min(1, "Nội dung phương án không được để trống"))
    .length(4, "Câu trắc nghiệm (mcq) phải có đúng 4 phương án A, B, C, D"),
  answer: z
    .number()
    .int("Đáp án mcq phải là số nguyên từ 0 đến 3")
    .min(0, "Đáp án mcq phải nằm trong khoảng 0..3")
    .max(3, "Đáp án mcq phải nằm trong khoảng 0..3"),
  points: z.number().positive("Điểm câu hỏi phải lớn hơn 0"),
  explanation: z.string().optional(),
});

const TrueFalseStatementSchema = z.object({
  id: z.enum(["a", "b", "c", "d"]),
  content: z.string().trim().min(1, "Nội dung mệnh đề không được để trống"),
  answer: z.boolean(),
});

const TrueFalseQuestionSchema = z
  .object({
    id: z.string().trim().min(1, "Mã câu hỏi (id) không được để trống"),
    number: z.number().int("Số thứ tự câu phải là số nguyên").positive("Số thứ tự câu phải > 0"),
    type: z.literal("true_false"),
    content: z.string().trim().min(1, "Nội dung câu hỏi không được để trống"),
    imageUrl: OptionalImageUrlSchema,
    statements: z
      .array(TrueFalseStatementSchema)
      .length(4, "Câu Đúng/Sai (true_false) phải có đúng 4 mệnh đề a, b, c, d"),
    explanation: z.string().optional(),
  })
  .superRefine((q, ctx) => {
    const ids = q.statements.map((s) => s.id);
    const requiredIds = ["a", "b", "c", "d"];
    const unique = new Set(ids);
    if (unique.size !== 4 || !requiredIds.every((id) => unique.has(id as "a" | "b" | "c" | "d"))) {
      ctx.addIssue({
        code: "custom",
        path: ["statements"],
        message: "4 mệnh đề của câu Đúng/Sai phải có đủ và không trùng mã a, b, c, d",
      });
    }
  });

const ShortAnswerQuestionSchema = z.object({
  id: z.string().trim().min(1, "Mã câu hỏi (id) không được để trống"),
  number: z.number().int("Số thứ tự câu phải là số nguyên").positive("Số thứ tự câu phải > 0"),
  type: z.literal("short_answer"),
  content: z.string().trim().min(1, "Nội dung câu hỏi không được để trống"),
  imageUrl: OptionalImageUrlSchema,
  maxLength: z.number().int().positive("maxLength phải là số nguyên dương").optional(),
  acceptedAnswers: z
    .array(z.string().trim().min(1, "Đáp án chấp nhận không được rỗng"))
    .min(1, "Câu trả lời ngắn phải có ít nhất 1 đáp án trong acceptedAnswers"),
  points: z.number().positive("Điểm câu hỏi phải lớn hơn 0"),
  explanation: z.string().optional(),
});

const SubQuestionSchema = z.discriminatedUnion("type", [
  McqQuestionSchema,
  TrueFalseQuestionSchema,
  ShortAnswerQuestionSchema,
]);

const PassageGroupQuestionSchema = z.object({
  id: z.string().trim().min(1, "Mã câu hỏi chùm (id) không được để trống"),
  type: z.literal("passage_group"),
  title: z.string().optional(),
  passage: z.string().trim().min(1, "Nội dung ngữ liệu (passage) không được để trống"),
  imageUrl: OptionalImageUrlSchema,
  subQuestions: z
    .array(SubQuestionSchema)
    .min(1, "Câu hỏi chùm (passage_group) phải có ít nhất 1 câu hỏi con"),
});

const EssayRubricItemSchema = z.object({
  step: z.string().trim().min(1, "Mô tả ý trong barem (step) không được để trống"),
  points: z.number().positive("Điểm từng ý barem phải lớn hơn 0"),
});

const EssayQuestionSchema = z.object({
  id: z.string().trim().min(1, "Mã câu tự luận (id) không được để trống"),
  number: z.number().int("Số thứ tự câu phải là số nguyên").positive("Số thứ tự câu phải > 0"),
  type: z.literal("essay"),
  content: z.string().trim().min(1, "Đề bài câu tự luận không được để trống"),
  imageUrl: OptionalImageUrlSchema,
  allowTextInput: z.boolean().optional(),
  allowImageUpload: z.boolean().optional(),
  maxPoints: z.number().positive("Điểm tối đa câu tự luận phải lớn hơn 0"),
  rubric: z
    .array(EssayRubricItemSchema)
    .min(1, "Câu tự luận phải có ít nhất 1 ý trong rubric"),
  sampleAnswer: z.string().trim().min(1, "Câu tự luận phải có đáp án mẫu (sampleAnswer)"),
});

const ExamQuestionSchema = z.discriminatedUnion("type", [
  McqQuestionSchema,
  TrueFalseQuestionSchema,
  ShortAnswerQuestionSchema,
  PassageGroupQuestionSchema,
  EssayQuestionSchema,
]);

const ExamSectionSchema = z.object({
  id: z.string().trim().min(1, "Mã phần thi (section.id) không được để trống"),
  title: z.string().trim().min(1, "Tiêu đề phần thi (section.title) không được để trống"),
  description: z.string().optional(),
  phase: SectionPhaseSchema,
  questions: z
    .array(ExamQuestionSchema)
    .min(1, "Mỗi phần thi phải có ít nhất 1 câu hỏi"),
});

export const ExamPayloadSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1, "Mã đề thi (id) không được để trống")
      .regex(
        /^[a-zA-Z0-9_-]+$/,
        "Mã đề thi (id) chỉ được chứa chữ cái không dấu, chữ số, dấu gạch ngang (-) hoặc gạch dưới (_)"
      ),
    title: z.string().trim().min(1, "Tên đề thi (title) không được để trống"),
    examType: ExamTypeSchema,
    subject: SubjectCodeSchema,
    sourceType: SourceTypeSchema.optional(),
    sourceLabel: z.string().optional(),
    durationMinutes: z
      .number()
      .positive("Thời gian làm bài (durationMinutes) phải lớn hơn 0"),
    lockObjectiveOnEssay: z.boolean().optional().default(false),
    sections: z
      .array(ExamSectionSchema)
      .min(1, "Đề thi phải có ít nhất 1 phần (sections)"),
  })
  .superRefine((exam, ctx) => {
    const seenSectionIds = new Set<string>();
    const seenQuestionIds = new Set<string>();
    const seenNumbers = new Set<number>();

    exam.sections.forEach((sec, sIdx) => {
      if (seenSectionIds.has(sec.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["sections", sIdx, "id"],
          message: `Trùng mã phần thi "${sec.id}"`,
        });
      }
      seenSectionIds.add(sec.id);

      sec.questions.forEach((q, qIdx) => {
        if (seenQuestionIds.has(q.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["sections", sIdx, "questions", qIdx, "id"],
            message: `Trùng mã câu hỏi "${q.id}"`,
          });
        }
        seenQuestionIds.add(q.id);

        if (q.type === "passage_group") {
          q.subQuestions.forEach((sub, subIdx) => {
            if (seenQuestionIds.has(sub.id)) {
              ctx.addIssue({
                code: "custom",
                path: ["sections", sIdx, "questions", qIdx, "subQuestions", subIdx, "id"],
                message: `Trùng mã câu hỏi con "${sub.id}"`,
              });
            }
            seenQuestionIds.add(sub.id);

            if (seenNumbers.has(sub.number)) {
              ctx.addIssue({
                code: "custom",
                path: ["sections", sIdx, "questions", qIdx, "subQuestions", subIdx, "number"],
                message: `Trùng số thứ tự Câu ${sub.number}`,
              });
            }
            seenNumbers.add(sub.number);
          });
        } else {
          if (seenNumbers.has(q.number)) {
            ctx.addIssue({
              code: "custom",
              path: ["sections", sIdx, "questions", qIdx, "number"],
              message: `Trùng số thứ tự Câu ${q.number}`,
            });
          }
          seenNumbers.add(q.number);

          if (sec.phase === "ESSAY" && q.type !== "essay") {
            ctx.addIssue({
              code: "custom",
              path: ["sections", sIdx, "questions", qIdx, "type"],
              message: `Phần "${sec.title}" thuộc pha ESSAY nhưng chứa câu hỏi dạng "${q.type}"`,
            });
          }
          if (sec.phase === "OBJECTIVE" && q.type === "essay") {
            ctx.addIssue({
              code: "custom",
              path: ["sections", sIdx, "questions", qIdx, "type"],
              message: `Phần "${sec.title}" thuộc pha OBJECTIVE nhưng chứa câu hỏi tự luận (essay)`,
            });
          }
        }
      });
    });
  });

export type ExamValidationResult =
  | { success: true; data: Exam }
  | { success: false; errors: string[] };

function formatPathToVietnamese(pathSegments: ReadonlyArray<PropertyKey>): string {
  if (pathSegments.length === 0) return "Gốc JSON";
  const parts: string[] = [];
  for (let i = 0; i < pathSegments.length; i++) {
    const seg = pathSegments[i];
    if (seg === "sections" && typeof pathSegments[i + 1] === "number") {
      parts.push(`Phần ${(pathSegments[i + 1] as number) + 1}`);
      i++;
    } else if (seg === "questions" && typeof pathSegments[i + 1] === "number") {
      parts.push(`Câu thứ ${(pathSegments[i + 1] as number) + 1}`);
      i++;
    } else if (seg === "subQuestions" && typeof pathSegments[i + 1] === "number") {
      parts.push(`Câu con ${(pathSegments[i + 1] as number) + 1}`);
      i++;
    } else if (seg === "statements" && typeof pathSegments[i + 1] === "number") {
      parts.push(`Mệnh đề ${(pathSegments[i + 1] as number) + 1}`);
      i++;
    } else if (seg === "options" && typeof pathSegments[i + 1] === "number") {
      parts.push(`Phương án ${(pathSegments[i + 1] as number) + 1}`);
      i++;
    } else if (seg === "rubric" && typeof pathSegments[i + 1] === "number") {
      parts.push(`Barem ý ${(pathSegments[i + 1] as number) + 1}`);
      i++;
    } else {
      parts.push(String(seg));
    }
  }
  return parts.join(" → ");
}

export function validateExamPayload(input: unknown): ExamValidationResult {
  const parsed = ExamPayloadSchema.safeParse(input);
  if (parsed.success) {
    return { success: true, data: parsed.data as Exam };
  }

  const errors = parsed.error.issues.map((issue) => {
    const loc = formatPathToVietnamese(issue.path);
    return `[${loc}] ${issue.message}`;
  });

  return { success: false, errors };
}
