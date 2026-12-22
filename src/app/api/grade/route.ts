import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  computeElapsedSeconds,
  getExamCookieName,
  verifySessionToken,
} from "@/lib/exam-session";
import { getCurrentUser } from "@/lib/auth";
import { fetchExamPayloadById } from "@/lib/exams";
import { gradeExam } from "@/lib/grading";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import type {
  EssayUserAnswer,
  ExamAnswersMap,
  GradeExamResult,
} from "@/types/exam";

interface GradeRequestBody {
  examId?: string;
  answers?: ExamAnswersMap;
  durationSeconds?: number;
}

interface StoredEssayImageRef {
  questionId: string;
  path: string;
  fileName?: string | null;
}

function stripBase64WhenStored(answers: ExamAnswersMap): {
  cleanedAnswers: ExamAnswersMap;
  essayImageRefs: StoredEssayImageRef[];
} {
  const cleanedAnswers: ExamAnswersMap = {};
  const essayImageRefs: StoredEssayImageRef[] = [];

  for (const [questionId, val] of Object.entries(answers)) {
    if (
      val &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      ("text" in val || "imageDataUrl" in val || "imageStoragePath" in val)
    ) {
      const essay = val as EssayUserAnswer;
      if (essay.imageStoragePath) {
        essayImageRefs.push({
          questionId,
          path: essay.imageStoragePath,
          fileName: essay.imageName ?? null,
        });
        cleanedAnswers[questionId] = {
          text: essay.text ?? "",
          imageName: essay.imageName ?? null,
          imageStoragePath: essay.imageStoragePath,
          imageDataUrl: null,
        };
      } else {
        cleanedAnswers[questionId] = {
          text: essay.text ?? "",
          imageName: essay.imageName ?? null,
          imageStoragePath: null,
          imageDataUrl: null,
        };
      }
    } else {
      cleanedAnswers[questionId] = val;
    }
  }

  return { cleanedAnswers, essayImageRefs };
}

function stripBase64FromResultForDb(result: GradeExamResult): GradeExamResult {
  return {
    ...result,
    essayItems: result.essayItems.map((item) => ({
      ...item,
      userAnswer: item.userAnswer.imageStoragePath
        ? {
            ...item.userAnswer,
            imageDataUrl: null,
          }
        : {
            ...item.userAnswer,
            imageDataUrl: null,
          },
    })),
  };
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

    const exam = await fetchExamPayloadById(examId);
    if (!exam) {
      return NextResponse.json(
        { error: "Không tìm thấy đề thi để chấm điểm." },
        { status: 404 }
      );
    }

    const answers: ExamAnswersMap =
      body?.answers &&
      typeof body.answers === "object" &&
      !Array.isArray(body.answers)
        ? body.answers
        : {};

    const maxDuration = Math.max(1, Math.round(exam.durationMinutes * 60));
    const rawDuration =
      typeof body?.durationSeconds === "number" && Number.isFinite(body.durationSeconds)
        ? Math.round(body.durationSeconds)
        : 0;
    // Ưu tiên thời gian do MÁY CHỦ đo (cookie phiên đã ký); chỉ dùng số từ client khi không có phiên.
    const cookieStore = await cookies();
    const sessionStart = verifySessionToken(
      examId,
      cookieStore.get(getExamCookieName(examId))?.value
    );
    const durationSeconds =
      sessionStart !== null
        ? computeElapsedSeconds(sessionStart, maxDuration)
        : Math.max(0, Math.min(maxDuration, rawDuration));
    // Đã nộp xong -> kết thúc phiên, lần làm lại sẽ có đồng hồ mới
    cookieStore.delete(getExamCookieName(examId));

    const result = gradeExam(exam, answers);
    const user = await getCurrentUser();

    let attemptId: string | null = null;
    let saved = false;
    let saveError: string | null = null;

    if (user && isSupabaseAdminConfigured()) {
      try {
        const admin = createSupabaseAdminClient();
        const { cleanedAnswers, essayImageRefs } = stripBase64WhenStored(answers);
        const resultForDb = stripBase64FromResultForDb(result);

        const { data: inserted, error: insertError } = await admin
          .from("attempts")
          .insert({
            user_id: user.id,
            exam_id: exam.id,
            student_name: user.fullName,
            objective_score: result.objectiveScore,
            max_objective_score: result.objectiveMaxScore,
            duration_seconds: durationSeconds,
            answers_json: cleanedAnswers,
            result_json: resultForDb,
            essay_image_urls: essayImageRefs,
          })
          .select("id")
          .single();

        if (insertError) {
          console.error("Failed to save attempt:", insertError);
          saveError = "Đã chấm xong nhưng không thể lưu lịch sử lên máy chủ.";
        } else if (inserted?.id) {
          attemptId = inserted.id as string;
          saved = true;
        }
      } catch (err) {
        console.error("Unexpected error while saving attempt:", err);
        saveError = "Đã chấm xong nhưng có lỗi khi lưu lịch sử bài làm.";
      }
    }

    return NextResponse.json(
      {
        result,
        durationSeconds,
        attemptId,
        saved,
        isAuthenticated: Boolean(user),
        ...(saveError ? { saveError } : {}),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to grade exam:", error);
    return NextResponse.json(
      { error: "Có lỗi xảy ra khi chấm bài." },
      { status: 500 }
    );
  }
}
