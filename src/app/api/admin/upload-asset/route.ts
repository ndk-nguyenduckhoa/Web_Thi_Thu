import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const ALLOWED_ASSET_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
]);
const MAX_ASSET_BYTES = 5 * 1024 * 1024; // 5MB

function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .toLowerCase();
  return cleaned.slice(0, 80) || "asset.png";
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn một tệp hình ảnh để tải lên." },
        { status: 400 }
      );
    }

    if (!ALLOWED_ASSET_MIME.has(file.type)) {
      return NextResponse.json(
        { error: "Định dạng ảnh không hỗ trợ. Chỉ chấp nhận JPG, PNG, WebP, GIF, SVG." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_ASSET_BYTES) {
      return NextResponse.json(
        { error: "Kích thước ảnh vượt quá giới hạn 5MB." },
        { status: 400 }
      );
    }

    const safeName = sanitizeFilename(file.name);
    const storagePath = `assets/${Date.now()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const admin = createSupabaseAdminClient();
    const { error: uploadError } = await admin.storage
      .from("exam-assets")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("Admin upload-asset failed:", uploadError);
      return NextResponse.json(
        { error: `Tải ảnh thất bại: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = admin.storage
      .from("exam-assets")
      .getPublicUrl(storagePath);

    return NextResponse.json(
      {
        path: storagePath,
        publicUrl: publicUrlData.publicUrl,
        fileName: file.name,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Unexpected error in /api/admin/upload-asset:", error);
    return NextResponse.json(
      { error: "Có lỗi xảy ra khi tải ảnh đề thi." },
      { status: 500 }
    );
  }
}
