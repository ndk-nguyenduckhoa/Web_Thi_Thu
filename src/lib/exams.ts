import fs from "fs";
import path from "path";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import type {
  AdminExamRecord,
  ClientEssayQuestion,
  ClientExam,
  ClientExamQuestion,
  ClientExamSection,
  ClientMcqQuestion,
  ClientPassageGroupQuestion,
  ClientShortAnswerQuestion,
  ClientSubQuestion,
  ClientTrueFalseQuestion,
  Exam,
  ExamQuestion,
  ExamSummary,
  ExamType,
  SourceType,
  SubQuestion,
  SubjectCode,
} from "@/types/exam";

const SAMPLES_DIR = path.join(process.cwd(), "data", "samples");

function sanitizeSubQuestion(q: SubQuestion): ClientSubQuestion {
  switch (q.type) {
    case "mcq": {
      const sanitized: ClientMcqQuestion = {
        id: q.id,
        number: q.number,
        type: "mcq",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        options: [...q.options],
        points: q.points,
      };
      return sanitized;
    }
    case "true_false": {
      const sanitized: ClientTrueFalseQuestion = {
        id: q.id,
        number: q.number,
        type: "true_false",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        statements: q.statements.map((st) => ({
          id: st.id,
          content: st.content,
        })),
      };
      return sanitized;
    }
    case "short_answer": {
      const sanitized: ClientShortAnswerQuestion = {
        id: q.id,
        number: q.number,
        type: "short_answer",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        maxLength: q.maxLength ?? 4,
        points: q.points,
      };
      return sanitized;
    }
  }
}

function sanitizeQuestion(q: ExamQuestion): ClientExamQuestion {
  switch (q.type) {
    case "mcq":
    case "true_false":
    case "short_answer":
      return sanitizeSubQuestion(q);
    case "passage_group": {
      const sanitized: ClientPassageGroupQuestion = {
        id: q.id,
        type: "passage_group",
        ...(q.title !== undefined ? { title: q.title } : {}),
        passage: q.passage,
        imageUrl: q.imageUrl ?? null,
        subQuestions: q.subQuestions.map((sub) => sanitizeSubQuestion(sub)),
      };
      return sanitized;
    }
    case "essay": {
      const sanitized: ClientEssayQuestion = {
        id: q.id,
        number: q.number,
        type: "essay",
        content: q.content,
        imageUrl: q.imageUrl ?? null,
        allowTextInput: q.allowTextInput ?? true,
        allowImageUpload: q.allowImageUpload ?? true,
        maxPoints: q.maxPoints,
      };
      return sanitized;
    }
  }
}

/**
 * Loại bỏ tuyệt đối mọi trường nhạy cảm (answer, acceptedAnswers, explanation, rubric, sampleAnswer)
 * ở mọi cấp lồng nhau trước khi gửi đề thi về phía client.
 */
export function sanitizeExamForClient(exam: Exam): ClientExam {
  const sections: ClientExamSection[] = exam.sections.map((section) => ({
    id: section.id,
    title: section.title,
    ...(section.description !== undefined ? { description: section.description } : {}),
    phase: section.phase,
    questions: section.questions.map((q) => sanitizeQuestion(q)),
  }));

  return {
    id: exam.id,
    title: exam.title,
    examType: exam.examType,
    subject: exam.subject,
    ...(exam.sourceType !== undefined ? { sourceType: exam.sourceType } : {}),
    ...(exam.sourceLabel !== undefined ? { sourceLabel: exam.sourceLabel } : {}),
    durationMinutes: exam.durationMinutes,
    lockObjectiveOnEssay: Boolean(exam.lockObjectiveOnEssay),
    sections,
  };
}

export function countExamQuestions(exam: Exam): {
  questionCount: number;
  objectiveCount: number;
  essayCount: number;
} {
  let objectiveCount = 0;
  let essayCount = 0;

  for (const section of exam.sections) {
    for (const q of section.questions) {
      if (q.type === "passage_group") {
        objectiveCount += q.subQuestions.length;
      } else if (q.type === "essay") {
        essayCount += 1;
      } else {
        objectiveCount += 1;
      }
    }
  }

  return {
    questionCount: objectiveCount + essayCount,
    objectiveCount,
    essayCount,
  };
}

export function toExamSummary(exam: Exam): ExamSummary {
  const counts = countExamQuestions(exam);
  return {
    id: exam.id,
    title: exam.title,
    examType: exam.examType,
    subject: exam.subject,
    sourceType: exam.sourceType,
    sourceLabel: exam.sourceLabel,
    durationMinutes: exam.durationMinutes,
    lockObjectiveOnEssay: Boolean(exam.lockObjectiveOnEssay),
    questionCount: counts.questionCount,
    objectiveCount: counts.objectiveCount,
    essayCount: counts.essayCount,
    hasEssay: counts.essayCount > 0,
    sectionCount: exam.sections.length,
  };
}

// ============================================================
// Local file loaders (giữ tương thích cho unit test Pha 1 & fallback khi chưa cấu hình .env.local)
// ============================================================

function loadAllRawExams(): Exam[] {
  if (!fs.existsSync(SAMPLES_DIR)) {
    return [];
  }

  const files = fs
    .readdirSync(SAMPLES_DIR)
    .filter((file) => file.endsWith(".json"))
    .sort();

  const exams: Exam[] = [];
  for (const file of files) {
    const filePath = path.join(SAMPLES_DIR, file);
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Exam;
    exams.push(parsed);
  }

  return exams;
}

export function getAllExamSummaries(): ExamSummary[] {
  return loadAllRawExams().map(toExamSummary);
}

export function getExamById(id: string): Exam | null {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return null;
  }

  const directPath = path.join(SAMPLES_DIR, `${id}.json`);
  if (fs.existsSync(directPath)) {
    const raw = fs.readFileSync(directPath, "utf-8");
    const parsed = JSON.parse(raw) as Exam;
    if (parsed.id === id) {
      return parsed;
    }
  }

  const all = loadAllRawExams();
  return all.find((exam) => exam.id === id) ?? null;
}

// ============================================================
// Phase 2: Supabase Server Repository (service_role only — NEVER exposed to client)
// ============================================================

interface SupabaseExamRow {
  id: string;
  title: string;
  exam_type: ExamType;
  subject: SubjectCode;
  source_type: SourceType | null;
  source_label: string | null;
  duration_minutes: number;
  lock_objective_on_essay: boolean;
  is_published: boolean;
  payload_json: Exam;
  created_at: string;
  updated_at: string;
}

function rowToExamSummary(row: SupabaseExamRow): ExamSummary {
  const counts = countExamQuestions(row.payload_json);
  return {
    id: row.id,
    title: row.title,
    examType: row.exam_type,
    subject: row.subject,
    sourceType: row.source_type ?? undefined,
    sourceLabel: row.source_label ?? undefined,
    durationMinutes: row.duration_minutes,
    lockObjectiveOnEssay: Boolean(row.lock_objective_on_essay),
    questionCount: counts.questionCount,
    objectiveCount: counts.objectiveCount,
    essayCount: counts.essayCount,
    hasEssay: counts.essayCount > 0,
    sectionCount: row.payload_json?.sections?.length ?? 0,
  };
}

function rowToAdminExamRecord(row: SupabaseExamRow): AdminExamRecord {
  return {
    ...rowToExamSummary(row),
    isPublished: Boolean(row.is_published),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchPublishedExamSummaries(): Promise<{
  exams: ExamSummary[];
  source: "supabase" | "local";
  notice?: string;
}> {
  if (!isSupabaseAdminConfigured()) {
    return {
      exams: getAllExamSummaries(),
      source: "local",
      notice:
        "Chưa cấu hình biến môi trường Supabase (.env.local). Hệ thống đang hiển thị tạm 3 đề mẫu cục bộ.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("exams")
    .select(
      "id, title, exam_type, subject, source_type, source_label, duration_minutes, lock_objective_on_essay, is_published, payload_json, created_at, updated_at"
    )
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Không thể đọc danh sách đề từ Supabase: ${error.message}`);
  }

  const rows = (data ?? []) as SupabaseExamRow[];
  // Chỉ trả metadata đã tính toán — tuyệt đối không lộ payload_json ra ngoài
  return {
    exams: rows.map(rowToExamSummary),
    source: "supabase",
  };
}

export async function fetchExamPayloadById(
  id: string,
  options?: { includeUnpublished?: boolean }
): Promise<Exam | null> {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return null;
  }

  if (!isSupabaseAdminConfigured()) {
    return getExamById(id);
  }

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("exams")
    .select("payload_json, is_published")
    .eq("id", id);

  if (!options?.includeUnpublished) {
    query = query.eq("is_published", true);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new Error(`Không thể tải đề thi từ Supabase: ${error.message}`);
  }

  if (!data || !data.payload_json) {
    return null;
  }

  return data.payload_json as Exam;
}

export async function fetchAllExamsForAdmin(): Promise<AdminExamRecord[]> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("exams")
    .select(
      "id, title, exam_type, subject, source_type, source_label, duration_minutes, lock_objective_on_essay, is_published, payload_json, created_at, updated_at"
    )
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error(`Không thể tải danh sách đề quản trị: ${error.message}`);
  }

  const rows = (data ?? []) as SupabaseExamRow[];
  return rows.map(rowToAdminExamRecord);
}

export async function fetchExamWithMetaForAdmin(
  id: string
): Promise<{ exam: Exam; isPublished: boolean } | null> {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return null;
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("exams")
    .select("payload_json, is_published")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể đọc đề thi quản trị: ${error.message}`);
  }

  if (!data || !data.payload_json) {
    return null;
  }

  return {
    exam: data.payload_json as Exam,
    isPublished: Boolean(data.is_published),
  };
}

export async function upsertExamForAdmin(
  exam: Exam,
  options: { isPublished: boolean; createdBy?: string | null }
): Promise<AdminExamRecord> {
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("exams")
    .upsert(
      {
        id: exam.id,
        title: exam.title,
        exam_type: exam.examType,
        subject: exam.subject,
        source_type: exam.sourceType ?? null,
        source_label: exam.sourceLabel ?? null,
        duration_minutes: exam.durationMinutes,
        lock_objective_on_essay: Boolean(exam.lockObjectiveOnEssay),
        is_published: options.isPublished,
        payload_json: exam,
        ...(options.createdBy ? { created_by: options.createdBy } : {}),
      },
      { onConflict: "id" }
    )
    .select(
      "id, title, exam_type, subject, source_type, source_label, duration_minutes, lock_objective_on_essay, is_published, payload_json, created_at, updated_at"
    )
    .single();

  if (error || !data) {
    throw new Error(`Không thể lưu đề thi: ${error?.message ?? "Lỗi không xác định"}`);
  }

  return rowToAdminExamRecord(data as SupabaseExamRow);
}

export async function setExamPublishedForAdmin(
  id: string,
  isPublished: boolean
): Promise<AdminExamRecord> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("exams")
    .update({ is_published: isPublished })
    .eq("id", id)
    .select(
      "id, title, exam_type, subject, source_type, source_label, duration_minutes, lock_objective_on_essay, is_published, payload_json, created_at, updated_at"
    )
    .single();

  if (error || !data) {
    throw new Error(
      `Không thể cập nhật trạng thái xuất bản: ${error?.message ?? "Không tìm thấy đề"}`
    );
  }

  return rowToAdminExamRecord(data as SupabaseExamRow);
}

export async function deleteExamForAdmin(id: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("exams").delete().eq("id", id);

  if (error) {
    throw new Error(`Không thể xóa đề thi: ${error.message}`);
  }
}
