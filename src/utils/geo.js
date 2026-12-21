/** Dịch vụ định vị GPS cho kỹ thuật viên Thợ Minh Đức */
import { Platform } from "react-native";
import * as Location from "expo-location";
import { devWarn } from "./async";
import { getNativeLocation, getWebLocation, LOCATION_REASON } from "./geoCore";

export {
  describeLocationFailure,
  LOCATION_REASON,
  matchHanoiWardFromAddress,
  formatSuggestedStreet,
  formatReverseGeocodeSummary,
} from "./geoCore";

const DEFAULT_TIMEOUT_MS = 10000;

// Promise không bao giờ treo quá `ms` (dùng cho geocodeAddress).
const withTimeout = (promise, ms) =>
  new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, ms);
    Promise.resolve(promise)
      .then((v) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(v);
        }
      })
      .catch((e) => {
        devWarn("[geo] lỗi lấy vị trí", e?.message || e);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });

// Vị trí GPS thật của máy kèm lý do khi thất bại: { loc, reason } (reason theo LOCATION_REASON, null khi có vị trí).
// KHÔNG dùng tọa độ mặc định: backend dùng tọa độ này để kiểm tra bán kính check-in và tính trễ hẹn. Không bao giờ reject.
// - Web: navigator.geolocation (GPS chính xác cao song song định vị mạng; chờ người dùng bấm "Cho phép" không bị tính giờ).
// - Native (iOS/Android): expo-location (bật Vị trí -> xin quyền -> GPS song song định vị mạng -> vị trí gần nhất).
// Tùy chọn: timeoutMs, promptPermission (false = không bật hộp thoại xin quyền), goodAccuracyM (đủ chính xác thì trả
// ngay, mặc định 100 m), settleMs (đã có vị trí thô thì chờ thêm để GPS bắt, mặc định 6 giây),
// lastKnownMaxAgeMs / lastKnownAccuracyM (vị trí gần nhất được dùng khi không lấy được vị trí mới, chỉ native).
export const getLocationDetailed = async ({
  timeoutMs = DEFAULT_TIMEOUT_MS,
  promptPermission = true,
  goodAccuracyM,
  settleMs,
  lastKnownMaxAgeMs,
  lastKnownAccuracyM,
} = {}) => {
  try {
    if (Platform.OS === "web") {
      const nav = typeof navigator !== "undefined" ? navigator : undefined;
      return await getWebLocation({
        geolocation: nav?.geolocation,
        permissions: nav?.permissions,
        isSecureContext:
          typeof window !== "undefined" ? window.isSecureContext : undefined,
        timeoutMs,
        promptPermission,
        goodAccuracyM,
        settleMs,
      });
    }
    return await getNativeLocation({
      Location,
      platformOS: Platform.OS,
      timeoutMs,
      promptPermission,
      goodAccuracyM,
      settleMs,
      lastKnownMaxAgeMs,
      lastKnownAccuracyM,
    });
  } catch (e) {
    devWarn("[geo] getLocationDetailed lỗi", e?.message || e);
    return { loc: null, reason: LOCATION_REASON.UNAVAILABLE };
  }
};

// Như getLocationDetailed nhưng chỉ trả vị trí (hoặc null) — giữ nguyên cách gọi cũ của các màn hình.
export const getCheckInLocation = async (options = {}) =>
  (await getLocationDetailed(options)).loc;

/** Chuyển địa chỉ văn bản thành toạ độ (chỉ dùng trên native khi khách chưa bấm lấy GPS). */
export const geocodeAddress = async (
  addressText,
  { timeoutMs = 3500 } = {},
) => {
  try {
    if (Platform.OS === "web") return null;
    const q = String(addressText || "").trim();
    if (!q || typeof Location.geocodeAsync !== "function") return null;
    const list = await withTimeout(Location.geocodeAsync(q), timeoutMs);
    if (!Array.isArray(list) || !list.length) return null;
    const match = list.find((item) => {
      const lat = Number(item?.latitude);
      const lng = Number(item?.longitude);
      return (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= 20.4 &&
        lat <= 21.6 &&
        lng >= 105.0 &&
        lng <= 106.4
      );
    });
    if (!match) return null;
    return { lat: Number(match.latitude), lng: Number(match.longitude) };
  } catch (e) {
    devWarn("[geo] geocodeAddress lỗi", e?.message || e);
    return null;
  }
};

/** Đổi toạ độ GPS ngược thành địa chỉ gợi ý (chỉ dùng trên native; lỗi/timeout trả null). */
export const reverseGeocodeAddress = async (
  coords,
  { timeoutMs = 4000 } = {},
) => {
  try {
    if (Platform.OS === "web") return null;
    const lat = Number(coords?.lat ?? coords?.latitude);
    const lng = Number(coords?.lng ?? coords?.longitude);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      typeof Location.reverseGeocodeAsync !== "function"
    )
      return null;
    const list = await withTimeout(
      Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }),
      timeoutMs,
    );
    if (!Array.isArray(list) || !list.length) return null;
    return list[0] || null;
  } catch (e) {
    devWarn("[geo] reverseGeocodeAddress lỗi", e?.message || e);
    return null;
  }
};

/** Haversine km — tính khoảng cách giữa kỹ thuật viên và địa chỉ khách hàng */
export const distanceKm = (a, b) => {
  if (
    !a ||
    !b ||
    a.lat == null ||
    a.lng == null ||
    b.lat == null ||
    b.lng == null
  )
    return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return (
    Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 100) / 100
  );
};
