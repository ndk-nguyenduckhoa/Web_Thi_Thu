import { NextResponse } from "next/server";
import { getExamById } from "@/lib/exams";
import { gradeExam } from "@/lib/grading";
import type { ExamAnswersMap } from "@/types/exam";

interface GradeRequestBody {
  examId?: string;
  answers?: ExamAnswersMap;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GradeRequestBody;
    const examId = typeof body?.examId === "string" ? body.examId.trim() : "";

    if (!examId) {
      return NextResponse.json(
        { error: "Thiếu mã đề thi (examId)." },
        { status: 400 }
      );
    }

    const exam = getExamById(examId);
    if (!exam) {
      return NextResponse.json(
        { error: "Không tìm thấy đề thi để chấm điểm." },
        { status: 404 }
      );
    }

    const answers: ExamAnswersMap =
      body?.answers && typeof body.answers === "object" && !Array.isArray(body.answers)
        ? body.answers
        : {};

    const result = gradeExam(exam, answers);
    return NextResponse.json({ result }, { status: 200 });
  } catch (error) {
    console.error("Failed to grade exam:", error);
    return NextResponse.json(
      { error: "Có lỗi xảy ra khi chấm bài." },
      { status: 500 }
    );
  }
}
