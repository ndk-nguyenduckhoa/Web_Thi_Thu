import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  AiEssayQuotaInfo,
  AttemptEssayGradingResult,
  EssayQuestion,
  EssayQuestionAiGrade,
  EssayRubricBreakdownItem,
  EssayUserAnswer,
  Exam,
  ExamAnswersMap,
  ExamType,
  SubjectCode,
} from "@/types/exam";

export const AI_ESSAY_DISCLAIMER =
  "Điểm tự luận do AI đối chiếu theo barem để tham khảo; kết quả chấm thực tế có thể chênh lệch so với giám khảo.";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_DAILY_LIMIT = 3;

const STEM_SUBJECTS = new Set<SubjectCode>([
  "TOAN",
  "LY",
  "HOA",
  "SINH",
  "TIN",
  "CONG_NGHE_CN",
  "CONG_NGHE_NN",
]);

function roundTo4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Chỉ lọc ra các câu hỏi có type === "essay" từ đề thi.
 * Tuyệt đối bỏ qua mcq, true_false, short_answer và passage_group.
 */
export function extractEssayQuestions(exam: Exam): EssayQuestion[] {
  const essays: EssayQuestion[] = [];
  for (const section of exam.sections) {
    for (const q of section.questions) {
      if (q.type === "essay") {
        essays.push(q);
      }
    }
  }
  return essays;
}

/**
 * Kẹp điểm trong đoạn [0, maxPoints] và làm tròn về bội số 0.25 gần nhất.
 */
export function normalizeEssayScore(rawScore: number, maxPoints: number): number {
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    return 0;
  }
  if (!Number.isFinite(rawScore) || rawScore <= 0) {
    return 0;
  }
  const clamped = Math.min(maxPoints, Math.max(0, rawScore));
  const rounded = Math.round(clamped * 4) / 4;
  return roundTo4(Math.min(maxPoints, Math.max(0, rounded)));
}

/**
 * Kiểm tra học sinh có thực sự nộp bài làm (gõ văn bản hoặc tải ảnh viết tay) không.
 */
export function hasEssaySubmission(
  answerText?: string | null,
  imagePaths?: ReadonlyArray<string | null | undefined> | null
): boolean {
  if (typeof answerText === "string" && answerText.trim().length > 0) {
    return true;
  }
  if (Array.isArray(imagePaths)) {
    return imagePaths.some(
      (p) => typeof p === "string" && p.trim().length > 0
    );
  }
  return false;
}

export function buildBlankEssayGrade(question: EssayQuestion): EssayQuestionAiGrade {
  return {
    questionId: question.id,
    number: question.number,
    estimatedScore: 0,
    maxPoints: roundTo4(question.maxPoints),
    rubricBreakdown: question.rubric.map((r) => ({
      step: r.step,
      maxPoints: roundTo4(r.points),
      awardedPoints: 0,
      status: "CHUA_DAT",
      comment: "Chưa có bài làm.",
    })),
    strengths: [],
    missingOrErrors: ["Bạn chưa nộp bài làm cho câu tự luận này."],
    overallFeedback: "Bạn chưa nộp bài làm cho câu tự luận này.",
    skippedNoSubmission: true,
  };
}

export function parseAiDailyLimit(
  raw: string | undefined = process.env.AI_ESSAY_DAILY_LIMIT
): number {
  if (!raw) return DEFAULT_DAILY_LIMIT;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_DAILY_LIMIT;
  }
  return parsed;
}

export function getGeminiModelName(
  raw: string | undefined = process.env.GEMINI_MODEL
): string {
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_GEMINI_MODEL;
}

/**
 * Tính khoảng đầu ngày và cuối ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7).
 */
export function getVietnamDayRangeUtc(now: Date = new Date()): {
  startIso: string;
  endIso: string;
} {
  const vnOffsetMs = 7 * 60 * 60 * 1000;
  const vnDate = new Date(now.getTime() + vnOffsetMs);
  const startUtcMs =
    Date.UTC(vnDate.getUTCFullYear(), vnDate.getUTCMonth(), vnDate.getUTCDate()) -
    vnOffsetMs;
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000;

  return {
    startIso: new Date(startUtcMs).toISOString(),
    endIso: new Date(endUtcMs).toISOString(),
  };
}

/**
 * Kiểm tra quyền chấm theo hạn mức ngày. Admin được miễn giới hạn.
 */
export function evaluateEssayQuota(
  usedToday: number,
  limit: number,
  isAdmin: boolean
): { allowed: boolean; quota: AiEssayQuotaInfo } {
  const safeUsed = Math.max(0, Math.floor(usedToday));
  const safeLimit = Math.max(1, Math.floor(limit));
  const remaining = Math.max(0, safeLimit - safeUsed);

  return {
    allowed: isAdmin || safeUsed < safeLimit,
    quota: {
      limit: safeLimit,
      usedToday: safeUsed,
      remaining,
      isAdmin,
    },
  };
}

export function buildSubjectGradingSystemInstruction(
  subject: SubjectCode,
  examType: ExamType
): string {
  const examLabel =
    examType === "SPT"
      ? "Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT 2027)"
      : "Tốt nghiệp THPT (GDPT 2018)";

  if (STEM_SUBJECTS.has(subject)) {
    return [
      `Bạn là giám khảo chấm thi tự luận môn ${subject} kỳ thi ${examLabel}.`,
      "Quy tắc chấm BẮT BUỘC cho nhóm môn Toán / Khoa học tự nhiên:",
      "1. Đọc thật kỹ cả văn bản học sinh gõ và hình ảnh bài viết tay (chữ viết, ký hiệu, dấu âm/dương, phân số, số mũ, điều kiện xác định).",
      "2. Chấm chặt theo từng bước lập luận trong bảng Barem (rubric): kiểm tra điều kiện xác định, công thức, phép biến đổi trung gian và kết luận cuối cùng.",
      "3. Nếu học sinh trình bày theo cách giải khác đáp án mẫu nhưng hoàn toàn hợp lệ về mặt toán học/khoa học và đi đến kết quả đúng, VẪN cho điểm tương đương theo các mốc điểm trong barem.",
      "4. Nếu học sinh sai ở bước đầu dẫn tới kết quả sai, chỉ cho điểm các bước/ý đúng độc lập trước chỗ sai, giải thích rõ sai ở đâu.",
      "5. Điểm từng ý không được vượt quá điểm tối đa của ý đó; tổng điểm ước lượng không được vượt quá maxPoints và là bội số của 0.25.",
      "6. Toàn bộ nhận xét viết bằng tiếng Việt súc tích, rõ ràng, thân thiện; dùng ký hiệu LaTeX $...$ khi nhắc đến công thức.",
      "7. Chỉ trả về đúng JSON khớp schema, không thêm văn bản thừa.",
    ].join("\n");
  }

  return [
    `Bạn là giám khảo chấm thi tự luận môn ${subject} kỳ thi ${examLabel}.`,
    "Quy tắc chấm BẮT BUỘC cho nhóm môn Ngữ văn / Khoa học xã hội:",
    "1. Đọc kỹ cả văn bản học sinh gõ và hình ảnh bài viết tay (nếu có).",
    "2. Đối chiếu từng ý chính trong bảng Barem (rubric): kiểm tra mức độ đầy đủ luận điểm, dẫn chứng xác thực, bố cục mạch lạc và khả năng diễn đạt.",
    "3. Chỉ ghi nhận ĐẠT (DAT) khi đủ ý và lập luận thuyết phục; MỘT PHẦN (MOT_PHAN) khi chạm ý nhưng còn sơ sài hoặc thiếu dẫn chứng; CHƯA ĐẠT (CHUA_DAT) khi bỏ sót hoặc lạc đề.",
    "4. Điểm từng ý không được vượt quá điểm tối đa của ý đó; tổng điểm ước lượng không được vượt quá maxPoints và là bội số của 0.25.",
    "5. Toàn bộ nhận xét viết bằng tiếng Việt rõ ràng, khách quan, mang tính xây dựng.",
    "6. Chỉ trả về đúng JSON khớp schema, không thêm văn bản thừa.",
  ].join("\n");
}

const AiRubricBreakdownSchema = z.object({
  step: z.string(),
  maxPoints: z.number(),
  awardedPoints: z.number(),
  status: z.enum(["DAT", "MOT_PHAN", "CHUA_DAT"]),
  comment: z.string(),
});

const AiSingleEssayResponseSchema = z.object({
  questionId: z.string(),
  estimatedScore: z.number(),
  maxPoints: z.number(),
  rubricBreakdown: z.array(AiRubricBreakdownSchema),
  strengths: z.array(z.string()),
  missingOrErrors: z.array(z.string()),
  overallFeedback: z.string(),
});

const GEMINI_ESSAY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    "questionId",
    "estimatedScore",
    "maxPoints",
    "rubricBreakdown",
    "strengths",
    "missingOrErrors",
    "overallFeedback",
  ],
  properties: {
    questionId: { type: Type.STRING },
    estimatedScore: { type: Type.NUMBER },
    maxPoints: { type: Type.NUMBER },
    rubricBreakdown: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ["step", "maxPoints", "awardedPoints", "status", "comment"],
        properties: {
          step: { type: Type.STRING },
          maxPoints: { type: Type.NUMBER },
          awardedPoints: { type: Type.NUMBER },
          status: {
            type: Type.STRING,
            enum: ["DAT", "MOT_PHAN", "CHUA_DAT"],
          },
          comment: { type: Type.STRING },
        },
      },
    },
    strengths: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    missingOrErrors: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    overallFeedback: { type: Type.STRING },
  },
};

export interface DownloadedImageInlineData {
  mimeType: string;
  base64Data: string;
}

export interface GradeEssayQuestionInput {
  subject: SubjectCode;
  examType: ExamType;
  question: EssayQuestion;
  answerText?: string | null;
  imagePaths?: string[];
  model?: string;
}

function guessMimeTypeFromPath(storagePath: string): string {
  const lower = storagePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "image/webp";
}

async function downloadEssayImagesFromStorage(
  imagePaths: string[]
): Promise<DownloadedImageInlineData[]> {
  if (imagePaths.length === 0) return [];
  const admin = createSupabaseAdminClient();
  const images: DownloadedImageInlineData[] = [];

  for (const rawPath of imagePaths) {
    const trimmed = rawPath.trim();
    if (!trimmed) continue;

    const { data, error } = await admin.storage
      .from("essay-uploads")
      .download(trimmed);

    if (error || !data) {
      console.error(`Failed to download essay image "${trimmed}":`, error);
      continue;
    }

    const arrayBuffer = await data.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = data.type || guessMimeTypeFromPath(trimmed);

    images.push({ mimeType, base64Data });
  }

  return images;
}

export async function gradeEssayQuestionWithAI(
  input: GradeEssayQuestionInput,
  deps?: {
    downloadImages?: (paths: string[]) => Promise<DownloadedImageInlineData[]>;
  }
): Promise<EssayQuestionAiGrade> {
  if (typeof window !== "undefined") {
    throw new Error(
      "LỖI BẢO MẬT: Không được phép gọi Gemini AI chấm bài từ trình duyệt!"
    );
  }

  const { subject, examType, question, answerText = "", imagePaths = [] } = input;

  // Nếu học sinh bỏ trắng hoàn toàn -> trả 0 điểm ngay, KHÔNG gọi Gemini
  if (!hasEssaySubmission(answerText, imagePaths)) {
    return buildBlankEssayGrade(question);
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Máy chủ chưa cấu hình biến môi trường GEMINI_API_KEY để chấm tự luận."
    );
  }

  const model = input.model ?? getGeminiModelName();
  const downloader = deps?.downloadImages ?? downloadEssayImagesFromStorage;
  const downloadedImages = await downloader(imagePaths);

  // Nếu học sinh chỉ gửi đường dẫn ảnh nhưng không tải được ảnh nào và cũng không có văn bản
  if (!hasEssaySubmission(answerText, []) && downloadedImages.length === 0) {
    throw new Error(
      "Không thể đọc ảnh bài viết tay đã tải lên từ hệ thống lưu trữ. Vui lòng thử lại."
    );
  }

  const rubricText = question.rubric
    .map((item, idx) => `${idx + 1}. [${item.points} điểm] ${item.step}`)
    .join("\n");

  const userPrompt = [
    `Mã câu hỏi (questionId): ${question.id}`,
    `Câu số: ${question.number}`,
    `Điểm tối đa (maxPoints): ${question.maxPoints}`,
    "",
    "=== ĐỀ BÀI ===",
    question.content,
    "",
    "=== BAREM CHẤM ĐIỂM CHÍNH THỨC ===",
    rubricText,
    "",
    "=== ĐÁP ÁN MẪU THAM KHẢO ===",
    question.sampleAnswer,
    "",
    "=== BÀI LÀM VĂN BẢN CỦA HỌC SINH ===",
    answerText && answerText.trim().length > 0
      ? answerText.trim()
      : "(Học sinh không gõ văn bản — hãy đọc bài làm từ ảnh viết tay đính kèm)",
    "",
    downloadedImages.length > 0
      ? `(Kèm theo ${downloadedImages.length} ảnh chụp bài viết tay của học sinh ngay bên dưới)`
      : "(Không có ảnh đính kèm)",
    "",
    "Hãy chấm bài theo đúng từng ý trong BAREM CHẤM ĐIỂM CHÍNH THỨC và trả về JSON theo đúng schema.",
  ].join("\n");

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: userPrompt }];

  for (const img of downloadedImages) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64Data,
      },
    });
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: buildSubjectGradingSystemInstruction(subject, examType),
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: GEMINI_ESSAY_RESPONSE_SCHEMA,
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("Gemini không trả về dữ liệu chấm bài. Vui lòng thử lại.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error("Phản hồi từ AI không đúng định dạng JSON. Vui lòng thử lại.");
  }

  const validated = AiSingleEssayResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error("Phản hồi từ AI thiếu trường dữ liệu bắt buộc theo chuẩn.");
  }

  const aiData = validated.data;

  // Chuẩn hóa điểm từng ý barem dựa trên rubric gốc từ server (không bao giờ tin maxPoints tự chế)
  const normalizedBreakdown: EssayRubricBreakdownItem[] = question.rubric.map(
    (officialItem, idx) => {
      const matched = aiData.rubricBreakdown[idx];
      const awarded = matched
        ? normalizeEssayScore(matched.awardedPoints, officialItem.points)
        : 0;
      const status =
        matched?.status ??
        (awarded >= officialItem.points
          ? "DAT"
          : awarded > 0
          ? "MOT_PHAN"
          : "CHUA_DAT");

      return {
        step: officialItem.step,
        maxPoints: roundTo4(officialItem.points),
        awardedPoints: awarded,
        status,
        comment: matched?.comment?.trim() || "Không có nhận xét chi tiết.",
      };
    }
  );

  // Ưu tiên tính tổng từ breakdown đã chuẩn hóa nếu khớp hợp lý, sau đó kẹp & làm tròn bội số 0.25
  const breakdownSum = normalizedBreakdown.reduce(
    (sum, item) => sum + item.awardedPoints,
    0
  );
  const rawScoreToNormalize =
    normalizedBreakdown.length > 0 && breakdownSum <= question.maxPoints
      ? breakdownSum
      : aiData.estimatedScore;

  const estimatedScore = normalizeEssayScore(rawScoreToNormalize, question.maxPoints);

  return {
    questionId: question.id,
    number: question.number,
    estimatedScore,
    maxPoints: roundTo4(question.maxPoints),
    rubricBreakdown: normalizedBreakdown,
    strengths: aiData.strengths.filter((s) => s.trim().length > 0),
    missingOrErrors: aiData.missingOrErrors.filter((s) => s.trim().length > 0),
    overallFeedback:
      aiData.overallFeedback.trim() ||
      "AI đã đối chiếu bài làm của bạn với barem chính thức.",
    skippedNoSubmission: false,
  };
}

// ============================================================
// Orchestrator cho POST /api/attempts/[attemptId]/grade-essay
// (Tách thành hàm thuần tiêm phụ thuộc để unit test kiểm chứng cache, quota, blank)
// ============================================================

export interface StoredEssayImageRef {
  questionId: string;
  path: string;
  fileName?: string | null;
}

export interface OrchestrateEssayGradingParams {
  exam: Exam;
  answers: ExamAnswersMap;
  essayImageRefs: StoredEssayImageRef[];
  cachedGrading: AttemptEssayGradingResult | null;
  usedToday: number;
  dailyLimit: number;
  isAdmin: boolean;
  model?: string;
  gradeQuestionFn?: (
    input: GradeEssayQuestionInput
  ) => Promise<EssayQuestionAiGrade>;
}

export type OrchestrateEssayGradingOutcome =
  | {
      status: "cached";
      grading: AttemptEssayGradingResult;
      shouldPersist: false;
      shouldLogUsage: false;
    }
  | {
      status: "no_essay_in_exam";
      error: string;
    }
  | {
      status: "quota_exceeded";
      error: string;
      quota: AiEssayQuotaInfo;
    }
  | {
      status: "graded_blank";
      grading: AttemptEssayGradingResult;
      shouldPersist: true;
      shouldLogUsage: false;
    }
  | {
      status: "graded_ai";
      grading: AttemptEssayGradingResult;
      shouldPersist: true;
      shouldLogUsage: true;
    };

function extractStudentEssayInput(
  questionId: string,
  answers: ExamAnswersMap,
  essayImageRefs: StoredEssayImageRef[]
): { text: string; imagePaths: string[] } {
  const raw = answers[questionId];
  let text = "";
  const pathSet = new Set<string>();

  if (typeof raw === "string") {
    text = raw;
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as EssayUserAnswer;
    if (typeof obj.text === "string") {
      text = obj.text;
    }
    if (typeof obj.imageStoragePath === "string" && obj.imageStoragePath.trim()) {
      pathSet.add(obj.imageStoragePath.trim());
    }
  }

  for (const ref of essayImageRefs) {
    if (ref.questionId === questionId && typeof ref.path === "string" && ref.path.trim()) {
      pathSet.add(ref.path.trim());
    }
  }

  return {
    text,
    imagePaths: Array.from(pathSet),
  };
}

export async function orchestrateAttemptEssayGrading(
  params: OrchestrateEssayGradingParams
): Promise<OrchestrateEssayGradingOutcome> {
  // 1. Cache hit -> trả về ngay, KHÔNG gọi Gemini, KHÔNG trừ lượt
  if (params.cachedGrading) {
    return {
      status: "cached",
      grading: params.cachedGrading,
      shouldPersist: false,
      shouldLogUsage: false,
    };
  }

  // 2. Chỉ lấy câu type === "essay" từ đề gốc trên server
  const essayQuestions = extractEssayQuestions(params.exam);
  if (essayQuestions.length === 0) {
    return {
      status: "no_essay_in_exam",
      error: "Đề thi này không có phần tự luận.",
    };
  }

  const submissions = essayQuestions.map((question) => {
    const input = extractStudentEssayInput(
      question.id,
      params.answers,
      params.essayImageRefs
    );
    return {
      question,
      text: input.text,
      imagePaths: input.imagePaths,
      hasSubmission: hasEssaySubmission(input.text, input.imagePaths),
    };
  });

  const model = params.model ?? getGeminiModelName();
  const totalMaxScore = roundTo4(
    essayQuestions.reduce((sum, q) => sum + q.maxPoints, 0)
  );

  // 3. Nếu học sinh bỏ trắng toàn bộ phần tự luận -> lưu 0 điểm ngay, KHÔNG gọi Gemini, KHÔNG trừ lượt
  const anySubmitted = submissions.some((s) => s.hasSubmission);
  if (!anySubmitted) {
    const blankQuestions = essayQuestions.map(buildBlankEssayGrade);
    return {
      status: "graded_blank",
      grading: {
        examId: params.exam.id,
        totalEstimatedScore: 0,
        totalMaxScore,
        gradedAt: new Date().toISOString(),
        model: "no-submission",
        disclaimer: AI_ESSAY_DISCLAIMER,
        questions: blankQuestions,
      },
      shouldPersist: true,
      shouldLogUsage: false,
    };
  }

  // 4. Kiểm tra hạn mức lượt/ngày (Admin miễn giới hạn)
  const quotaCheck = evaluateEssayQuota(
    params.usedToday,
    params.dailyLimit,
    params.isAdmin
  );
  if (!quotaCheck.allowed) {
    return {
      status: "quota_exceeded",
      error: `Bạn đã dùng hết ${quotaCheck.quota.usedToday}/${quotaCheck.quota.limit} lượt AI chấm tự luận trong hôm nay. Hãy đối chiếu trực tiếp với Barem và Đáp án mẫu bên dưới nhé!`,
      quota: quotaCheck.quota,
    };
  }

  // 5. Gọi Gemini cho từng câu có bài làm; câu bỏ trắng trả 0 điểm luôn không tốn token
  const gradeFn = params.gradeQuestionFn ?? gradeEssayQuestionWithAI;
  const gradedQuestions: EssayQuestionAiGrade[] = [];

  for (const sub of submissions) {
    if (!sub.hasSubmission) {
      gradedQuestions.push(buildBlankEssayGrade(sub.question));
      continue;
    }

    const graded = await gradeFn({
      subject: params.exam.subject,
      examType: params.exam.examType,
      question: sub.question,
      answerText: sub.text,
      imagePaths: sub.imagePaths,
      model,
    });
    gradedQuestions.push(graded);
  }

  const totalEstimatedScore = roundTo4(
    gradedQuestions.reduce((sum, q) => sum + q.estimatedScore, 0)
  );

  return {
    status: "graded_ai",
    grading: {
      examId: params.exam.id,
      totalEstimatedScore: Math.min(totalMaxScore, totalEstimatedScore),
      totalMaxScore,
      gradedAt: new Date().toISOString(),
      model,
      disclaimer: AI_ESSAY_DISCLAIMER,
      questions: gradedQuestions,
    },
    shouldPersist: true,
    shouldLogUsage: true,
  };
}
