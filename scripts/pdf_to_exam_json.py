#!/usr/bin/env python3
"""
Công cụ nội bộ bóc đề thi PDF Trường/Sở/Bộ GD/ĐHSP HN sang JSON chuẩn docs/EXAM_SCHEMA.json.

Sử dụng Gemini Files API + Structured JSON prompt, tự động dọn file upload trong khối finally,
kiểm tra sơ bộ bằng Pydantic và in báo cáo các câu cần cắt ảnh (TODO_CROP_PAGE_*) hoặc thiếu đáp án.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Literal, Optional

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field, ValidationError

VALID_EXAM_TYPES = ("THPT", "SPT")
VALID_SUBJECTS = (
    "TOAN",
    "VAN",
    "ANH",
    "LY",
    "HOA",
    "SINH",
    "SU",
    "DIA",
    "GDKTPL",
    "TIN",
    "CONG_NGHE_CN",
    "CONG_NGHE_NN",
)
VALID_SOURCE_TYPES = ("SO_TRUONG", "BO_GD", "DHSP_HN", "AI_WEEKLY")


# ============================================================================
# Pydantic Models kiểm chứng sơ bộ khớp docs/EXAM_SCHEMA.json
# ============================================================================


class McqQuestionModel(BaseModel):
    id: str
    number: int
    type: Literal["mcq"]
    content: str
    imageUrl: Optional[str] = None
    options: list[str] = Field(min_length=4, max_length=4)
    answer: int = Field(ge=0, le=3)
    points: float = Field(gt=0)
    explanation: Optional[str] = ""


class TrueFalseStatementModel(BaseModel):
    id: Literal["a", "b", "c", "d"]
    content: str
    answer: bool


class TrueFalseQuestionModel(BaseModel):
    id: str
    number: int
    type: Literal["true_false"]
    content: str
    imageUrl: Optional[str] = None
    statements: list[TrueFalseStatementModel] = Field(min_length=4, max_length=4)
    explanation: Optional[str] = ""


class ShortAnswerQuestionModel(BaseModel):
    id: str
    number: int
    type: Literal["short_answer"]
    content: str
    imageUrl: Optional[str] = None
    maxLength: int = 4
    acceptedAnswers: list[str] = Field(min_length=1)
    points: float = Field(gt=0)
    explanation: Optional[str] = ""


class PassageGroupQuestionModel(BaseModel):
    id: str
    type: Literal["passage_group"]
    title: Optional[str] = None
    passage: str
    imageUrl: Optional[str] = None
    subQuestions: list[dict[str, Any]] = Field(min_length=1)


class EssayRubricItemModel(BaseModel):
    step: str
    points: float = Field(gt=0)


class EssayQuestionModel(BaseModel):
    id: str
    number: int
    type: Literal["essay"]
    content: str
    imageUrl: Optional[str] = None
    allowTextInput: bool = True
    allowImageUpload: bool = True
    maxPoints: float = Field(gt=0)
    rubric: list[EssayRubricItemModel] = Field(min_length=1)
    sampleAnswer: str


class ExamSectionModel(BaseModel):
    id: str
    title: str
    description: Optional[str] = ""
    phase: Literal["OBJECTIVE", "ESSAY"]
    questions: list[dict[str, Any]] = Field(min_length=1)


class ExamPayloadModel(BaseModel):
    id: str
    title: str
    examType: Literal["THPT", "SPT"]
    subject: str
    sourceType: Optional[str] = None
    sourceLabel: Optional[str] = None
    durationMinutes: float = Field(gt=0)
    lockObjectiveOnEssay: bool = False
    sections: list[ExamSectionModel] = Field(min_length=1)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Bóc đề thi PDF sang file JSON chuẩn docs/EXAM_SCHEMA.json bằng Gemini."
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Đường dẫn tới file PDF đề thi.",
    )
    parser.add_argument(
        "--answer-pdf",
        default=None,
        help="(Tùy chọn) Đường dẫn tới file PDF đáp án / hướng dẫn chấm riêng.",
    )
    parser.add_argument(
        "--output",
        required=True,
        help="Đường dẫn file JSON đầu ra (VD: data/drafts/thpt-toan-so-hn.json).",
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
        help="Mã môn học trong 12 môn chuẩn.",
    )
    parser.add_argument(
        "--source-type",
        default="SO_TRUONG",
        choices=VALID_SOURCE_TYPES,
        help="Phân loại nguồn đề (mặc định: SO_TRUONG).",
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
        help="Thời gian làm bài tính bằng phút (VD: 90 hoặc 50).",
    )
    parser.add_argument(
        "--lock-objective-on-essay",
        action="store_true",
        help="Bật cơ chế khóa Trắc nghiệm khi chuyển sang Tự luận (tự bật cho Toán/Văn SPT).",
    )
    return parser.parse_args()


def load_project_env() -> tuple[str, str]:
    project_root = Path(__file__).resolve().parent.parent
    env_local = project_root / ".env.local"
    env_default = project_root / ".env"

    if env_local.exists():
        load_dotenv(dotenv_path=env_local, override=False)
    if env_default.exists():
        load_dotenv(dotenv_path=env_default, override=False)

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    if not api_key:
        raise RuntimeError(
            "Không tìm thấy GEMINI_API_KEY trong .env.local hoặc biến môi trường hệ thống."
        )
    return api_key, model


def load_schema_text() -> str:
    project_root = Path(__file__).resolve().parent.parent
    schema_path = project_root / "docs" / "EXAM_SCHEMA.json"
    if schema_path.exists():
        return schema_path.read_text(encoding="utf-8")
    return "{}"


def wait_for_file_active(client: genai.Client, uploaded: Any, timeout_sec: int = 120) -> Any:
    deadline = time.time() + timeout_sec
    current = uploaded
    while getattr(current, "state", None) and str(current.state).endswith("PROCESSING"):
        if time.time() > deadline:
            raise TimeoutError(f"Quá thời gian chờ Gemini xử lý file {current.name}.")
        time.sleep(2)
        current = client.files.get(name=current.name)
    if getattr(current, "state", None) and str(current.state).endswith("FAILED"):
        raise RuntimeError(f"Gemini không xử lý được file PDF: {current.name}")
    return current


def build_extraction_prompt(args: argparse.Namespace, schema_text: str, has_answer_pdf: bool) -> str:
    lock_flag = args.lock_objective_on_essay or (
        args.exam_type == "SPT" and args.subject in ("TOAN", "VAN")
    )
    source_label = args.source_label.strip() or (
        "Đề Trường / Sở GD&ĐT" if args.source_type == "SO_TRUONG" else args.source_type
    )

    return f"""
Bạn là chuyên gia số hóa đề thi THPT Quốc gia (GDPT 2018) và SPT 2027 (ĐH Sư phạm Hà Nội).
Nhiệm vụ: Trích xuất TOÀN BỘ nội dung từ file PDF đề thi{" và file PDF đáp án/lời giải đính kèm" if has_answer_pdf else ""} thành DUY NHẤT một đối tượng JSON hợp lệ khớp 100% với JSON Schema dưới đây.

=== METADATA BẮT BUỘC ===
- id: "{args.id}"
- title: "{args.title}"
- examType: "{args.exam_type}"
- subject: "{args.subject}"
- sourceType: "{args.source_type}"
- sourceLabel: "{source_label}"
- durationMinutes: {args.duration}
- lockObjectiveOnEssay: {"true" if lock_flag else "false"}

=== QUY TẮC TRÍCH XUẤT NGHIÊM NGẶT ===
1. CÔNG THỨC TOÁN / LÝ / HÓA / TIN HỌC:
   - Mọi công thức toán học, vật lí, hóa học BẮT BUỘC dùng chuẩn LaTeX tương thích KaTeX: `$...$` cho công thức nội dòng và `$$...$$` cho công thức khối riêng.
   - Tuyệt đối không làm hỏng phân số (`\\dfrac{{a}}{{b}}`), tích phân (`\\int_{{a}}^{{b}}`), giới hạn (`\\lim`), căn thức (`\\sqrt{{...}}`), vectơ (`\\vec{{u}}`, `\\overrightarrow{{AB}}`), ma trận/hệ phương trình (`\\begin{{cases}}...\\end{{cases}}`).
   - Giữ bảng số liệu bằng bảng Markdown hoặc LaTeX chuẩn.
   - Với môn Tin học, bọc mã nguồn trong khối Markdown ```python hoặc ```cpp.

2. NHẬN DIỆN CHÍNH XÁC 5 LOẠI CÂU HỎI:
   - `mcq`: Trắc nghiệm 4 lựa chọn A, B, C, D (`options` gồm đúng 4 chuỗi KHÔNG lặp chữ cái "A.", "B.", "C.", "D." ở đầu; `answer` là số nguyên `0..3` tương ứng A=0, B=1, C=2, D=3; `points` mặc định 0.25 với THPT trừ khi đề ghi khác).
   - `true_false`: Đúng/Sai 4 mệnh đề `a`, `b`, `c`, `d` (`statements` gồm đúng 4 phần tử có `id` lần lượt là `"a"`, `"b"`, `"c"`, `"d"` và `answer` là `true`/`false`).
   - `short_answer`: Trả lời ngắn (`maxLength`: 4 với THPT, `acceptedAnswers`: mảng chuỗi đáp án, dùng dấu phẩy thập phân chuẩn Việt Nam như `"12,5"`, `"-2,5"`, `points`: 0.5 hoặc theo đề).
   - `passage_group`: Gom toàn bộ các câu đọc hiểu / điền từ / câu hỏi chùm dùng chung một ngữ liệu vào `passage` và đặt từng câu hỏi con vào `subQuestions` (chỉ gồm `mcq`, `true_false`, `short_answer`).
   - `essay`: Câu tự luận đặt trong section có `"phase": "ESSAY"`, ghi rõ `maxPoints`, chia nhỏ `rubric` từng ý (0.25 - 0.5 điểm/ý) và `sampleAnswer` trình bày chi tiết bằng LaTeX.

3. HÌNH VẼ / ĐỒ THỊ / BẢNG ẢNH:
   - Nếu bất kỳ câu hỏi hoặc ngữ liệu nào trong PDF có đồ thị hàm số, hình học không gian, mạch điện, bản đồ, biểu đồ hoặc bảng ảnh không thể chuyển sang văn bản/Markdown thuần chính xác, PHẢI đặt:
     `"imageUrl": "TODO_CROP_PAGE_<so_trang>"` (ví dụ `"TODO_CROP_PAGE_3"`), thay vì tự bịa hình.
   - Nếu không có hình ảnh thì đặt `"imageUrl": null`.

4. KHI CHƯA CÓ ĐÁP ÁN TRONG PDF:
   - Nếu file PDF không chứa đáp án chính thức cho một câu nào đó, vẫn trích xuất đầy đủ nội dung câu hỏi; tạm đặt đáp án mặc định hợp lệ theo schema và ghi rõ `"[TODO_ANSWER] Chưa có đáp án trong PDF"` vào trường `explanation` (hoặc `sampleAnswer` với tự luận) để admin dễ rà soát bổ sung.

5. MÃ CÂU HỎI & SỐ THỨ TỰ:
   - Đặt `id` duy nhất không trùng lặp (ví dụ `"{args.id}-q1"`, `"{args.id}-q2"`, `"{args.id}-pg1"`...).
   - Giữ đúng `number` (1, 2, 3...) không trùng nhau trên toàn đề.

=== JSON SCHEMA THAM CHIẾU (docs/EXAM_SCHEMA.json) ===
{schema_text}

CHỈ TRẢ VỀ ĐÚNG JSON THUẦN (không bọc markdown ```json).
""".strip()


def strip_markdown_fences(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z0-9]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def validate_and_inspect(payload: dict[str, Any]) -> tuple[list[str], dict[str, int], list[str], list[str]]:
    """
    Kiểm tra cấu trúc cơ bản bằng Pydantic và thu thập thống kê:
    - errors: danh sách cảnh báo/lỗi cấu trúc
    - counts: số lượng từng dạng câu hỏi
    - todo_crops: các câu cần cắt ảnh TODO_CROP_PAGE_*
    - missing_answers: các câu đánh dấu thiếu đáp án [TODO_ANSWER]
    """
    errors: list[str] = []
    counts = {
        "mcq": 0,
        "true_false": 0,
        "short_answer": 0,
        "passage_group": 0,
        "essay": 0,
    }
    todo_crops: list[str] = []
    missing_answers: list[str] = []

    try:
        ExamPayloadModel.model_validate(payload)
    except ValidationError as exc:
        for err in exc.errors():
            loc = " -> ".join(str(p) for p in err["loc"])
            errors.append(f"[{loc}] {err['msg']}")

    def check_leaf(q: dict[str, Any], loc_prefix: str) -> None:
        q_type = q.get("type")
        q_num = q.get("number", "?")
        q_id = q.get("id", "?")
        label = f"Câu {q_num} ({q_id})"

        image_url = q.get("imageUrl")
        if isinstance(image_url, str) and "TODO_CROP" in image_url:
            todo_crops.append(f"{label}: {image_url}")

        explanation = str(q.get("explanation") or "")
        sample_answer = str(q.get("sampleAnswer") or "")
        if "TODO_ANSWER" in explanation or "TODO_ANSWER" in sample_answer:
            missing_answers.append(label)

        try:
            if q_type == "mcq":
                counts["mcq"] += 1
                McqQuestionModel.model_validate(q)
            elif q_type == "true_false":
                counts["true_false"] += 1
                TrueFalseQuestionModel.model_validate(q)
            elif q_type == "short_answer":
                counts["short_answer"] += 1
                ShortAnswerQuestionModel.model_validate(q)
            elif q_type == "essay":
                counts["essay"] += 1
                EssayQuestionModel.model_validate(q)
            else:
                errors.append(f"[{loc_prefix}] Loại câu hỏi không hợp lệ: {q_type}")
        except ValidationError as exc:
            for err in exc.errors():
                sub_loc = " -> ".join(str(p) for p in err["loc"])
                errors.append(f"[{loc_prefix} ({label}) -> {sub_loc}] {err['msg']}")

    for s_idx, sec in enumerate(payload.get("sections", [])):
        for q_idx, q in enumerate(sec.get("questions", [])):
            loc = f"Phần {s_idx + 1} -> Câu thứ {q_idx + 1}"
            if q.get("type") == "passage_group":
                counts["passage_group"] += 1
                pg_img = q.get("imageUrl")
                if isinstance(pg_img, str) and "TODO_CROP" in pg_img:
                    todo_crops.append(f"Ngữ liệu {q.get('id', '?')}: {pg_img}")
                try:
                    PassageGroupQuestionModel.model_validate(q)
                except ValidationError as exc:
                    for err in exc.errors():
                        sub_loc = " -> ".join(str(p) for p in err["loc"])
                        errors.append(f"[{loc} -> {sub_loc}] {err['msg']}")
                for sub_idx, sub in enumerate(q.get("subQuestions", [])):
                    check_leaf(sub, f"{loc} -> Câu con {sub_idx + 1}")
            else:
                check_leaf(q, loc)

    return errors, counts, todo_crops, missing_answers


def main() -> int:
    args = parse_args()

    input_pdf = Path(args.input)
    if not input_pdf.is_file():
        print(f"LỖI: Không tìm thấy file PDF đề thi: {input_pdf}", file=sys.stderr)
        return 1

    answer_pdf: Optional[Path] = None
    if args.answer_pdf:
        answer_pdf = Path(args.answer_pdf)
        if not answer_pdf.is_file():
            print(f"LỖI: Không tìm thấy file PDF đáp án: {answer_pdf}", file=sys.stderr)
            return 1

    try:
        api_key, model_name = load_project_env()
    except RuntimeError as exc:
        print(f"LỖI CẤU HÌNH: {exc}", file=sys.stderr)
        return 1

    schema_text = load_schema_text()
    client = genai.Client(api_key=api_key)
    uploaded_files: list[Any] = []

    try:
        print(f"[1/4] Đang tải PDF đề thi lên Gemini Files API: {input_pdf.name} ...")
        exam_file = client.files.upload(file=str(input_pdf))
        exam_file = wait_for_file_active(client, exam_file)
        uploaded_files.append(exam_file)

        if answer_pdf is not None:
            print(f"[1/4] Đang tải PDF đáp án lên Gemini Files API: {answer_pdf.name} ...")
            ans_file = client.files.upload(file=str(answer_pdf))
            ans_file = wait_for_file_active(client, ans_file)
            uploaded_files.append(ans_file)

        print(f"[2/4] Đang bóc tách đề thi bằng mô hình {model_name} (có thể mất 20-60 giây)...")
        prompt = build_extraction_prompt(args, schema_text, has_answer_pdf=answer_pdf is not None)
        contents: list[Any] = [*uploaded_files, prompt]

        response = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=types.GenerateContentConfig(
                temperature=0.1,
                response_mime_type="application/json",
            ),
        )

        raw_text = strip_markdown_fences(response.text or "")
        if not raw_text:
            print("LỖI: Gemini không trả về nội dung JSON.", file=sys.stderr)
            return 1

        try:
            payload = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            print(f"LỖI: Phản hồi AI không phải JSON hợp lệ: {exc}", file=sys.stderr)
            return 1

        # Chuẩn hóa lại metadata theo đúng tham số CLI admin đã nhập
        lock_flag = args.lock_objective_on_essay or (
            args.exam_type == "SPT" and args.subject in ("TOAN", "VAN")
        )
        payload["id"] = args.id
        payload["title"] = args.title
        payload["examType"] = args.exam_type
        payload["subject"] = args.subject
        payload["sourceType"] = args.source_type
        if args.source_label.strip():
            payload["sourceLabel"] = args.source_label.strip()
        payload["durationMinutes"] = args.duration
        payload["lockObjectiveOnEssay"] = lock_flag

        print("[3/4] Đang kiểm tra cấu trúc JSON theo EXAM_SCHEMA.json ...")
        errors, counts, todo_crops, missing_answers = validate_and_inspect(payload)

        output_path = Path(args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        print(f"[4/4] Đã lưu file JSON tại: {output_path.resolve()}")
        print("\n================ BÁO CÁO BÓC ĐỀ ================")
        print(f"Mã đề       : {payload['id']}")
        print(f"Tiêu đề     : {payload['title']}")
        print(f"Kỳ thi / Môn: {payload['examType']} / {payload['subject']} ({payload['durationMinutes']} phút)")
        print(f"Số phần     : {len(payload.get('sections', []))}")
        print(
            "Thống kê câu: "
            f"mcq={counts['mcq']}, "
            f"true_false={counts['true_false']}, "
            f"short_answer={counts['short_answer']}, "
            f"passage_group={counts['passage_group']}, "
            f"essay={counts['essay']}"
        )

        if todo_crops:
            print(f"\n[!] CẦN CẮT ẢNH ({len(todo_crops)} vị trí) — dùng mục Upload Ảnh trên /admin:")
            for item in todo_crops:
                print(f"    - {item}")
        else:
            print("\n[OK] Không phát hiện câu nào cần cắt ảnh (TODO_CROP).")

        if missing_answers:
            print(f"\n[!] CẦN BỔ SUNG ĐÁP ÁN ({len(missing_answers)} câu):")
            for item in missing_answers:
                print(f"    - {item}")
        else:
            print("[OK] Toàn bộ câu hỏi đã có đáp án.")

        if errors:
            print(f"\n[CẢNH BÁO] Phát hiện {len(errors)} lỗi schema cần chỉnh lại trên /admin:")
            for err in errors:
                print(f"    - {err}")
        else:
            print("[OK] Kiểm tra sơ bộ Pydantic PASS 100% — sẵn sàng nạp vào /admin để xem trước KaTeX!")

        print("================================================\n")
        return 0
    finally:
        # Luôn dọn file đã upload trên Gemini Files API
        for uploaded in uploaded_files:
            try:
                client.files.delete(name=uploaded.name)
            except Exception as cleanup_err:
                print(
                    f"[Cảnh báo] Không thể xóa file tạm trên Gemini ({uploaded.name}): {cleanup_err}",
                    file=sys.stderr,
                )


if __name__ == "__main__":
    raise SystemExit(main())
