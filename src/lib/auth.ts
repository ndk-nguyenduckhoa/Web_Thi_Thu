import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  isAdmin: boolean;
}

/**
 * Kiểm tra email có nằm trong danh sách ADMIN_EMAILS hay không.
 * Hỗ trợ nhiều email phân tách bằng dấu phẩy, không phân biệt hoa/thường và bỏ khoảng trắng thừa.
 */
export function isAdminEmail(
  email: string | null | undefined,
  adminEmailsRaw: string | undefined = process.env.ADMIN_EMAILS
): boolean {
  if (!email || !adminEmailsRaw) {
    return false;
  }

  const normalizedTarget = email.trim().toLowerCase();
  if (!normalizedTarget) {
    return false;
  }

  const allowed = adminEmailsRaw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);

  return allowed.includes(normalizedTarget);
}

/**
 * Lấy thông tin người dùng hiện tại phía server từ cookie phiên Supabase Auth.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return null;
    }

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user || !user.email) {
      return null;
    }

    let fullName =
      (typeof user.user_metadata?.full_name === "string" &&
        user.user_metadata.full_name.trim()) ||
      (typeof user.user_metadata?.name === "string" &&
        user.user_metadata.name.trim()) ||
      user.email.split("@")[0] ||
      "Học sinh";

    // Đồng bộ tên hiển thị từ bảng profiles nếu có
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (profile && typeof profile.full_name === "string" && profile.full_name.trim()) {
      fullName = profile.full_name.trim();
    }

    return {
      id: user.id,
      email: user.email,
      fullName,
      isAdmin: isAdminEmail(user.email),
    };
  } catch {
    return null;
  }
}
