import Link from "next/link";
import { BookOpen, Facebook, MessageCircle, Music2 } from "lucide-react";
import { SITE_DOMAIN, SITE_NAME, SOCIAL_LINKS } from "@/lib/site-config";

const SOCIAL_ICONS = {
  facebook: Facebook,
  zalo: MessageCircle,
  tiktok: Music2,
} as const;

export function Footer() {
  const socials = SOCIAL_LINKS.filter((s) => s.url.trim().length > 0);

  return (
    <footer className="site-chrome mt-12 border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            {SITE_NAME}
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Nền tảng thi thử trực tuyến miễn phí cho học sinh lớp 12: đề THPT và SPT, chấm điểm
            tự động, xem lại lời giải chi tiết.
          </p>
        </div>

        <div className="flex flex-col gap-2 text-sm text-slate-600">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Khám phá
          </span>
          <Link href="/" className="hover:text-[#1D4ED8]">
            Kho đề thi thử
          </Link>
          <Link href="/history" className="hover:text-[#1D4ED8]">
            Lịch sử thi
          </Link>
        </div>

        {socials.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Kết nối
            </span>
            <div className="flex items-center gap-2">
              {socials.map((s) => {
                const Icon = SOCIAL_ICONS[s.id];
                return (
                  <a
                    key={s.id}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.label}
                    title={s.label}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                  >
                    <Icon className="h-4 w-4" />
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <div className="border-t border-slate-100 py-3 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {SITE_NAME} · {SITE_DOMAIN}
      </div>
    </footer>
  );
}
