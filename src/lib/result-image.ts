import { displayExamTitle, getExamTypeBadge } from "@/lib/exam-labels";
import { SITE_DOMAIN } from "@/lib/site-config";
import type { ExamType } from "@/types/exam";

export const RESULT_IMAGE_WIDTH = 1080;
export const RESULT_IMAGE_HEIGHT = 1350;

export interface ResultImageData {
  examTitle: string;
  examType: ExamType;
  subjectName: string;
  score: number;
  maxScore: number;
  /** Nhãn dưới điểm, vd "Điểm Trắc nghiệm" */
  scoreLabel: string;
  durationSeconds: number | null;
  correct: number;
  partial: number;
  incorrect: number;
  unanswered: number;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h} giờ ${m} phút`;
  if (m > 0) return `${m} phút ${sec.toString().padStart(2, "0")} giây`;
  return `${sec} giây`;
}

export function formatScore(value: number): string {
  return Number.isInteger(value) ? value.toString() : value.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
}

/** Ngắt dòng theo độ rộng đo bằng canvas; tối đa maxLines (dòng cuối thêm "…"). */
export function wrapLines(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const all: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || measure(candidate) <= maxWidth) {
      current = candidate;
    } else {
      all.push(current);
      current = word;
    }
  }
  if (current) all.push(current);

  if (all.length <= maxLines) return all;
  const lines = all.slice(0, maxLines);
  let last = lines[maxLines - 1];
  while (last.length > 1 && measure(`${last}…`) > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  lines[maxLines - 1] = `${last}…`;
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Vẽ ảnh kết quả 1080×1350 (tỷ lệ 4:5 dọc) bằng Canvas và trả về PNG blob. */
export async function renderResultImage(data: ResultImageData): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = RESULT_IMAGE_WIDTH;
  canvas.height = RESULT_IMAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ vẽ ảnh.");

  const W = RESULT_IMAGE_WIDTH;
  const H = RESULT_IMAGE_HEIGHT;
  const isSpt = data.examType === "SPT";
  const accent = isSpt ? "#B45309" : "#1D4ED8";

  // Nền
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 20);

  // Thương hiệu
  ctx.fillStyle = "#1D4ED8";
  roundRect(ctx, 80, 90, 72, 72, 16);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 34px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("12", 116, 127);
  ctx.fillStyle = "#0F172A";
  ctx.textAlign = "left";
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText("Web Thi Thử 12", 172, 127);

  // Nhãn THPT / SPT + môn
  const badge = getExamTypeBadge(data.examType);
  ctx.font = `700 32px ${FONT}`;
  const badgeW = ctx.measureText(badge).width + 56;
  ctx.fillStyle = isSpt ? "#FEF3C7" : "#DBEAFE";
  roundRect(ctx, 80, 230, badgeW, 64, 14);
  ctx.fill();
  ctx.fillStyle = isSpt ? "#78350F" : "#1E3A8A";
  ctx.fillText(badge, 108, 263);
  ctx.fillStyle = "#475569";
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(data.subjectName, 80 + badgeW + 24, 263);

  // Tên đề
  ctx.fillStyle = "#0F172A";
  ctx.font = `700 52px ${FONT}`;
  const lines = wrapLines((t) => ctx.measureText(t).width, displayExamTitle(data.examTitle), W - 160, 3);
  lines.forEach((line, i) => ctx.fillText(line, 80, 360 + i * 68));

  // Thẻ điểm
  const cardY = 600;
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, 80, cardY, W - 160, 330, 28);
  ctx.fill();
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#64748B";
  ctx.font = `600 32px ${FONT}`;
  ctx.fillText(data.scoreLabel, W / 2, cardY + 62);
  ctx.fillStyle = accent;
  ctx.font = `800 150px ${FONT}`;
  const scoreText = formatScore(data.score);
  ctx.fillText(scoreText, W / 2 - 40, cardY + 195);
  const scoreW = ctx.measureText(scoreText).width;
  ctx.fillStyle = "#94A3B8";
  ctx.font = `600 56px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(`/ ${formatScore(data.maxScore)}`, W / 2 - 40 + scoreW / 2 + 16, cardY + 195);

  ctx.textAlign = "center";
  ctx.fillStyle = "#334155";
  ctx.font = `600 32px ${FONT}`;
  const timeText = data.durationSeconds !== null ? `Thời gian làm bài: ${formatDuration(data.durationSeconds)}` : "";
  if (timeText) ctx.fillText(timeText, W / 2, cardY + 285);

  // 4 ô thống kê
  const stats: { label: string; value: number; color: string; bg: string }[] = [
    { label: "Đúng", value: data.correct, color: "#065F46", bg: "#D1FAE5" },
    { label: "Một phần", value: data.partial, color: "#78350F", bg: "#FEF3C7" },
    { label: "Sai", value: data.incorrect, color: "#9F1239", bg: "#FFE4E6" },
    { label: "Bỏ trống", value: data.unanswered, color: "#334155", bg: "#E2E8F0" },
  ];
  const gap = 20;
  const boxW = (W - 160 - gap * 3) / 4;
  stats.forEach((s, i) => {
    const x = 80 + i * (boxW + gap);
    ctx.fillStyle = s.bg;
    roundRect(ctx, x, 970, boxW, 150, 20);
    ctx.fill();
    ctx.fillStyle = s.color;
    ctx.textAlign = "center";
    ctx.font = `800 58px ${FONT}`;
    ctx.fillText(String(s.value), x + boxW / 2, 1031);
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(s.label, x + boxW / 2, 1086);
  });

  // Watermark
  ctx.fillStyle = "#94A3B8";
  ctx.font = `500 30px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(SITE_DOMAIN, W / 2, H - 90);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Không tạo được ảnh."))),
      "image/png"
    );
  });
}
