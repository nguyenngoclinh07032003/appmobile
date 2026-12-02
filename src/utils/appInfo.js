/**
 * Thông tin phiên bản app cho mục "Thông tin ứng dụng" (màn Tài khoản của app thợ).
 * Hàm thuần: nhận dữ liệu đọc từ expo-updates / expo-application qua tham số để kiểm thử bằng node --test.
 * Không giá trị nào được viết cứng: version / versionCode đọc từ native, channel / runtime / updateId / createdAt
 * từ expo-updates (bản đang chạy thật), Git SHA là EXPO_PUBLIC_GIT_COMMIT được nhúng vào bundle lúc build:
 * - Phát OTA (GitHub Actions): EXPO_PUBLIC_GIT_COMMIT = github.sha (GITHUB_SHA) trong publish-preview-ota.yml.
 * - Build APK (EAS Build): hook "eas-build-pre-install" trong package.json gán từ EAS_BUILD_GIT_COMMIT_HASH.
 * SHA nằm trong bundle JS nên đổi theo bản OTA đang chạy; không ghi vào app.json / native (không đổi fingerprint).
 */

const DASH = '—';
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const pad2 = (n) => String(n).padStart(2, '0');

// "HH:mm dd/MM/yyyy" theo giờ Việt Nam; giá trị không hợp lệ -> null.
export const formatVnDateTime = (input) => {
  if (input == null || input === '') return null;
  const t = input instanceof Date ? input.getTime() : new Date(input).getTime();
  if (!Number.isFinite(t)) return null;
  const v = new Date(t + VN_OFFSET_MS);
  return `${pad2(v.getUTCHours())}:${pad2(v.getUTCMinutes())} ${pad2(v.getUTCDate())}/${pad2(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
};

// 7 ký tự đầu của Git SHA (chỉ nhận chuỗi hex 7–40 ký tự); không có / không hợp lệ -> null.
export const shortGitSha = (sha) => {
  const s = String(sha ?? '').trim();
  return /^[0-9a-f]{7,40}$/i.test(s) ? s.slice(0, 7).toLowerCase() : null;
};

/**
 * Nguồn của bản JavaScript đang chạy.
 * - Web: expo-updates trên web luôn báo isEnabled = true nhưng không có bản cập nhật thật -> "Web".
 * - Expo Go / development: expo-updates tắt -> "Development / Expo Go".
 * - APK: chạy bản nhúng sẵn trong APK -> "Embedded APK"; đã tải bản OTA -> "OTA Update".
 */
export function versionSourceOf({ platformOS, updates } = {}) {
  if (platformOS === 'web') return 'Web';
  if (!updates?.isEnabled) return 'Development / Expo Go';
  if (updates.isEmbeddedLaunch) {
    return updates.isEmergencyLaunch ? 'Embedded APK (khởi động khẩn cấp)' : 'Embedded APK';
  }
  return 'OTA Update';
}

/**
 * Danh sách dòng hiển thị [{ key, label, value }].
 * platformOS: Platform.OS; updates: { isEnabled, isEmbeddedLaunch, isEmergencyLaunch, channel, runtimeVersion,
 * updateId, createdAt }; application: { nativeApplicationVersion, nativeBuildVersion }; gitSha: SHA nhúng lúc build;
 * configVersion: version trong app.json (chỉ dùng khi không đọc được bản native, vd. web).
 */
export function buildAppInfoRows({ platformOS, updates, application, gitSha, configVersion } = {}) {
  // Thông tin OTA chỉ có nghĩa khi chạy app thật (không phải web / Expo Go).
  const ota = platformOS !== 'web' && updates?.isEnabled ? updates : null;
  const text = (v) => (v == null || String(v).trim() === '' ? DASH : String(v));
  return [
    { key: 'appVersion', label: 'App Version', value: text(application?.nativeApplicationVersion || configVersion) },
    {
      key: 'versionCode',
      label: 'Android Version Code',
      value: platformOS === 'android' ? text(application?.nativeBuildVersion) : DASH,
    },
    { key: 'gitSha', label: 'Git Commit SHA', value: shortGitSha(gitSha) || DASH },
    { key: 'channel', label: 'EAS Update Channel', value: text(ota?.channel) },
    { key: 'runtimeVersion', label: 'Runtime Version / Fingerprint', value: text(ota?.runtimeVersion) },
    { key: 'updateId', label: 'Update ID', value: text(ota?.updateId) },
    { key: 'createdAt', label: 'Thời điểm tạo bản cập nhật', value: formatVnDateTime(ota?.createdAt) || DASH },
    { key: 'source', label: 'Nguồn phiên bản', value: versionSourceOf({ platformOS, updates }) },
  ];
}
