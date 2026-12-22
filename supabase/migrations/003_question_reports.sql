-- Đề xuất (CHƯA CHẠY) — Bảng nhận báo lỗi câu hỏi từ học sinh.
-- Chỉ service_role (API server) ghi/đọc; bật RLS và KHÔNG tạo policy cho anon/authenticated.
create table if not exists public.question_reports (
  id uuid primary key default gen_random_uuid(),
  exam_id text not null,
  question_id text not null,
  question_number integer,
  user_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(message) between 5 and 1000),
  created_at timestamptz not null default now()
);

alter table public.question_reports enable row level security;

create index if not exists question_reports_exam_idx
  on public.question_reports (exam_id, created_at desc);
