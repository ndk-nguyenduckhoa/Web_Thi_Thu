#!/usr/bin/env python3
"""
Unit tests cho các tiện ích cắt ảnh tự động và chuyển đổi URL tải PDF (không gọi mạng thật).
Chạy bằng: python -m unittest scripts/test_auto_crop_utils.py
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from auto_crop_assets import (  # noqa: E402
    build_public_asset_url,
    normalized_box_to_pixels,
    replace_question_image_url,
    validate_crop_box,
)
from import_exam_pipeline import (  # noqa: E402
    convert_google_drive_url,
    is_valid_pdf_bytes,
)
from pdf_to_exam_json import (  # noqa: E402
    extract_and_reconcile_figures,
    normalize_sequential_question_numbers,
    to_ascii_upload_name,
)


class TestAutoCropGeometry(unittest.TestCase):
    def test_normalized_box_to_pixels_with_safe_margin(self) -> None:
        # Trang 2000x3000px -> lề 1.5% là 30px theo ngang và 45px theo dọc
        box = normalized_box_to_pixels([100, 200, 500, 800], img_width=2000, img_height=3000)
        # x1 = 400 - 30 = 370, y1 = 300 - 45 = 255, x2 = 1600 + 30 = 1630, y2 = 1500 + 45 = 1545
        self.assertEqual(box, (370, 255, 1630, 1545))

    def test_normalized_box_to_pixels_clamps_to_image_bounds(self) -> None:
        # Khung sát mép 0 và 1000 phải được kẹp chặt trong [0, width] và [0, height]
        box = normalized_box_to_pixels([0, 0, 1000, 1000], img_width=1000, img_height=1500)
        self.assertEqual(box, (0, 0, 1000, 1500))

        # Tọa độ hơi vượt 0..1000 vẫn kẹp an toàn
        box_overflow = normalized_box_to_pixels([-10, -20, 1050, 1020], img_width=1000, img_height=1000)
        self.assertEqual(box_overflow, (0, 0, 1000, 1000))

    def test_validate_crop_box_rejects_too_small(self) -> None:
        ok_small_w, reason_w = validate_crop_box((100, 100, 130, 300), img_width=2000, img_height=2800)
        self.assertFalse(ok_small_w)
        self.assertIn("40px", reason_w)

        ok_small_h, reason_h = validate_crop_box((100, 100, 400, 135), img_width=2000, img_height=2800)
        self.assertFalse(ok_small_h)
        self.assertIn("40px", reason_h)

    def test_validate_crop_box_rejects_too_large_over_88_percent(self) -> None:
        # 1900 * 2700 / (2000 * 2800) = 91.6% > 88%
        ok_huge, reason = validate_crop_box((50, 50, 1950, 2750), img_width=2000, img_height=2800)
        self.assertFalse(ok_huge)
        self.assertIn("88%", reason)

    def test_validate_crop_box_accepts_normal_figure(self) -> None:
        ok, reason = validate_crop_box((300, 400, 1100, 1000), img_width=2000, img_height=2800)
        self.assertTrue(ok)
        self.assertEqual(reason, "")


class TestGoogleDriveAndPdfHelpers(unittest.TestCase):
    def test_convert_google_drive_file_view_link(self) -> None:
        share_url = "https://drive.google.com/file/d/1AbCdEf_123456-xyz/view?usp=sharing"
        self.assertEqual(
            convert_google_drive_url(share_url),
            "https://drive.google.com/uc?export=download&id=1AbCdEf_123456-xyz",
        )

    def test_convert_google_drive_open_and_uc_links(self) -> None:
        self.assertEqual(
            convert_google_drive_url("https://drive.google.com/open?id=FILE_999"),
            "https://drive.google.com/uc?export=download&id=FILE_999",
        )
        self.assertEqual(
            convert_google_drive_url("https://drive.google.com/uc?id=FILE_888&export=view"),
            "https://drive.google.com/uc?export=download&id=FILE_888",
        )

    def test_direct_pdf_url_unchanged(self) -> None:
        direct = "https://sogd.hanoi.gov.vn/uploads/de-thi-thu-toan-2026.pdf"
        self.assertEqual(convert_google_drive_url(direct), direct)

    def test_is_valid_pdf_bytes(self) -> None:
        self.assertTrue(is_valid_pdf_bytes(b"%PDF-1.7\n%...binary..."))
        self.assertFalse(is_valid_pdf_bytes(b"<!DOCTYPE html><html>Sign in</html>"))
        self.assertFalse(is_valid_pdf_bytes(b""))


class TestExamPayloadImagePatching(unittest.TestCase):
    def test_reconcile_figures_and_replace_urls_including_passage_subquestions(self) -> None:
        exam = {
            "id": "thpt-toan-01",
            "sections": [
                {
                    "id": "s1",
                    "title": "Phần I",
                    "phase": "OBJECTIVE",
                    "questions": [
                        {
                            "id": "q5",
                            "number": 5,
                            "type": "mcq",
                            "content": "Cho đồ thị hàm số bậc ba...",
                            "imageUrl": "TODO_CROP_PAGE_2",
                            "options": ["A", "B", "C", "D"],
                            "answer": 0,
                            "points": 0.25,
                            "figureDescription": "Trường thừa cần bị loại bỏ khỏi exam JSON",
                        },
                        {
                            "id": "pg1",
                            "type": "passage_group",
                            "passage": "Đọc ngữ liệu...",
                            "imageUrl": None,
                            "subQuestions": [
                                {
                                    "id": "q8",
                                    "number": 8,
                                    "type": "mcq",
                                    "content": "Quan sát biểu đồ hình bên",
                                    "imageUrl": "TODO_CROP_PAGE_3",
                                    "options": ["A", "B", "C", "D"],
                                    "answer": 1,
                                    "points": 0.25,
                                }
                            ],
                        },
                    ],
                }
            ],
        }

        figures = extract_and_reconcile_figures(
            exam,
            [
                {
                    "questionId": "q5",
                    "questionNumber": 5,
                    "page": 2,
                    "figureDescription": "Đồ thị hàm số bậc ba y = f(x)",
                }
            ],
        )
        # Không còn trường lạ figureDescription trong exam JSON
        self.assertNotIn("figureDescription", exam["sections"][0]["questions"][0])
        # Tự phát hiện cả q5 lẫn câu con q8 trong passage_group
        self.assertEqual([f["questionId"] for f in figures], ["q5", "q8"])
        self.assertEqual(figures[1]["page"], 3)

        url_q8 = build_public_asset_url("https://demo.supabase.co/", "thpt-toan-01", "q8")
        self.assertEqual(
            url_q8,
            "https://demo.supabase.co/storage/v1/object/public/exam-assets/exams/thpt-toan-01/q8.png",
        )
        self.assertTrue(replace_question_image_url(exam, "q8", url_q8))
        self.assertEqual(
            exam["sections"][0]["questions"][1]["subQuestions"][0]["imageUrl"],
            url_q8,
        )

    def test_normalize_sequential_question_numbers_fixes_duplicate_per_section_numbers(self) -> None:
        exam = {
            "id": "thpt-toan-test",
            "sections": [
                {
                    "id": "s1",
                    "questions": [
                        {"id": "q1", "number": 1, "type": "mcq"},
                        {"id": "q2", "number": 2, "type": "mcq"},
                    ],
                },
                {
                    "id": "s2",
                    "questions": [
                        {"id": "q3", "number": 1, "type": "true_false"},
                        {"id": "q4", "number": 2, "type": "true_false"},
                    ],
                },
            ],
        }
        changed = normalize_sequential_question_numbers(exam)
        self.assertTrue(changed)
        self.assertEqual([q["number"] for q in exam["sections"][0]["questions"]], [1, 2])
        self.assertEqual([q["number"] for q in exam["sections"][1]["questions"]], [3, 4])
        # Gọi lần 2 không đổi gì nữa
        self.assertFalse(normalize_sequential_question_numbers(exam))

    def test_to_ascii_upload_name_handles_vietnamese_filenames(self) -> None:
        safe = to_ascii_upload_name("NS4D.9 (test) - Đề thi HK1 Toán 12 sở Hà Nội.pdf")
        self.assertTrue(safe.isascii())
        self.assertTrue(safe.endswith(".pdf"))
        self.assertIn("HK1", safe)


if __name__ == "__main__":
    unittest.main()
