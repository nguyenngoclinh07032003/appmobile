// Service kết nối API trực tiếp với Backend HRMSS (địa chỉ server: constants/config.js -> API_BASE_URL)
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, APP_CONFIG } from '../constants/config';
import { xhrFetch } from './xhrFetch';
import { inferUploadFileMeta } from '../utils/attachmentImage';
import { viServerMessage, viFieldError, toVietnamese, viNonWorkingDayDetail, viBookingWindowDetail, extractDuplicateRequestCode } from '../utils/viText';

// Mã lỗi nghĩa là việc không còn được giao cho thợ / đã hết hạn / đã có thợ khác nhận.
// AppContext đăng ký onJobGone để gỡ việc khỏi màn hình thợ ngay.
export const JOB_GONE_CODES = new Set([
  'JOB_NOT_ACTIVE', 'JOB_NOT_FOUND', 'ASSIGNMENT_NOT_ACTIVE', 'ASSIGNMENT_NOT_FOUND', 'ASSIGNMENT_EXPIRED',
  'ASSIGNMENT_ENDED', 'OFFER_EXPIRED', 'REQUEST_NOT_AVAILABLE', 'NOT_ASSIGNED', 'NOT_YOUR_JOB',
]);
let onJobGone = null;
export const apiEvents = {
  onJobGone: (fn) => { onJobGone = typeof fn === 'function' ? fn : null; },
};

// Quản lý Token trong sessionStorage (cô lập theo từng tab & tự động xoá khi đóng trình duyệt, chống rò rỉ localStorage)
const getStoredToken = () => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem(APP_CONFIG.tokenStorageKey);
    }
  } catch (e) {
    // Bỏ qua lỗi storage
  }
  return null;
};

const setStoredToken = (token) => {
  try {
    if (typeof localStorage !== 'undefined') {
      // Dọn sạch token cũ nếu từng lưu trong localStorage
      localStorage.removeItem(APP_CONFIG.tokenStorageKey);
      localStorage.removeItem(APP_CONFIG.refreshTokenStorageKey);
    }
    if (typeof sessionStorage !== 'undefined') {
      if (token) {
        sessionStorage.setItem(APP_CONFIG.tokenStorageKey, token);
      } else {
        sessionStorage.removeItem(APP_CONFIG.tokenStorageKey);
      }
    }
  } catch (e) {
    // Bỏ qua lỗi storage
  }
};

let currentToken = getStoredToken();

// Refresh token của phiên mobile (POST /auth/mobile/login trả trong body, sống 7 ngày, đổi mới mỗi lần refresh).
// - Bản native (iOS/Android): lưu bằng expo-secure-store (Keychain / Keystore) -> mở lại app vẫn còn phiên.
// - Bản web (Expo web): sessionStorage, MỖI TAB MỘT PHIÊN như session (authService). Trước đây để chung ở localStorage nên
//   2 tab đăng nhập 2 tài khoản (Khách / Thợ) dùng nhầm refresh token của nhau. Tải lại trang trong cùng tab vẫn giữ phiên.
const IS_NATIVE = Platform.OS === 'ios' || Platform.OS === 'android';
const webRefreshStore = () => (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
const readRefresh = () => {
  if (IS_NATIVE) return null; // native đọc bất đồng bộ qua authTokens.restore()
  try {
    // Dọn bản cũ để chung trong localStorage.
    if (typeof localStorage !== 'undefined') localStorage.removeItem(APP_CONFIG.refreshTokenStorageKey);
    return webRefreshStore()?.getItem(APP_CONFIG.refreshTokenStorageKey) || null;
  } catch (e) { return null; }
};
let refreshWriteChain = Promise.resolve();
const writeRefresh = (token) => {
  if (IS_NATIVE) {
    refreshWriteChain = refreshWriteChain
      .then(() => (token
        ? SecureStore.setItemAsync(APP_CONFIG.refreshTokenStorageKey, token)
        : SecureStore.deleteItemAsync(APP_CONFIG.refreshTokenStorageKey)))
      .catch(() => {});
    return;
  }
  try {
    const store = webRefreshStore();
    if (!store) return;
    if (token) store.setItem(APP_CONFIG.refreshTokenStorageKey, token);
    else store.removeItem(APP_CONFIG.refreshTokenStorageKey);
  } catch (e) { /* bỏ qua lỗi storage */ }
};
let currentRefresh = readRefresh();
let sessionEpoch = 0;
// Phiên hết hạn / bị thu hồi (refresh thất bại): app đăng ký hàm này để đưa người dùng về màn đăng nhập.
let onSessionExpired = null;

export const authTokens = {
  get: () => currentToken || getStoredToken(),
  set: (token) => {
    currentToken = token;
    setStoredToken(token);
  },
  getRefresh: () => currentRefresh || readRefresh(),
  setRefresh: (token) => {
    currentRefresh = token || null;
    writeRefresh(token || null);
  },
  clear: () => {
    sessionEpoch += 1;
    refreshing = null;
    currentToken = null;
    setStoredToken(null);
    currentRefresh = null;
    writeRefresh(null);
  },
  // Đăng ký hàm chạy khi phiên hết hạn (refresh token hết hạn / bị thu hồi).
  onExpired: (fn) => { onSessionExpired = typeof fn === 'function' ? fn : null; },
  // Native: nạp refresh token đã lưu trong SecureStore vào bộ nhớ (gọi 1 lần khi mở app). Trả true nếu có.
  restore: async () => {
    if (!IS_NATIVE) return Boolean(authTokens.getRefresh());
    const startEpoch = sessionEpoch;
    try {
      await refreshWriteChain;
      const saved = await SecureStore.getItemAsync(APP_CONFIG.refreshTokenStorageKey);
      if (startEpoch === sessionEpoch && !currentRefresh && saved) {
        currentRefresh = saved;
      }
      return Boolean(currentRefresh);
    } catch (e) { return false; }
  },
};

// Gặp 401: đổi cặp token MỘT lần (nhiều request cùng lúc dùng chung 1 lần refresh) rồi gửi lại request cũ.
// - Server từ chối refresh token (400/401): xóa token + báo phiên hết hạn (app về màn đăng nhập).
// - Lỗi mạng / timeout / lỗi máy chủ 5xx: KHÔNG xóa phiên (refresh token vẫn còn hạn), trả lỗi rõ ràng để nơi gọi báo
//   "mất kết nối" thay vì đăng xuất người dùng.
// Trả { ok, status, code, message, data } (data = { access_token, refresh_token, account } khi thành công).
let refreshing = null;
async function refreshSession() {
  const refreshToken = authTokens.getRefresh();
  if (!refreshToken) return { ok: false, status: null, code: 'NO_REFRESH_TOKEN', message: 'Chưa đăng nhập.', data: null };
  if (!refreshing) {
    const startEpoch = sessionEpoch;
    const p = rawRequest('/auth/mobile/refresh', { method: 'POST', body: { refresh_token: refreshToken }, noAuth: true })
      .then((res) => {
        if (startEpoch !== sessionEpoch) {
          return { ok: false, status: 401, code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.', data: null };
        }
        if (res.ok && res.data?.access_token) {
          authTokens.set(res.data.access_token);
          // Chỉ thay refresh token khi server trả token mới; thiếu thì giữ token cũ (không tự xoá phiên).
          if (res.data.refresh_token) authTokens.setRefresh(res.data.refresh_token);
          return res;
        }
        if (res.status === 401 || res.status === 400) {
          // eslint-disable-next-line no-console
          console.warn(`[HRMSS AUTH] Refresh token hết hạn/không hợp lệ: status=${res.status} code=${res.code}`);
          authTokens.clear();
          try { onSessionExpired?.(); } catch (e) { /* bỏ qua */ }
          return { ...res, ok: false, code: res.code && res.code !== 'ERROR' ? res.code : 'SESSION_EXPIRED' };
        }
        // Lỗi mạng / máy chủ: giữ nguyên phiên.
        // eslint-disable-next-line no-console
        console.warn(`[HRMSS AUTH] Refresh tạm lỗi (giữ phiên): status=${res.status} code=${res.code} msg=${res.message}`);
        return { ...res, ok: false };
      })
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.error('[HRMSS AUTH] Ngoại lệ khi refresh token:', err);
        return { ok: false, status: 0, code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.', data: null };
      })
      .finally(() => {
        if (refreshing === p) refreshing = null;
      });
    refreshing = p;
  }
  return refreshing;
}

/** Giải mã hạn (exp, tính bằng giây) của JWT access token mà không cần thư viện ngoài. */
function decodeJwtExp(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? b64 + '='.repeat(4 - (b64.length % 4)) : b64;
    let jsonStr = '';
    if (typeof atob === 'function') {
      jsonStr = atob(pad);
    } else if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(pad, 'base64').toString('utf8');
    } else {
      return null;
    }
    const payload = JSON.parse(jsonStr);
    return typeof payload?.exp === 'number' ? payload.exp : null;
  } catch (e) {
    return null;
  }
}

function isTokenExpiringSoon(token, bufferSeconds = 30) {
  const exp = decodeJwtExp(token);
  if (!exp) return false;
  return Date.now() >= (exp - bufferSeconds) * 1000;
}

/** Bảo đảm có access token (native mở lại app chỉ còn refresh token trong SecureStore). Trả true nếu dùng được API. */
export async function ensureAccessToken() {
  const tok = authTokens.get();
  if (tok && !isTokenExpiringSoon(tok, 15)) return true;
  if (!authTokens.getRefresh()) {
    if (tok && !isTokenExpiringSoon(tok, 0)) return true;
    authTokens.clear();
    try { onSessionExpired?.(); } catch (e) { /* bỏ qua */ }
    return false;
  }
  const r = await refreshSession();
  return Boolean(r?.ok);
}

/**
 * Hàm gọi API tổng quát:
 * - Chủ động làm mới access token trước khi hết hạn (tránh bắn hàng loạt request song song bị 401).
 * - Khi đang làm mới phiên (`refreshing`), các request song song chờ dùng chung token mới.
 * - Nếu token hết hạn mà không có refresh token (phiên cũ còn sót): tự động dọn phiên và đưa về màn đăng nhập.
 */
export async function apiRequest(endpoint, options = {}) {
  const reqEpoch = sessionEpoch;
  const path = String(endpoint || '');
  const isAuthCall =
    Boolean(options.noAuth) ||
    path.startsWith('/auth/login') ||
    path.startsWith('/auth/mobile/') ||
    path.startsWith('/auth/register') ||
    path.startsWith('/auth/forgot-password') ||
    path.startsWith('/auth/reset-password');
  const isPublicEndpoint =
    path === '/' ||
    path.startsWith('/service-categories') ||
    path.startsWith('/customer/services') ||
    path.startsWith('/customer/materials') ||
    path.startsWith('/config/public') ||
    path.startsWith('/config/holidays') ||
    path.startsWith('/locations/');

  if (!isAuthCall) {
    if (refreshing) {
      await refreshing;
    }
    if (reqEpoch !== sessionEpoch) {
      return { ok: false, status: 401, code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.', data: null, errors: [] };
    }
    const curToken = authTokens.get();
    if (curToken && isTokenExpiringSoon(curToken, 30)) {
      if (authTokens.getRefresh()) {
        const refreshed = await refreshSession();
        if (!refreshed.ok) {
          if (refreshed.code === 'SESSION_EXPIRED' || refreshed.status === 400 || refreshed.status === 401) {
            return refreshed;
          }
          if (reqEpoch !== sessionEpoch) {
            return { ok: false, status: 401, code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.', data: null, errors: [] };
          }
          if (refreshed.status === 0 || Number(refreshed.status) >= 500) {
            return refreshed;
          }
        }
        if (reqEpoch !== sessionEpoch) {
          return { ok: false, status: 401, code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.', data: null, errors: [] };
        }
      } else if (isTokenExpiringSoon(curToken, 0)) {
        authTokens.clear();
        try { onSessionExpired?.(); } catch (e) { /* bỏ qua */ }
        if (!isPublicEndpoint) {
          return {
            ok: false,
            status: 401,
            code: 'SESSION_EXPIRED',
            message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
            data: null,
            errors: [],
          };
        }
      }
    }
    if (!authTokens.get() && !isPublicEndpoint) {
      if (authTokens.getRefresh()) {
        const refreshed = await refreshSession();
        if (!refreshed.ok) {
          if (refreshed.code === 'SESSION_EXPIRED' || refreshed.status === 400 || refreshed.status === 401) {
            return refreshed;
          }
          if (reqEpoch !== sessionEpoch) {
            return { ok: false, status: 401, code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.', data: null, errors: [] };
          }
          if (refreshed.status === 0 || Number(refreshed.status) >= 500) {
            return refreshed;
          }
        }
        if (reqEpoch !== sessionEpoch) {
          return { ok: false, status: 401, code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.', data: null, errors: [] };
        }
      }
      if (!authTokens.get()) {
        return {
          ok: false,
          status: 401,
          code: 'UNAUTHENTICATED',
          message: 'Vui lòng đăng nhập để tiếp tục.',
          data: null,
          errors: [],
        };
      }
    }
  }

  const usedToken = authTokens.get();
  const res = await rawRequest(endpoint, options);
  if (res.status === 401 && !isAuthCall) {
    // Nếu phiên đã đổi hoặc đăng xuất trong lúc request đang chạy, không dùng token của phiên mới để retry/clear.
    if (reqEpoch !== sessionEpoch) return res;
    const latestToken = authTokens.get();
    if (latestToken && latestToken !== usedToken) {
      return rawRequest(endpoint, { ...options, _retried: true });
    }
    if (authTokens.getRefresh()) {
      const refreshed = await refreshSession();
      if (!refreshed.ok) {
        if (refreshed.code === 'SESSION_EXPIRED' || refreshed.status === 400 || refreshed.status === 401) {
          return refreshed;
        }
        if (reqEpoch !== sessionEpoch) return res;
        if (refreshed.status === 0 || Number(refreshed.status) >= 500) return refreshed;
      } else {
        if (reqEpoch !== sessionEpoch) return res;
        return rawRequest(endpoint, { ...options, _retried: true });
      }
    } else if (authTokens.get()) {
      // Có access token nhưng bị server từ chối 401 và không có refresh token để khôi phục -> đăng xuất sạch
      authTokens.clear();
      try { onSessionExpired?.(); } catch (e) { /* bỏ qua */ }
    }
  }
  return res;
}

/**
 * Gọi HTTP một lần (không tự refresh). Tự động gắn header Authorization và timeout.
 */
async function rawRequest(endpoint, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    timeout = APP_CONFIG.timeoutMs,
    noAuth = false, // true: không gắn Bearer (vd. gọi refresh)
    formData = null, // multipart (tải ảnh): gửi nguyên FormData, không đặt Content-Type
    _retried = false,
    silentNotFoundCodes = null, // danh sách mã 404 hợp lệ (vd. hết quyền xem việc đã huỷ) -> không log warn
  } = options;

  const baseUrl = API_BASE_URL;

  const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${baseUrl}${cleanPath}`;

  const token = noAuth ? null : authTokens.get();
  const reqHeaders = {
    ...(formData ? {} : { 'Content-Type': 'application/json' }),
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;

  // Tải file trên Android / iOS: dùng XMLHttpRequest gốc của React Native. fetch toàn cục của Expo SDK 58
  // (expo/fetch) không nhận FormData { uri, name, type } -> "Unsupported FormDataPart implementation" (xem xhrFetch.js).
  const send = formData && Platform.OS !== 'web' ? xhrFetch : fetch;

  try {
    const res = await send(url, {
      method,
      headers: reqHeaders,
      body: formData || (body ? JSON.stringify(body) : undefined),
      signal: controller?.signal,
    });

    if (timer) clearTimeout(timer);

    let resData = null;
    const contentType = res.headers?.get?.('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        resData = await res.json();
      } catch (parseErr) {
        resData = null;
      }
    } else {
      const text = await res.text();
      // Tránh trả raw HTML (ví dụ trang lỗi 502/504 từ reverse proxy) lên UI
      resData = /<(!doctype|html|head|body)\b/i.test(text) ? { message: null } : { message: text };
    }

    if (!res.ok) {
      const isSilentNoAccess = Boolean(
        res.status === 404 &&
        Array.isArray(silentNotFoundCodes) &&
        silentNotFoundCodes.includes(resData?.code),
      );
      if (isSilentNoAccess) {
        return {
          ok: false,
          status: 404,
          code: resData?.code || 'NOT_FOUND',
          noAccess: true,
          message: 'Không còn quyền xem dữ liệu này.',
          data: null,
          errors: [],
        };
      }
      const willAutoRefresh = res.status === 401 && !_retried && !noAuth && Boolean(authTokens.getRefresh());
      if (!willAutoRefresh) {
        // eslint-disable-next-line no-console
        console.warn(
          `[HRMSS API HTTP ${res.status}] ${String(method || 'GET').toUpperCase()} ${cleanPath} -> code=${resData?.code || 'ERROR'} | msg=${resData?.message || ''}`,
          Array.isArray(resData?.errors) && resData.errors.length ? resData.errors : '',
        );
      }
      const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(String(method || 'GET').toUpperCase());
      if (isMutation && JOB_GONE_CODES.has(resData?.code)) {
        try { onJobGone?.(resData.code, endpoint); } catch (e) { /* bỏ qua */ }
        return {
          ok: false,
          status: res.status,
          code: resData.code,
          message: 'Việc không còn được giao cho bạn (đã hết hạn hoặc đã chuyển cho thợ khác). Việc đã được gỡ khỏi danh sách.',
          data: resData?.data || null,
          errors: [],
        };
      }
      // Backend có thể trả lỗi tiếng Anh: luôn Việt hoá trước khi hiển thị.
      let errMsg = viServerMessage(resData?.message, resData?.code, res.status);
      const errCode = String(resData?.code || '').toUpperCase();
      if (errCode === 'NON_WORKING_DAY') {
        errMsg = viNonWorkingDayDetail(resData?.errors) || errMsg;
      } else if (errCode === 'OUTSIDE_BOOKING_WINDOW') {
        errMsg = viBookingWindowDetail(resData?.errors) || errMsg;
      } else if (errCode === 'DUPLICATE_REQUEST') {
        const dupCode = extractDuplicateRequestCode(resData?.errors);
        errMsg = dupCode ? `${viServerMessage(null, 'DUPLICATE_REQUEST', res.status)} Mã đơn: ${dupCode}.` : errMsg;
      } else if (Array.isArray(resData?.errors) && resData.errors.length > 0) {
        const details = resData.errors.map(viFieldError).join(', ');
        errMsg = `${errMsg} (${details})`;
      }
      return {
        ok: false,
        status: res.status,
        code: resData?.code || 'ERROR',
        message: errMsg,
        data: resData?.data || null,
        errors: resData?.errors || [],
      };
    }

    return {
      ok: true,
      status: res.status,
      code: resData?.code || 'OK',
      message: toVietnamese(resData?.message, 'Thành công') || 'Thành công',
      data: (resData && typeof resData === 'object' && Object.prototype.hasOwnProperty.call(resData, 'data'))
        ? resData.data
        : resData,
    };
  } catch (err) {
    if (timer) clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError';
    // eslint-disable-next-line no-console
    console.error(
      `[HRMSS API EXCEPTION] ${String(method || 'GET').toUpperCase()} ${cleanPath} (${url}) -> ${err?.name || 'Error'}: ${err?.message || err}`,
      err,
    );

    // Không tự gửi lại sang server khác khi lỗi mạng: tránh gửi Authorization ra host khác và ghi trùng (POST 2 lần).

    return {
      ok: false,
      status: 0,
      code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: isTimeout
        ? 'Kết nối máy chủ quá hạn. Vui lòng thử lại.'
        : 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.',
      data: null,
      errors: [],
    };
  }
}

// -------------------------------------------------------------
// CÁC HÀM TƯƠNG TÁC NGHIỆP VỤ VỚI BACKEND HRMSS
// -------------------------------------------------------------

// Tải 1 ảnh lên POST /uploads (multipart). uri: data:/blob: (bản web) hoặc file:// (bản native).
// Không reject: lỗi đọc ảnh trả về dạng phản hồi lỗi như các API khác.
async function uploadFile(uri, fileName, fields = {}) {
  try {
    const form = new FormData();
    const meta = inferUploadFileMeta(uri, fileName);
    if (/^(data|blob):/.test(String(uri))) {
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, meta.name);
    } else {
      form.append('file', { uri, name: meta.name, type: meta.type });
    }
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    return await apiRequest('/uploads', { method: 'POST', formData: form, timeout: 30000 });
  } catch (e) {
    return { ok: false, status: 0, code: 'INVALID_PHOTO', message: 'Không đọc được ảnh. Vui lòng chọn ảnh khác.', data: null, errors: [] };
  }
}

export const hrmssApi = {
  // 1. Đăng nhập phiên mobile: access token (15 phút) + refresh token (7 ngày) trong body.
  // (/auth/login là của web: refresh token nằm trong cookie, app không dùng được -> bị đăng xuất sau 15 phút.)
  async login({ identifier, password }) {
    const res = await apiRequest('/auth/mobile/login', {
      method: 'POST',
      body: { identifier, password },
      noAuth: true,
    });

    if (res.ok && res.data?.access_token) {
      sessionEpoch += 1;
      refreshing = null;
      authTokens.set(res.data.access_token);
      // Đăng nhập mới: luôn thay refresh token (thiếu thì xoá) để không giữ nhầm token của tài khoản trước.
      authTokens.setRefresh(res.data.refresh_token);
    }
    return res;
  },

  // 2b. Mở lại app (native: đóng hẳn app rồi mở): dùng refresh token đã lưu để lấy phiên mới.
  // Trả { ok, data: { access_token, refresh_token, account } } hoặc { ok:false, status } nếu không còn phiên
  // (status null: không có refresh token; 0: lỗi mạng -> phiên vẫn giữ; 400/401: phiên hết hạn, đã xoá token).
  // Dùng chung lần refresh đang chạy (refresh token đổi mới mỗi lần, 2 lần refresh song song sẽ làm hỏng phiên).
  async resumeSession() {
    if (!(await authTokens.restore())) return { ok: false, status: null };
    const res = await refreshSession();
    if (res.ok) return res;
    return { ok: false, status: res.status ?? null, code: res.code, message: res.message };
  },

  // 3. Đăng ký tài khoản
  async register({ username, email, password, confirm_password, full_name, address, phone }) {
    return apiRequest('/auth/register', {
      method: 'POST',
      noAuth: true,
      body: {
        username,
        email,
        password,
        confirm_password: confirm_password || password,
        full_name,
        ...(address ? { address } : {}),
        ...(phone ? { phone } : {}),
      },
    });
  },

  // 3b. Xác thực địa chỉ Email bằng mã OTP 6 chữ số (bắt buộc trước khi đặt dịch vụ)
  async getEmailVerificationStatus() {
    return apiRequest('/auth/email-verification/status');
  },

  async sendEmailVerificationOtp() {
    return apiRequest('/auth/email-verification/send', {
      method: 'POST',
    });
  },

  async verifyEmailOtp(otp) {
    return apiRequest('/auth/email-verification/verify', {
      method: 'POST',
      body: { otp: String(otp || '').trim() },
    });
  },

  // 3c. Mật khẩu: đổi khi đã đăng nhập; quên mật khẩu = gửi mã OTP qua email rồi đặt lại bằng mã đó.
  async changePassword({ currentPassword, newPassword }) {
    return apiRequest('/auth/change-password', {
      method: 'POST',
      body: { current_password: currentPassword, new_password: newPassword, confirm_password: newPassword },
    });
  },
  async forgotPassword(identifier) {
    return apiRequest('/auth/forgot-password', { method: 'POST', body: { identifier }, noAuth: true });
  },
  async resetPassword({ identifier, otp, newPassword }) {
    return apiRequest('/auth/reset-password', {
      method: 'POST',
      noAuth: true,
      body: { identifier, otp: String(otp || '').trim(), new_password: newPassword, confirm_password: newPassword },
    });
  },

  // 4. Lấy thông tin tài khoản và profile hiện tại qua JWT
  async getMe() {
    return apiRequest('/auth/me');
  },

  // 5. Lấy hồ sơ user hiện tại
  async getUserProfile() {
    return apiRequest('/users/me');
  },

  // 6. Cập nhật hồ sơ user
  // Ngày sinh / SĐT / địa chỉ của chính mình: PATCH /users/me { profile: { dateOfBirth: 'YYYY-MM-DD' } }.
  async updateMyInfo(profile) {
    return apiRequest('/users/me', { method: 'PATCH', body: { profile } });
  },
  async updateProfile(profileData) {
    // Backend nhận trực tiếp { full_name, phone } (schema strict, không bọc trong "profile").
    return apiRequest('/auth/me/profile', {
      method: 'PATCH',
      body: profileData,
    });
  },

  // 7. Danh mục + dịch vụ đang mở (công khai, chỉ mục đang bật)
  async getServiceCategories() {
    return apiRequest('/service-categories');
  },
  async getServices() {
    const res = await apiRequest('/customer/services');
    if (res.ok && res.data?.items) {
      return { ...res, items: res.data.items };
    }
    return res;
  },

  // 8. Chi tiết dịch vụ công khai (mô tả, số lượt đặt) và các bước thực hiện chuẩn của dịch vụ
  async getServiceDetail(id) {
    return apiRequest(`/customer/services/${encodeURIComponent(id)}`);
  },
  async getServiceProcedure(id) {
    return apiRequest(`/customer/services/${encodeURIComponent(id)}/procedure`);
  },

  // 9. Nghiệp vụ Khách hàng (Customer Requests & Addresses)
  async getCustomerAddresses() {
    return apiRequest('/customer/addresses');
  },
  // Sửa / xóa địa chỉ (đổi phường thì gửi cả ward_code + address_text).
  async updateCustomerAddress(id, payload) {
    return apiRequest(`/customer/addresses/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
  },
  async deleteCustomerAddress(id) {
    return apiRequest(`/customer/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  // 126 phường/xã Hà Nội sau sáp nhập (công khai). q: tìm không dấu.
  async getHanoiWards(q = '') {
    return apiRequest(`/locations/hanoi/wards${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  },
  async createCustomerAddress(payload) {
    return apiRequest('/customer/addresses', { method: 'POST', body: payload });
  },
  async getCustomerRequests(status = 'ALL') {
    return apiRequest(`/customer/requests?status=${encodeURIComponent(status)}&limit=50`);
  },
  async getCustomerRequestDetail(id) {
    return apiRequest(`/customer/requests/${id}`);
  },
  async createCustomerRequest(payload) {
    return apiRequest('/customer/requests', { method: 'POST', body: payload });
  },
  // Xem trước tiền (giảm giá, combo, voucher, số ngày bảo hành) giống hệt lúc đặt thật nhưng không tạo đơn.
  async previewCustomerRequestQuote(payload) {
    return apiRequest('/customer/requests/quote-preview', { method: 'POST', body: payload });
  },
  async cancelCustomerRequest(id, reason) {
    return apiRequest(`/customer/requests/${id}/cancel`, {
      method: 'PATCH',
      body: { reason: reason || 'Khách hàng hủy đơn qua ứng dụng' },
    });
  },
  async decideQuotation(id, { decision, rejection_reason }) {
    const dec = typeof decision === 'string' ? decision.trim().toUpperCase() : decision;
    const mappedDecision = (dec === 'REVISE')
      ? 'REVISE'
      : (dec === 'APPROVED' || dec === 'APPROVE' || dec === true)
        ? 'APPROVED'
        : 'REJECTED';
    return apiRequest(`/customer/requests/${id}/quotation-decision`, {
      method: 'POST',
      body: {
        decision: mappedDecision,
        ...(rejection_reason ? { rejection_reason } : {}),
      },
    });
  },
  // Khách sửa đơn còn chờ (giờ hẹn, mô tả, nhà, cách trả tiền): PATCH /customer/requests/:id.
  async updateCustomerRequest(id, payload) {
    return apiRequest(`/customer/requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
  },
  // Chọn cách trả tiền: method = 'CASH' | 'BANK_TRANSFER'.
  async setPaymentMethod(id, method) {
    return apiRequest(`/customer/requests/${encodeURIComponent(id)}/payment-method`, { method: 'PATCH', body: { method } });
  },
  // Khách xác nhận đã trả tiền mặt (chuyển khoản do SePay tự xác nhận).
  async confirmCashPayment(id) {
    return apiRequest(`/customer/requests/${encodeURIComponent(id)}/payments/confirm`, { method: 'POST', body: { method: 'CASH' } });
  },
  // Xóa tài khoản của chính mình (cần mật khẩu).
  async deleteMyAccount(password) {
    return apiRequest('/auth/me', { method: 'DELETE', body: { password } });
  },
  // Kiểm tra quyền lợi, hạn cuối và ngày/ca bảo hành khả dụng từ server (nếu backend đã bật route).
  async getWarrantyEligibility(id) {
    return apiRequest(`/customer/requests/${encodeURIComponent(id)}/warranty-eligibility`);
  },
  // Yêu cầu bảo hành cho đơn đã xong: tạo đơn bảo hành WARRANTY_PENDING (văn phòng thẩm định).
  // mode: 'full' = payload đặt lịch mới; 'legacy' = chỉ { note } (backend cũ).
  async requestWarranty(id, payload = null, mode = 'full') {
    let body = {};
    if (typeof payload === 'string') {
      body = { note: payload };
    } else if (payload && typeof payload === 'object') {
      const scheduledDate = payload.scheduled_date || payload.date || null;
      const timeSlot = payload.time_slot || payload.slot || null;
      const issue = payload.issue_description || payload.note || null;
      const phone = payload.contact_phone || payload.phone || null;
      const address = payload.contact_address || payload.address || null;
      const urls = (payload.attachment_urls || payload.images || [])
        .filter((u) => /^https?:\/\//i.test(String(u || '')));

      const noteParts = [
        scheduledDate || timeSlot ? `Lịch hẹn: ${[scheduledDate, timeSlot].filter(Boolean).join(' · ')}` : null,
        phone ? `SĐT liên hệ: ${phone}` : null,
        address ? `Địa chỉ: ${address}` : null,
        issue || null,
      ].filter(Boolean);
      const note = payload.note || (noteParts.length ? noteParts.join('\n') : null);

      if (mode === 'legacy') {
        body = note ? { note } : {};
      } else {
        body = {
          scheduled_date: scheduledDate,
          time_slot: timeSlot,
          issue_description: issue,
          contact_phone: phone,
          contact_address: address,
          note,
        };
        if (urls.length) body.attachment_urls = urls;
      }
    }
    return apiRequest(`/customer/requests/${encodeURIComponent(id)}/warranty`, { method: 'POST', body });
  },
  async reviewCustomerRequest(id, { rating, review_text, punctuality_rating, attitude_rating, expertise_rating }) {
    return apiRequest(`/customer/requests/${id}/review`, {
      method: 'POST',
      body: {
        rating: Number(rating) || 5,
        review_text: review_text || null,
        punctuality_rating: Number(punctuality_rating || rating) || 5,
        attitude_rating: Number(attitude_rating || rating) || 5,
        expertise_rating: Number(expertise_rating || rating) || 5,
      },
    });
  },

  // 10. Nghiệp vụ Kỹ thuật viên (Technician Jobs & Field Operations)
  async getTechnicianJobs(status = 'ALL') {
    return apiRequest(`/technician/jobs?status=${encodeURIComponent(status)}&limit=50`);
  },
  async getTechnicianOpenRequests() {
    return apiRequest('/technician/jobs/open-requests');
  },
  async acceptTechnicianOpenRequest(requestId) {
    return apiRequest(`/technician/jobs/open-requests/${requestId}/accept`, {
      method: 'POST',
    });
  },
  // Bỏ qua việc ở chợ việc (không phạt): POST /technician/jobs/open-requests/:request_id/decline.
  async declineTechnicianOpenRequest(requestId, reason = null) {
    return apiRequest(`/technician/jobs/open-requests/${encodeURIComponent(requestId)}/decline`, { method: 'POST', body: reason ? { reason } : {} });
  },
  async remindQuotation(jobId) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/remind-quote`, { method: 'POST' });
  },
  // Tiến độ / ghi chú sửa chữa: cần progress_percent hoặc note.
  async addJobProgress(jobId, { progress_percent, note }) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/progress`, {
      method: 'POST',
      body: { ...(progress_percent != null ? { progress_percent } : {}), ...(note ? { note } : {}) },
    });
  },
  async updateJobProgress(jobId, progressId, { note }) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/progress/${encodeURIComponent(progressId)}`, {
      method: 'PATCH',
      body: { note },
    });
  },
  async deleteJobProgress(jobId, progressId) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/progress/${encodeURIComponent(progressId)}`, {
      method: 'DELETE',
    });
  },
  async updateMaterialUsage(jobId, usageId, usedQuantity) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/materials/${encodeURIComponent(usageId)}`, { method: 'PATCH', body: { used_quantity: usedQuantity } });
  },
  async deleteMaterialUsage(jobId, usageId) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/materials/${encodeURIComponent(usageId)}`, { method: 'DELETE' });
  },
  async markOutOfWarranty(jobId, reason) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/out-of-warranty`, { method: 'POST', body: { reason } });
  },
  async requestJobFollowUp(jobId, reason, remainingWork = null) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/follow-up`, {
      method: 'POST', body: { reason, ...(remainingWork ? { remaining_work: remainingWork } : {}) },
    });
  },
  // Thợ xác nhận đã nhận tiền mặt của khách (khách bấm 'đã trả' chỉ tạo khoản chờ xác nhận).
  async confirmCashReceived(jobId) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/payments/confirm-cash`, { method: 'POST' });
  },
  // Hóa đơn của việc (số tiền mặt cần thu).
  async getTechnicianJobBill(jobId) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/bill`, {
      silentNotFoundCodes: ['JOB_NOT_FOUND'],
    });
  },
  // Ảnh của việc (thợ) / của đơn (khách): GET /uploads?job_id= | ?request_id=.
  async listJobPhotos(jobId) {
    return apiRequest(`/uploads?job_id=${encodeURIComponent(jobId)}`, {
      silentNotFoundCodes: ['JOB_NOT_FOUND', 'REQUEST_NOT_FOUND'],
    });
  },
  // Khách gắn ảnh vào đơn của mình (POST /uploads: file + request_id).
  async uploadRequestPhoto(requestId, uri, description = null) {
    return uploadFile(uri, 'anh-don.jpg', {
      request_id: String(requestId),
      ...(description ? { description: String(description).slice(0, 500) } : {}),
    });
  },
  async listRequestPhotos(requestId) {
    return apiRequest(`/uploads?request_id=${encodeURIComponent(requestId)}`, {
      silentNotFoundCodes: ['REQUEST_NOT_FOUND', 'JOB_NOT_FOUND'],
    });
  },
  // Lấy lại URL ký 15 phút cho đúng 1 ảnh (GET /uploads/:id) khi màn hình chỉ xem đơn lẻ hoặc link hết hạn.
  async getPhoto(attachmentId) {
    return apiRequest(`/uploads/${encodeURIComponent(attachmentId)}`, {
      silentNotFoundCodes: ['ATTACHMENT_NOT_FOUND'],
    });
  },
  async updatePhotoNote(attachmentId, description) {
    return apiRequest(`/uploads/${encodeURIComponent(attachmentId)}`, { method: 'PATCH', body: { description: description || null } });
  },
  async deletePhoto(attachmentId) {
    return apiRequest(`/uploads/${encodeURIComponent(attachmentId)}`, { method: 'DELETE' });
  },
  // Gắn ảnh biên lai (đã tải qua POST /uploads) vào dòng linh kiện mua ngoài của báo giá.
  async attachPartReceipt(jobId, itemId, attachmentId) {
    const numId = Number(attachmentId);
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/quotation-items/${encodeURIComponent(itemId)}/receipt`, {
      method: 'PATCH',
      body: { attachment_id: Number.isFinite(numId) && numId > 0 ? numId : attachmentId },
    });
  },
  async getTechnicianJobDetail(id) {
    return apiRequest(`/technician/jobs/${id}`);
  },
  async getTechnicianMaterials() {
    return apiRequest('/technician/jobs/materials');
  },
  async updateTechnicianLocation({ latitude, longitude, location_accuracy = 10, location_sharing_enabled = true }) {
    return apiRequest('/technician/jobs/location', {
      method: 'PUT',
      body: {
        latitude: Number(latitude),
        longitude: Number(longitude),
        location_accuracy: Number(location_accuracy),
        location_sharing_enabled: Boolean(location_sharing_enabled),
      },
    });
  },
  // Hành trình của thợ: xuất phát và check-in (backend tính trễ, kiểm tra bán kính GPS, phát voucher bồi thường).
  async travelTechnicianJob(id) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(id)}/travel`, { method: 'PATCH' });
  },
  async arriveTechnicianJob(id, { latitude, longitude, location_accuracy }) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(id)}/arrive`, {
      method: 'PATCH',
      body: { latitude: Number(latitude), longitude: Number(longitude), ...(location_accuracy != null ? { location_accuracy: Number(location_accuracy) } : {}) },
    });
  },
  // Lỗi GPS: thợ gửi yêu cầu nhờ khách xác nhận đã đến nơi (body rỗng).
  async requestTechnicianArrivalConfirmation(assignmentId) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(assignmentId)}/arrival-confirmation`, {
      method: 'POST',
      body: {},
    });
  },
  async releaseTechnicianJob(id, reason) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(id)}/release`, { method: 'POST', body: { reason } });
  },
  // Thợ phụ báo xong phần việc hỗ trợ.
  async finishSupportPart(id, note = null) {
    const cleanNote = typeof note === 'string' ? note.trim() : '';
    return apiRequest(`/technician/jobs/${encodeURIComponent(id)}/finish-part`, {
      method: 'POST',
      body: cleanNote ? { note: cleanNote } : {},
    });
  },
  // Bàn giao tiền mặt thợ thu (/technician/handovers).
  async getTechnicianPendingHandovers() {
    return apiRequest('/technician/handovers/pending');
  },
  async submitTechnicianHandover({ payment_ids, notes = null }) {
    return apiRequest('/technician/handovers', {
      method: 'POST',
      body: {
        payment_ids: (payment_ids || []).map((id) => Number(id)),
        ...(notes && String(notes).trim() ? { notes: String(notes).trim() } : {}),
      },
    });
  },
  async getTechnicianHandovers({ status = '', page = 1, limit = 30 } = {}) {
    const q = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (status) q.set('status', status);
    return apiRequest(`/technician/handovers?${q.toString()}`);
  },
  async submitDiagnosis(id, payload) {
    return apiRequest(`/technician/jobs/${id}/diagnosis`, {
      method: 'POST',
      body: {
        symptoms: payload.symptoms || null,
        findings: payload.findings || 'Đã kiểm tra thiết bị tại hiện trường',
        repair_recommendation: payload.repair_recommendation || null,
        needs_quotation: Boolean(payload.needs_quotation),
      },
    });
  },
  async submitQuotation(id, payload) {
    return apiRequest(`/technician/jobs/${id}/quotation`, {
      method: 'POST',
      // Loại báo giá do server tự xác định (trước khi xuất phát / sau check-in), app không gửi.
      body: { items: payload.items || [] },
    });
  },
  async approveQuotationOnSite(jobId, { photo_ids = [], note = null } = {}) {
    const cleanNote = typeof note === 'string' ? note.trim() : '';
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/quotation/onsite-approval`, {
      method: 'POST',
      body: {
        photo_ids: (Array.isArray(photo_ids) ? photo_ids : []).map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0),
        ...(cleanNote ? { note: cleanNote.slice(0, 500) } : {}),
      },
    });
  },
  async recordMaterialUsage(id, { material_id, used_quantity = 1, notes = null }) {
    return apiRequest(`/technician/jobs/${id}/materials`, {
      method: 'POST',
      body: {
        material_id: String(material_id),
        used_quantity: Number(used_quantity) || 1,
        notes,
      },
    });
  },
  async completeTechnicianJob(id, payload) {
    const signature = payload.customer_signature || payload.customerSignature || null;
    const checklist = Array.isArray(payload.safety_checklist)
      ? payload.safety_checklist
      : (Array.isArray(payload.safetyChecklist) ? payload.safetyChecklist : null);
    return apiRequest(`/technician/jobs/${id}/complete`, {
      method: 'PATCH',
      body: {
        work_performed: payload.work_performed || 'Đã hoàn thành sửa chữa & bảo dưỡng thiết bị',
        testing_result: payload.testing_result || 'Thiết bị vận hành ổn định sau sửa chữa',
        handover_result: payload.handover_result || 'Đã bàn giao cho khách hàng và kích hoạt bảo hành điện tử',
        // Thợ đã thu đủ tiền mặt lúc bàn giao (khách chọn VietQR thì backend từ chối 409 CUSTOMER_PAYS_BY_QR).
        ...(payload.cash_collected ? { cash_collected: true } : {}),
        ...(signature ? { customer_signature: String(signature).trim() } : {}),
        ...(checklist?.length ? { safety_checklist: checklist } : {}),
      },
    });
  },

  // 11. Dữ liệu công khai thay cho dữ liệu mẫu trong app (không cần đăng nhập)
  // Chính sách hệ thống: phí kiểm tra, mức trễ, quy tắc điểm, hạng thành viên.
  async getPublicConfig() {
    return apiRequest('/config/public');
  },
  // Ngày lễ / ngày nghỉ cố định từ hệ thống (tối đa 400 ngày).
  async getPublicHolidays(from, to) {
    const q = new URLSearchParams();
    if (from) q.set('from', String(from));
    if (to) q.set('to', String(to));
    const qs = q.toString();
    return apiRequest(`/config/holidays${qs ? `?${qs}` : ''}`);
  },
  // Bảng giá vật tư niêm yết.
  async getPublicMaterials() {
    return apiRequest('/customer/materials');
  },
  // Điểm trung bình + nhận xét của khách cho một dịch vụ (tên khách đã che).
  async getServiceReviews(serviceDbId, { page = 1, limit = 10 } = {}) {
    return apiRequest(`/customer/services/${encodeURIComponent(serviceDbId)}/reviews?page=${page}&limit=${limit}`);
  },

  // 12. Thông báo (khách & thợ)
  async getNotifications({ limit = 50 } = {}) {
    return apiRequest(`/notifications?limit=${limit}`);
  },
  async markNotificationRead(id) {
    return apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  },
  async markAllNotificationsRead() {
    return apiRequest('/notifications/read-all', { method: 'PATCH' });
  },

  // 13. Điểm thưởng & voucher (khách)
  async getLoyalty({ limit = 50 } = {}) {
    return apiRequest(`/customer/loyalty?limit=${limit}`);
  },
  async getVoucherWallet(status = 'AVAILABLE') {
    return apiRequest(`/customer/vouchers?status=${encodeURIComponent(status)}`);
  },
  async getVoucherCatalog() {
    return apiRequest('/customer/vouchers/catalog');
  },
  async redeemVoucher(voucherId) {
    return apiRequest('/customer/vouchers/redeem', { method: 'POST', body: { voucher_id: String(voucherId) } });
  },

  // 14. Theo dõi thợ của đơn (khách): tên, SĐT, điểm đánh giá của thợ được giao.
  async getRequestTracking(id) {
    return apiRequest(`/customer/requests/${encodeURIComponent(id)}/tracking`);
  },
  // Khách xác nhận thợ đã đến nơi khi thiết bị thợ lỗi GPS (body rỗng, giữ nguyên kiểu ID).
  async confirmCustomerTechnicianArrival(requestId, assignmentId) {
    return apiRequest(
      `/customer/requests/${encodeURIComponent(requestId)}/arrival-confirmation/${encodeURIComponent(assignmentId)}`,
      { method: 'PATCH', body: {} },
    );
  },

  // 15. Hồ sơ & đánh giá của thợ
  async getTechnicianProfile() {
    return apiRequest('/technician/profile');
  },
  async updateTechnicianWorkArea(workArea) {
    return apiRequest('/technician/profile', { method: 'PATCH', body: { work_area: workArea } });
  },
  async getTechnicianReviews({ limit = 20 } = {}) {
    return apiRequest(`/technician/jobs/reviews?limit=${limit}`);
  },

  // 15b. Thanh toán VietQR: mã thật do backend tạo (đúng số tiền, nội dung HRMSS<số>, đúng tài khoản nhận).
  async createVietQr(requestId) {
    return apiRequest(`/customer/requests/${encodeURIComponent(requestId)}/payments/vietqr`, { method: 'POST' });
  },
  // Hóa đơn + tình trạng thanh toán: payment_status = UNPAID | PENDING | PARTIALLY_PAID | PAID | NOTHING_TO_PAY.
  async getBill(requestId) {
    return apiRequest(`/customer/requests/${encodeURIComponent(requestId)}/bill`);
  },

  // 15c. Các bước thực hiện của việc (thợ) và ảnh của bước.
  // body: { status: 'DONE'|'SKIPPED'|'PENDING', checked_items?, photo_ids?, note? }
  async updateProcedureStep(jobId, stepId, body) {
    return apiRequest(`/technician/jobs/${encodeURIComponent(jobId)}/procedure/${encodeURIComponent(stepId)}`, { method: 'PATCH', body });
  },
  // Tải ảnh của việc lên server (POST /uploads multipart: file, job_id, evidence_type). Trả data.attachment.attachment_id.
  // uri: data:/blob: (bản web) hoặc file:// (bản native).
  async uploadJobPhoto(jobId, uri, evidenceType = 'AFTER_REPAIR', description = null) {
    return uploadFile(uri, 'anh-buoc.jpg', {
      job_id: String(jobId),
      evidence_type: evidenceType,
      ...(description ? { description: String(description).slice(0, 500) } : {}),
    });
  },

  // 15d. Chấm công thợ (vào ca GPS, bảng công tháng, vi phạm — field camelCase)
  async getMyShiftOptions() {
    return apiRequest('/attendance/me/shift-options');
  },
  async checkInShift(payload = {}) {
    const body = {
      technicianShiftId: Number(payload.technicianShiftId),
      latitude: Number(payload.latitude),
      longitude: Number(payload.longitude),
    };
    if (
      payload.accuracyM != null &&
      payload.accuracyM !== '' &&
      Number.isFinite(Number(payload.accuracyM)) &&
      Number(payload.accuracyM) >= 0
    ) {
      body.accuracyM = Number(payload.accuracyM);
    }
    const cleanNote = typeof payload.note === 'string' ? payload.note.trim() : '';
    if (cleanNote) body.note = cleanNote;
    return apiRequest('/attendance/check-in', { method: 'POST', body });
  },
  async getMyAttendance(month, year) {
    const params = [];
    if (month != null && month !== '') params.push(`month=${encodeURIComponent(month)}`);
    if (year != null && year !== '') params.push(`year=${encodeURIComponent(year)}`);
    const qs = params.length ? `?${params.join('&')}` : '';
    const res = await apiRequest(`/attendance/me${qs}`);
    if (res.ok && res.data && typeof res.data === 'object' && res.data.data === null && !('days' in res.data)) {
      return { ...res, data: null };
    }
    return res;
  },
  async getMyViolations(from, to) {
    const params = [];
    if (from) params.push(`from=${encodeURIComponent(from)}`);
    if (to) params.push(`to=${encodeURIComponent(to)}`);
    const qs = params.length ? `?${params.join('&')}` : '';
    return apiRequest(`/violations/me${qs}`);
  },
  async getTechnicianSchedule(date) {
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    return apiRequest(`/technician/schedule${qs}`);
  },

  // 16. Đăng xuất
  logout() {
    // Thu hồi nhóm phiên trên server (dùng được cả khi access token đã hết hạn), rồi xóa token trên máy.
    const refreshToken = authTokens.getRefresh();
    if (refreshToken) {
      rawRequest('/auth/mobile/logout', { method: 'POST', body: { refresh_token: refreshToken }, noAuth: true }).catch(() => {});
    }
    authTokens.clear();
  },
};

export default hrmssApi;
