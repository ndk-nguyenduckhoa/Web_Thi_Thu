import type { ExamType } from "@/types/exam";

/**
 * Chuẩn hóa nhãn hiển thị (chỉ tầng UI, KHÔNG sửa dữ liệu gốc):
 *  - "THPT 2018", "THPT (GDPT 2018)", "(GDPT 2018)" -> "THPT" / bỏ phần năm
 *  - "SPT 2027" -> "SPT"
 */
export function normalizeExamLabel(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\bTHPT\s*\(\s*GDPT\s*2018\s*\)/gi, "THPT")
    .replace(/\s*\(\s*GDPT\s*2018\s*\)/gi, "")
    .replace(/\bTHPT\s+(?:GDPT\s+)?2018\b/gi, "THPT")
    .replace(/\bGDPT\s*2018\b/gi, "")
    .replace(/\bSPT\s*2027\b/gi, "SPT")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Tiêu đề đề thi dùng để hiển thị. */
export function displayExamTitle(title: string | null | undefined): string {
  return normalizeExamLabel(title);
}

/** Nhãn ngắn trên huy hiệu: "THPT" hoặc "SPT". */
export function getExamTypeBadge(examType: ExamType): string {
  return examType === "SPT" ? "SPT" : "THPT";
}

/** Dòng mô tả phụ (không có năm). */
export function getExamTypeLabel(examType: ExamType): string {
  return examType === "SPT" ? "SPT (ĐHSP Hà Nội)" : "Tốt nghiệp THPT";
}
