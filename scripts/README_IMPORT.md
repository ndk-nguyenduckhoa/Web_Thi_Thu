# Hướng dẫn bóc đề PDF sang JSON bằng Python (`pdf_to_exam_json.py`)

Công cụ nội bộ giúp quản trị viên chuyển nhanh file PDF đề thi của Trường/Sở/Bộ GD/ĐHSP HN thành file `.json` đúng chuẩn [EXAM_SCHEMA.json](../docs/EXAM_SCHEMA.json), sau đó kiểm tra và xuất bản trên trang `/admin`.

---

## 1. Cài đặt thư viện Python (chỉ làm 1 lần trên Windows PowerShell)

Đảm bảo máy đã có Python 3.10+ và file `.env.local` ở thư mục gốc `Web_Thi_Thu` đã điền `GEMINI_API_KEY` (và tùy chọn `GEMINI_MODEL=gemini-2.5-flash`).

```powershell
cd C:\Users\ADMINS\Desktop\Web_Thi_Thu
pip install -r scripts/requirements.txt
```

---

## 2. Ví dụ lệnh chạy trên PowerShell Windows

### Ví dụ 1: Đề thi thử THPT môn Toán có file PDF đáp án riêng
```powershell
python scripts/pdf_to_exam_json.py `
  --input "C:\DeThi\toan-so-hanoi-2026.pdf" `
  --answer-pdf "C:\DeThi\dap-an-toan-so-hanoi-2026.pdf" `
  --output "data/drafts/thpt-toan-so-hanoi-2026.json" `
  --id "thpt-toan-so-hanoi-2026" `
  --title "Đề thi thử Tốt nghiệp THPT 2026 — Môn Toán (Sở GD&ĐT Hà Nội)" `
  --exam-type THPT `
  --subject TOAN `
  --source-type SO_TRUONG `
  --source-label "Sở GD&ĐT Hà Nội" `
  --duration 90
```

### Ví dụ 2: Đề thi thử SPT 2027 môn Toán (tự động bật khóa Trắc nghiệm khi sang Tự luận)
```powershell
python scripts/pdf_to_exam_json.py `
  --input "C:\DeThi\spt-2027-toan-de-02.pdf" `
  --output "data/drafts/spt-toan-2027-de-02.json" `
  --id "spt-toan-2027-de-02" `
  --title "Đề thi thử ĐGNL SPT 2027 — Môn Toán (Đề 02)" `
  --exam-type SPT `
  --subject TOAN `
  --source-type DHSP_HN `
  --source-label "Đề phát triển SPT 2027" `
  --duration 90 `
  --lock-objective-on-essay
```

### Ví dụ 3: Đề thi thử THPT môn Tiếng Anh (có câu hỏi chùm `passage_group`)
```powershell
python scripts/pdf_to_exam_json.py `
  --input "C:\DeThi\anh-chuyen-khtn-2026.pdf" `
  --output "data/drafts/thpt-anh-khtn-2026.json" `
  --id "thpt-anh-khtn-2026" `
  --title "Đề thi thử THPT 2026 — Môn Tiếng Anh (THPT Chuyên KHTN)" `
  --exam-type THPT `
  --subject ANH `
  --source-type SO_TRUONG `
  --source-label "THPT Chuyên KHTN" `
  --duration 50
```

---

## 3. Quy trình rà soát & xuất bản trong 2 phút trên `/admin`

1. Xem báo cáo in ra trên terminal sau khi script chạy xong:
   - Nếu có các câu báo **`TODO_CROP_PAGE_<so_trang>`**: cắt hình/đồ thị từ đúng trang PDF đó, tải lên tab **Tải ảnh đề thi (`exam-assets`)** trên `/admin`, bấm **Copy URL** và dán thay vào trường `imageUrl` trong file JSON.
   - Nếu có câu báo **`[TODO_ANSWER]`**: điền bổ sung đáp án chuẩn.
2. Mở trang `/admin` → tab **Nạp / Sửa đề JSON & Preview** → bấm **Tải file .json từ máy**.
3. Bấm **Kiểm tra hợp lệ (Validate)** → bấm **Xem trước đề (Preview)** để rà nhanh công thức KaTeX và hình ảnh.
4. Bấm **Lưu & Xuất bản** để đưa đề lên Kho đề ngay lập tức.
