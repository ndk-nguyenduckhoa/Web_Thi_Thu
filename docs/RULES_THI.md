# Quy chế & Luật chấm điểm — THPT (GDPT 2018) & SPT 2027

Tài liệu này tóm tắt cấu trúc 12 môn học, 5 dạng câu hỏi theo `docs/EXAM_SCHEMA.json` và toàn bộ công thức chấm điểm áp dụng thống nhất trong dự án **Web_Thi_Thu**.

---

## 1. Danh mục 12 môn học hỗ trợ

| Mã môn (`subject`) | Tên môn học | Kỳ thi áp dụng | Thời gian tiêu chuẩn (THPT / SPT) |
| --- | --- | --- | --- |
| `TOAN` | Toán học | THPT, SPT 2027 | 90 phút / 90 phút |
| `VAN` | Ngữ văn | THPT, SPT 2027 | 120 phút / 90 phút |
| `ANH` | Tiếng Anh | THPT, SPT 2027 | 50 phút / 60 phút |
| `LY` | Vật lí | THPT, SPT 2027 | 50 phút / 60 phút |
| `HOA` | Hóa học | THPT, SPT 2027 | 50 phút / 60 phút |
| `SINH` | Sinh học | THPT, SPT 2027 | 50 phút / 60 phút |
| `SU` | Lịch sử | THPT, SPT 2027 | 50 phút / 60 phút |
| `DIA` | Địa lí | THPT, SPT 2027 | 50 phút / 60 phút |
| `GDKTPL` | Giáo dục Kinh tế và Pháp luật | THPT, SPT 2027 | 50 phút / 60 phút |
| `TIN` | Tin học | THPT | 50 phút |
| `CONG_NGHE_CN` | Công nghệ (Công nghiệp) | THPT | 50 phút |
| `CONG_NGHE_NN` | Công nghệ (Nông nghiệp) | THPT | 50 phút |

---

## 2. Cấu trúc dạng câu hỏi & Công thức chấm điểm

Hệ thống sử dụng 1 lõi phòng thi duy nhất đọc dữ liệu theo `docs/EXAM_SCHEMA.json` và thực hiện chấm điểm khách quan 100% ở phía server (`/api/grade`).

### 2.1. Trắc nghiệm nhiều lựa chọn (`mcq`)
- Mỗi câu có 4 phương án `A, B, C, D` (chỉ số `0..3`), chỉ có 1 đáp án đúng.
- **Công thức điểm:** Trả lời đúng nhận đủ `points` của câu; trả lời sai hoặc bỏ trống nhận `0` điểm.

### 2.2. Trắc nghiệm Đúng / Sai 4 ý (`true_false`) — chuẩn THPT GDPT 2018
- Mỗi câu gồm 4 mệnh đề `a, b, c, d`, thí sinh chọn Đúng (`true`) hoặc Sai (`false`) cho từng ý.
- **Công thức tính điểm lũy tiến** (thang `1.0` điểm/câu):
  - Đúng **0 ý**: `0` điểm
  - Đúng **1 ý**: `0.1` điểm
  - Đúng **2 ý**: `0.25` điểm
  - Đúng **3 ý**: `0.5` điểm
  - Đúng **4 ý**: `1.0` điểm
- Ý bị bỏ trống được tính là không đúng.

### 2.3. Trắc nghiệm trả lời ngắn (`short_answer`)
- Ô nhập giới hạn tối đa `maxLength` ký tự (mặc định `4` ký tự với THPT, tính cả dấu âm `-` và dấu phẩy `,`).
- **Quy tắc chuẩn hóa trước khi so khớp:**
  1. Xóa toàn bộ khoảng trắng đầu, cuối và ở giữa chuỗi.
  2. Thay tất cả dấu chấm `.` thành dấu phẩy `,` (ví dụ: học sinh nhập `12.5`, ` 12,5 ` hay `12 , 5` đều được chuẩn hóa thành `12,5`).
  3. So khớp không phân biệt chữ hoa/thường với danh sách `acceptedAnswers` đã qua cùng bước chuẩn hóa.
- **Công thức điểm:** Khớp nhận đủ `points`; không khớp hoặc bỏ trống nhận `0` điểm.

### 2.4. Câu hỏi chùm theo ngữ liệu (`passage_group`)
- Hiển thị 1 ngữ liệu chung (đoạn văn đọc hiểu, bảng số liệu, sơ đồ, hình ảnh) đi kèm nhiều câu hỏi con (`subQuestions`) thuộc các dạng `mcq`, `true_false`, `short_answer`.
- **Công thức điểm:** Duyệt và chấm từng câu hỏi con độc lập theo đúng luật của dạng câu hỏi tương ứng.

### 2.5. Tự luận (`essay`) & Cơ chế khóa 2 giai đoạn SPT 2027
- Dành cho đề có phần Tự luận (đặc biệt Toán và Ngữ văn SPT 2027, hoặc Ngữ văn THPT).
- **Cơ chế khóa SPT (`lockObjectiveOnEssay: true`):**
  - Phòng thi chia thành 2 pha rõ rệt: `OBJECTIVE` (Trắc nghiệm) và `ESSAY` (Tự luận).
  - Ở pha `OBJECTIVE`, phần Tự luận bị khóa/ẩn chưa cho làm bài.
  - Khi bấm **"Chuyển sang phần Tự luận"**, hệ thống hiển thị hộp thoại xác nhận cảnh báo không thể quay lại sửa phần Trắc nghiệm.
  - Sau khi xác nhận: toàn bộ phần Trắc nghiệm bị **khóa cứng**, trạng thái khóa được lưu vào `localStorage` để tải lại trang (F5) không thể mở khóa ngược lại.
- **Hiển thị kết quả (Pha 1):**
  - Tách riêng **Điểm Trắc nghiệm (Chính xác)** và **Phần Tự luận (Tự đối chiếu Barem — AI chấm tự động sẽ bổ sung ở Pha 3)**.
  - Phần Tự luận hỗ trợ nhập văn bản trực tiếp và tải ảnh bài viết tay để xem trước, sau khi nộp hiển thị cạnh `rubric` từng ý và `sampleAnswer`.

---

## 3. Bảo mật đề thi (Chống xem trộm đáp án)
- API `GET /api/exams/[id]` bắt buộc gọi `sanitizeExamForClient(exam)` để loại bỏ hoàn toàn các trường `answer`, `acceptedAnswers`, `explanation`, `rubric`, `sampleAnswer` (kể cả trong câu hỏi con của `passage_group` và mệnh đề của `true_false`) trước khi trả JSON cho trình duyệt.
- Mọi thao tác chấm điểm trắc nghiệm chỉ thực hiện tại server qua `POST /api/grade`.
