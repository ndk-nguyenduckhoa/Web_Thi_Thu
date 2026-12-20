"use client";

const MAX_DIMENSION = 1600;
const TARGET_MAX_BYTES = 1024 * 1024; // 1 MB

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Không thể đọc tệp hình ảnh đã chọn."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Không thể chuyển ảnh sang Data URL."));
      }
    };
    reader.onerror = () => reject(new Error("Lỗi đọc dữ liệu ảnh."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Nén ảnh bài làm tự luận bằng HTML Canvas xuống dưới 1MB định dạng WebP (hoặc JPEG dự phòng).
 */
export async function compressEssayImage(file: File): Promise<{
  blob: Blob;
  previewDataUrl: string;
  fileName: string;
}> {
  const img = await loadImage(file);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ nén ảnh Canvas.");
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let bestBlob: Blob | null = null;
  const qualities = [0.82, 0.7, 0.58, 0.45, 0.35];

  for (const q of qualities) {
    const webpBlob = await canvasToBlob(canvas, "image/webp", q);
    const candidate =
      webpBlob && webpBlob.type === "image/webp"
        ? webpBlob
        : await canvasToBlob(canvas, "image/jpeg", q);

    if (candidate) {
      bestBlob = candidate;
      if (candidate.size <= TARGET_MAX_BYTES) {
        break;
      }
    }
  }

  if (!bestBlob) {
    throw new Error("Không thể nén ảnh bài làm. Vui lòng thử chọn ảnh khác.");
  }

  const baseName = file.name.replace(/\.[^.]+$/, "") || "bai-lam";
  const ext = bestBlob.type === "image/webp" ? "webp" : "jpg";
  const previewDataUrl = await blobToDataUrl(bestBlob);

  return {
    blob: bestBlob,
    previewDataUrl,
    fileName: `${baseName}.${ext}`,
  };
}
