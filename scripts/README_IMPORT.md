# Hướng dẫn Quy trình Nhập Đề Tự Động (PDF/Link → JSON → Cắt Ảnh → Bản Nháp `/admin`)

Hệ thống cung cấp chuỗi công cụ tự động khép kín giúp chuyển nhanh file PDF (hoặc link Google Drive / link PDF trực tiếp) thành đề thi chuẩn [EXAM_SCHEMA.json](../docs/EXAM_SCHEMA.json), tự động cắt hình vẽ tải lên Supabase Storage `exam-assets`, và đẩy lên web ở trạng thái **Bản nháp** chờ chủ web duyệt trên `/admin`.

---

## 1. Cài đặt thư viện Python trên Windows (chỉ làm 1 lần)

Yêu cầu Python 3.10+, Node.js đã cài `npm install`, và file `.env.local` ở thư mục gốc `Web_Thi_Thu` đã khai báo đủ:
- `GEMINI_API_KEY` (và tùy chọn `GEMINI_MODEL=gemini-2.5-flash`)
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Chạy lệnh cài thư viện (không cần cài Poppler nhờ `pymupdf`):
```powershell
cd C:\Users\ADMINS\Desktop\Web_Thi_Thu
pip install -r scripts/requirements.txt
```

---

## 2. Chạy trọn gói 1 lệnh (`scripts/import_exam_pipeline.py`)

### Cách A: Đưa link PDF hoặc link chia sẻ Google Drive (`--url`)
```powershell
python scripts/import_exam_pipeline.py `
  --url "https://drive.google.com/file/d/<FILE_ID>/view?usp=sharing" `
  --id "thpt-toan-so-hanoi-2026" `
  --title "Đề thi thử Tốt nghiệp THPT 2026 — Môn Toán (Sở GD&ĐT Hà Nội)" `
  --exam-type THPT `
  --subject TOAN `
  --source-type SO_TRUONG `
  --source-label "Sở GD&ĐT Hà Nội - Lần 1 2026" `
  --duration 90
```

### Cách B: Thả file PDF vào `data/inbox/` và chạy bằng `--input` (kèm đáp án riêng tùy chọn)
```powershell
python scripts/import_exam_pipeline.py `
  --input "data/inbox/spt-2027-toan-de-02.pdf" `
  --answer-pdf "data/inbox/spt-2027-toan-de-02-dapan.pdf" `
  --id "spt-toan-2027-de-02" `
  --title "Đề thi thử ĐGNL SPT 2027 — Môn Toán (Đề 02)" `
  --exam-type SPT `
  --subject TOAN `
  --source-type DHSP_HN `
  --source-label "Đề phát triển SPT 2027" `
  --duration 90 `
  --lock-objective-on-essay
```

> **Chế độ Bản nháp mặc định:** Pipeline luôn đẩy đề lên Supabase với `is_published = false` (`--draft`). Sau khi thấy thông báo `[BẢN NHÁP - SẴN SÀNG DUYỆT TRÊN /admin]`, bạn mở `/admin` → bấm **Sửa JSON** → **Xem trước đề (Preview)** để rà công thức KaTeX và hình vừa cắt, rồi bật **Xuất bản**.  
> Chỉ thêm cờ `--auto-publish` khi bạn thực sự muốn xuất bản trực tiếp không cần duyệt.

---

## 3. Chạy lẻ từng công cụ khi cần test cục bộ

- **Chỉ bóc PDF sang JSON + `.figures.json`:**
  ```powershell
  python scripts/pdf_to_exam_json.py --input "data/inbox/de.pdf" --output "data/drafts/de.json" --id "thpt-toan-test" --title "Đề thử" --exam-type THPT --subject TOAN --duration 90
  ```
- **Test cắt hình cục bộ không tải lên Supabase (`--no-upload`):**
  ```powershell
  python scripts/auto_crop_assets.py --pdf "data/inbox/de.pdf" --exam-json "data/drafts/de.json" --no-upload
  ```
  Ảnh cắt được lưu xem trước tại `data/drafts/assets/<exam_id>/<question_id>.png`.
- **Kiểm tra Zod và nạp thủ công file JSON lên Supabase:**
  ```powershell
  npm run publish-exam -- --file data/drafts/de.json --draft
  ```
