import { NextResponse } from "next/server";
import { fetchExamPayloadById, sanitizeExamForClient } from "@/lib/exams";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const exam = await fetchExamPayloadById(id);

    if (!exam) {
      return NextResponse.json(
        { error: "Không tìm thấy đề thi yêu cầu." },
        { status: 404 }
      );
    }

    const sanitized = sanitizeExamForClient(exam);
    return NextResponse.json({ exam: sanitized }, { status: 200 });
  } catch (error) {
    console.error("Failed to load exam:", error);
    return NextResponse.json(
      { error: "Không thể tải chi tiết đề thi." },
      { status: 500 }
    );
  }
}
