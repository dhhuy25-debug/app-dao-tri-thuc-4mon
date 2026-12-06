# Thế Giới Đảo Tri Thức — Hành Trình Chinh Phục Tri Thức

Ứng dụng trò chơi giáo dục trực tuyến phong cách **3D Chibi** dành cho học sinh tiểu học, gồm **4 hòn đảo môn học** (**Toán học**, **Khoa học**, **Tiếng Việt**, **Lịch sử – Địa lí**), **Cổng Kho Báu Tri Thức**, hệ thống **Mã đăng nhập học sinh do giáo viên cấp**, ngân hàng câu hỏi ngẫu nhiên 10 câu (tối đa 2 lần trả lời: 10đ / 5đ / 0đ), thư khen A4 tải PDF/PNG và **Khu vực Quản trị Giáo viên**.

---

## 1. Kiến trúc công nghệ

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons (`src/`).
- **Export**: SheetJS (`xlsx`) cho nhập/xuất Excel, Canvas + `jsPDF` cho xuất Thư Khen PNG/PDF chuẩn A4 hỗ trợ đầy đủ dấu tiếng Việt.
- **Backend (Local Preview / Node)**: Express + `node:sqlite` (`server.ts`, `server/db.ts`, `server/gameEngine.ts`).
- **Cloudflare Deployment**: Cloudflare Pages + Cloudflare Workers Functions (`functions/api/[[route]].ts`) + Cloudflare D1 (`migrations/0001_init.sql`, `wrangler.toml`).

---

## 2. Cài đặt và chạy thử tại máy (Local)

```bash
# 1. Cài đặt thư viện
npm install

# 2. Tạo tệp môi trường (tuỳ chọn)
cp .env.example .env

# 3. Chạy máy chủ phát triển (port 3000)
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`:
- **Học sinh**: Nhập mã học sinh (6–8 ký tự do giáo viên cấp) hoặc bấm **Cấp mã & Vào ngay** để trải nghiệm thử.
- **Giáo viên**: Bấm **Cổng Giáo Viên** ở góc trên phải màn hình đăng nhập. Ở lần chạy đầu tiên (nếu chưa đặt biến `TEACHER_ADMIN_PASSWORD`), hệ thống hiển thị biểu mẫu tạo tài khoản giáo viên quản trị đầu tiên một cách an toàn.

---

## 3. Hướng dẫn tạo Cơ sở dữ liệu Cloudflare D1 & Chạy Migration

```bash
# Đăng nhập Wrangler CLI
npx wrangler login

# Tạo D1 database mới
npx wrangler d1 create knowledge-islands-db
```

Sau khi tạo xong, sao chép `database_id` từ terminal và dán vào `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "knowledge-islands-db"
database_id = "<DÁN_DATABASE_ID_CỦA_BẠN>"
migrations_dir = "migrations"
```

Chạy SQL migration để tạo đủ **13 bảng** (`classes`, `teachers`, `students`, `islands`, `questions`, `question_options`, `game_sessions`, `session_questions`, `answers`, `island_progress`, `certificates`, `login_sessions`, `audit_logs`):

```bash
npx wrangler d1 migrations apply knowledge-islands-db --remote
```

---

## 4. Hướng dẫn kết nối GitHub & Triển khai lên Cloudflare Pages

1. Đẩy toàn bộ mã nguồn lên GitHub (không commit `.env` hoặc thư mục `data/` — đã được khai báo trong `.gitignore`).
2. Vào **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
3. Chọn repository GitHub của bạn và cấu hình Build:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Vào mục **Settings → Functions → D1 database bindings**, thêm binding:
   - **Variable name**: `DB`
   - **D1 database**: `knowledge-islands-db`
5. (Tuỳ chọn) Vào **Settings → Environment variables**, thêm secret `TEACHER_ADMIN_PASSWORD` nếu muốn khóa tài khoản quản trị bằng mật khẩu cấu hình từ hạ tầng. Nếu bỏ trống, hãy truy cập ngay **Cổng Giáo Viên** sau khi triển khai để tạo tài khoản giáo viên đầu tiên.
6. Bấm **Save and Deploy**.

---

## 5. Luật chơi & Bảo mật cốt lõi

- Mỗi lượt chơi chọn ngẫu nhiên **10 câu không trùng** từ ngân hàng môn học (từ chối bắt đầu nếu ngân hàng có dưới 10 câu đang hoạt động).
- Mỗi câu có tối đa **2 lần trả lời**: đúng lần 1 được **10 điểm**; sai lần 1 hệ thống xáo trộn lại 4 phương án và không lộ đáp án; đúng lần 2 được **5 điểm**; sai cả 2 lần được **0 điểm** và hiển thị lời giải.
- Trả lời đúng tối thiểu **5/10 câu** (tính cả lần 1 và lần 2) để **Vượt đảo** và nhận Thư khen môn học. Vượt đủ **4 đảo** sẽ mở khóa **Cổng Kho Báu Tri Thức**.
- Toàn bộ đáp án, chấm điểm, giới hạn nhập sai mã và quyền truy cập giáo viên đều được xác thực phía máy chủ.
