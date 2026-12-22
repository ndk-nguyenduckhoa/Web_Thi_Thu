/**
 * Cấu hình chung của site. Điền URL vào `SOCIAL_LINKS` để biểu tượng mạng xã hội
 * tự hiện ở Footer (để trống = chưa hiển thị).
 */
export const SITE_NAME = "Web Thi Thử 12";
export const SITE_DOMAIN = "web-thi-thu.vercel.app";

export const SOCIAL_LINKS: { id: "facebook" | "zalo" | "tiktok"; label: string; url: string }[] = [
  { id: "facebook", label: "Facebook", url: "" },
  { id: "zalo", label: "Zalo", url: "" },
  { id: "tiktok", label: "TikTok", url: "" },
];
