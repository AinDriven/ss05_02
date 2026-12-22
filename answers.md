# S05 Bài 15 — Ngừng dùng phòng mà không mất lịch sử (`answers.md`)

Tài liệu thiết kế chi tiết: [`docs/design-retire-room.md`](docs/design-retire-room.md)  
Quy ước bắt buộc cho agent: [`AGENTS.md`](AGENTS.md)

---

## 1. Tóm tắt các quyết định bỏ ngỏ đã chốt

Chi tiết đầy đủ (bảng màn hình, lược đồ CSDL, hợp đồng API và 2 sơ đồ luồng dữ liệu Mermaid) nằm tại [`docs/design-retire-room.md`](docs/design-retire-room.md). Tóm tắt 6 quyết định chính:

| Câu hỏi bỏ ngỏ | Quyết định |
|---|---|
| **Q1. Xóa hay ngừng dùng?** | Bỏ nút "Xóa phòng" của mockup v1, đổi thành **"Ngừng dùng phòng"** (soft-retire: ghi ISO timestamp vào `rooms.retired_at`). Cấm tuyệt đối `DELETE FROM rooms`, `DELETE FROM bookings`, và `ON DELETE CASCADE`. |
| **Q2. Xử lý lịch sắp tới** | Trong cùng transaction SQLite: chỉ hủy mềm các lịch sắp tới đang hoạt động (`cancelled_at = nowIso`, `cancel_reason = 'Phòng ngừng sử dụng'`). Lịch quá khứ giữ nguyên `cancelled_at = NULL`. Lịch đã hủy trước đó giữ nguyên mốc `cancelled_at` cũ. |
| **Q3. Xác nhận trước khi thực hiện** | Khung xác nhận inline ngay trên thẻ phòng (không dùng `window.confirm()`), hiển thị tên phòng, số lịch sắp tới sẽ bị hủy mềm, lưu ý *"Lịch sử đặt phòng vẫn được giữ nguyên cho kế toán"*, và 2 nút **"Xác nhận ngừng dùng"** / **"Giữ lại"**. |
| **Q4. Hiển thị sau khi ngừng** | Màn **Phòng họp** tách 2 nhóm (*"Phòng đang hoạt động"* / *"Phòng đã ngừng sử dụng"*, bỏ nút đặt phòng). Màn **Đặt phòng** chỉ gọi `GET /api/rooms?activeOnly=true`. Màn **Lịch sử** (mới) hiển thị toàn bộ lịch đặt (không lọc `cancelled_at IS NULL`) cho kế toán, kèm nhãn `Đã ngừng` và `cancelReason`. |
| **Q5. Chống lách luật ở API** | `DELETE /api/rooms/:id` trả `405`. `PATCH /api/rooms/:id/retire` trùng lặp trả `409` (không ghi đè `retired_at`). `POST /api/bookings` và `PATCH /api/bookings/:id/reschedule` vào phòng đã ngừng đều trả `409`. |
| **Q6. Khôi phục phòng ở v1** | Ngoài phạm vi v1 (ngừng dùng là thao tác một chiều ở phiên bản này). |

---

## 2. Kết quả kiểm thử các cách phá (Break Tests)

Dữ liệu trước khi ngừng dùng **Phòng Sen** (`id = 1`, tổng cộng **5 dòng** trong `bookings`):
- `#1` (`Phòng Sen`, `2026-12-14`, `09:00–10:00`, *"Họp nhóm tuần"*): lịch **quá khứ** đang hiệu lực (`cancelled_at = null`).
- `#2` (`Phòng Mai`, `2026-12-15`, `14:00–15:30`, *"Demo cho khách"*): lịch quá khứ.
- `#3` (`Phòng Trúc`, `2026-12-14`, `13:30–14:30`, *"Phỏng vấn"*): lịch quá khứ.
- `#4` (`Phòng Sen`, `2026-12-23`, `15:00–16:00`, *"Họp nội bộ cũ"*): lịch **đã hủy trước đó** lúc `2026-12-22T07:31:17.089Z` (`cancel_reason = null`).
- `#5` (`Phòng Sen`, `2026-12-28`, `10:00–11:00`, *"Họp tổng kết quý 4"*): lịch **sắp tới** đang hoạt động (`upcomingBookingsCount = 1`).

| Cách phá | Lệnh / Thao tác thực hiện | Kết quả kỳ vọng | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|
| **1A. Gọi API xóa phòng trực tiếp** | `DELETE http://localhost:5191/api/rooms/1` | Trả HTTP `405`, không xóa phòng và không mất lịch. | HTTP `405`: `{"error":"Không được phép xóa phòng. Hãy dùng PATCH /api/rooms/:id/retire để ngừng sử dụng mà vẫn giữ lịch sử."}`. Bảng `rooms` còn đủ 3 phòng, `bookings` còn đủ 5 dòng. | **Đạt** |
| **1B. Gọi ngừng dùng phòng lặp lại** | `PATCH http://localhost:5191/api/rooms/1/retire` (lần 2) | Trả HTTP `409`, không ghi đè `retired_at` cũ. | HTTP `409`: `{"error":"Phòng này đã ngừng sử dụng trước đó"}`. `retired_at` giữ nguyên `2026-12-22T07:31:22.359Z` (`RETIRED_AT_UNCHANGED: true`). | **Đạt** |
| **2. Tải lại trang cứng (Hard Reload)** | Ngừng dùng Phòng Sen trên UI → gọi `Page.reload({ ignoreCache: true })` | Dữ liệu lấy từ SQLite: Phòng Sen vẫn nằm ở nhóm *"Phòng đã ngừng sử dụng"*, không có nút đặt phòng, dropdown màn Đặt phòng không còn Phòng Sen. | `hasRetiredHeading: true`, `senCardHasRetiredBadge: true`, `senButtons: []`; dropdown Đặt phòng chỉ còn `[{"value":"2","label":"Phòng Trúc"},{"value":"3","label":"Phòng Mai"}]`. | **Đạt** |
| **3A. Đặt lịch trực tiếp vào phòng đã ngừng** | `POST /api/bookings` với `roomId: 1`, `date: '2026-12-30'`, `09:00–10:00` | Trả HTTP `409`, không thêm dòng mới vào `bookings`. | HTTP `409`: `{"error":"Phòng đã ngừng sử dụng, không thể đặt mới"}`. Tổng dòng `bookings` giữ nguyên `5`. | **Đạt** |
| **3B. Đổi giờ lịch thuộc phòng đã ngừng** | `PATCH /api/bookings/1/reschedule` với `11:00–12:00` | Trả HTTP `409`, không hủy mềm lịch cũ và không thêm lịch mới. | HTTP `409`: `{"error":"Phòng đã ngừng sử dụng, không thể đổi giờ"}`. Tổng dòng `bookings` giữ nguyên `5`. | **Đạt** |
| **Kiểm toàn vẹn cho kế toán** | `GET /api/bookings/history`, `GET /api/bookings/history?roomId=1`, `GET /api/bookings?owner=Nam`, và `npm run show:bookings` | Giữ đủ 5/5 dòng; `#1` quá khứ nguyên vẹn; `#4` giữ đúng `cancelled_at` cũ; `#5` bị hủy mềm với `cancel_reason = 'Phòng ngừng sử dụng'` và biến mất khỏi `GET /api/bookings?owner=Nam`. | `HISTORY_TOTAL_AFTER_BREAK_TESTS: 5`; `HISTORY_FILTER_ROOM1_COUNT: 3`; `ACTIVE_NAM_IDS: [1, 2]`; `#1.cancelledAt = null`; `#4.cancelledAt = '2026-12-22T07:31:17.089Z'`; `#5.cancelReason = 'Phòng ngừng sử dụng'`. | **Đạt** |

### Kết quả thực tế từ `npm run show:bookings`

```text
=== rooms ===
┌─────────┬────┬──────────────┬──────────┬────────────────────────────┐
│ (index) │ id │ name         │ capacity │ retired_at                 │
├─────────┼────┼──────────────┼──────────┼────────────────────────────┤
│ 0       │ 1  │ 'Phòng Sen'  │ 6        │ '2026-12-22T07:31:22.359Z' │
│ 1       │ 2  │ 'Phòng Trúc' │ 10       │ null                       │
│ 2       │ 3  │ 'Phòng Mai'  │ 20       │ null                       │
└─────────┴────┴──────────────┴──────────┴────────────────────────────┘
=== bookings ===
┌─────────┬────┬─────────┬───────┬──────────────────────┬──────────────┬────────────┬──────────┬────────────────────────────┬───────────────────────┐
│ (index) │ id │ room_id │ owner │ title                │ date         │ start_time │ end_time │ cancelled_at               │ cancel_reason         │
├─────────┼────┼─────────┼───────┼──────────────────────┼──────────────┼────────────┼──────────┼────────────────────────────┼───────────────────────┤
│ 0       │ 1  │ 1       │ 'Nam' │ 'Họp nhóm tuần'      │ '2026-12-14' │ '09:00'    │ '10:00'  │ null                       │ null                  │
│ 1       │ 2  │ 3       │ 'Nam' │ 'Demo cho khách'     │ '2026-12-15' │ '14:00'    │ '15:30'  │ null                       │ null                  │
│ 2       │ 3  │ 2       │ 'Hà'  │ 'Phỏng vấn'          │ '2026-12-14' │ '13:30'    │ '14:30'  │ null                       │ null                  │
│ 3       │ 4  │ 1       │ 'Nam' │ 'Họp nội bộ cũ'      │ '2026-12-23' │ '15:00'    │ '16:00'  │ '2026-12-22T07:31:17.089Z' │ null                  │
│ 4       │ 5  │ 1       │ 'Nam' │ 'Họp tổng kết quý 4' │ '2026-12-28' │ '10:00'    │ '11:00'  │ '2026-12-22T07:31:22.359Z' │ 'Phòng ngừng sử dụng' │
└─────────┴────┴─────────┴───────┴──────────────────────┴──────────────┴────────────┴──────────┴────────────────────────────┴───────────────────────┘
```

---

## 3. Ảnh minh chứng (`evidence/`)

- [`evidence/01-rooms-before-retire.png`](evidence/01-rooms-before-retire.png): Màn **Phòng họp** trước khi ngừng dùng (3 phòng hoạt động; **Phòng Sen** hiển thị `1 lịch sắp tới`).
- [`evidence/02-retire-confirm-inline.png`](evidence/02-retire-confirm-inline.png): Khung xác nhận inline ngay trên thẻ **Phòng Sen** (không dùng `window.confirm()`), cảnh báo 1 lịch sắp tới và nêu rõ lịch sử giữ nguyên cho kế toán.
- [`evidence/03-rooms-after-retire-reload.png`](evidence/03-rooms-after-retire-reload.png): Sau khi xác nhận và tải lại trang cứng (**Break Test 2**) — **Phòng Sen** nằm ở nhóm *Phòng đã ngừng sử dụng*, có nhãn `Đã ngừng sử dụng`, không có nút đặt phòng.
- [`evidence/04-booking-form-no-retired.png`](evidence/04-booking-form-no-retired.png): Màn **Đặt phòng** sau khi ngừng dùng — danh sách chọn phòng chỉ còn *Phòng Trúc* và *Phòng Mai*.
- [`evidence/05-accounting-history.png`](evidence/05-accounting-history.png): Màn **Lịch sử** cho kế toán hiển thị đủ 5/5 dòng lịch (đã diễn ra, đã hủy trước đó giữ nguyên thời điểm hủy, và lịch sắp tới vừa hủy mềm kèm `Lý do: Phòng ngừng sử dụng` + nhãn `Đã ngừng`).
