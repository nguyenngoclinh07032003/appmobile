// Ảnh dịch vụ do web quản trị tải lên (bảng service_image trên server).
// Server trả đường dẫn tương đối "/api/v1/media/<thư mục>/<uuid>.webp" -> app ghép domain server để tải ảnh.
// Hàm thuần (không phụ thuộc React Native) để kiểm thử bằng node --test.
import { API_BASE_URL } from '../constants/config.js';

const MEDIA_PREFIX = '/api/v1/media/';

// Domain server lấy từ API_BASE_URL ("https://server.hrmss.cyou/api/v1" -> "https://server.hrmss.cyou").
const originOf = (apiBaseUrl) => String(apiBaseUrl || '').replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');

/**
 * Đổi đường dẫn ảnh server trả về thành URL đầy đủ để <Image> tải được.
 * - "/api/v1/media/..." -> "<domain server>/api/v1/media/..."
 * - Link http(s) đầy đủ -> giữ nguyên.
 * - Rỗng / dạng khác (javascript:, file:...) -> null để app hiện icon danh mục như cũ.
 */
export function toServiceImageUrl(path, apiBaseUrl = API_BASE_URL) {
  const s = String(path ?? '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith(MEDIA_PREFIX)) {
    const origin = originOf(apiBaseUrl);
    return origin ? `${origin}${s}` : null;
  }
  return null;
}

// Ảnh đại diện trong danh sách images[] của API chi tiết: ảnh is_primary, chưa chọn thì ảnh đầu tiên.
export function primaryImagePath(images) {
  const list = Array.isArray(images) ? images.filter((x) => x && x.image_url) : [];
  if (list.length === 0) return null;
  return (list.find((x) => x.is_primary) || list[0]).image_url;
}
