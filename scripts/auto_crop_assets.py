#!/usr/bin/env python3
"""
Tự động cắt hình vẽ/đồ thị từ PDF theo manh mối <output>.figures.json và tải lên Supabase Storage (exam-assets).

Quy trình:
1. Render đúng các trang PDF có hình ở 250 DPI bằng PyMuPDF (fitz) — không cần Poppler trên Windows.
2. Gom hình theo từng trang (1 request Gemini Vision / trang) với Structured Outputs trả tọa độ [ymin, xmin, ymax, xmax] thang 0..1000.
3. Quy đổi sang pixel kèm lề an toàn +1.5%, kiểm tra ngưỡng hợp lệ (>= 40px, <= 88% diện tích trang),
   cắt gọn nền trắng thừa và giữ viền trắng đẹp 12px bằng Pillow.
4. Lưu bản dự phòng cục bộ tại data/drafts/assets/<exam_id>/<question_id>.png.
5. Tải lên Supabase Storage REST API (exam-assets/exams/<exam_id>/<question_id>.png, x-upsert: true)
   và tự động thay TODO_CROP_PAGE_<n> trong file JSON đề thi bằng URL công khai thật (trừ khi bật --no-upload).
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import time
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional, Sequence

DEFAULT_DPI = 250
DEFAULT_MARGIN_RATIO = 0.015
DEFAULT_MIN_PX = 40
DEFAULT_MAX_AREA_RATIO = 0.88
DEFAULT_PADDING_PX = 12


@dataclass
class AutoCropReport:
    total_figures: int = 0
    cropped_ok: int = 0
    uploaded_ok: int = 0
    failed: int = 0
    warnings: list[str] = field(default_factory=list)
    uploaded_urls: dict[str, str] = field(default_factory=dict)
    local_paths: dict[str, str] = field(default_factory=dict)


# ============================================================================
# Các hàm toán học & tiện ích thuần (dễ kiểm thử bằng unittest không cần mạng)
# ============================================================================


def normalized_box_to_pixels(
    box_norm: Sequence[float | int],
    img_width: int,
    img_height: int,
    margin_ratio: float = DEFAULT_MARGIN_RATIO,
) -> tuple[int, int, int, int]:
    """
    Quy đổi khung chuẩn hóa [ymin, xmin, ymax, xmax] trên thang 0..1000 sang tọa độ pixel (left, top, right, bottom)
    cộng thêm lề an toàn +margin_ratio (mặc định +1.5%) mỗi cạnh và kẹp trong kích thước ảnh.
    """
    if len(box_norm) != 4:
        raise ValueError("Khung tọa độ phải gồm đúng 4 giá trị [ymin, xmin, ymax, xmax].")
    if img_width <= 0 or img_height <= 0:
        raise ValueError("Kích thước ảnh phải lớn hơn 0.")

    raw_ymin, raw_xmin, raw_ymax, raw_xmax = [float(v) for v in box_norm]
    ymin = max(0.0, min(1000.0, min(raw_ymin, raw_ymax)))
    ymax = max(0.0, min(1000.0, max(raw_ymin, raw_ymax)))
    xmin = max(0.0, min(1000.0, min(raw_xmin, raw_xmax)))
    xmax = max(0.0, min(1000.0, max(raw_xmin, raw_xmax)))

    margin_x = round(img_width * margin_ratio)
    margin_y = round(img_height * margin_ratio)

    left = max(0, min(img_width, round((xmin / 1000.0) * img_width) - margin_x))
    right = max(0, min(img_width, round((xmax / 1000.0) * img_width) + margin_x))
    top = max(0, min(img_height, round((ymin / 1000.0) * img_height) - margin_y))
    bottom = max(0, min(img_height, round((ymax / 1000.0) * img_height) + margin_y))

    return (left, top, right, bottom)


def validate_crop_box(
    pixel_box: tuple[int, int, int, int],
    img_width: int,
    img_height: int,
    min_px: int = DEFAULT_MIN_PX,
    max_area_ratio: float = DEFAULT_MAX_AREA_RATIO,
) -> tuple[bool, str]:
    """
    Kiểm tra khung cắt hợp lệ:
    - Chiều rộng và chiều cao phải >= min_px (mặc định 40px).
    - Diện tích không vượt quá max_area_ratio (mặc định 88% diện tích trang).
    """
    if img_width <= 0 or img_height <= 0:
        return False, "Kích thước ảnh trang PDF không hợp lệ."

    left, top, right, bottom = pixel_box
    width = right - left
    height = bottom - top

    if width < min_px or height < min_px:
        return (
            False,
            f"Khung cắt quá nhỏ ({width}x{height}px < {min_px}px) — nghi nhận diện sai.",
        )

    area_ratio = (width * height) / float(img_width * img_height)
    if area_ratio > max_area_ratio:
        return (
            False,
            f"Khung cắt quá lớn ({area_ratio * 100:.1f}% > {max_area_ratio * 100:.0f}% diện tích trang) — nghi bao trùm cả trang.",
        )

    return True, ""


def sanitize_storage_segment(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "-", raw.strip()).strip("-")
    return cleaned or "figure"


def build_storage_object_path(exam_id: str, question_id: str) -> str:
    safe_exam = sanitize_storage_segment(exam_id)
    safe_q = sanitize_storage_segment(question_id)
    return f"exams/{safe_exam}/{safe_q}.png"


def build_public_asset_url(supabase_url: str, exam_id: str, question_id: str) -> str:
    base = supabase_url.strip().rstrip("/")
    obj_path = build_storage_object_path(exam_id, question_id)
    return f"{base}/storage/v1/object/public/exam-assets/{obj_path}"


def replace_question_image_url(
    exam_payload: dict[str, Any], question_id: str, new_url: str
) -> bool:
    """Thay imageUrl cho câu hỏi (hỗ trợ cả câu thường, passage_group và subQuestions)."""
    replaced = False
    for sec in exam_payload.get("sections", []):
        if not isinstance(sec, dict):
            continue
        for q in sec.get("questions", []):
            if not isinstance(q, dict):
                continue
            if q.get("id") == question_id:
                q["imageUrl"] = new_url
                replaced = True
            if q.get("type") == "passage_group" and isinstance(q.get("subQuestions"), list):
                for sub in q["subQuestions"]:
                    if isinstance(sub, dict) and sub.get("id") == question_id:
                        sub["imageUrl"] = new_url
                        replaced = True
    return replaced


# ============================================================================
# Xử lý ảnh Pillow, Render PDF (PyMuPDF), Gemini Vision & Supabase Upload
# ============================================================================


def load_env_config(require_supabase: bool) -> dict[str, str]:
    from dotenv import load_dotenv

    project_root = Path(__file__).resolve().parent.parent
    env_local = project_root / ".env.local"
    env_default = project_root / ".env"

    if env_local.exists():
        load_dotenv(dotenv_path=env_local, override=False)
    if env_default.exists():
        load_dotenv(dotenv_path=env_default, override=False)

    gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    supabase_url = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    if not gemini_api_key:
        raise RuntimeError("Thiếu GEMINI_API_KEY trong .env.local.")
    if require_supabase and (not supabase_url or not service_role_key):
        raise RuntimeError(
            "Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local (hoặc dùng --no-upload để cắt cục bộ)."
        )

    return {
        "gemini_api_key": gemini_api_key,
        "gemini_model": gemini_model,
        "supabase_url": supabase_url,
        "service_role_key": service_role_key,
    }


def trim_white_margin_and_pad(
    pil_image: Any,
    pad_px: int = DEFAULT_PADDING_PX,
    white_threshold: int = 245,
) -> Any:
    """Cắt gọn nền trắng thừa xung quanh nội dung và thêm viền trắng đều pad_px (mặc định 12px)."""
    from PIL import Image, ImageChops, ImageOps

    rgb = pil_image.convert("RGB")
    bg = Image.new("RGB", rgb.size, (255, 255, 255))
    diff = ImageChops.difference(rgb, bg).convert("L")
    # Ngưỡng bỏ nhiễu gần trắng (> 255 - white_threshold)
    threshold = max(1, 255 - white_threshold)
    mask = diff.point(lambda p: 255 if p >= threshold else 0)
    bbox = mask.getbbox()
    trimmed = rgb.crop(bbox) if bbox else rgb
    return ImageOps.expand(trimmed, border=pad_px, fill=(255, 255, 255))


def detect_figures_on_page_with_gemini(
    client: Any,
    model_name: str,
    page_png_bytes: bytes,
    page_number: int,
    figures_on_page: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """
    Gửi 1 request Gemini Vision duy nhất cho cả trang PDF kèm danh sách hình cần định vị.
    Trả về dict mapping questionId -> {"found": bool, "box_2d": [ymin, xmin, ymax, xmax]}.
    """
    from google.genai import types

    figure_list_json = json.dumps(
        [
            {
                "questionId": f.get("questionId"),
                "questionNumber": f.get("questionNumber", 0),
                "figureDescription": f.get("figureDescription", ""),
            }
            for f in figures_on_page
        ],
        ensure_ascii=False,
        indent=2,
    )

    prompt = (
        f"Đây là ảnh trang {page_number} của một đề thi lớp 12 Việt Nam.\n"
        "Hãy xác định chính xác khung chữ nhật (bounding box) cho TỪNG hình vẽ/đồ thị/bảng ảnh trong danh sách sau:\n"
        f"{figure_list_json}\n\n"
        "QUY TẮC BẮT BUỘC:\n"
        "1. Trả về tọa độ chuẩn hóa `box_2d` theo thứ tự `[ymin, xmin, ymax, xmax]` trên thang số nguyên `0..1000`.\n"
        "2. Khung `box_2d` PHẢI ôm trọn toàn bộ hình vẽ, trục tọa độ Ox/Oy, mũi tên, ký hiệu điểm (O, A, B, C, S...), số trên trục và chú thích của riêng hình đó.\n"
        "3. KHÔNG cắt dính sang chữ đề bài, phương án A/B/C/D hay hình của câu hỏi khác.\n"
        "4. Nếu thực sự không tìm thấy hình tương ứng trên trang này, đặt `found: false` và `box_2d: [0, 0, 0, 0]`.\n"
        "5. Trả về đúng JSON khớp schema, đủ mọi `questionId` đã yêu cầu."
    )

    response_schema = types.Schema(
        type=types.Type.OBJECT,
        required=["detections"],
        properties={
            "detections": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    required=["questionId", "found", "box_2d"],
                    properties={
                        "questionId": types.Schema(type=types.Type.STRING),
                        "found": types.Schema(type=types.Type.BOOLEAN),
                        "box_2d": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.INTEGER),
                        ),
                    },
                ),
            )
        },
    )

    last_exc: Optional[Exception] = None
    response = None
    for attempt in range(1, 4):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=page_png_bytes, mime_type="image/png"),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    temperature=0.0,
                    response_mime_type="application/json",
                    response_schema=response_schema,
                ),
            )
            break
        except Exception as exc:
            last_exc = exc
            if attempt < 3:
                wait_sec = attempt * 4
                print(
                    f"     [Thử lại {attempt}/3] Lỗi tạm thời khi gọi Gemini Vision trang {page_number}: {exc}. Chờ {wait_sec}s..."
                )
                time.sleep(wait_sec)
            else:
                raise last_exc

    raw_text = (response.text or "").strip()
    parsed = json.loads(raw_text)
    results: dict[str, dict[str, Any]] = {}
    for det in parsed.get("detections", []):
        if isinstance(det, dict) and det.get("questionId"):
            results[str(det["questionId"])] = det
    return results


def upload_png_to_supabase_storage(
    supabase_url: str,
    service_role_key: str,
    exam_id: str,
    question_id: str,
    png_bytes: bytes,
) -> str:
    import httpx

    base = supabase_url.strip().rstrip("/")
    obj_path = build_storage_object_path(exam_id, question_id)
    upload_endpoint = f"{base}/storage/v1/object/exam-assets/{obj_path}"

    headers = {
        "Authorization": f"Bearer {service_role_key}",
        "apikey": service_role_key,
        "Content-Type": "image/png",
        "x-upsert": "true",
    }

    with httpx.Client(timeout=45.0) as http:
        res = http.post(upload_endpoint, headers=headers, content=png_bytes)

    if res.status_code not in (200, 201):
        raise RuntimeError(
            f"Supabase Storage trả lỗi HTTP {res.status_code}: {res.text[:300]}"
        )

    return build_public_asset_url(base, exam_id, question_id)


def process_exam_figures(
    pdf_path: Path,
    exam_json_path: Path,
    figures_json_path: Optional[Path] = None,
    no_upload: bool = False,
    dpi: int = DEFAULT_DPI,
) -> AutoCropReport:
    try:
        import pymupdf as fitz  # PyMuPDF
    except ImportError:
        import fitz  # type: ignore[no-redef]
    from google import genai
    from PIL import Image

    report = AutoCropReport()

    if figures_json_path is None:
        figures_json_path = Path(f"{exam_json_path}.figures.json")

    if not figures_json_path.is_file():
        return report

    figures_raw = json.loads(figures_json_path.read_text(encoding="utf-8"))
    if not isinstance(figures_raw, list) or len(figures_raw) == 0:
        return report

    exam_payload = json.loads(exam_json_path.read_text(encoding="utf-8"))
    exam_id = str(exam_payload.get("id") or exam_json_path.stem)

    config = load_env_config(require_supabase=not no_upload)
    client = genai.Client(api_key=config["gemini_api_key"])

    # Gom hình theo số trang để chỉ gọi 1 request Gemini / trang
    by_page: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for fig in figures_raw:
        if not isinstance(fig, dict):
            continue
        qid = str(fig.get("questionId") or "").strip()
        page_num = int(fig.get("page") or 0)
        if qid and page_num >= 1:
            by_page[page_num].append(fig)
            report.total_figures += 1

    if report.total_figures == 0:
        return report

    project_root = Path(__file__).resolve().parent.parent
    local_assets_dir = (
        project_root / "data" / "drafts" / "assets" / sanitize_storage_segment(exam_id)
    )
    local_assets_dir.mkdir(parents=True, exist_ok=True)

    doc = fitz.open(str(pdf_path))
    try:
        total_pages = len(doc)
        for page_num in sorted(by_page.keys()):
            page_figures = by_page[page_num]
            if page_num < 1 or page_num > total_pages:
                for fig in page_figures:
                    report.failed += 1
                    report.warnings.append(
                        f"Câu {fig.get('questionNumber', '?')} ({fig.get('questionId')}): Số trang {page_num} vượt quá tổng số trang PDF ({total_pages})."
                    )
                continue

            print(
                f"  -> Đang render trang {page_num}/{total_pages} ({dpi} DPI) và định vị {len(page_figures)} hình..."
            )
            page = doc[page_num - 1]
            pix = page.get_pixmap(dpi=dpi, alpha=False)
            page_png_bytes = pix.tobytes("png")
            page_img = Image.open(io.BytesIO(page_png_bytes)).convert("RGB")
            img_w, img_h = page_img.size

            try:
                detections = detect_figures_on_page_with_gemini(
                    client=client,
                    model_name=config["gemini_model"],
                    page_png_bytes=page_png_bytes,
                    page_number=page_num,
                    figures_on_page=page_figures,
                )
            except Exception as exc:
                for fig in page_figures:
                    report.failed += 1
                    msg = f"Trang {page_num} - {fig.get('questionId')}: Lỗi gọi Gemini Vision ({exc}). Giữ nguyên TODO_CROP_PAGE_{page_num}."
                    report.warnings.append(msg)
                    print(f"     [!] {msg}")
                continue

            for fig in page_figures:
                qid = str(fig["questionId"])
                qnum = fig.get("questionNumber", "?")
                det = detections.get(qid)

                if not det or not det.get("found"):
                    report.failed += 1
                    msg = f"Câu {qnum} ({qid}) trang {page_num}: Gemini không xác định được hình vẽ. Giữ nguyên TODO_CROP_PAGE_{page_num}."
                    report.warnings.append(msg)
                    print(f"     [!] {msg}")
                    continue

                raw_box = det.get("box_2d")
                if not isinstance(raw_box, list) or len(raw_box) != 4:
                    report.failed += 1
                    msg = f"Câu {qnum} ({qid}) trang {page_num}: Tọa độ box_2d không hợp lệ ({raw_box}). Giữ nguyên TODO_CROP_PAGE_{page_num}."
                    report.warnings.append(msg)
                    print(f"     [!] {msg}")
                    continue

                pixel_box = normalized_box_to_pixels(
                    raw_box, img_w, img_h, margin_ratio=DEFAULT_MARGIN_RATIO
                )
                is_valid, reason = validate_crop_box(
                    pixel_box,
                    img_w,
                    img_h,
                    min_px=DEFAULT_MIN_PX,
                    max_area_ratio=DEFAULT_MAX_AREA_RATIO,
                )
                if not is_valid:
                    report.failed += 1
                    msg = f"Câu {qnum} ({qid}) trang {page_num}: {reason} Giữ nguyên TODO_CROP_PAGE_{page_num}."
                    report.warnings.append(msg)
                    print(f"     [!] {msg}")
                    continue

                cropped = page_img.crop(pixel_box)
                polished = trim_white_margin_and_pad(
                    cropped, pad_px=DEFAULT_PADDING_PX
                )

                buf = io.BytesIO()
                polished.save(buf, format="PNG", optimize=True)
                cropped_png_bytes = buf.getvalue()

                local_file = local_assets_dir / f"{sanitize_storage_segment(qid)}.png"
                local_file.write_bytes(cropped_png_bytes)
                report.cropped_ok += 1
                report.local_paths[qid] = str(local_file)

                if no_upload:
                    print(f"     [OK - Local] {qid} -> {local_file}")
                    continue

                try:
                    public_url = upload_png_to_supabase_storage(
                        supabase_url=config["supabase_url"],
                        service_role_key=config["service_role_key"],
                        exam_id=exam_id,
                        question_id=qid,
                        png_bytes=cropped_png_bytes,
                    )
                    replace_question_image_url(exam_payload, qid, public_url)
                    report.uploaded_ok += 1
                    report.uploaded_urls[qid] = public_url
                    print(f"     [OK - Uploaded] {qid} -> {public_url}")
                except Exception as upload_exc:
                    report.failed += 1
                    report.warnings.append(
                        f"Câu {qnum} ({qid}): Đã cắt ảnh tại {local_file} nhưng lỗi upload Supabase ({upload_exc}). Giữ nguyên TODO_CROP_PAGE_{page_num}."
                    )
    finally:
        doc.close()

    if not no_upload and report.uploaded_ok > 0:
        exam_json_path.write_text(
            json.dumps(exam_payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    return report


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Tự động cắt hình vẽ từ PDF bằng Gemini Vision + PyMuPDF và tải lên Supabase Storage."
    )
    parser.add_argument("--pdf", required=True, help="Đường dẫn file PDF đề thi gốc.")
    parser.add_argument(
        "--exam-json",
        required=True,
        help="Đường dẫn file JSON đề thi (sẽ được cập nhật imageUrl nếu upload).",
    )
    parser.add_argument(
        "--figures-json",
        default=None,
        help="Đường dẫn file .figures.json (mặc định: <exam-json>.figures.json).",
    )
    parser.add_argument(
        "--dpi",
        type=int,
        default=DEFAULT_DPI,
        help=f"Độ phân giải render trang PDF (mặc định: {DEFAULT_DPI}).",
    )
    parser.add_argument(
        "--no-upload",
        action="store_true",
        help="Chỉ cắt và lưu ảnh cục bộ tại data/drafts/assets/, không tải lên Supabase.",
    )
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    pdf_path = Path(args.pdf)
    exam_json_path = Path(args.exam_json)
    figures_path = Path(args.figures_json) if args.figures_json else None

    if not pdf_path.is_file():
        print(f"LỖI: Không tìm thấy file PDF: {pdf_path}", file=sys.stderr)
        return 1
    if not exam_json_path.is_file():
        print(f"LỖI: Không tìm thấy file JSON đề thi: {exam_json_path}", file=sys.stderr)
        return 1

    try:
        report = process_exam_figures(
            pdf_path=pdf_path,
            exam_json_path=exam_json_path,
            figures_json_path=figures_path,
            no_upload=args.no_upload,
            dpi=args.dpi,
        )
    except Exception as exc:
        print(f"LỖI CẮT ẢNH TỰ ĐỘNG: {exc}", file=sys.stderr)
        return 1

    print("\n--- KẾT QUẢ TỰ ĐỘNG CẮT HÌNH ---")
    print(f"Tổng số hình phát hiện : {report.total_figures}")
    print(f"Cắt ảnh thành công     : {report.cropped_ok}")
    if args.no_upload:
        print("Chế độ                 : --no-upload (chỉ lưu cục bộ)")
    else:
        print(f"Đã tải lên exam-assets : {report.uploaded_ok}")
    print(f"Hình lỗi / giữ TODO    : {report.failed}")
    for w in report.warnings:
        print(f"  [!] {w}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
