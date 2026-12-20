import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Web Thi Thử 12 — THPT GDPT 2018 & SPT 2027",
  description:
    "Hệ thống thi thử trực tuyến chuẩn kỳ thi Tốt nghiệp THPT (GDPT 2018) và Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT 2027) cho học sinh lớp 12.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();

  return (
    <html lang="vi">
      <body className="min-h-screen bg-[#F8FAFC] text-[#0F172A] antialiased">
        <Navbar user={user} />
        {children}
      </body>
    </html>
  );
}
