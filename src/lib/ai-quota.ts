import {
  evaluateEssayQuota,
  getVietnamDayRangeUtc,
  parseAiDailyLimit,
} from "@/lib/ai-essay-grader";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AiEssayQuotaInfo } from "@/types/exam";

export const ESSAY_GRADE_ACTION_TYPE = "ESSAY_GRADE";

export async function getUserEssayQuotaToday(
  userId: string,
  isAdmin: boolean
): Promise<AiEssayQuotaInfo> {
  const limit = parseAiDailyLimit();
  const { startIso, endIso } = getVietnamDayRangeUtc();
  const admin = createSupabaseAdminClient();

  // Dùng truy vấn GET thay vì head: true để PostgREST luôn trả đầy đủ JSON lỗi (code, message, details, hint) nếu có sự cố
  const { data, count, error, status, statusText } = await admin
    .from("ai_usage_logs")
    .select("id", { count: "exact" })
    .eq("user_id", userId)
    .eq("action_type", ESSAY_GRADE_ACTION_TYPE)
    .gte("created_at", startIso)
    .lt("created_at", endIso);

  if (error) {
    const errorPayload = {
      code: error.code ?? null,
      message: error.message ?? null,
      details: error.details ?? null,
      hint: error.hint ?? null,
      status,
      statusText,
    };
    const serialized = JSON.stringify(errorPayload);
    console.error("Supabase ai_usage_logs query failed:", serialized);
    throw new Error(
      `Không thể kiểm tra hạn mức AI trong ngày: ${serialized}`
    );
  }

  const usedToday =
    typeof count === "number" ? count : Array.isArray(data) ? data.length : 0;

  return evaluateEssayQuota(usedToday, limit, isAdmin).quota;
}
