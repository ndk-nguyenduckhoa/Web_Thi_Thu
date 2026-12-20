import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB

function mimeToExt(mime: string): string {
  switch (mime) {
    case "image/webp":
      return "webp";
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    default:
      return "webp";
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để tải ảnh bài làm tự luận lên hệ thống." },
        { status: 401 }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Hệ thống lưu trữ Supabase chưa được cấu hình." },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const rawExamId = formData.get("examId");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Thiếu tệp hình ảnh tải lên." },
        { status: 400 }
      );
    }

    const examId =
      typeof rawExamId === "string" ? rawExamId.trim() : "";
    if (!examId || !/^[a-zA-Z0-9_-]+$/.test(examId)) {
      return NextResponse.json(
        { error: "Mã đề thi (examId) không hợp lệ." },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ định dạng ảnh JPG, PNG hoặc WebP." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Kích thước ảnh tối đa cho phép là 2MB." },
        { status: 400 }
      );
    }

    const ext = mimeToExt(file.type);
    const storagePath = `${user.id}/${examId}/${Date.now()}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const admin = createSupabaseAdminClient();
    const { error: uploadError } = await admin.storage
      .from("essay-uploads")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("Essay upload failed:", uploadError);
      return NextResponse.json(
        { error: `Không thể tải ảnh lên máy chủ: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const { data: signedData } = await admin.storage
      .from("essay-uploads")
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json(
      {
        path: storagePath,
        signedUrl: signedData?.signedUrl ?? null,
        fileName: file.name,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Failed to handle essay upload:", error);
    return NextResponse.json(
      { error: "Có lỗi xảy ra khi tải ảnh bài làm." },
      { status: 500 }
    );
  }
}
