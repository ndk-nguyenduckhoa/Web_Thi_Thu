#!/usr/bin/env python3
"""
Công cụ chạy trọn gói 1 lệnh:
  Tự tải PDF (nếu truyền --url / Google Drive)
  -> Bóc đề PDF sang JSON + .figures.json (pdf_to_exam_json.py)
  -> Tự động cắt hình vẽ & tải lên Supabase Storage exam-assets (auto_crop_assets.py)
  -> Kiểm tra Zod & đẩy lên Supabase ở trạng thái BẢN NHÁP (npm run publish-exam -- --draft)
  -> Dọn file phụ .figures.json & in Báo cáo duyệt nhanh.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from pdf_to_exam_json import (  # noqa: E402
    VALID_EXAM_TYPES,
    VALID_SOURCE_TYPES,
    VALID_SUBJECTS,
    get_figures_sidecar_path,
)

GDRIVE_FILE_D_RE = re.compile(r"/file/d/([a-zA-Z0-9_-]+)")


# ============================================================================
# Các hàm tiện ích thuần xử lý URL Google Drive & kiểm tra PDF (được unit test)
# ============================================================================


def convert_google_drive_url(url: str) -> str:
    """
    Chuyển đổi các dạng link chia sẻ Google Drive sang URL tải trực tiếp:
    - https://drive.google.com/file/d/<ID>/view?usp=sharing -> https://drive.google.com/uc?export=download&id=<ID>
    - https://drive.google.com/open?id=<ID>                -> https://drive.google.com/uc?export=download&id=<ID>
    - https://drive.google.com/uc?id=<ID>&export=view      -> https://drive.google.com/uc?export=download&id=<ID>
    Giữ nguyên nếu là link PDF trực tiếp ngoài Google Drive.
    """
    cleaned = url.strip()
    if not cleaned:
        raise ValueError("URL tải PDF không được để trống.")

    parsed = urlparse(cleaned)
    host = (parsed.hostname or "").lower()

    if host in ("drive.google.com", "docs.google.com"):
        m = GDRIVE_FILE_D_RE.search(parsed.path)
        if m:
            file_id = m.group(1)
            return f"https://drive.google.com/uc?export=download&id={file_id}"

        qs = parse_qs(parsed.query)
        if "id" in qs and qs["id"]:
            file_id = qs["id"][0].strip()
            if file_id:
                return f"https://drive.google.com/uc?export=download&id={file_id}"

    return cleaned


def is_valid_pdf_bytes(content: bytes) -> bool:
    """Kiểm tra dữ liệu nhị phân có đúng header %PDF- trong 1024 byte đầu không."""
    if not content or len(content) < 5:
        return False
    return b"%PDF-" in content[:1024]


def download_pdf_to_inbox(url: str, dest_path: Path) -> Path:
    """
    Tải file PDF từ URL trực tiếp hoặc link chia sẻ Google Drive vào data/inbox/,
    kiểm tra header %PDF để phát hiện sớm trang HTML/đăng nhập.
    """
    import httpx

    direct_url = convert_google_drive_url(url)
    dest_path.parent.mkdir(parents=True, exist_ok=True)

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        )
    }

    with httpx.Client(follow_redirects=True, timeout=60.0, headers=headers) as client:
        res = client.get(direct_url)
        if res.status_code != 200:
            raise RuntimeError(
                f"Không thể tải PDF từ liên kết (HTTP {res.status_code}). "
                "Vui lòng tải file thủ công về máy và thả vào thư mục data/inbox/ rồi chạy lại bằng --input."
            )

        content = res.content

        # Xử lý trang xác nhận tải file lớn của Google Drive (confirm token / usercontent form)
        if not is_valid_pdf_bytes(content) and "drive.google.com" in direct_url:
            html_text = content.decode("utf-8", errors="ignore")
            confirm_match = re.search(r'name="confirm"\s+value="([^"]+)"', html_text)
            uuid_match = re.search(r'name="uuid"\s+value="([^"]+)"', html_text)
            id_match = re.search(r"id=([a-zA-Z0-9_-]+)", direct_url)
            if id_match and (confirm_match or "drive.usercontent.google.com" in html_text):
                file_id = id_match.group(1)
                params = {
                    "id": file_id,
                    "export": "download",
                    "confirm": confirm_match.group(1) if confirm_match else "t",
                }
                if uuid_match:
                    params["uuid"] = uuid_match.group(1)
                res2 = client.get(
                    "https://drive.usercontent.google.com/download", params=params
                )
                if res2.status_code == 200:
                    content = res2.content

    if not is_valid_pdf_bytes(content):
        raise RuntimeError(
            "Liên kết không trả về file PDF hợp lệ (không có header %PDF — có thể link yêu cầu đăng nhập, "
            "bị khóa quyền chia sẻ hoặc trỏ tới trang web HTML). "
            "Vui lòng tải file PDF thủ công thả vào thư mục data/inbox/ rồi chạy lại bằng tham số --input."
        )

    dest_path.write_bytes(content)
    return dest_path


def count_exam_questions_by_type(exam_payload: dict[str, Any]) -> dict[str, int]:
    counts = {
        "mcq": 0,
        "true_false": 0,
        "short_answer": 0,
        "passage_group": 0,
        "essay": 0,
    }
    for sec in exam_payload.get("sections", []):
        for q in sec.get("questions", []):
            q_type = q.get("type")
            if q_type == "passage_group":
                counts["passage_group"] += 1
                for sub in q.get("subQuestions", []):
                    st = sub.get("type")
                    if st in counts:
                        counts[st] += 1
            elif q_type in counts:
                counts[q_type] += 1
    return counts


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Pipeline trọn gói 1 lệnh: Tải PDF -> Bóc JSON -> Tự cắt & upload ảnh -> Đẩy Bản nháp lên Supabase."
    )
    source_group = parser.add_mutually_exclusive_group(required=True)
    source_group.add_argument(
        "--input",
        help="Đường dẫn tới file PDF đề thi cục bộ (VD: data/inbox/de-toan.pdf).",
    )
    source_group.add_argument(
        "--url",
        help="Liên kết PDF trực tiếp hoặc link chia sẻ Google Drive của đề thi.",
    )

    answer_group = parser.add_mutually_exclusive_group(required=False)
    answer_group.add_argument(
        "--answer-pdf",
        default=None,
        help="(Tùy chọn) Đường dẫn tới file PDF đáp án/lời giải riêng.",
    )
    answer_group.add_argument(
        "--answer-url",
        default=None,
        help="(Tùy chọn) Liên kết PDF hoặc Google Drive của file đáp án riêng.",
    )

    parser.add_argument(
        "--id",
        required=True,
        help="Mã đề thi duy nhất (chỉ gồm chữ cái không dấu, số, '-', '_').",
    )
    parser.add_argument(
        "--title",
        required=True,
        help="Tiêu đề đề thi hiển thị trên web.",
    )
    parser.add_argument(
        "--exam-type",
        required=True,
        choices=VALID_EXAM_TYPES,
        help="Loại kỳ thi: THPT hoặc SPT.",
    )
    parser.add_argument(
        "--subject",
        required=True,
        choices=VALID_SUBJECTS,
        help="Mã 12 môn học chuẩn.",
    )
    parser.add_argument(
        "--source-type",
        default="SO_TRUONG",
        choices=VALID_SOURCE_TYPES,
        help="Nguồn đề (mặc định: SO_TRUONG).",
    )
    parser.add_argument(
        "--source-label",
        default="",
        help="Nhãn nguồn hiển thị (VD: 'Sở GD&ĐT Hà Nội - Lần 1 2026').",
    )
    parser.add_argument(
        "--duration",
        required=True,
        type=int,
        help="Thời gian làm bài (phút).",
    )
    parser.add_argument(
        "--lock-objective-on-essay",
        action="store_true",
        help="Bật cơ chế khóa Trắc nghiệm khi sang Tự luận (tự bật cho Toán/Văn SPT).",
    )
    parser.add_argument(
        "--auto-publish",
        action="store_true",
        default=False,
        help="Xuất bản ngay lên Kho đề (mặc định False = đẩy ở trạng thái BẢN NHÁP chờ duyệt trên /admin).",
    )
    parser.add_argument(
        "--no-upload",
        action="store_true",
        default=False,
        help="(Test cục bộ) Chỉ cắt ảnh về data/drafts/assets/ và bỏ qua bước đẩy lên Supabase.",
    )
    return parser.parse_args(argv)


def resolve_npm_executable() -> str:
    if sys.platform.startswith("win"):
        return shutil.which("npm.cmd") or shutil.which("npm") or "npm.cmd"
    return shutil.which("npm") or "npm"


def main(argv: Optional[list[str]] = None) -> int:
    from auto_crop_assets import AutoCropReport, process_exam_figures

    args = parse_args(argv)

    inbox_dir = PROJECT_ROOT / "data" / "inbox"
    drafts_dir = PROJECT_ROOT / "data" / "drafts"
    inbox_dir.mkdir(parents=True, exist_ok=True)
    drafts_dir.mkdir(parents=True, exist_ok=True)

    # BƯỚC 1: Chuẩn bị file PDF đề thi & đáp án (tải từ --url nếu có)
    if args.url:
        exam_pdf = inbox_dir / f"{args.id}.pdf"
        print(f"[Pipeline 1/4] Đang tải PDF đề thi từ URL về {exam_pdf} ...")
        try:
            download_pdf_to_inbox(args.url, exam_pdf)
        except Exception as exc:
            print(f"LỖI TẢI PDF ĐỀ THI: {exc}", file=sys.stderr)
            return 1
        print(f"  ✓ Đã tải PDF đề thi hợp lệ ({exam_pdf.stat().st_size // 1024} KB).")
    else:
        exam_pdf = Path(args.input)
        if not exam_pdf.is_file():
            print(f"LỖI: Không tìm thấy file PDF đề thi: {exam_pdf}", file=sys.stderr)
            return 1

    answer_pdf: Optional[Path] = None
    if args.answer_url:
        answer_pdf = inbox_dir / f"{args.id}-answer.pdf"
        print(f"[Pipeline 1/4] Đang tải PDF đáp án từ URL về {answer_pdf} ...")
        try:
            download_pdf_to_inbox(args.answer_url, answer_pdf)
        except Exception as exc:
            print(f"LỖI TẢI PDF ĐÁP ÁN: {exc}", file=sys.stderr)
            return 1
        print(f"  ✓ Đã tải PDF đáp án hợp lệ ({answer_pdf.stat().st_size // 1024} KB).")
    elif args.answer_pdf:
        answer_pdf = Path(args.answer_pdf)
        if not answer_pdf.is_file():
            print(f"LỖI: Không tìm thấy file PDF đáp án: {answer_pdf}", file=sys.stderr)
            return 1

    output_json = drafts_dir / f"{args.id}.json"
    figures_json = get_figures_sidecar_path(output_json)

    # BƯỚC 2: Gọi pdf_to_exam_json.py bóc đề sang JSON + .figures.json
    print(f"[Pipeline 2/4] Đang bóc đề PDF sang {output_json} ...")
    extract_cmd = [
        sys.executable,
        str(SCRIPT_DIR / "pdf_to_exam_json.py"),
        "--input",
        str(exam_pdf),
        "--output",
        str(output_json),
        "--id",
        args.id,
        "--title",
        args.title,
        "--exam-type",
        args.exam_type,
        "--subject",
        args.subject,
        "--source-type",
        args.source_type,
        "--duration",
        str(args.duration),
    ]
    if args.source_label:
        extract_cmd.extend(["--source-label", args.source_label])
    if answer_pdf is not None:
        extract_cmd.extend(["--answer-pdf", str(answer_pdf)])
    if args.lock_objective_on_essay:
        extract_cmd.append("--lock-objective-on-essay")

    extract_proc = subprocess.run(extract_cmd, cwd=str(PROJECT_ROOT))
    if extract_proc.returncode != 0:
        print("LỖI: Bước bóc đề PDF sang JSON thất bại.", file=sys.stderr)
        return extract_proc.returncode

    # BƯỚC 3: Tự động cắt hình & tải lên Supabase Storage (exam-assets) nếu có hình
    crop_report = AutoCropReport()
    if figures_json.is_file():
        figures_list = json.loads(figures_json.read_text(encoding="utf-8"))
        if isinstance(figures_list, list) and len(figures_list) > 0:
            print(
                f"[Pipeline 3/4] Phát hiện {len(figures_list)} hình vẽ — đang tự động cắt & tải lên exam-assets..."
            )
            try:
                crop_report = process_exam_figures(
                    pdf_path=exam_pdf,
                    exam_json_path=output_json,
                    figures_json_path=figures_json,
                    no_upload=args.no_upload,
                )
            except Exception as exc:
                print(f"LỖI CẮT ẢNH TỰ ĐỘNG: {exc}", file=sys.stderr)
                return 1
        else:
            print("[Pipeline 3/4] Đề không có hình vẽ cần cắt — bỏ qua bước cắt ảnh.")
    else:
        print("[Pipeline 3/4] Không có file .figures.json — bỏ qua bước cắt ảnh.")

    # BƯỚC 4: Kiểm tra Zod & đẩy lên Supabase (mặc định --draft để chủ web duyệt trên /admin)
    publish_status_label = "[CHƯA ĐẨY LÊN SUPABASE (--no-upload)]"
    if not args.no_upload:
        publish_flag = "--publish" if args.auto_publish else "--draft"
        print(
            f"[Pipeline 4/4] Đang kiểm tra Zod và nạp đề lên Supabase ({publish_flag})..."
        )
        npm_bin = resolve_npm_executable()
        publish_cmd = [
            npm_bin,
            "run",
            "publish-exam",
            "--",
            "--file",
            str(output_json),
            publish_flag,
        ]
        pub_proc = subprocess.run(publish_cmd, cwd=str(PROJECT_ROOT))
        if pub_proc.returncode != 0:
            print(
                "LỖI: Bước kiểm tra Zod / đẩy đề lên Supabase thất bại. File nháp vẫn được giữ lại tại:",
                output_json,
                file=sys.stderr,
            )
            return pub_proc.returncode

        publish_status_label = (
            "[ĐÃ XUẤT BẢN TRỰC TIẾP]"
            if args.auto_publish
            else "[BẢN NHÁP - SẴN SÀNG DUYỆT TRÊN /admin]"
        )

    # Dọn file phụ .figures.json sau khi hoàn tất
    if figures_json.exists():
        try:
            figures_json.unlink()
        except OSError:
            pass

    exam_data = json.loads(output_json.read_text(encoding="utf-8"))
    counts = count_exam_questions_by_type(exam_data)
    total_leaf = (
        counts["mcq"] + counts["true_false"] + counts["short_answer"] + counts["essay"]
    )

    print("\n================ BÁO CÁO DUYỆT NHANH ================")
    print(f"Mã đề            : {exam_data.get('id')}")
    print(f"Tên đề           : {exam_data.get('title')}")
    print(
        f"Kỳ thi / Môn     : {exam_data.get('examType')} / {exam_data.get('subject')} ({exam_data.get('durationMinutes')} phút)"
    )
    print(
        f"Tổng số câu      : {total_leaf} câu "
        f"(mcq={counts['mcq']}, true_false={counts['true_false']}, "
        f"short_answer={counts['short_answer']}, passage_group={counts['passage_group']}, "
        f"essay={counts['essay']})"
    )
    if args.no_upload:
        print(
            f"Hình vẽ tự cắt   : {crop_report.cropped_ok}/{crop_report.total_figures} ảnh cục bộ "
            f"(lỗi: {crop_report.failed})"
        )
    else:
        print(
            f"Hình vẽ tự cắt   : {crop_report.uploaded_ok}/{crop_report.total_figures} ảnh đã upload thành công "
            f"(còn lỗi cần kiểm tra: {crop_report.failed})"
        )
    if crop_report.warnings:
        print("Cảnh báo hình vẽ :")
        for w in crop_report.warnings:
            print(f"  - {w}")
    print(f"File JSON cục bộ : {output_json}")
    print(f"Trạng thái web   : {publish_status_label}")
    print("=====================================================\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
