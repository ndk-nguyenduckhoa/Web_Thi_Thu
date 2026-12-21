# AGENTS.md — Quy tắc phát triển dự án Web_Thi_Thu

## 1. Mục tiêu dự án
Xây dựng web thi thử trực tuyến chuẩn kỳ thi **Tốt nghiệp THPT (chương trình GDPT 2018)** và **Đánh giá năng lực ĐH Sư phạm Hà Nội (SPT 2027)** cho học sinh lớp 12, hỗ trợ đầy đủ 12 môn học theo kiến trúc hướng dữ liệu (Data-driven): dùng 1 lõi phòng thi duy nhất đọc dữ liệu từ file JSON chuẩn hóa (`docs/EXAM_SCHEMA.json`).

## 2. Công nghệ bắt buộc (Tech Stack)
- **Framework:** Next.js (App Router) + TypeScript (strict mode).
- **Styling:** Tailwind CSS.
- **Hiển thị công thức Toán/Khoa học:** KaTeX (`katex`, `react-markdown`, `remark-math`, `rehype-katex`). Không dùng MathJax.
- **Kiểm thử tự động:** Vitest (`vitest`) cho toàn bộ logic chấm điểm và chuẩn hóa dữ liệu.
- **Icon:** `lucide-react`.

## 3. Ràng buộc chi phí, bảo mật & phạm vi theo Pha
- **Pha 1 (đã hoàn thành):** Lõi phòng thi cục bộ bằng file JSON trong `data/samples/`, chấm điểm tự động phía server và chống lộ đáp án.
- **Pha 2 (đã hoàn thành — Supabase + Auth + Storage + Admin):**
  - **TUYỆT ĐỐI KHÔNG** đưa `SUPABASE_SERVICE_ROLE_KEY` ra client component hoặc bất kỳ biến môi trường nào có tiền tố `NEXT_PUBLIC_`. Client `service_role` chỉ được phép import và sử dụng trong Next.js Server Components, Route Handlers hoặc script chạy phía máy chủ.
  - **Bắt buộc bật Row Level Security (RLS)** trên toàn bộ các bảng Supabase (`profiles`, `exams`, `attempts`, `ai_usage_logs`).
  - **Bảo vệ tuyệt đối bảng `exams`:** Vì cột `payload_json` chứa toàn bộ đáp án, lời giải và barem, **KHÔNG** cấp quyền `SELECT` cho role `anon` hay `authenticated` ở mức RLS. Toàn bộ việc đọc danh sách đề, tải đề cho phòng thi (tẩy đáp án qua `sanitizeExamForClient`) và chấm điểm PHẢI đi qua Next.js Server/API Routes sử dụng `service_role` client, ngăn chặn hoàn toàn việc dùng `anon key` gọi thẳng REST API của Supabase để lấy trộm đáp án.
  - **Kiểm soát quyền quản trị (`/admin` & `/api/admin/**`):** Mọi trang và API quản trị bắt buộc kiểm tra phiên đăng nhập hợp lệ kèm `isAdminEmail(user.email)` ở phía server (trả `403` nếu không phải admin).
- **Pha 3 (hiện tại — AI chấm riêng Tự luận & Tool bóc PDF sang JSON):**
  - **Bảo mật `GEMINI_API_KEY`:** Chỉ được sử dụng ở server (API Routes, server lib hoặc script nội bộ chạy cục bộ), **TUYỆT ĐỐI KHÔNG** gắn tiền tố `NEXT_PUBLIC_` hay import vào Client Component.
  - **Không bao giờ tin dữ liệu đáp án từ client:** Không bao giờ tin tưởng `rubric`, `maxPoints` hoặc `sampleAnswer` gửi lên từ trình duyệt — bắt buộc truy vấn lại từ `exams.payload_json` trong Supabase bằng `service_role`.
  - **Phạm vi AI chặt chẽ:** Phần Trắc nghiệm (`mcq`), Đúng/Sai (`true_false`), Trả lời ngắn (`short_answer`) — kể cả nằm trong `passage_group` — **TUYỆT ĐỐI KHÔNG** gửi sang AI; giữ nguyên 100% logic chấm bằng code trong `src/lib/grading.ts`. AI chỉ chấm cho câu có `type === "essay"` khi người dùng đã đăng nhập bấm nút yêu cầu.
  - **Kiểm soát hạn mức & cache phía server:** Mọi giới hạn lượt chấm/ngày (`AI_ESSAY_DAILY_LIMIT`) phải kiểm tra ở server qua bảng `ai_usage_logs` theo ngày múi giờ Việt Nam (`Asia/Ho_Chi_Minh`); kết quả sau khi chấm được lưu vào `attempts.essay_grading_json` để xem lại không tốn thêm lượt API.
- **Chống xem trộm đáp án:** API trả đề cho phòng thi (`/api/exams/[id]`) **BẮT BUỘC** phải loại bỏ hoàn toàn các trường `answer`, `acceptedAnswers`, `explanation`, `rubric`, `sampleAnswer` trước khi gửi về client. Mọi phép chấm điểm khách quan phải chạy ở phía server (`/api/grade`).
- **Bảo mật file cấu hình:** Luôn đảm bảo `.env*` (ngoại trừ `.env.example`) nằm trong `.gitignore`.

## 4. Luật thi & Công thức chấm điểm (Cấm tự ý suy diễn)
Mọi logic trong `src/lib/grading.ts` phải tuân thủ chính xác:
1. **Trắc nghiệm nhiều lựa chọn (`mcq`):** Đúng nhận đủ `points` của câu, sai hoặc bỏ trống nhận `0`.
2. **Đúng / Sai 4 ý (`true_false`) chuẩn THPT GDPT 2018:** Tính điểm lũy tiến theo số ý đúng trong 1 câu (mặc định thang `1.0` điểm/câu):
   - Đúng 0 ý = `0` điểm
   - Đúng 1 ý = `0.1` điểm
   - Đúng 2 ý = `0.25` điểm
   - Đúng 3 ý = `0.5` điểm
   - Đúng 4 ý = `1.0` điểm
3. **Trả lời ngắn (`short_answer`):**
   - Tối đa `maxLength` ký tự (mặc định 4 ký tự với THPT, kể cả dấu `-` và dấu phẩy `,`).
   - Trước khi so khớp, bắt buộc chuẩn hóa chuỗi: xóa mọi khoảng trắng đầu/cuối và ở giữa, đổi dấu `.` thành `,` (để học sinh nhập `12.5` hay `12,5` đều chấm đúng nếu đáp án là `12,5`).
4. **Câu hỏi chùm (`passage_group`):** Hiển thị 1 ngữ liệu chung (đoạn văn/bảng số liệu/hình ảnh) đi kèm nhiều câu hỏi con (`mcq`, `true_false`, `short_answer`). Chấm điểm từng câu hỏi con theo đúng luật tương ứng.
5. **Tự luận (`essay`) & Cơ chế khóa SPT 2027:**
   - Nếu đề có `"lockObjectiveOnEssay": true` (Toán và Ngữ văn SPT 2027), phòng thi chia 2 giai đoạn rõ rệt: đang làm phần Trắc nghiệm (`OBJECTIVE`) và đã chuyển sang Tự luận (`ESSAY`).
   - Khi học sinh bấm chuyển sang phần Tự luận, phải hiện hộp thoại xác nhận cảnh báo không thể quay lại sửa phần Trắc nghiệm. Sau khi xác nhận, **khóa cứng toàn bộ phần Trắc nghiệm** và lưu trạng thái khóa vào `localStorage` để tải lại trang (F5) không mở khóa được.
   - Phần Tự luận hỗ trợ gõ chữ và tải ảnh bài viết tay xem trước (Pha 1 chưa gọi AI; ở trang kết quả phải tách riêng **Điểm Trắc nghiệm (Chính xác)** và **Phần Tự luận (Tự đối chiếu Barem — AI chấm sẽ kích hoạt ở Pha 3)**).

## 5. Tiêu chuẩn giao diện (UI/UX)
- Phong cách **phòng thi thật, sạch sẽ, trung tính, dễ đọc lâu**: nền trắng/xám rất nhạt (`#F8FAFC`), chữ đậm dễ nhìn (`#0F172A`), màu nhấn xanh dương giáo dục (`#1D4ED8`) hoặc xanh lục cho trạng thái đã làm.
- **Cấm** thiết kế kiểu màu mè, neon, glassmorphism, hoạt ảnh cầu kỳ hay gradient nặng kiểu landing page quảng cáo.
- Màn hình phòng thi trên máy tính chia 2 cột: trái hiển thị đề bài/câu hỏi, phải là thanh điều hướng cố định (đồng hồ đếm ngược, lưới số câu đã làm/chưa làm/đánh dấu cờ, nút nộp bài). Tương thích tốt cả trên màn hình điện thoại.
- Công thức LaTeX (`$...$` nội dòng và `$$...$$` khối riêng) và khối mã nguồn (cho môn Tin học) phải hiển thị sắc nét, không bị vỡ khung.

## 6. Quy trình làm việc & Kiểm chứng bắt buộc
Trước khi kết thúc mỗi nhiệm vụ có thay đổi mã nguồn (`src/`), agent BẮT BUỘC phải thực hiện đủ:
1. Chạy `npm test` — toàn bộ unit test trong `src/lib/grading.test.ts` và test chống lộ đáp án phải PASS 100%.
2. Chạy `npx tsc --noEmit` — không có bất kỳ lỗi TypeScript nào.
3. Chạy `npm run build` — build production thành công không lỗi.
4. Báo cáo ngắn gọn các file đã tạo/sửa, kết quả test và thông báo rõ rằng cần `git commit` & `git push` lên GitHub để web production (`https://web-thi-thu.vercel.app/`) tự động cập nhật qua Vercel.

*(Ngoại lệ: Khi chỉ chạy pipeline nhập đề lên Supabase mà không sửa code trong `src/`, áp dụng quy tắc tối giản ở Mục 7 bên dưới.)*

## 7. Quy trình tự động nhập đề từ mạng / PDF (Auto-Import Workflow)
- **Địa chỉ Production:**
  - Web chính thức: `https://web-thi-thu.vercel.app/`
  - Trang quản trị & duyệt đề: `https://web-thi-thu.vercel.app/admin`
- Khi người dùng gửi đường dẫn tải đề thi Trường/Sở mới (`--url` trực tiếp hoặc link Google Drive) hoặc báo đã thả file PDF mới vào `data/inbox/`, agent **TỰ ĐỘNG** thực thi trọn gói qua `scripts/import_exam_pipeline.py` (Tải PDF về `data/inbox/` → Bóc đề JSON + `.figures.json` → Tự động cắt hình bằng PyMuPDF/Gemini Vision/Pillow & tải lên Supabase Storage `exam-assets` → Kiểm tra Zod & đẩy lên Supabase thông qua `npm run publish-exam`).
- **Nguyên tắc kiểm duyệt mặc định (Draft-first):** MỌI đề thi sau khi chạy quy trình tự động — kể cả `SO_TRUONG` lẫn `AI_WEEKLY` — **BẮT BUỘC** để ở trạng thái **Bản nháp (`is_published = false`, cờ `--draft`)** để chủ web mở trang `https://web-thi-thu.vercel.app/admin`, bấm **Xem trước đề (Preview)** kiểm tra ảnh cắt và công thức KaTeX rồi tự bấm **Xuất bản**.
- Agent **CHỈ** được phép truyền `--auto-publish` (`is_published = true`) khi người dùng yêu cầu rõ ràng bằng văn bản *"xuất bản trực tiếp không cần duyệt"*.
- **Quy tắc tối giản sau khi chạy pipeline (chỉ nạp dữ liệu, không sửa `src/`):**
  - Khi chỉ chạy pipeline nhập đề lên Supabase mà **KHÔNG sửa code trong `src/`**, **KHÔNG cần** chạy `npm run build` và **KHÔNG cần** hướng dẫn người dùng chạy `npm run dev`.
  - Chạy xong chỉ cần in báo cáo kết quả (số câu, số ảnh cắt/upload, bảng đáp án tạm nếu có) và dẫn thẳng link `https://web-thi-thu.vercel.app/admin` để người dùng vào duyệt trực tiếp trên web thật.
- **Khi có sửa code trong `src/`:** Phải chạy đủ kiểm chứng ở Mục 6 và **thông báo rõ** cho người dùng rằng cần `git commit` & `git push` lên GitHub thì web thật (`https://web-thi-thu.vercel.app/`) mới cập nhật bản mới qua Vercel.