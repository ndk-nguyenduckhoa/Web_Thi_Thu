import { notFound, redirect } from "next/navigation";
import { ResultView } from "@/components/ResultView";
import { getUserEssayQuotaToday } from "@/lib/ai-quota";
import { getCurrentUser } from "@/lib/auth";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import type {
  AiEssayQuotaInfo,
  AttemptEssayGradingResult,
  GradeExamResult,
} from "@/types/exam";

export const dynamic = "force-dynamic";

interface AttemptDetailPageProps {
  params: Promise<{ attemptId: string }>;
}

interface StoredEssayImageRef {
  questionId: string;
  path: string;
  fileName?: string | null;
}

export default async function AttemptDetailPage({
  params,
}: AttemptDetailPageProps) {
  const { attemptId } = await params;
  const user = await getCurrentUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/history/${attemptId}`)}`);
  }

  if (!isSupabaseAdminConfigured()) {
    notFound();
  }

  if (!/^[0-9a-fA-F-]{36}$/.test(attemptId)) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data: attempt, error } = await admin
    .from("attempts")
    .select("id, user_id, exam_id, duration_seconds, result_json, essay_image_urls, essay_grading_json")
    .eq("id", attemptId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !attempt || !attempt.result_json) {
    notFound();
  }

  const rawResult = attempt.result_json as GradeExamResult;
  const refs = Array.isArray(attempt.essay_image_urls)
    ? (attempt.essay_image_urls as StoredEssayImageRef[])
    : [];

  const refByQuestionId = new Map<string, StoredEssayImageRef>();
  for (const ref of refs) {
    if (ref && typeof ref.questionId === "string" && typeof ref.path === "string") {
      refByQuestionId.set(ref.questionId, ref);
    }
  }

  const hydratedEssayItems = await Promise.all(
    (rawResult.essayItems ?? []).map(async (item) => {
      const storagePath =
        item.userAnswer?.imageStoragePath ??
        refByQuestionId.get(item.questionId)?.path ??
        null;

      if (!storagePath) {
        return item;
      }

      const { data: signed } = await admin.storage
        .from("essay-uploads")
        .createSignedUrl(storagePath, 3600);

      return {
        ...item,
        userAnswer: {
          ...item.userAnswer,
          imageStoragePath: storagePath,
          imageDataUrl: signed?.signedUrl ?? item.userAnswer?.imageDataUrl ?? null,
        },
      };
    })
  );

  const hydratedResult: GradeExamResult = {
    ...rawResult,
    essayItems: hydratedEssayItems,
  };

  const savedEssayGrading =
    (attempt.essay_grading_json as AttemptEssayGradingResult | null) ?? null;

  let initialAiQuota: AiEssayQuotaInfo | null = null;
  if (hydratedResult.hasEssay && !savedEssayGrading) {
    try {
      initialAiQuota = await getUserEssayQuotaToday(user.id, user.isAdmin);
    } catch {
      initialAiQuota = null;
    }
  }

  return (
    <ResultView
      result={hydratedResult}
      attemptId={attempt.id as string}
      saved={true}
      isAuthenticated={true}
      initialEssayGrading={savedEssayGrading}
      initialAiQuota={initialAiQuota}
      durationSeconds={
        typeof attempt.duration_seconds === "number" ? attempt.duration_seconds : null
      }
      backHref="/history"
      backLabel="Lịch sử thi"
      retakeHref={`/exam/${hydratedResult.examId}`}
    />
  );
}
