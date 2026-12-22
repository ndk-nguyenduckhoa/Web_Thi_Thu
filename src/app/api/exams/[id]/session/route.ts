import { NextRequest, NextResponse } from "next/server";
import { fetchExamPayloadById } from "@/lib/exams";
import {
  EXAM_SESSION_GRACE_SECONDS,
  computeRemainingSeconds,
  createSessionToken,
  getExamCookieName,
  verifySessionToken,
} from "@/lib/exam-session";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST { action?: "start" | "reset" }
 *  - start (mặc định): tạo phiên nếu chưa có, trả về thời gian còn lại theo giờ máy chủ.
 *  - reset: ("Làm lại từ đầu") bắt đầu phiên mới.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const exam = await fetchExamPayloadById(id);
    if (!exam) {
      return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
    }

    let action: "start" | "reset" = "start";
    try {
      const body = (await request.json()) as { action?: string };
      if (body?.action === "reset") action = "reset";
    } catch {
      // body rỗng => start
    }

    const durationSeconds = Math.max(1, Math.round(exam.durationMinutes * 60));
    const cookieName = getExamCookieName(id);
    const now = Date.now();

    let startedAt = verifySessionToken(id, request.cookies.get(cookieName)?.value);
    const expired =
      startedAt !== null && now - startedAt > (durationSeconds + EXAM_SESSION_GRACE_SECONDS) * 1000;

    const isNew = action === "reset" || startedAt === null || expired;
    if (isNew) startedAt = now;

    const res = NextResponse.json({
      remainingSeconds: computeRemainingSeconds(startedAt as number, durationSeconds, now),
      durationSeconds,
      isNew,
    });
    res.headers.set("Cache-Control", "no-store");

    if (isNew) {
      res.cookies.set(cookieName, createSessionToken(id, startedAt as number), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: durationSeconds + EXAM_SESSION_GRACE_SECONDS,
      });
    }
    return res;
  } catch (error) {
    console.error("Failed to start exam session:", error);
    return NextResponse.json(
      { error: "Không thể đồng bộ đồng hồ làm bài với máy chủ." },
      { status: 500 }
    );
  }
}
