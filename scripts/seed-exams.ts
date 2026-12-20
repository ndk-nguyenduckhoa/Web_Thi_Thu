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

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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

  const samplesDir = path.join(process.cwd(), "data", "samples");
  if (!fs.existsSync(samplesDir)) {
    console.error(`Không tìm thấy thư mục đề mẫu: ${samplesDir}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(samplesDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    console.warn("Không có file JSON nào trong data/samples/.");
    return;
  }

  console.log(`Đang nạp ${files.length} bộ đề mẫu lên Supabase...`);

  for (const file of files) {
    const fullPath = path.join(samplesDir, file);
    const rawText = fs.readFileSync(fullPath, "utf-8");
    const parsedJson: unknown = JSON.parse(rawText);

    const validation = validateExamPayload(parsedJson);
    if (!validation.success) {
      console.error(`File ${file} không hợp lệ theo EXAM_SCHEMA.json:`);
      for (const err of validation.errors) {
        console.error(`  - ${err}`);
      }
      process.exit(1);
    }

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
        is_published: true,
        payload_json: exam,
      },
      { onConflict: "id" }
    );

    if (error) {
      console.error(`Lỗi khi nạp đề "${exam.id}" (${file}):`, error.message);
      process.exit(1);
    }

    console.log(`  ✓ Đã nạp thành công: ${exam.id} — ${exam.title}`);
  }

  console.log("Hoàn tất nạp toàn bộ đề mẫu lên Supabase!");
}

main().catch((err) => {
  console.error("Lỗi không mong muốn khi chạy seed:", err);
  process.exit(1);
});
