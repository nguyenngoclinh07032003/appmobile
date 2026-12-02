import { io } from 'socket.io-client';
import { SOCKET_BASE_URL, SOCKET_PATH } from '../constants/config';

const RECONNECT_BASE_MS = 2000;
const RECONNECT_MAX_MS = 30000;
const AUTH_FALLBACK_MIN_MS = 10000;

let socket = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let sawSessionExpired = false;
const eventListeners = new Map();
// Phòng đơn đang mở (đếm tham chiếu): server không nhớ phòng của socket cũ nên mỗi lần kết nối lại phải xin vào lại.
const joinedRequestCounts = new Map();

const clearReconnectTimer = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
};

/**
 * Tính thời gian chờ kết nối lại theo hàm mũ (2s, 4s, 8s, 16s, tối đa 30s) kèm jitter.
 */
export function computeReconnectDelay(attempt = 0, minMs = 0, random = Math.random) {
  const safeAttempt = Math.max(0, Math.min(10, Number(attempt) || 0));
  const base = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * (2 ** safeAttempt));
  const jittered = Math.round(base * (0.85 + (typeof random === 'function' ? random() : Math.random()) * 0.3));
  return Math.max(minMs, Math.min(RECONNECT_MAX_MS, jittered));
}

// Sự kiện server phát (backend/README.md, mục Realtime). Chỉ phát sau khi dữ liệu đã lưu DB.
//  - notification:new   -> phòng riêng của tài khoản { type, title, body, icon, request_id }
//  - request:status     -> phòng đơn { request_id, previous_status, new_status, changed_at }
//  - request:updated    -> phòng đơn { request_id, type }
//  - technician:location-> phòng đơn { request_id, latitude, longitude, location_accuracy, location_sharing_enabled, updated_at }
//  - session:expired    -> token hết hạn / đăng xuất / bị khóa; server ngắt kết nối ngay sau đó
const SERVER_EVENTS = ['notification:new', 'request:status', 'request:updated', 'technician:location', 'session:expired'];

// Kết nối lại thủ công khi server từ chối tạm thời (503): 2s, 4s, 8s... tối đa 30s, có jitter để
// không dồn mọi máy kết nối lại cùng một lúc sau sự cố Redis.
const MANUAL_RECONNECT_BASE_MS = 2000;
const MANUAL_RECONNECT_MAX_MS = 30000;
let manualReconnectTimer = null;
let manualReconnectAttempt = 0;

function clearManualReconnect() {
  if (manualReconnectTimer) {
    clearTimeout(manualReconnectTimer);
    manualReconnectTimer = null;
  }
}

function scheduleManualReconnect() {
  if (manualReconnectTimer || !socket) return;
  const exp = Math.min(MANUAL_RECONNECT_MAX_MS, MANUAL_RECONNECT_BASE_MS * 2 ** manualReconnectAttempt);
  const delay = Math.round(exp / 2 + Math.random() * (exp / 2));
  manualReconnectAttempt += 1;
  manualReconnectTimer = setTimeout(() => {
    manualReconnectTimer = null;
    if (socket && !socket.connected && !socket.active) socket.connect();
  }, delay);
}

const subscribeRoom = (requestId) => {
  if (!socket || !requestId) return;
  const key = String(requestId);
  socket.emit('request:subscribe', { request_id: key }, (res) => {
    if (res && res.ok === false) {
      console.warn(`[Socket.IO] Không vào được phòng đơn ${key}: ${res.code}`);
    }
  });
};

/**
 * Khởi tạo kết nối Socket.IO tới server. Chỉ gọi khi đã đăng nhập (khách chưa đăng nhập bị server từ chối).
 * @param {() => string|null} getToken hàm trả access token HIỆN TẠI: socket.io gọi lại mỗi lần (kết nối lại),
 *   nên sau khi app refresh token, lần kết nối kế tiếp tự dùng token mới. Mở lại app chưa có access token
 *   -> server từ chối -> 'auth_required' -> AppContext refresh token rồi reconnectSocket().
 */
export function initSocket(getToken, options = {}) {
  if (socket) return socket;
  if (typeof getToken !== 'function') return null;

  const ioFactory = typeof options.ioFactory === 'function' ? options.ioFactory : io;
  const randomFn = typeof options.random === 'function' ? options.random : Math.random;

  const scheduleReconnect = (minMs = 0) => {
    if (!socket || socket.connected || reconnectTimer) return;
    const currentSocket = socket;
    const delay = computeReconnectDelay(reconnectAttempts, minMs, randomFn);
    reconnectAttempts += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (socket === currentSocket && socket && !socket.connected) {
        socket.connect();
      }
    }, delay);
  };

  try {
    socket = ioFactory(SOCKET_BASE_URL, {
      path: SOCKET_PATH,
      transports: ['websocket', 'polling'],
      auth: (cb) => cb({ token: getToken() || '' }),
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity, // mạng chập chờn: không bỏ cuộc
      reconnectionDelay: 2000,
      reconnectionDelayMax: 15000,
      timeout: 10000,
    });

    socket.on('connect', () => {
<<<<<<< HEAD
      clearReconnectTimer();
      reconnectAttempts = 0;
      sawSessionExpired = false;
=======
      clearManualReconnect();
      manualReconnectAttempt = 0;
>>>>>>> 51c8892f6e7dae80dbf208bcfccc7c8bc4d587bb
      joinedRequestCounts.forEach((count, reqId) => {
        if (count > 0) subscribeRoom(reqId);
      });
      notifyListeners('connection_change', { connected: true, id: socket.id });
    });

    socket.on('disconnect', (reason) => {
      notifyListeners('connection_change', { connected: false, reason });
<<<<<<< HEAD
      if (reason === 'io server disconnect') {
        const expired = sawSessionExpired;
        sawSessionExpired = false;
        if (expired) {
          // Server chủ động ngắt sau session:expired -> cần refresh token; đặt lịch dự phòng nếu refresh lỗi tạm thời.
          scheduleReconnect(AUTH_FALLBACK_MIN_MS);
          notifyListeners('auth_required', { reason, code: 'SESSION_EXPIRED' });
        } else {
          // Server ngắt không kèm session:expired (vd. Redis lỗi > 5 phút / restart) -> tự kết nối lại.
          scheduleReconnect();
        }
      }
    });

    // Server từ chối lúc bắt tay: socket.io KHÔNG tự thử lại với PacketType.CONNECT_ERROR.
    socket.on('connect_error', (error) => {
      const code = error?.data?.code;
      const rawStatus = error?.data?.status;
      const status = rawStatus !== undefined && rawStatus !== null && rawStatus !== '' ? Number(rawStatus) : NaN;
      const isUnavailable =
        code === 'SERVICE_UNAVAILABLE' ||
        status === 503 ||
        (Number.isFinite(status) && status >= 500);

      if (isUnavailable) {
        console.warn(`[Socket.IO] Máy chủ tạm thời gián đoạn (${code || status || error.message}), sẽ thử kết nối lại.`);
        scheduleReconnect();
        return;
      }

      // Mọi lỗi xác thực lúc bắt tay (không phải 503/5xx) -> kích hoạt refresh token + lịch dự phòng nếu refresh lỗi.
      const isServerHandshakeError = Boolean(error?.data) && (Boolean(code) || Number.isFinite(status));
      if (isServerHandshakeError) {
        scheduleReconnect(AUTH_FALLBACK_MIN_MS);
        notifyListeners('auth_required', {
          code: code || 'UNAUTHENTICATED',
          ...(Number.isFinite(status) ? { status } : {}),
        });
        return;
      }

      console.warn(`[Socket.IO] Lỗi kết nối: ${error.message}`);
      if (socket && socket.active === false) {
        scheduleReconnect();
      }
=======
      // Server chủ động ngắt (sau session:expired): socket.io không tự kết nối lại -> cần refresh token.
      if (reason === 'io server disconnect') {
        notifyListeners('auth_required', { reason });
        scheduleManualReconnect();
      }
    });

    // Server từ chối lúc bắt tay thì socket.io KHÔNG tự thử lại (socket.active = false):
    //  - SERVICE_UNAVAILABLE (Redis/DB chập): tự hẹn kết nối lại có backoff, không bắt đăng nhập lại.
    //  - mã khác (UNAUTHENTICATED, token hết hạn / bị thu hồi...): AppContext refresh token rồi reconnectSocket().
    // Lỗi mạng (không có data.code) thì socket.io tự thử lại; nếu vì lý do nào đó không tự thử lại thì cũng hẹn lại.
    socket.on('connect_error', (error) => {
      const code = error?.data?.code;
      if (code && code !== 'SERVICE_UNAVAILABLE') {
        notifyListeners('auth_required', { code });
        // Dự phòng: AppContext chỉ refresh tối đa 1 lần / 10 giây và bỏ qua khi getMe lỗi mạng,
        // nên vẫn hẹn thử lại (có backoff) để socket không nằm chết; đăng xuất thì disconnectSocket() hủy hẹn.
        scheduleManualReconnect();
        return;
      }
      console.warn(`[Socket.IO] Lỗi kết nối${code ? ` (${code})` : ''}: ${error?.message}`);
      if (!socket?.active) scheduleManualReconnect();
>>>>>>> 51c8892f6e7dae80dbf208bcfccc7c8bc4d587bb
    });

    SERVER_EVENTS.forEach((evt) => {
      socket.on(evt, (data) => {
        if (evt === 'session:expired') sawSessionExpired = true;
        notifyListeners(evt, data);
      });
    });

    return socket;
  } catch (err) {
    console.warn('[Socket.IO] Không thể khởi tạo socket:', err.message);
    return null;
  }
}

// Kết nối lại sau khi app đã refresh token (auth là hàm nên tự lấy token mới).
export function reconnectSocket() {
  clearReconnectTimer();
  sawSessionExpired = false;
  if (socket && !socket.connected) socket.connect();
}

/**
 * Kiểm tra trạng thái kết nối Socket hiện tại
 */
export function isSocketConnected() {
  return Boolean(socket && socket.connected);
}

/**
 * Vào phòng của đơn (mở màn chi tiết đơn / việc) để nhận request:status, request:updated, technician:location.
 * Chỉ khách sở hữu đơn / thợ được giao mới vào được. Nhớ lại để tự vào lại sau khi kết nối lại.
 * @param {string|number} requestId request_id trên server (dbRequestId)
 */
export function joinOrderRoom(requestId) {
  if (!requestId) return;
  const key = String(requestId);
  const prev = joinedRequestCounts.get(key) || 0;
  joinedRequestCounts.set(key, prev + 1);
  if (prev === 0 && socket?.connected) subscribeRoom(key);
}

/**
 * Rời phòng của đơn (đóng màn chi tiết).
 * @param {string|number} requestId
 */
export function leaveOrderRoom(requestId) {
  if (!requestId) return;
  const key = String(requestId);
  const prev = joinedRequestCounts.get(key) || 0;
  if (prev <= 1) {
    joinedRequestCounts.delete(key);
    if (prev === 1 && socket?.connected) socket.emit('request:unsubscribe', { request_id: key });
  } else {
    joinedRequestCounts.set(key, prev - 1);
  }
}

/**
 * Thử vào lại phòng đơn (dùng sau khi thợ vừa nhận việc hoặc khi quyền truy cập vừa được cập nhật).
 */
export function resubscribeOrderRoom(requestId) {
  if (!requestId) return;
  const key = String(requestId);
  if ((joinedRequestCounts.get(key) || 0) > 0) {
    if (socket?.connected) subscribeRoom(key);
  }
}

/**
 * Đăng ký lắng nghe sự kiện từ Socket
 * @param {string} event Tên sự kiện
 * @param {Function} callback Hàm xử lý
 */
export function subscribeSocketEvent(event, callback) {
  if (!eventListeners.has(event)) {
    eventListeners.set(event, new Set());
  }
  eventListeners.get(event).add(callback);

  return () => {
    unsubscribeSocketEvent(event, callback);
  };
}

/**
 * Huỷ lắng nghe sự kiện
 * @param {string} event 
 * @param {Function} callback 
 */
export function unsubscribeSocketEvent(event, callback) {
  const set = eventListeners.get(event);
  if (set) {
    set.delete(callback);
    if (set.size === 0) {
      eventListeners.delete(event);
    }
  }
}

function notifyListeners(event, data) {
  const set = eventListeners.get(event);
  if (set) {
    set.forEach((cb) => {
      try {
        cb(data);
      } catch (err) {
        console.error(`[Socket.IO] Lỗi listener của sự kiện ${event}:`, err);
      }
    });
  }
}

/**
 * Ngắt kết nối socket (khi đăng xuất)
 */
export function disconnectSocket() {
<<<<<<< HEAD
  clearReconnectTimer();
  reconnectAttempts = 0;
  sawSessionExpired = false;
=======
  clearManualReconnect();
  manualReconnectAttempt = 0;
>>>>>>> 51c8892f6e7dae80dbf208bcfccc7c8bc4d587bb
  joinedRequestCounts.clear();
  if (socket) {
    try {
      socket.disconnect();
    } catch (e) {}
    socket = null;
  }
}
