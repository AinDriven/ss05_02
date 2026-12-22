import {useEffect, useState} from 'react';

const empty = {roomId: '', owner: 'Nam', title: '', date: '2026-12-24', startTime: '09:00', endTime: '10:00'};

export default function BookingForm({initialRoomId}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({...empty, roomId: initialRoomId ? String(initialRoomId) : ''});
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/rooms?activeOnly=true')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng đang hoạt động');
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setRooms(data);
        setForm((prev) => {
          const targetId = initialRoomId ? String(initialRoomId) : prev.roomId;
          const exists = data.some((room) => String(room.id) === targetId);
          return {
            ...prev,
            roomId: exists ? targetId : data.length > 0 ? String(data[0].id) : '',
          };
        });
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setLoadError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [initialRoomId]);

  const field = (name) => ({
    value: form[name],
    onChange: (event) => setForm({...form, [name]: event.target.value}),
  });

  const submit = async (event) => {
    event.preventDefault();
    setMessage('');
    setIsError(false);
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({...form, roomId: Number(form.roomId)}),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok) {
        setMessage('Đã đặt phòng');
        setIsError(false);
      } else {
        setMessage(result.error || 'Không thể đặt phòng');
        setIsError(true);
      }
    } catch {
      setMessage('Không thể kết nối máy chủ');
      setIsError(true);
    }
  };

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (loadError) {
    return <p className="error-text">{loadError}</p>;
  }

  const noActiveRooms = rooms.length === 0;

  return (
    <form onSubmit={submit}>
      {noActiveRooms && (
        <div className="empty-state form-empty-state">
          <p>Hiện không còn phòng họp nào đang hoạt động để đặt.</p>
        </div>
      )}
      <label>
        Phòng{' '}
        <select {...field('roomId')} disabled={noActiveRooms}>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Nội dung <input {...field('title')} disabled={noActiveRooms} />
      </label>
      <label>
        Ngày <input type="date" {...field('date')} disabled={noActiveRooms} />
      </label>
      <label>
        Từ <input type="time" {...field('startTime')} disabled={noActiveRooms} />
      </label>
      <label>
        Đến <input type="time" {...field('endTime')} disabled={noActiveRooms} />
      </label>
      <button type="submit" disabled={noActiveRooms}>
        Đặt phòng
      </button>
      {message && <p className={isError ? 'error-text form-message' : 'success-text form-message'}>{message}</p>}
    </form>
  );
}
