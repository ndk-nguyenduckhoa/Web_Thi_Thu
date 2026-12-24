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
    <footer className="site-chrome mt-14 border-t border-slate-200 bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <div className="flex items-center gap-2.5 text-base font-bold tracking-tight text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>{SITE_NAME}</span>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
            Nền tảng thi thử trực tuyến miễn phí cho học sinh lớp 12: luyện đề Tốt nghiệp THPT và
            Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT), chấm điểm tự động và xem lời giải chi tiết.
          </p>
        </div>

        <div className="flex flex-wrap gap-10">
          <div className="flex flex-col gap-2 text-sm">
            <span className="text-sm font-semibold text-ink">Khám phá</span>
            <Link
              href="/"
              className="text-ink-secondary transition-colors hover:text-brand"
            >
              Kho đề thi thử
            </Link>
            <Link
              href="/history"
              className="text-ink-secondary transition-colors hover:text-brand"
            >
              Lịch sử thi
            </Link>
          </div>

          {socials.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <span className="text-sm font-semibold text-ink">Kết nối</span>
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
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-surface text-ink-secondary transition-colors hover:border-brand hover:text-brand"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-200/80 py-4 text-center text-xs text-ink-muted">
        © {new Date().getFullYear()} {SITE_NAME} · {SITE_DOMAIN}
      </div>
    </footer>
  );
}
