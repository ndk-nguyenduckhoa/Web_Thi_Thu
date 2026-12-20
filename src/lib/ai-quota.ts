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

  const { count, error } = await admin
    .from("ai_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("action_type", ESSAY_GRADE_ACTION_TYPE)
    .gte("created_at", startIso)
    .lt("created_at", endIso);

  if (error) {
    throw new Error(`Không thể kiểm tra hạn mức AI trong ngày: ${error.message}`);
  }

  return evaluateEssayQuota(count ?? 0, limit, isAdmin).quota;
}
