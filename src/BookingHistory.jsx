import {useEffect, useState} from 'react';
import {formatDate, formatIsoDateTime, isPastBooking} from './utils.js';

export default function BookingHistory() {
  const [rooms, setRooms] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (active) setRooms(data);
      })
      .catch(() => {
        // Keep history usable even if rooms filter fails to load
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const query = selectedRoomId ? `?roomId=${encodeURIComponent(selectedRoomId)}` : '';
    fetch(`/api/bookings/history${query}`)
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được lịch sử đặt phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setItems(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [selectedRoomId]);

  const getStatus = (item) => {
    if (item.cancelledAt) {
      return {label: 'Đã hủy', className: 'badge badge-cancelled'};
    }
    if (isPastBooking(item.date, item.endTime)) {
      return {label: 'Đã diễn ra', className: 'badge badge-past'};
    }
    return {label: 'Đang hiệu lực', className: 'badge badge-active'};
  };

  return (
    <section className="history-section" aria-label="Lịch sử đặt phòng">
      <div className="history-filter">
        <label htmlFor="history-room-filter">
          Lọc theo phòng
          <select
            id="history-room-filter"
            value={selectedRoomId}
            onChange={(event) => setSelectedRoomId(event.target.value)}
          >
            <option value="">Tất cả phòng</option>
            {rooms.map((room) => (
              <option key={room.id} value={String(room.id)}>
                {room.name}
                {room.retiredAt ? ' (Đã ngừng)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="error-text">{error}</p>}

      {loading ? (
        <p className="status-text">Đang tải lịch sử đặt phòng...</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>Chưa có dữ liệu lịch sử đặt phòng.</p>
        </div>
      ) : (
        <div className="booking-list">
          {items.map((item) => {
            const status = getStatus(item);
            return (
              <article key={item.id} className="booking-card history-card">
                <div className="history-card-header">
                  <div>
                    <h2 className="booking-title">{item.title}</h2>
                    <p className="booking-room history-room-row">
                      <span>{item.roomName}</span>
                      {item.roomRetiredAt !== null && (
                        <span className="badge badge-retired">Đã ngừng</span>
                      )}
                    </p>
                  </div>
                  <span className={status.className}>{status.label}</span>
                </div>
                <p className="booking-time">
                  {formatDate(item.date)} · {item.startTime}–{item.endTime}
                </p>
                <p className="history-meta">Người đặt: {item.owner}</p>
                {item.cancelledAt && (
                  <div className="history-cancel-info">
                    <p>
                      Hủy lúc: {formatIsoDateTime(item.cancelledAt)}
                    </p>
                    {item.cancelReason && <p>Lý do: {item.cancelReason}</p>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
