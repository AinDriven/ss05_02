# Thiết kế: Ngừng dùng phòng mà không mất lịch sử

## 1. Các quyết định cho câu hỏi bỏ ngỏ

| Câu hỏi bỏ ngỏ | Quyết định đã chốt | Lý do |
|---|---|---|
| **Q1. Tên thao tác & bản chất dữ liệu** | Bỏ nút "Xóa phòng" trong mockup bản 1, đổi thành **"Ngừng dùng phòng"** (soft-retire: ghi ISO timestamp vào `rooms.retired_at`). Cấm tuyệt đối `DELETE FROM rooms`, `DELETE FROM bookings`, và `ON DELETE CASCADE`. | Kế toán cần tra cứu toàn bộ lịch sử đặt phòng cũ (kể cả lịch đã hủy). |
| **Q2. Xử lý lịch sắp tới của phòng** | Trong **cùng một transaction SQLite** khi ngừng dùng phòng: xác định lịch sắp tới đang hoạt động là dòng `bookings` có `room_id = ?`, `cancelled_at IS NULL`, và `(date > today OR (date = today AND end_time > nowTime))` (theo giờ địa phương `YYYY-MM-DD`, `HH:MM`). Tự động **hủy mềm** các lịch đó bằng cách ghi `cancelled_at = nowIso` và `cancel_reason = 'Phòng ngừng sử dụng'`. **Lịch quá khứ** (`cancelled_at IS NULL` và đã qua thời điểm hiện tại) giữ nguyên 100% (`cancelled_at` vẫn là `NULL`). **Lịch đã hủy trước đó** (`cancelled_at IS NOT NULL`) giữ nguyên mốc `cancelled_at` cũ, không ghi đè. | Phòng đã ngừng không thể diễn ra cuộc họp tương lai; lịch quá khứ phản ánh sự kiện đã xảy ra; lịch đã hủy trước đó giữ nguyên vết thời gian kiểm toán. |
| **Q3. Xác nhận trước khi thực hiện** | Bấm **"Ngừng dùng phòng"** mở **khung xác nhận inline ngay trên thẻ phòng** (không dùng `window.confirm()`). Hiển thị tên phòng, cảnh báo số lịch sắp tới sẽ bị hủy mềm (`upcomingBookingsCount`), ghi chú *"Lịch sử đặt phòng vẫn được giữ nguyên cho kế toán"*, và 2 nút: **"Xác nhận ngừng dùng"** và **"Giữ lại"**. | Tránh thao tác nhầm và tuân thủ quy ước UI không dùng hộp thoại trình duyệt `confirm()`. |
| **Q4. Hiển thị phòng đã ngừng trên các màn hình** | - **Phòng họp**: Chia 2 nhóm *"Phòng đang hoạt động"* (có nút "Đặt phòng này" và "Ngừng dùng phòng") và *"Phòng đã ngừng sử dụng"* (hiển thị nhãn "Đã ngừng sử dụng" + ngày ngừng, **không có nút đặt phòng**).<br>- **Đặt phòng**: Dropdown chọn phòng chỉ gọi `GET /api/rooms?activeOnly=true`, loại hoàn toàn phòng đã ngừng. Nếu `initialRoomId` trỏ tới phòng đã ngừng hoặc rỗng, tự động chọn phòng hoạt động đầu tiên. Nếu không còn phòng hoạt động nào, hiển thị trạng thái trống và vô hiệu hóa nút "Đặt phòng". Ngày mặc định trong `BookingForm` đổi sang `'2026-12-24'` để thuận tiện tạo lịch sắp tới.<br>- **Lịch của tôi**: Giữ nguyên hiển thị lịch hoạt động của Nam; các lịch sắp tới của phòng vừa ngừng đã bị hủy mềm nên không còn hiện trong danh sách hoạt động.<br>- **Lịch sử** (tab mới cho kế toán): Gọi `GET /api/bookings/history`, hiển thị **toàn bộ** dòng lịch đặt (đang hoạt động, đã diễn ra, đã hủy — kèm `cancelReason` nếu có) với nhãn `Đã ngừng` nếu `roomRetiredAt` khác `null`, có bộ lọc nhanh theo phòng (tất cả / từng phòng kể cả phòng đã ngừng). | Đáp ứng đồng thời hai nhu cầu: người đặt phòng không đặt nhầm phòng đã ngừng, kế toán tra cứu được mọi lịch sử. |
| **Q5. Chống lách luật ở tầng API** | - `POST /api/bookings`: Kiểm tra phòng tồn tại (`404`) và `retired_at IS NULL` (`409` với `{ error: 'Phòng đã ngừng sử dụng, không thể đặt mới' }`).<br>- `PATCH /api/bookings/:id/reschedule`: Kiểm tra phòng của lịch đó có `retired_at IS NOT NULL` không; nếu đã ngừng trả `409` (`{ error: 'Phòng đã ngừng sử dụng, không thể đổi giờ' }`).<br>- `PATCH /api/rooms/:id/retire`: Nếu phòng không tồn tại trả `404`; nếu đã ngừng trước đó trả `409` (`{ error: 'Phòng này đã ngừng sử dụng trước đó' }`) và không ghi đè `retired_at`.<br>- `DELETE /api/rooms/:id`: Luôn trả `405 Method Not Allowed` với `{ error: 'Không được phép xóa phòng. Hãy dùng PATCH /api/rooms/:id/retire để ngừng sử dụng mà vẫn giữ lịch sử.' }`. | Ngăn chặn gọi API trực tiếp, script hoặc UI cũ lách luật làm mất dữ liệu hay đặt vào phòng đã ngừng. |
| **Q6. Không khôi phục ở v1** | Ngừng dùng phòng là thao tác một chiều trong phiên bản này (ngoài phạm vi bổ sung nút mở lại phòng). | Giữ phạm vi rõ ràng, đơn giản và an toàn cho người vận hành. |

---

## 2. Thiết kế dữ liệu (`server/db.js`)

### Bảng `rooms`
| Cột | Kiểu | Mô tả |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY` | Khóa chính |
| `name` | `TEXT NOT NULL` | Tên phòng họp |
| `capacity` | `INTEGER NOT NULL` | Sức chứa |
| `retired_at` | `TEXT` | `NULL` nếu đang hoạt động; chuỗi ISO-8601 khi đã ngừng sử dụng |

### Bảng `bookings`
| Cột | Kiểu | Mô tả |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY` | Khóa chính |
| `room_id` | `INTEGER NOT NULL REFERENCES rooms(id)` | Tham chiếu phòng (KHÔNG `ON DELETE CASCADE`) |
| `owner` | `TEXT NOT NULL` | Người đặt |
| `title` | `TEXT NOT NULL` | Nội dung cuộc họp |
| `date` | `TEXT NOT NULL` | Ngày (`YYYY-MM-DD`) |
| `start_time` | `TEXT NOT NULL` | Giờ bắt đầu (`HH:MM`) |
| `end_time` | `TEXT NOT NULL` | Giờ kết thúc (`HH:MM`) |
| `cancelled_at` | `TEXT` | Thời điểm hủy mềm (ISO-8601), `NULL` nếu chưa hủy |
| `cancel_reason` | `TEXT` | Lý do hủy (ví dụ `'Phòng ngừng sử dụng'`), `NULL` nếu không có |

### Migration an toàn
- Dùng `PRAGMA table_info(rooms)`: nếu thiếu cột `retired_at` thì chạy `ALTER TABLE rooms ADD COLUMN retired_at TEXT`.
- Dùng `PRAGMA table_info(bookings)`: nếu thiếu cột `cancelled_at` hoặc `cancel_reason` thì `ALTER TABLE bookings ADD COLUMN ...`.
- Dữ liệu seed giữ nguyên 3 phòng (`Phòng Sen`, `Phòng Trúc`, `Phòng Mai`) và 3 lịch ban đầu (`2026-12-14`, `2026-12-15`).

### Công cụ kiểm tra (`server/show-bookings.js`)
- In cả bảng `rooms` (có `retired_at`) và bảng `bookings` (có `cancelled_at`, `cancel_reason`) bằng `console.table(...)` để `npm run show:bookings` kiểm chứng trực tiếp.

---

## 3. Thiết kế API (`server/index.js`, cổng `5191`)

| Method & Endpoint | Query / Body | Xử lý & Mã trả về |
|---|---|---|
| `GET /api/rooms` | `?activeOnly=true` (tùy chọn) | Trả danh sách phòng gồm `{ id, name, capacity, retiredAt, upcomingBookingsCount }`. Khi `activeOnly=true`, chỉ trả phòng có `retired_at IS NULL`. `upcomingBookingsCount` đếm các lịch có `cancelled_at IS NULL` và `(date > today OR (date = today AND end_time > nowTime))`. |
| `PATCH /api/rooms/:id/retire` | *(không cần body)* | Kiểm tra phòng tồn tại (`404` nếu không có). Kiểm tra `retired_at IS NULL` (`409 { error: 'Phòng này đã ngừng sử dụng trước đó' }` nếu đã ngừng). Mở transaction `BEGIN` → `UPDATE rooms SET retired_at = ? WHERE id = ? AND retired_at IS NULL` → hủy mềm lịch sắp tới đang hoạt động (`UPDATE bookings SET cancelled_at = ?, cancel_reason = 'Phòng ngừng sử dụng' WHERE room_id = ? AND cancelled_at IS NULL AND (date > ? OR (date = ? AND end_time > ?))`) → `COMMIT`. Trả `200 { ok: true, room, cancelledUpcomingCount }`. Nếu lỗi thì `ROLLBACK`. |
| `DELETE /api/rooms/:id` | *(bất kỳ)* | Luôn chặn, không chạm DB. Trả `405 { error: 'Không được phép xóa phòng. Hãy dùng PATCH /api/rooms/:id/retire để ngừng sử dụng mà vẫn giữ lịch sử.' }`. |
| `POST /api/bookings` | `{ roomId, owner, title, date, startTime, endTime }` | Kiểm tra hợp lệ (`400`). Kiểm tra phòng tồn tại (`404`). Kiểm tra `retired_at IS NULL` (`409 { error: 'Phòng đã ngừng sử dụng, không thể đặt mới' }`). Kiểm tra trùng giờ (`409`). Thêm dòng mới, trả `201 { ok: true }`. |
| `PATCH /api/bookings/:id/reschedule` | `{ startTime, endTime }` | Kiểm tra hợp lệ (`400`). Tìm booking active (`404`). JOIN kiểm tra phòng của booking: nếu `retired_at IS NOT NULL` trả `409 { error: 'Phòng đã ngừng sử dụng, không thể đổi giờ' }`. Kiểm tra trùng giờ (`409`). Thực hiện hủy mềm bản cũ + tạo bản mới trong transaction, trả `200 { ok: true, booking }`. |
| `GET /api/bookings/history` | `?roomId=<id>` (tùy chọn) | Trả **toàn bộ** dòng trong `bookings` (KHÔNG lọc `cancelled_at IS NULL`), JOIN `rooms`, sắp xếp `b.date DESC, b.start_time DESC, b.id DESC`. Mỗi phần tử gồm `{ id, roomId, roomName, roomRetiredAt, owner, title, date, startTime, endTime, cancelledAt, cancelReason }`. |
| `GET /api/bookings` | `?owner=<name>` (tùy chọn) | Giữ nguyên hành vi cũ: chỉ trả lịch đang hoạt động (`cancelled_at IS NULL`). |
| `PATCH /api/bookings/:id/cancel` | *(không cần body)* | Giữ nguyên hành vi cũ: ghi `cancelled_at` (`cancel_reason` giữ `NULL`). |

---

## 4. Thiết kế màn hình

1. **Thanh điều hướng (`src/main.jsx`)**: 4 tab: `Phòng họp` | `Đặt phòng` | `Lịch của tôi` | `Lịch sử`.
2. **Màn "Phòng họp" (`src/Rooms.jsx`)**:
   - Trạng thái loading, error, empty.
   - Nhóm 1: **"Phòng đang hoạt động"** — mỗi thẻ có tên phòng, sức chứa, số lịch sắp tới (nếu có), nút **"Đặt phòng này"** (primary `#b3121b`) và nút **"Ngừng dùng phòng"** (secondary).
   - Khi bấm **"Ngừng dùng phòng"**: mở khung xác nhận inline ngay trên thẻ phòng hiển thị tên phòng, số lịch sắp tới sẽ bị hủy mềm (`upcomingBookingsCount`), thông báo *"Lịch sử đặt phòng vẫn được giữ nguyên cho kế toán"*, nút **"Xác nhận ngừng dùng"** và nút **"Giữ lại"**. Không dùng `window.confirm()`.
   - Nhóm 2: **"Phòng đã ngừng sử dụng"** — chỉ hiện khi có phòng đã ngừng; thẻ phòng làm mờ nhẹ, hiển thị nhãn **"Đã ngừng sử dụng"** kèm ngày ngừng (định dạng `"Thứ Hai, 14/12"`), **không có nút đặt phòng** và không có nút ngừng dùng lại.
3. **Màn "Đặt phòng" (`src/BookingForm.jsx`)**:
   - Chỉ nạp `GET /api/rooms?activeOnly=true`.
   - Nếu `initialRoomId` rỗng hoặc không nằm trong danh sách phòng hoạt động, tự chọn phòng hoạt động đầu tiên.
   - Nếu không còn phòng hoạt động nào, hiển thị thông báo trống và vô hiệu hóa nút **"Đặt phòng"**.
   - Ngày mặc định: `'2026-12-24'`.
4. **Màn "Lịch của tôi" (`src/MyBookings.jsx`)**:
   - Giữ nguyên chức năng xem, đổi giờ, hủy lịch inline của Nam.
   - Hiển thị thông báo lỗi rõ ràng nếu API trả `409` khi đổi giờ.
5. **Màn "Lịch sử" (`src/BookingHistory.jsx`)**:
   - Bộ lọc phòng (`<select>`) gồm *"Tất cả phòng"* và toàn bộ phòng (kể cả phòng đã ngừng có hậu tố `(Đã ngừng)`).
   - Hiển thị danh sách thẻ (không dùng bảng) toàn bộ dòng lịch từ `GET /api/bookings/history`, mỗi thẻ có: tiêu đề cuộc họp, tên phòng (kèm nhãn `Đã ngừng` nếu `roomRetiredAt !== null`), người đặt, ngày giờ (định dạng `"Thứ Hai, 14/12 · 09:00–10:00"`), trạng thái (`Đang hiệu lực` / `Đã diễn ra` / `Đã hủy`), và nếu đã hủy thì hiện lý do hủy (`cancelReason`) cùng thời điểm hủy.

---

## 5. Luồng dữ liệu (Mermaid)

### 5.1. Luồng "Ngừng dùng phòng"

```mermaid
sequenceDiagram
    actor User as Quản trị / Người dùng
    participant UI as Rooms.jsx
    participant API as server/index.js
    participant DB as SQLite (data.db)
    actor Acc as Kế toán (BookingHistory.jsx)

    User->>UI: Bấm "Ngừng dùng phòng" trên thẻ phòng
    UI-->>User: Mở xác nhận inline (tên phòng, số lịch sắp tới, lưu ý giữ lịch sử)
    User->>UI: Bấm "Xác nhận ngừng dùng"
    UI->>API: PATCH /api/rooms/:id/retire
    API->>DB: Kiểm tra phòng tồn tại & retired_at IS NULL
    alt Không tồn tại
        API-->>UI: 404 Không tìm thấy phòng
    else Đã ngừng trước đó
        API-->>UI: 409 Phòng này đã ngừng sử dụng trước đó
    else Hợp lệ
        API->>DB: BEGIN TRANSACTION
        API->>DB: UPDATE rooms SET retired_at = nowIso WHERE id = ? AND retired_at IS NULL
        API->>DB: UPDATE bookings SET cancelled_at = nowIso, cancel_reason = 'Phòng ngừng sử dụng' (chỉ lịch sắp tới, cancelled_at IS NULL)
        API->>DB: COMMIT
        API-->>UI: 200 { ok: true, room, cancelledUpcomingCount }
        UI-->>User: Chuyển thẻ phòng sang nhóm "Phòng đã ngừng sử dụng" (bỏ nút đặt)
    end
    Acc->>API: GET /api/bookings/history
    API->>DB: SELECT toàn bộ bookings JOIN rooms (không lọc cancelled_at)
    DB-->>API: Đủ lịch quá khứ, đã hủy cũ, và sắp tới vừa hủy mềm
    API-->>Acc: 200 Danh sách đầy đủ kèm nhãn "Đã ngừng" & lý do hủy
```

### 5.2. Luồng bảo vệ dữ liệu trước các thao tác bị chặn

```mermaid
flowchart TD
    A["Request tới server/index.js"] --> B{"Loại request?"}
    B -->|"DELETE /api/rooms/:id"| C["Không chạm DB\nTrả 405 Method Not Allowed"]
    B -->|"POST /api/bookings"| D{"Phòng tồn tại?"}
    D -->|"Không"| D1["Trả 404"]
    D -->|"Có"| E{"rooms.retired_at IS NULL?"}
    E -->|"Không (đã ngừng)"| E1["Trả 409: Phòng đã ngừng sử dụng"]
    E -->|"Có"| F{"Trùng giờ?"}
    F -->|"Có"| F1["Trả 409: Phòng đã có người đặt"]
    F -->|"Không"| F2["INSERT bookings & Trả 201"]
    B -->|"PATCH /api/bookings/:id/reschedule"| G{"Booking active tồn tại?"}
    G -->|"Không"| G1["Trả 404"]
    G -->|"Có"| H{"Phòng của booking\ncó retired_at IS NULL?"}
    H -->|"Không (đã ngừng)"| H1["Trả 409: Phòng đã ngừng sử dụng"]
    H -->|"Có"| I{"Trùng giờ?"}
    I -->|"Có"| I1["Trả 409: Phòng đã có người đặt"]
    I -->|"Không"| I2["Transaction: hủy mềm cũ + INSERT mới & Trả 200"]
```
