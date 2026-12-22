import { createHmac, timingSafeEqual } from "crypto";

/**
 * Đồng hồ làm bài do MÁY CHỦ kiểm soát, không cần thêm bảng DB:
 * thời điểm bắt đầu được ký HMAC và lưu trong cookie httpOnly. Trình duyệt không
 * sửa được giá trị này, F5 / chỉnh giờ máy tính / xóa localStorage đều không cộng thêm giờ.
 */

export const EXAM_SESSION_GRACE_SECONDS = 600;

export function getExamCookieName(examId: string): string {
  return `wtt_exam_${examId}`;
}

function getSecret(): string {
  return (
    process.env.EXAM_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "dev-only-insecure-exam-session-secret"
  );
}

function sign(examId: string, startedAtMs: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${examId}.${startedAtMs}`)
    .digest("base64url");
}

export function createSessionToken(
  examId: string,
  startedAtMs: number,
  secret: string = getSecret()
): string {
  return `${startedAtMs}.${sign(examId, startedAtMs, secret)}`;
}

/** Trả về thời điểm bắt đầu (ms) nếu cookie hợp lệ, ngược lại null. */
export function verifySessionToken(
  examId: string,
  token: string | undefined | null,
  secret: string = getSecret()
): number | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const startedAtMs = Number(token.slice(0, dot));
  const signature = token.slice(dot + 1);
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return null;

  const expected = sign(examId, startedAtMs, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return startedAtMs;
}

export function computeRemainingSeconds(
  startedAtMs: number,
  durationSeconds: number,
  nowMs: number = Date.now()
): number {
  const elapsed = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  return Math.max(0, durationSeconds - elapsed);
}

export function computeElapsedSeconds(
  startedAtMs: number,
  durationSeconds: number,
  nowMs: number = Date.now()
): number {
  const elapsed = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  return Math.min(durationSeconds, elapsed);
}
