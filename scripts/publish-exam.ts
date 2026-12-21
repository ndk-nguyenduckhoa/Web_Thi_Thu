import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { validateExamPayload } from "../src/lib/exam-validator";

function loadEnvFile(filename: string) {
  const fullPath = path.join(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;

  const content = fs.readFileSync(fullPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parseCliArgs(argv: string[]): {
  filePath: string;
  isPublished: boolean;
} {
  let filePath = "";
  let isPublished = false; // Mặc định luôn là Bản nháp để chủ web duyệt trên /admin

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--file" && argv[i + 1]) {
      filePath = argv[i + 1];
      i++;
    } else if (arg.startsWith("--file=")) {
      filePath = arg.slice("--file=".length);
    } else if (arg === "--publish") {
      isPublished = true;
    } else if (arg === "--draft") {
      isPublished = false;
    }
  }

  return { filePath, isPublished };
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const { filePath, isPublished } = parseCliArgs(process.argv.slice(2));
  if (!filePath) {
    console.error(
      "Cách dùng: npm run publish-exam -- --file <duong-dan-json> [--draft | --publish]"
    );
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`Không tìm thấy file JSON đề thi: ${resolvedPath}`);
    process.exit(1);
  }

  const rawText = fs.readFileSync(resolvedPath, "utf-8");
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (err) {
    console.error(
      `File JSON sai cú pháp (${resolvedPath}):`,
      err instanceof Error ? err.message : err
    );
    process.exit(1);
  }

  const validation = validateExamPayload(parsedJson);
  if (!validation.success) {
    console.error("File JSON không đạt kiểm tra Zod theo docs/EXAM_SCHEMA.json:");
    for (const err of validation.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Thiếu biến môi trường NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local."
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const exam = validation.data;
  const { error } = await supabase.from("exams").upsert(
    {
      id: exam.id,
      title: exam.title,
      exam_type: exam.examType,
      subject: exam.subject,
      source_type: exam.sourceType ?? null,
      source_label: exam.sourceLabel ?? null,
      duration_minutes: exam.durationMinutes,
      lock_objective_on_essay: Boolean(exam.lockObjectiveOnEssay),
      is_published: isPublished,
      payload_json: exam,
    },
    { onConflict: "id" }
  );

  if (error) {
    console.error(
      `Lỗi khi đẩy đề "${exam.id}" lên Supabase:`,
      JSON.stringify({
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      })
    );
    process.exit(1);
  }

  const statusTag = isPublished
    ? "[ĐÃ XUẤT BẢN]"
    : "[BẢN NHÁP - SẴN SÀNG DUYỆT TRÊN /admin]";

  console.log(`✓ Đã kiểm tra Zod & lưu thành công đề "${exam.id}" (${exam.title})`);
  console.log(`  Trạng thái trên web: ${statusTag}`);
}

main().catch((err) => {
  console.error("Lỗi không mong muốn trong publish-exam:", err);
  process.exit(1);
});
