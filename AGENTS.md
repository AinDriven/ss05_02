# Quy ước dự án

## Kiến trúc & Chạy dự án
- Frontend dùng React và Vite (`npm run dev`, cổng `5190`).
- Backend Node HTTP + SQLite chạy ở cổng `5191` (`npm run server`).
- Xem dữ liệu SQLite (cả `rooms` và `bookings`): `npm run show:bookings`.

## Giao diện (UI)
- Màu chính là `#b3121b` (`--primary: #b3121b`), nút bo góc `8px`.
- Ngày hiển thị dạng `"Thứ Hai, 14/12"`, giờ dạng `"09:00–10:00"`.
- Danh sách hiển thị bằng thẻ, không dùng bảng.
- Không dùng `window.confirm()` hoặc `alert()`; mọi bước xác nhận thực hiện trực tiếp trên thẻ (inline confirmation).

## An toàn dữ liệu & Nghiệp vụ ngừng dùng phòng
- **CẤM `DELETE FROM rooms` và `DELETE FROM bookings`** dưới mọi hình thức; không thêm `ON DELETE CASCADE`.
- Ngừng dùng phòng CHỈ dùng soft-retire qua `PATCH /api/rooms/:id/retire` (ghi ISO timestamp vào `rooms.retired_at`).
- Endpoint `DELETE /api/rooms/:id` tuyệt đối không được xóa cứng và phải trả `405 Method Not Allowed`.
- Khi ngừng dùng phòng, chỉ hủy mềm các lịch sắp tới đang hoạt động (`cancelled_at`, `cancel_reason = 'Phòng ngừng sử dụng'`) trong cùng một transaction SQLite; **không sửa lịch quá khứ** và **không ghi đè `cancelled_at` của lịch đã hủy trước đó**.
- Mọi thao tác đặt mới (`POST /api/bookings`) hoặc đổi giờ (`PATCH /api/bookings/:id/reschedule`) vào phòng có `retired_at IS NOT NULL` phải bị chặn ở server với HTTP `409`.
- Trên giao diện, trước khi ngừng dùng phòng phải có khung xác nhận inline trên thẻ phòng nêu rõ số lịch sắp tới sẽ bị ảnh hưởng và nhấn mạnh lịch sử được giữ nguyên cho kế toán.
- Màn `Lịch sử` (`GET /api/bookings/history`) trả toàn bộ dòng lịch đặt (không lọc `cancelled_at IS NULL`) cho kế toán tra cứu.
- Chi tiết thiết kế đầy đủ (màn hình, dữ liệu, API, Mermaid): xem `docs/design-retire-room.md`.
