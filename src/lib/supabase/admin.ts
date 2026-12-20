import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Guard bảo mật tuyệt đối: không bao giờ cho phép khởi tạo service_role client trên trình duyệt.
 */
function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error(
      "LỖI BẢO MẬT: Không được phép sử dụng Supabase admin (service_role) ở phía trình duyệt!"
    );
  }
}

export function isSupabaseAdminConfigured(): boolean {
  if (typeof window !== "undefined") return false;
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function createSupabaseAdminClient(): SupabaseClient {
  assertServerOnly();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Chưa cấu hình biến môi trường Supabase phía server (NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
