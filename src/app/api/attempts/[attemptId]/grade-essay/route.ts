import { NextResponse } from "next/server";
import {
  orchestrateAttemptEssayGrading,
  type StoredEssayImageRef,
} from "@/lib/ai-essay-grader";
import {
  ESSAY_GRADE_ACTION_TYPE,
  getUserEssayQuotaToday,
} from "@/lib/ai-quota";
import { getCurrentUser } from "@/lib/auth";
import { fetchExamPayloadById } from "@/lib/exams";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import type {
  AttemptEssayGradingResult,
  ExamAnswersMap,
} from "@/types/exam";

interface AttemptGradeRow {
  id: string;
  user_id: string;
  exam_id: string;
  answers_json: ExamAnswersMap | null;
  essay_image_urls: StoredEssayImageRef[] | null;
  essay_grading_json: AttemptEssayGradingResult | null;
}

function mapGeminiFriendlyError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();

  // Giữ nguyên thông báo chi tiết nếu lỗi đến từ truy vấn Supabase hạn mức
  if (raw.startsWith("Không thể kiểm tra hạn mức AI trong ngày:")) {
    return { status: 500, message: raw };
  }

  if (lower.includes("gemini_api_key")) {
    return {
      status: 503,
      message:
        "Hệ thống chưa cấu hình GEMINI_API_KEY phía máy chủ. Vui lòng liên hệ quản trị viên.",
    };
  }
  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return {
      status: 503,
      message:
        "Hệ thống AI chấm tự luận đang tạm quá tải. Lượt chấm của bạn chưa bị trừ — vui lòng bấm thử lại sau ít phút.",
    };
  }
  if (
    lower.includes("timeout") ||
    lower.includes("deadline") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return {
      status: 502,
      message:
        "Kết nối tới máy chủ AI bị gián đoạn hoặc quá thời gian chờ. Lượt chấm của bạn chưa bị trừ — vui lòng bấm thử lại.",
    };
  }

  return {
    status: 500,
    message:
      raw ||
      "Có lỗi xảy ra khi AI chấm phần tự luận. Lượt chấm của bạn chưa bị trừ — vui lòng thử lại.",
  };
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để sử dụng AI chấm tự luận." },
        { status: 401 }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Hệ thống Supabase chưa được cấu hình." },
        { status: 503 }
      );
    }

    const { attemptId } = await context.params;
    if (!attemptId || !/^[0-9a-fA-F-]{36}$/.test(attemptId)) {
      return NextResponse.json(
        { error: "Mã lượt thi (attemptId) không hợp lệ." },
        { status: 400 }
      );
    }

    const admin = createSupabaseAdminClient();
    const { data: attemptData, error: attemptError } = await admin
      .from("attempts")
      .select(
        "id, user_id, exam_id, answers_json, essay_image_urls, essay_grading_json"
      )
      .eq("id", attemptId)
      .maybeSingle();

    if (attemptError) {
      console.error("Failed to fetch attempt for essay grading:", attemptError);
      return NextResponse.json(
        { error: "Không thể truy vấn bài làm từ cơ sở dữ liệu." },
        { status: 500 }
      );
    }

    if (!attemptData) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt làm bài yêu cầu." },
        { status: 404 }
      );
    }

    const attempt = attemptData as AttemptGradeRow;

    // Xác minh chính chủ bài làm
    if (attempt.user_id !== user.id) {
      return NextResponse.json(
        { error: "Bạn không có quyền chấm bài làm của tài khoản khác (403)." },
        { status: 403 }
      );
    }

    const currentQuota = await getUserEssayQuotaToday(user.id, user.isAdmin);

    // Cache hit -> trả về ngay, không gọi lại Gemini và không trừ lượt
    if (attempt.essay_grading_json) {
      return NextResponse.json(
        {
          grading: attempt.essay_grading_json,
          cached: true,
          quota: currentQuota,
        },
        { status: 200 }
      );
    }

    // Luôn truy vấn lại đề gốc từ bảng exams bằng service_role (không tin rubric từ client)
    const exam = await fetchExamPayloadById(attempt.exam_id, {
      includeUnpublished: true,
    });
    if (!exam) {
      return NextResponse.json(
        { error: "Không tìm thấy dữ liệu đề thi gốc để đối chiếu barem." },
        { status: 404 }
      );
    }

    const answers: ExamAnswersMap =
      attempt.answers_json && typeof attempt.answers_json === "object"
        ? attempt.answers_json
        : {};
    const essayImageRefs: StoredEssayImageRef[] = Array.isArray(
      attempt.essay_image_urls
    )
      ? attempt.essay_image_urls
      : [];

    const outcome = await orchestrateAttemptEssayGrading({
      exam,
      answers,
      essayImageRefs,
      cachedGrading: null,
      usedToday: currentQuota.usedToday,
      dailyLimit: currentQuota.limit,
      isAdmin: user.isAdmin,
    });

    if (outcome.status === "no_essay_in_exam") {
      return NextResponse.json({ error: outcome.error }, { status: 400 });
    }

    if (outcome.status === "quota_exceeded") {
      return NextResponse.json(
        {
          error: outcome.error,
          quota: outcome.quota,
        },
        { status: 429 }
      );
    }

    if (outcome.shouldPersist) {
      const { error: updateErr } = await admin
        .from("attempts")
        .update({ essay_grading_json: outcome.grading })
        .eq("id", attempt.id)
        .eq("user_id", user.id);

      if (updateErr) {
        console.error("Failed to save essay_grading_json:", updateErr);
      }
    }

    let nextQuota = currentQuota;
    if (outcome.shouldLogUsage) {
      const { error: logErr } = await admin.from("ai_usage_logs").insert({
        user_id: user.id,
        exam_id: exam.id,
        action_type: ESSAY_GRADE_ACTION_TYPE,
      });

      if (logErr) {
        console.error("Failed to log AI usage:", logErr);
      } else {
        const nextUsed = currentQuota.usedToday + 1;
        nextQuota = {
          ...currentQuota,
          usedToday: nextUsed,
          remaining: Math.max(0, currentQuota.limit - nextUsed),
        };
      }
    }

    return NextResponse.json(
      {
        grading: outcome.grading,
        cached: false,
        quota: nextQuota,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in POST /api/attempts/[attemptId]/grade-essay:", error);
    const mapped = mapGeminiFriendlyError(error);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}
