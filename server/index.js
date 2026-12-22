import {createServer} from 'node:http';
import {db} from './db.js';

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

const readJson = async (request) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return JSON.parse(raw);
};

const getLocalNow = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return {
    today: `${year}-${month}-${day}`,
    nowTime: `${hours}:${minutes}`,
    nowIso: now.toISOString(),
  };
};

const BOOKING_SELECT = `
  SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.owner, b.title,
         b.date, b.start_time AS startTime, b.end_time AS endTime
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

const HISTORY_SELECT = `
  SELECT b.id, b.room_id AS roomId, r.name AS roomName, r.retired_at AS roomRetiredAt,
         b.owner, b.title, b.date, b.start_time AS startTime, b.end_time AS endTime,
         b.cancelled_at AS cancelledAt, b.cancel_reason AS cancelReason
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');

  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const activeOnly = url.searchParams.get('activeOnly') === 'true';
    const {today, nowTime} = getLocalNow();
    const whereClause = activeOnly ? 'WHERE r.retired_at IS NULL' : '';
    const rows = db
      .prepare(
        `SELECT r.id, r.name, r.capacity, r.retired_at AS retiredAt,
                (
                  SELECT COUNT(*)
                  FROM bookings b
                  WHERE b.room_id = r.id
                    AND b.cancelled_at IS NULL
                    AND (b.date > ? OR (b.date = ? AND b.end_time > ?))
                ) AS upcomingBookingsCount
         FROM rooms r
         ${whereClause}
         ORDER BY r.id ASC`,
      )
      .all(today, today, nowTime);
    return send(response, 200, rows);
  }

  const retireMatch = url.pathname.match(/^\/api\/rooms\/(\d+)\/retire$/);
  if (request.method === 'PATCH' && retireMatch) {
    const id = Number(retireMatch[1]);
    const existing = db
      .prepare('SELECT id, name, capacity, retired_at FROM rooms WHERE id = ?')
      .get(id);
    if (!existing) {
      return send(response, 404, {error: 'Không tìm thấy phòng'});
    }
    if (existing.retired_at !== null) {
      return send(response, 409, {error: 'Phòng này đã ngừng sử dụng trước đó'});
    }

    const {today, nowTime, nowIso} = getLocalNow();
    let cancelledUpcomingCount = 0;

    db.exec('BEGIN');
    try {
      const updatedRoom = db
        .prepare('UPDATE rooms SET retired_at = ? WHERE id = ? AND retired_at IS NULL')
        .run(nowIso, id);
      if (updatedRoom.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 409, {error: 'Phòng này đã ngừng sử dụng trước đó'});
      }
      const cancelled = db
        .prepare(
          `UPDATE bookings
           SET cancelled_at = ?, cancel_reason = 'Phòng ngừng sử dụng'
           WHERE room_id = ?
             AND cancelled_at IS NULL
             AND (date > ? OR (date = ? AND end_time > ?))`,
        )
        .run(nowIso, id, today, today, nowTime);
      cancelledUpcomingCount = Number(cancelled.changes);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw err;
    }

    const room = {
      id: existing.id,
      name: existing.name,
      capacity: existing.capacity,
      retiredAt: nowIso,
      upcomingBookingsCount: 0,
    };
    return send(response, 200, {ok: true, room, cancelledUpcomingCount});
  }

  if (request.method === 'DELETE' && /^\/api\/rooms\/[^/]+$/.test(url.pathname)) {
    return send(response, 405, {
      error: 'Không được phép xóa phòng. Hãy dùng PATCH /api/rooms/:id/retire để ngừng sử dụng mà vẫn giữ lịch sử.',
    });
  }

  if (request.method === 'GET' && url.pathname === '/api/bookings/history') {
    const roomIdParam = url.searchParams.get('roomId');
    let rows;
    if (roomIdParam !== null && roomIdParam !== '') {
      const roomId = Number(roomIdParam);
      if (!Number.isInteger(roomId) || roomId <= 0) {
        return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
      }
      rows = db
        .prepare(`${HISTORY_SELECT} WHERE b.room_id = ? ORDER BY b.date DESC, b.start_time DESC, b.id DESC`)
        .all(roomId);
    } else {
      rows = db
        .prepare(`${HISTORY_SELECT} ORDER BY b.date DESC, b.start_time DESC, b.id DESC`)
        .all();
    }
    return send(response, 200, rows);
  }

  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `${BOOKING_SELECT} WHERE b.cancelled_at IS NULL`;
    const rows = owner
      ? db.prepare(`${baseQuery} AND b.owner = ? ORDER BY b.date ASC, b.start_time ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC`).all();
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {roomId, owner, title, date, startTime, endTime} = body || {};
    const numericRoomId = Number(roomId);
    if (
      !roomId ||
      !Number.isInteger(numericRoomId) ||
      numericRoomId <= 0 ||
      !owner ||
      !String(owner).trim() ||
      !title ||
      !String(title).trim() ||
      !date ||
      !startTime ||
      !endTime ||
      endTime <= startTime
    ) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }

    const room = db.prepare('SELECT id, retired_at FROM rooms WHERE id = ?').get(numericRoomId);
    if (!room) {
      return send(response, 404, {error: 'Không tìm thấy phòng'});
    }
    if (room.retired_at !== null) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng, không thể đặt mới'});
    }

    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND start_time < ? AND end_time > ?')
      .get(numericRoomId, date, endTime, startTime);
    if (clash) return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});

    db.prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)').run(
      numericRoomId,
      String(owner).trim(),
      String(title).trim(),
      date,
      startTime,
      endTime,
    );
    return send(response, 201, {ok: true});
  }

  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if (request.method === 'PATCH' && cancelMatch) {
    const id = Number(cancelMatch[1]);
    const result = db
      .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes === 0) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    return send(response, 200, {ok: true});
  }

  const rescheduleMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/reschedule$/);
  if (request.method === 'PATCH' && rescheduleMatch) {
    const id = Number(rescheduleMatch[1]);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {startTime, endTime} = body || {};
    if (!startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const existing = db
      .prepare(
        `SELECT b.id, b.room_id, b.owner, b.title, b.date, r.retired_at AS room_retired_at
         FROM bookings b
         JOIN rooms r ON r.id = b.room_id
         WHERE b.id = ? AND b.cancelled_at IS NULL`,
      )
      .get(id);
    if (!existing) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    if (existing.room_retired_at !== null) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng, không thể đổi giờ'});
    }
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND id != ? AND start_time < ? AND end_time > ?')
      .get(existing.room_id, existing.date, id, endTime, startTime);
    if (clash) {
      return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    }
    let newId;
    db.exec('BEGIN');
    try {
      const updated = db
        .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
        .run(new Date().toISOString(), id);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 404, {error: 'Không tìm thấy'});
      }
      const inserted = db
        .prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)')
        .run(existing.room_id, existing.owner, existing.title, existing.date, startTime, endTime);
      newId = Number(inserted.lastInsertRowid);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw err;
    }
    const booking = db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(newId);
    return send(response, 200, {ok: true, booking});
  }

  return send(response, 404, {error: 'Không tìm thấy'});
}).listen(5191, () => console.log('API: http://localhost:5191'));
