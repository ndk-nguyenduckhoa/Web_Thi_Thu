import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Phòng Thi Thử Trực Tuyến — THPT GDPT 2018 & SPT 2027",
  description:
    "Hệ thống thi thử trực tuyến chuẩn kỳ thi Tốt nghiệp THPT (GDPT 2018) và Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT 2027) cho học sinh lớp 12.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-[#F8FAFC] text-[#0F172A] antialiased">
        {children}
      </body>
    </html>
  );
}
