/**
 * Lõi lấy vị trí GPS, KHÔNG phụ thuộc react-native / expo-location để kiểm thử bằng `node --test`.
 * geo.js nối lõi này với navigator.geolocation (web) và expo-location (Android / iOS).
 *
 * Vì sao cần (demo 01/12/2026): trên điện thoại thợ không lấy được vị trí để "Vào ca", còn trên laptop thì được.
 * - Bản cũ trên web chỉ chờ GPS chính xác cao 3,5 giây rồi thử mạng thêm 3,5 giây; laptop định vị qua Wi-Fi gần như
 *   tức thì nhưng GPS điện thoại thường cần lâu hơn. Thời gian bấm "Cho phép" ở hộp thoại xin quyền cũng bị tính vào.
 * - Bản cũ trả null cho mọi lỗi nên app chỉ báo chung chung, thợ không biết phải bật gì.
 * Bản này chạy song song GPS chính xác cao và định vị mạng, lấy kết quả tốt nhất, và trả kèm lý do khi thất bại.
 */

export const LOCATION_REASON = Object.freeze({
  UNSUPPORTED: 'UNSUPPORTED', // thiết bị / trình duyệt không có định vị
  INSECURE: 'INSECURE', // trang web không chạy HTTPS -> trình duyệt chặn định vị
  DENIED: 'DENIED', // người dùng từ chối (hoặc chưa cấp) quyền vị trí
  DENIED_PERMANENT: 'DENIED_PERMANENT', // đã chặn hẳn ("Không hỏi lại"): phải mở Cài đặt
  SERVICES_OFF: 'SERVICES_OFF', // tắt Vị trí / GPS của điện thoại
  UNAVAILABLE: 'UNAVAILABLE', // máy không xác định được vị trí
  TIMEOUT: 'TIMEOUT', // quá thời gian chờ
});

const R = LOCATION_REASON;

// Bộ hẹn giờ mặc định; test truyền bộ hẹn giờ riêng.
const defaultTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (t) => clearTimeout(t),
};

// Tọa độ trình duyệt / expo -> dạng app dùng ({ lat, lng, accuracy, label, at }); thiếu tọa độ -> null.
export const toLocationPayload = (coords, at = Date.now()) => {
  if (!coords || coords.latitude == null || coords.longitude == null) return null;
  const lat = Number(coords.latitude);
  const lng = Number(coords.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const accuracy = Math.round(Number(coords.accuracy) || 12);
  return { lat, lng, accuracy, label: `GPS ±${accuracy}m`, at };
};

// Chờ một promise tối đa `ms`; lỗi hoặc quá giờ -> null. Không bao giờ reject.
export const settleWithin = (factory, ms, timers = defaultTimers) => new Promise((resolve) => {
  let done = false;
  const t = timers.set(() => { if (!done) { done = true; resolve(null); } }, ms);
  Promise.resolve()
    .then(factory)
    .then(
      (v) => { if (!done) { done = true; timers.clear(t); resolve(v ?? null); } },
      () => { if (!done) { done = true; timers.clear(t); resolve(null); } },
    );
});

/**
 * Gom kết quả từ nhiều nguồn định vị chạy song song, trả { loc, reason }:
 * - có vị trí đạt `goodAccuracyM` -> trả ngay;
 * - đã có vị trí nhưng chưa đủ chính xác -> chờ thêm `settleMs` (để GPS kịp bắt) rồi trả vị trí tốt nhất;
 * - lỗi quyền -> dừng ngay; mọi nguồn đều lỗi -> trả lý do;
 * - hết `timeoutMs` -> vị trí tốt nhất đang có, hoặc null + TIMEOUT.
 * Mỗi nguồn là hàm start(onFix, onError) và có thể trả về hàm dọn dẹp (vd. clearWatch).
 */
export function collectBestFix({ sources, timeoutMs, goodAccuracyM = 100, settleMs = 6000, timers = defaultTimers }) {
  return new Promise((resolve) => {
    let best = null;
    let done = false;
    let settleTimer = null;
    let hardTimer = null;
    const failed = new Set();
    let failReason = null;
    const cleanups = [];

    const finish = (loc, reason) => {
      if (done) return;
      done = true;
      if (hardTimer != null) timers.clear(hardTimer);
      if (settleTimer != null) timers.clear(settleTimer);
      for (const c of cleanups) {
        try { c(); } catch (_e) { /* nguồn đã dừng */ }
      }
      resolve({ loc: loc || null, reason: loc ? null : reason || R.UNAVAILABLE });
    };

    const onFix = (loc) => {
      if (done || !loc) return;
      if (!best || loc.accuracy < best.accuracy) best = loc;
      if (best.accuracy <= goodAccuracyM) {
        finish(best, null);
        return;
      }
      if (settleTimer == null) settleTimer = timers.set(() => finish(best, null), settleMs);
    };

    const onError = (index, reason) => {
      if (done) return;
      if (reason === R.DENIED || reason === R.DENIED_PERMANENT) {
        finish(best, reason);
        return;
      }
      failed.add(index);
      // Ưu tiên báo "không xác định được vị trí" hơn "quá giờ" khi các nguồn lỗi khác nhau.
      if (failReason !== R.UNAVAILABLE) failReason = reason || R.UNAVAILABLE;
      if (failed.size >= sources.length) finish(best, failReason);
    };

    hardTimer = timers.set(() => finish(best, R.TIMEOUT), timeoutMs);
    sources.forEach((start, index) => {
      if (done) return;
      try {
        const cleanup = start(onFix, (reason) => onError(index, reason));
        if (typeof cleanup === 'function') {
          if (done) cleanup();
          else cleanups.push(cleanup);
        }
      } catch (_e) {
        onError(index, R.UNAVAILABLE);
      }
    });
  });
}

// Mã lỗi GeolocationPositionError: 1 = từ chối quyền, 2 = không xác định được, 3 = quá giờ.
const webErrorReason = (err) => {
  if (err?.code === 1) return R.DENIED;
  if (err?.code === 3) return R.TIMEOUT;
  return R.UNAVAILABLE;
};

/**
 * Web (navigator.geolocation): GPS chính xác cao (watchPosition) song song định vị mạng (getCurrentPosition, cho phép
 * vị trí đã lưu trong `maxAgeMs`). Trả { loc, reason }, không bao giờ reject.
 * - Trang không HTTPS -> INSECURE; quyền đang bị chặn -> DENIED ngay, không chờ.
 * - promptPermission = false và chưa có quyền -> DENIED, KHÔNG bật hộp thoại xin quyền (lời gọi âm thầm).
 * - Đang chờ người dùng bấm "Cho phép" -> cộng thêm `promptExtraMs` để thời gian bấm không bị tính vào GPS.
 */
export async function getWebLocation({
  geolocation,
  permissions,
  isSecureContext,
  timeoutMs = 10000,
  promptPermission = true,
  maxAgeMs = 5 * 60 * 1000,
  goodAccuracyM,
  settleMs,
  promptExtraMs = 30000,
  timers = defaultTimers,
} = {}) {
  if (isSecureContext === false) return { loc: null, reason: R.INSECURE };
  if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') return { loc: null, reason: R.UNSUPPORTED };

  let state = null;
  if (permissions && typeof permissions.query === 'function') {
    const status = await settleWithin(() => permissions.query({ name: 'geolocation' }), 1500, timers);
    state = status?.state ?? null;
  }
  if (state === 'denied') return { loc: null, reason: R.DENIED };
  if (state === 'prompt' && !promptPermission) return { loc: null, reason: R.DENIED };
  const deadline = timeoutMs + (promptPermission && state === 'prompt' ? promptExtraMs : 0);

  const fix = (p) => toLocationPayload(p?.coords);
  const highAccuracy = (onFix, onError) => {
    if (typeof geolocation.watchPosition !== 'function') {
      geolocation.getCurrentPosition((p) => onFix(fix(p)), (e) => onError(webErrorReason(e)),
        { enableHighAccuracy: true, timeout: deadline, maximumAge: 30000 });
      return null;
    }
    // Theo dõi liên tục: trình duyệt thường trả vị trí sơ bộ trước rồi chính xác dần. Lỗi quá giờ của watch thì
    // trình duyệt vẫn tiếp tục thử nên bỏ qua; hạn chót chung do collectBestFix giữ.
    const id = geolocation.watchPosition(
      (p) => onFix(fix(p)),
      (e) => { if (e?.code === 1 || e?.code === 2) onError(webErrorReason(e)); },
      { enableHighAccuracy: true, maximumAge: 30000 },
    );
    return () => {
      try { geolocation.clearWatch(id); } catch (_e) { /* đã dừng */ }
    };
  };
  const network = (onFix, onError) => {
    geolocation.getCurrentPosition((p) => onFix(fix(p)), (e) => onError(webErrorReason(e)),
      { enableHighAccuracy: false, timeout: deadline, maximumAge: maxAgeMs });
    return null;
  };
  return collectBestFix({ sources: [highAccuracy, network], timeoutMs: deadline, goodAccuracyM, settleMs, timers });
}

/**
 * Android / iOS (expo-location truyền vào qua `Location`). Thứ tự: dịch vụ vị trí của máy -> quyền -> GPS chính xác cao
 * song song định vị mạng (Balanced, nhanh hơn trong nhà) -> vị trí gần nhất còn mới. Trả { loc, reason }.
 * - Android tắt Vị trí: hiện hộp thoại hệ thống mời bật (enableNetworkProviderAsync) khi được phép hỏi.
 * - Quyền bị chặn hẳn -> DENIED_PERMANENT (màn hình mời mở Cài đặt).
 */
export async function getNativeLocation({
  Location,
  platformOS,
  timeoutMs = 10000,
  promptPermission = true,
  goodAccuracyM,
  settleMs,
  lastKnownMaxAgeMs = 2 * 60 * 1000,
  lastKnownAccuracyM = 200,
  timers = defaultTimers,
} = {}) {
  if (!Location || typeof Location.getCurrentPositionAsync !== 'function') return { loc: null, reason: R.UNSUPPORTED };

  // 1. Dịch vụ vị trí (GPS) của máy.
  let servicesOn = true;
  if (typeof Location.hasServicesEnabledAsync === 'function') {
    servicesOn = (await settleWithin(() => Location.hasServicesEnabledAsync(), 3000, timers)) !== false;
  }
  if (!servicesOn) {
    if (promptPermission && platformOS === 'android' && typeof Location.enableNetworkProviderAsync === 'function') {
      try {
        await Location.enableNetworkProviderAsync(); // người dùng bấm "Không" -> ném lỗi
        servicesOn = (await settleWithin(() => Location.hasServicesEnabledAsync(), 3000, timers)) !== false;
      } catch (_e) {
        servicesOn = false;
      }
    }
    if (!servicesOn) return { loc: null, reason: R.SERVICES_OFF };
  }

  // 2. Quyền vị trí khi dùng ứng dụng.
  let perm = null;
  try { perm = await Location.getForegroundPermissionsAsync(); } catch (_e) { perm = null; }
  if (perm?.status !== 'granted') {
    if (!promptPermission) return { loc: null, reason: R.DENIED };
    if (perm && perm.canAskAgain === false) return { loc: null, reason: R.DENIED_PERMANENT };
    try { perm = await Location.requestForegroundPermissionsAsync(); } catch (_e) { perm = null; }
    if (perm?.status !== 'granted') {
      return { loc: null, reason: perm?.canAskAgain === false ? R.DENIED_PERMANENT : R.DENIED };
    }
  }

  // 3. Vị trí mới: GPS chính xác cao song song định vị mạng; lấy kết quả tốt nhất.
  const accuracy = Location.Accuracy || {};
  const fromRequest = (request) => (onFix, onError) => {
    Promise.resolve()
      .then(request)
      .then(
        (pos) => {
          const loc = toLocationPayload(pos?.coords);
          if (loc) onFix(loc);
          else onError(R.UNAVAILABLE);
        },
        () => onError(R.UNAVAILABLE),
      );
    return null;
  };
  const fresh = await collectBestFix({
    sources: [
      fromRequest(() => Location.getCurrentPositionAsync({ accuracy: accuracy.High ?? 4 })),
      fromRequest(() => Location.getCurrentPositionAsync({ accuracy: accuracy.Balanced ?? 3 })),
    ],
    timeoutMs,
    goodAccuracyM,
    settleMs,
    timers,
  });
  if (fresh.loc) return fresh;

  // 4. Không lấy được vị trí mới (trong nhà, GPS yếu): dùng vị trí gần nhất nếu còn đủ mới.
  if (typeof Location.getLastKnownPositionAsync === 'function') {
    const last = await settleWithin(
      () => Location.getLastKnownPositionAsync({ maxAge: lastKnownMaxAgeMs, requiredAccuracy: lastKnownAccuracyM }),
      3000,
      timers,
    );
    const loc = toLocationPayload(last?.coords);
    if (loc) return { loc, reason: null };
  }
  return fresh;
}

// Trình duyệt nhúng trong Zalo / Facebook / Messenger / Instagram... thường chặn định vị.
export const isInAppBrowser = (userAgent = '') =>
  /Zalo|FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger|TikTok/i.test(String(userAgent || ''));

const isIos = (userAgent = '') => /iPhone|iPad|iPod/i.test(String(userAgent || ''));

/**
 * Câu báo lỗi tiếng Việt theo lý do không lấy được vị trí.
 * Trả { title, message, openSettings } — openSettings = true: màn hình nên có nút "Mở cài đặt" (chỉ app Android / iOS).
 */
export function describeLocationFailure(reason, { platformOS, userAgent } = {}) {
  const web = platformOS === 'web';
  const inApp = web && isInAppBrowser(userAgent);
  const title = 'Chưa lấy được vị trí';
  const openInBrowser = 'Bạn đang mở trong Zalo / Facebook, trình duyệt này thường chặn định vị. '
    + 'Bấm nút ⋮ (hoặc …) → "Mở bằng trình duyệt" (Chrome / Safari) rồi thử lại.';

  switch (reason) {
    case R.INSECURE:
      return {
        title,
        message: 'Trang đang mở không có HTTPS nên trình duyệt chặn định vị. Mở đúng địa chỉ https://… của ứng dụng rồi thử lại.',
        openSettings: false,
      };
    case R.UNSUPPORTED:
      return {
        title,
        message: web
          ? (inApp ? openInBrowser : 'Trình duyệt này không hỗ trợ định vị. Mở bằng Chrome hoặc Safari rồi thử lại.')
          : 'Thiết bị không hỗ trợ định vị.',
        openSettings: false,
      };
    case R.DENIED:
      if (web) {
        if (inApp) return { title, message: openInBrowser, openSettings: false };
        return {
          title: 'Trình duyệt đang chặn vị trí',
          message: isIos(userAgent)
            ? 'Trên iPhone: Cài đặt → Quyền riêng tư & Bảo mật → Dịch vụ định vị → bật, rồi mục "Trang web Safari" chọn '
              + '"Khi dùng ứng dụng". Sau đó tải lại trang và bấm "Vào ca".'
            : 'Bấm biểu tượng ổ khóa cạnh địa chỉ trang → Quyền → Vị trí → Cho phép, rồi tải lại trang và bấm "Vào ca". '
              + 'Kiểm tra thêm "Vị trí" của điện thoại đã bật.',
          openSettings: false,
        };
      }
      return {
        title: 'Chưa cấp quyền vị trí',
        message: 'Ứng dụng cần quyền vị trí để vào ca. Bấm "Vào ca" lại và chọn "Cho phép khi dùng ứng dụng".',
        openSettings: false,
      };
    case R.DENIED_PERMANENT:
      return {
        title: 'Quyền vị trí đang bị chặn',
        message: 'Mở Cài đặt → Quyền → Vị trí → chọn "Cho phép khi dùng ứng dụng", rồi quay lại bấm "Vào ca".',
        openSettings: true,
      };
    case R.SERVICES_OFF:
      return {
        title: 'Định vị của điện thoại đang tắt',
        message: 'Bật "Vị trí" (GPS) trong thanh cài đặt nhanh của điện thoại rồi bấm "Vào ca" lại.',
        openSettings: false,
      };
    default:
      return {
        title,
        message: inApp
          ? openInBrowser
          : 'Chưa bắt được tín hiệu định vị. Bật "Vị trí" và Wi-Fi, đứng gần cửa sổ hoặc ra ngoài trời rồi bấm "Vào ca" lại.',
        openSettings: false,
      };
  }
}

// Chuẩn hóa tiếng Việt không dấu để so khớp tên phường/xã từ reverse geocoding với danh sách chuẩn của backend.
const normalizePlaceText = (text) => String(text || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .toLowerCase()
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const stripAdminPrefix = (norm) => norm
  .replace(/^(phuong|xa|thi tran|quan|huyen|thi xa|thanh pho|tp|p|x|tt)\s+/i, '')
  .trim();

// Từ kết quả reverseGeocodeAsync (expo-location), tìm phường/xã Hà Nội khớp nhất trong danh sách backend.
export function matchHanoiWardFromAddress(place, wards) {
  if (!place || !Array.isArray(wards) || !wards.length) return null;
  const rawCandidates = [
    place.district,
    place.subregion,
    place.city,
    place.name,
    place.street,
  ].filter(Boolean);
  const candidates = rawCandidates.map((c) => {
    const n = normalizePlaceText(c);
    return { full: n, core: stripAdminPrefix(n) };
  }).filter((c) => c.core.length >= 2);
  if (!candidates.length) return null;

  const indexed = wards.map((w) => {
    const full = normalizePlaceText(w?.name);
    return { ward: w, full, core: stripAdminPrefix(full) };
  }).filter((w) => w.core.length >= 2);

  // 1) Khớp chính xác (có hoặc không có tiền tố Phường/Xã)
  for (const c of candidates) {
    const exact = indexed.find((w) => w.full === c.full || w.core === c.core);
    if (exact) return exact.ward;
  }
  // 2) Khớp bao hàm theo tên dài nhất để tránh nhầm tên ngắn
  const sorted = [...indexed].sort((a, b) => b.core.length - a.core.length);
  for (const c of candidates) {
    const partial = sorted.find((w) => c.full.includes(w.core) && w.core.length >= 4);
    if (partial) return partial.ward;
  }
  return null;
}

// Gợi ý số nhà + tên đường ngắn gọn từ reverseGeocodeAsync (tránh điền mã Plus Code như "3HF7+XQ").
export function formatSuggestedStreet(place) {
  if (!place || typeof place !== 'object') return '';
  const plusCode = /^[A-Z0-9]{4,8}\+[A-Z0-9]{2,4}/i;
  const num = String(place.streetNumber || '').trim();
  const street = String(place.street || '').trim();
  const combined = [num, street].filter(Boolean).join(' ').trim();
  if (combined && !plusCode.test(combined)) return combined;
  const name = String(place.name || '').trim();
  if (name && !plusCode.test(name) && name !== String(place.city || '').trim() && name !== String(place.district || '').trim()) {
    return name;
  }
  return '';
}

// Chuỗi tóm tắt dễ đọc để hiển thị ngay dưới toạ độ GPS trong form địa chỉ.
export function formatReverseGeocodeSummary(place) {
  if (!place || typeof place !== 'object') return '';
  const parts = [
    formatSuggestedStreet(place),
    String(place.district || '').trim(),
    String(place.subregion || '').trim(),
    String(place.city || '').trim(),
  ].filter(Boolean);
  const unique = [];
  for (const p of parts) {
    const n = normalizePlaceText(p);
    if (n && !unique.some((u) => normalizePlaceText(u) === n)) unique.push(p);
  }
  return unique.join(', ');
}
