import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getUserEssayQuotaToday } from "@/lib/ai-quota";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để kiểm tra lượt chấm tự luận AI." },
        { status: 401 }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Hệ thống Supabase chưa được cấu hình." },
        { status: 503 }
      );
    }

    const quota = await getUserEssayQuotaToday(user.id, user.isAdmin);
    return NextResponse.json(quota, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch AI quota:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể kiểm tra hạn mức AI.",
      },
      { status: 500 }
    );
  }
}
