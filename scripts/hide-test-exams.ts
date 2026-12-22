/**
 * Chuyển đề thử nghiệm sang BẢN NHÁP (is_published = false) — KHÔNG xóa dữ liệu.
 *
 *   npx tsx scripts/hide-test-exams.ts                  # chỉ liệt kê (dry-run, mặc định)
 *   npx tsx scripts/hide-test-exams.ts --apply          # thực sự ẩn các đề thử nghiệm
 *   npx tsx scripts/hide-test-exams.ts --apply --include-samples
 *        # ẩn thêm các đề "Đề mẫu 01" (id kết thúc -mau-01) vì chỉ có vài câu
 *
 * Đề thử nghiệm = tiêu đề chứa "[Đề mẫu test pipeline]" hoặc id kết thúc bằng "-test-2026".
 * Hoàn tác: đặt lại is_published = true trên /admin (nút Xuất bản).
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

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
  const apply = process.argv.includes("--apply");
  const includeSamples = process.argv.includes("--include-samples");

  loadEnv(".env.local");
  loadEnv(".env");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Thiếu biến môi trường Supabase.");
  const admin = createClient(url, key, { auth: { persistSession: false } });

  const { data, error } = await admin
    .from("exams")
    .select("id,title,is_published")
    .eq("is_published", true);
  if (error) throw new Error(error.message);

  const targets = (data ?? []).filter(
    (r) =>
      r.title.includes("[Đề mẫu test pipeline]") ||
      /-test-2026$/.test(r.id) ||
      (includeSamples && /-mau-01$/.test(r.id))
  );

  console.log(`${apply ? "ĐANG ẨN" : "DRY-RUN — sẽ ẩn"} ${targets.length} đề:`);
  for (const t of targets) console.log(` - ${t.id} | ${t.title}`);

  if (!apply || targets.length === 0) {
    if (!apply) console.log("\nThêm --apply để thực hiện.");
    return;
  }

  const { error: updErr } = await admin
    .from("exams")
    .update({ is_published: false })
    .in(
      "id",
      targets.map((t) => t.id)
    );
  if (updErr) throw new Error(updErr.message);
  console.log("\nĐã chuyển sang bản nháp.");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
