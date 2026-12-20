-- ============================================================================
-- Web_Thi_Thu — Pha 2 Database Schema, RLS Policies & Storage Buckets
-- Chạy an toàn nhiều lần (Idempotent) trên Supabase SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Bảng PROFILES (Hồ sơ người dùng đồng bộ từ auth.users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Trigger tự động tạo bản ghi profiles khi có tài khoản mới đăng ký
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  derived_name text;
BEGIN
  derived_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), ''),
    'Học sinh'
  );

  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, derived_name)
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(TRIM(public.profiles.full_name), ''), EXCLUDED.full_name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. Bảng EXAMS (Kho đề thi — CHỈ SERVER / service_role ĐƯỢC PHÉP TRUY CẬP)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.exams (
  id text PRIMARY KEY,
  title text NOT NULL,
  exam_type text NOT NULL CHECK (exam_type IN ('THPT', 'SPT')),
  subject text NOT NULL CHECK (
    subject IN (
      'TOAN', 'VAN', 'ANH', 'LY', 'HOA', 'SINH',
      'SU', 'DIA', 'GDKTPL', 'TIN', 'CONG_NGHE_CN', 'CONG_NGHE_NN'
    )
  ),
  source_type text CHECK (source_type IN ('SO_TRUONG', 'BO_GD', 'DHSP_HN', 'AI_WEEKLY')),
  source_label text,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  lock_objective_on_essay boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  payload_json jsonb NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exams_published_filters
  ON public.exams (is_published, exam_type, subject);

CREATE INDEX IF NOT EXISTS idx_exams_created_at
  ON public.exams (created_at DESC);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exams_updated_at ON public.exams;
CREATE TRIGGER trg_exams_updated_at
  BEFORE UPDATE ON public.exams
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- BẬT RLS VÀ KHÔNG TẠO BẤT KỲ POLICY PUBLIC SELECT NÀO CHO anon / authenticated
-- Đồng thời thu hồi trực tiếp quyền SELECT/INSERT/UPDATE/DELETE từ anon & authenticated
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exams FROM anon, authenticated;

-- ============================================================================
-- 3. Bảng ATTEMPTS (Lịch sử làm bài & dữ liệu bảng xếp hạng)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_id text NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_name text NOT NULL,
  objective_score numeric(8, 4) NOT NULL DEFAULT 0,
  max_objective_score numeric(8, 4) NOT NULL DEFAULT 0,
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  answers_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  essay_image_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attempts_user_created
  ON public.attempts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attempts_leaderboard
  ON public.attempts (exam_id, objective_score DESC, duration_seconds ASC, created_at ASC);

ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;

-- Người dùng chỉ đọc được bài làm của chính mình; ghi qua Next.js Server API (service_role)
DROP POLICY IF EXISTS "attempts_select_own" ON public.attempts;
CREATE POLICY "attempts_select_own"
  ON public.attempts
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================================
-- 4. Bảng AI_USAGE_LOGS (Chuẩn bị sẵn cho Pha 3 — Chưa gọi AI ở Pha 2)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_id text REFERENCES public.exams(id) ON DELETE SET NULL,
  action_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_created
  ON public.ai_usage_logs (user_id, created_at DESC);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_usage_logs_select_own" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_logs_select_own"
  ON public.ai_usage_logs
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================================
-- 5. STORAGE BUCKETS & POLICIES
--    - exam-assets: public read (ảnh hình vẽ, đồ thị của đề thi)
--    - essay-uploads: private (ảnh bài làm tự luận viết tay của học sinh)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'exam-assets',
  'exam-assets',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'essay-uploads',
  'essay-uploads',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read cho bucket exam-assets (upload/xóa thực hiện qua server admin API)
DROP POLICY IF EXISTS "exam_assets_public_read" ON storage.objects;
CREATE POLICY "exam_assets_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'exam-assets');

-- Bucket essay-uploads: private, chỉ chủ sở hữu thư mục {userId}/... mới đọc trực tiếp được (server cũng cấp signed URL)
DROP POLICY IF EXISTS "essay_uploads_owner_read" ON storage.objects;
CREATE POLICY "essay_uploads_owner_read"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'essay-uploads'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
