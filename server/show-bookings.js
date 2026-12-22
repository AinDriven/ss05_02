import {db} from './db.js';

console.log('=== rooms ===');
console.table(db.prepare('SELECT id, name, capacity, retired_at FROM rooms ORDER BY id').all());
console.log('=== bookings ===');
console.table(
  db
    .prepare(
      'SELECT id, room_id, owner, title, date, start_time, end_time, cancelled_at, cancel_reason FROM bookings ORDER BY id',
    )
    .all(),
);
