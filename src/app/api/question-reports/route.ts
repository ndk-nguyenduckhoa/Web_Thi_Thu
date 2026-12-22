import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";

interface ReportBody {
  examId?: unknown;
  questionId?: unknown;
  questionNumber?: unknown;
  message?: unknown;
}

/** Học sinh báo lỗi câu hỏi. Ghi vào bảng question_reports (migration 003). */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ReportBody;
    const examId = typeof body.examId === "string" ? body.examId.trim() : "";
    const questionId = typeof body.questionId === "string" ? body.questionId.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const questionNumber =
      typeof body.questionNumber === "number" && Number.isFinite(body.questionNumber)
        ? Math.round(body.questionNumber)
        : null;

    if (!/^[a-zA-Z0-9_-]+$/.test(examId) || !questionId || questionId.length > 100) {
      return NextResponse.json({ error: "Thông tin câu hỏi không hợp lệ." }, { status: 400 });
    }
    if (message.length < 5) {
      return NextResponse.json(
        { error: "Vui lòng mô tả lỗi ít nhất 5 ký tự." },
        { status: 400 }
      );
    }
    if (message.length > 1000) {
      return NextResponse.json(
        { error: "Nội dung báo lỗi tối đa 1000 ký tự." },
        { status: 400 }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Tính năng báo lỗi chưa sẵn sàng. Vui lòng thử lại sau." },
        { status: 503 }
      );
    }

    const user = await getCurrentUser();
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("question_reports").insert({
      exam_id: examId,
      question_id: questionId,
      question_number: questionNumber,
      user_id: user?.id ?? null,
      message,
    });

    if (error) {
      console.error("question_reports insert failed:", error);
      return NextResponse.json(
        { error: "Chưa gửi được báo lỗi (hệ thống nhận báo lỗi chưa được bật). Cảm ơn bạn!" },
        { status: 503 }
      );
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("POST /api/question-reports failed:", error);
    return NextResponse.json({ error: "Không thể gửi báo lỗi. Vui lòng thử lại." }, { status: 500 });
  }
}
