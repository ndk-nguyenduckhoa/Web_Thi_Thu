/**
 * Liệt kê (CHỈ ĐỌC) toàn bộ đề trên Supabase để rà soát đề thử nghiệm / thiếu câu.
 * Chạy: npx tsx scripts/list-exams.ts
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { countExamQuestions } from "../src/lib/exams";

function loadEnv(filename: string) {
  const p = path.join(process.cwd(), filename);
  if (!fs.existsSync(p)) return;
  for (const raw of fs.readFileSync(p, "utf-8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

async function main() {
  loadEnv(".env.local");
  loadEnv(".env");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Thiếu biến môi trường Supabase.");
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await admin
    .from("exams")
    .select("id,title,exam_type,subject,is_published,payload_json")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  for (const r of data ?? []) {
    const c = countExamQuestions(r.payload_json);
    console.log(
      [r.is_published ? "PUB  " : "DRAFT", r.exam_type, r.subject, `${c.questionCount}câu`, r.id, "|", r.title].join(" ")
    );
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
