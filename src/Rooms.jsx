import {useEffect, useState} from 'react';
import {formatIsoDate} from './utils.js';

export default function Rooms({onBookRoom}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmingRoomId, setConfirmingRoomId] = useState(null);
  const [retiringRoomId, setRetiringRoomId] = useState(null);
  const [retireError, setRetireError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setRooms(data);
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
  }, []);

  const handleOpenRetireConfirm = (roomId) => {
    setRetireError('');
    setNotice('');
    setConfirmingRoomId(roomId);
  };

  const handleCancelRetire = () => {
    setRetireError('');
    setConfirmingRoomId(null);
  };

  const handleConfirmRetire = async (room) => {
    setRetiringRoomId(room.id);
    setRetireError('');
    setNotice('');
    try {
      const response = await fetch(`/api/rooms/${room.id}/retire`, {method: 'PATCH'});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Không thể ngừng dùng phòng');
      }
      setRooms((prev) =>
        prev.map((item) => (item.id === room.id ? result.room : item)),
      );
      setConfirmingRoomId(null);
      setNotice(
        result.cancelledUpcomingCount > 0
          ? `Đã ngừng sử dụng ${room.name} và hủy mềm ${result.cancelledUpcomingCount} lịch sắp tới. Lịch sử vẫn được giữ nguyên.`
          : `Đã ngừng sử dụng ${room.name}. Lịch sử vẫn được giữ nguyên.`,
      );
    } catch (err) {
      setRetireError(err.message);
    } finally {
      setRetiringRoomId(null);
    }
  };

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (error) {
    return <p className="error-text">{error}</p>;
  }

  if (rooms.length === 0) {
    return (
      <div className="empty-state">
        <p>Chưa có phòng họp nào.</p>
      </div>
    );
  }

  const activeRooms = rooms.filter((room) => !room.retiredAt);
  const retiredRooms = rooms.filter((room) => room.retiredAt);

  return (
    <section aria-label="Danh sách phòng họp">
      <p className="rooms-subtitle">Chọn phòng họp phù hợp và đặt lịch nhanh chóng</p>
      {notice && <p className="success-text room-notice">{notice}</p>}

      <div className="rooms-group">
        <h2 className="rooms-group-title">Phòng đang hoạt động</h2>
        {activeRooms.length === 0 ? (
          <div className="empty-state">
            <p>Hiện không còn phòng họp nào đang hoạt động.</p>
          </div>
        ) : (
          <div className="room-grid">
            {activeRooms.map((room) => {
              const isConfirming = confirmingRoomId === room.id;
              const isRetiring = retiringRoomId === room.id;
              const upcomingCount = room.upcomingBookingsCount || 0;

              return (
                <article key={room.id} className="room-card">
                  <div className="room-card-info">
                    <h3 className="room-name">{room.name}</h3>
                    <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                    {upcomingCount > 0 && (
                      <p className="room-upcoming">{upcomingCount} lịch sắp tới</p>
                    )}
                  </div>

                  {isConfirming ? (
                    <div className="room-retire-confirm" role="alert">
                      <p className="retire-confirm-title">Ngừng dùng {room.name}?</p>
                      <p className="retire-confirm-desc">
                        {upcomingCount > 0
                          ? `Sẽ tự động hủy mềm ${upcomingCount} lịch sắp tới của phòng này.`
                          : 'Phòng hiện không có lịch sắp tới nào.'}
                      </p>
                      <p className="retire-confirm-note">
                        Lịch sử đặt phòng vẫn được giữ nguyên cho kế toán.
                      </p>
                      {retireError && <p className="error-text retire-error">{retireError}</p>}
                      <div className="retire-confirm-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isRetiring}
                          onClick={() => handleConfirmRetire(room)}
                        >
                          Xác nhận ngừng dùng
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={isRetiring}
                          onClick={handleCancelRetire}
                        >
                          Giữ lại
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="room-card-actions">
                      <button
                        type="button"
                        className="btn-primary room-book-btn"
                        onClick={() => onBookRoom(room.id)}
                      >
                        Đặt phòng này
                      </button>
                      <button
                        type="button"
                        className="btn-secondary room-retire-btn"
                        onClick={() => handleOpenRetireConfirm(room.id)}
                      >
                        Ngừng dùng phòng
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {retiredRooms.length > 0 && (
        <div className="rooms-group rooms-group-retired">
          <h2 className="rooms-group-title">Phòng đã ngừng sử dụng</h2>
          <div className="room-grid">
            {retiredRooms.map((room) => (
              <article key={room.id} className="room-card room-card-retired">
                <div className="room-card-info">
                  <div className="room-card-header">
                    <h3 className="room-name">{room.name}</h3>
                    <span className="badge badge-retired">Đã ngừng sử dụng</span>
                  </div>
                  <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                  <p className="room-retired-meta">
                    Ngừng từ: {formatIsoDate(room.retiredAt)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
