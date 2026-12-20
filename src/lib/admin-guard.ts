import { NextResponse } from "next/server";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";

export type AdminApiAuthResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

export async function requireAdminApi(): Promise<AdminApiAuthResult> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bạn cần đăng nhập để thực hiện thao tác này." },
        { status: 401 }
      ),
    };
  }

  if (!user.isAdmin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bạn không có quyền quản trị (403 Forbidden)." },
        { status: 403 }
      ),
    };
  }

  if (!isSupabaseAdminConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Chưa cấu hình biến môi trường Supabase (NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).",
        },
        { status: 503 }
      ),
    };
  }

  return { ok: true, user };
}
