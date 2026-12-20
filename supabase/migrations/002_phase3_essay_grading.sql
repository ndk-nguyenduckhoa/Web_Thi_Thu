-- ============================================================================
-- Web_Thi_Thu — Pha 3 Migration: AI chấm tự luận & Tối ưu kiểm tra hạn mức
-- Chạy an toàn nhiều lần (Idempotent) trên Supabase SQL Editor
-- ============================================================================

-- 1. Thêm cột essay_grading_json vào bảng attempts để lưu/cache kết quả AI chấm tự luận
ALTER TABLE public.attempts
  ADD COLUMN IF NOT EXISTS essay_grading_json jsonb;

-- 2. Đảm bảo index trên ai_usage_logs (user_id, created_at desc) để đếm số lượt chấm trong ngày nhanh chóng
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_created
  ON public.ai_usage_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_action_created
  ON public.ai_usage_logs (user_id, action_type, created_at DESC);
