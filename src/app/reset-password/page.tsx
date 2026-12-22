import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export const metadata: Metadata = { title: "Đặt mật khẩu mới" };

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
