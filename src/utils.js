const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function formatDateParts(date) {
  const weekday = WEEKDAYS[date.getDay()];
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${weekday}, ${dd}/${mm}`;
}

export function formatDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return formatDateParts(new Date(year, month - 1, day));
}

export function formatIsoDate(isoTimestamp) {
  const date = new Date(isoTimestamp);
  return formatDateParts(date);
}

export function formatIsoDateTime(isoTimestamp) {
  const date = new Date(isoTimestamp);
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${formatDateParts(date)} · ${hh}:${min}`;
}

export function isPastBooking(dateStr, endTimeStr) {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const today = `${year}-${month}-${day}`;
  const nowTime = `${hours}:${minutes}`;
  return dateStr < today || (dateStr === today && endTimeStr <= nowTime);
}
