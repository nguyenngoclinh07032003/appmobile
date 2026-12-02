import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAppInfoRows, formatVnDateTime, shortGitSha, versionSourceOf } from '../src/utils/appInfo.js';

const valueOf = (rows) => Object.fromEntries(rows.map((r) => [r.key, r.value]));
const SHA = 'E1C7ADD4f0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5';
const RUNTIME = '3f2a9c0d1e4b5a6978c0d1e2f3a4b5c6d7e8f9a0';

test('appInfo: APK chạy bản nhúng sẵn -> Embedded APK, đủ version / versionCode / channel / runtime / SHA', () => {
  const rows = buildAppInfoRows({
    platformOS: 'android',
    updates: {
      isEnabled: true, isEmbeddedLaunch: true, isEmergencyLaunch: false, channel: 'preview',
      runtimeVersion: RUNTIME, updateId: '0b9a1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d', createdAt: new Date('2026-12-01T13:40:00Z'),
    },
    application: { nativeApplicationVersion: '3.0.8', nativeBuildVersion: '6' },
    gitSha: SHA,
    configVersion: '9.9.9',
  });
  assert.deepEqual(rows.map((r) => r.label), [
    'App Version', 'Android Version Code', 'Git Commit SHA', 'EAS Update Channel', 'Runtime Version / Fingerprint',
    'Update ID', 'Thời điểm tạo bản cập nhật', 'Nguồn phiên bản',
  ]);
  assert.deepEqual(valueOf(rows), {
    appVersion: '3.0.8',
    versionCode: '6',
    gitSha: 'e1c7add',
    channel: 'preview',
    runtimeVersion: RUNTIME,
    updateId: '0b9a1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d',
    createdAt: '20:40 01/12/2026',
    source: 'Embedded APK',
  });
});

test('appInfo: đã tải bản OTA -> OTA Update; khởi động khẩn cấp được ghi rõ', () => {
  const ota = valueOf(buildAppInfoRows({
    platformOS: 'android',
    updates: { isEnabled: true, isEmbeddedLaunch: false, channel: 'preview', runtimeVersion: RUNTIME, updateId: 'u-2', createdAt: '2026-12-01T15:33:00Z' },
    application: { nativeApplicationVersion: '3.0.8', nativeBuildVersion: 6 },
    gitSha: `db66d4c${'0'.repeat(33)}`, // đủ 40 ký tự như SHA thật
  }));
  assert.deepEqual([ota.source, ota.versionCode, ota.gitSha, ota.createdAt], ['OTA Update', '6', 'db66d4c', '22:33 01/12/2026']);
  assert.equal(versionSourceOf({ platformOS: 'android', updates: { isEnabled: true, isEmbeddedLaunch: true, isEmergencyLaunch: true } }),
    'Embedded APK (khởi động khẩn cấp)');
});

test('appInfo: web và Expo Go không có thông tin OTA -> "—", nguồn ghi rõ; không lấy nhầm dữ liệu giả của web', () => {
  // expo-updates trên web báo isEnabled = true nhưng channel / runtime rỗng.
  const web = valueOf(buildAppInfoRows({
    platformOS: 'web',
    updates: { isEnabled: true, isEmbeddedLaunch: false, channel: '', runtimeVersion: '' },
    application: { nativeApplicationVersion: null, nativeBuildVersion: null },
    gitSha: '',
    configVersion: '3.0.8',
  }));
  assert.deepEqual(web, {
    appVersion: '3.0.8', versionCode: '—', gitSha: '—', channel: '—', runtimeVersion: '—', updateId: '—', createdAt: '—', source: 'Web',
  });

  const expoGo = valueOf(buildAppInfoRows({
    platformOS: 'android', updates: { isEnabled: false, channel: 'preview' }, application: null, gitSha: undefined,
  }));
  assert.deepEqual([expoGo.source, expoGo.channel, expoGo.appVersion, expoGo.gitSha], ['Development / Expo Go', '—', '—', '—']);

  // Không đọc được module (null) cũng không lỗi.
  const none = valueOf(buildAppInfoRows({ platformOS: 'ios' }));
  assert.equal(none.source, 'Development / Expo Go');
  assert.equal(none.versionCode, '—', 'chỉ Android có versionCode');
});

test('appInfo: rút gọn SHA chỉ nhận chuỗi hex hợp lệ; định dạng giờ VN', () => {
  assert.equal(shortGitSha(SHA), 'e1c7add');
  assert.equal(shortGitSha('  abcdef1  '), 'abcdef1');
  assert.equal(shortGitSha('abc'), null);
  assert.equal(shortGitSha('not-a-sha-value'), null);
  assert.equal(shortGitSha(undefined), null);
  assert.equal(formatVnDateTime('2026-12-31T17:05:00Z'), '00:05 01/01/2027');
  assert.equal(formatVnDateTime('không phải ngày'), null);
  assert.equal(formatVnDateTime(null), null);
});

test('appInfo: Git SHA nhúng qua EXPO_PUBLIC_GIT_COMMIT (OTA: github.sha, APK: EAS_BUILD_GIT_COMMIT_HASH), không vào app.json', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  // babel-preset-expo chỉ nhúng khi viết đúng dạng process.env.EXPO_PUBLIC_* (không destructure).
  assert.ok(read('src/screens/tech/components/AppInfoSection.js').includes('= process.env.EXPO_PUBLIC_GIT_COMMIT;'));
  assert.ok(read('.github/workflows/publish-preview-ota.yml').includes('EXPO_PUBLIC_GIT_COMMIT: ${{ github.sha }}'));
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.scripts['eas-build-pre-install'], /set-env EXPO_PUBLIC_GIT_COMMIT .*EAS_BUILD_GIT_COMMIT_HASH/);
  assert.ok(pkg.dependencies['expo-application'], 'cần expo-application để đọc version / versionCode native');
  // SHA không ghi vào cấu hình native (giữ fingerprint), owner / projectId / updates / runtimeVersion giữ nguyên.
  const app = read('app.json');
  assert.doesNotMatch(app, /GIT_COMMIT|GITHUB_SHA|gitCommit/i);
  const { expo } = JSON.parse(app);
  assert.equal(expo.owner, 'hrmssteam');
  assert.deepEqual(expo.runtimeVersion, { policy: 'fingerprint' });
  assert.ok(expo.updates?.url && expo.extra?.eas?.projectId);
});

test('appInfo: chỉ hiển thị ở app thợ (màn Tài khoản thợ), không có ở màn hồ sơ khách', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.ok(read('src/screens/tech/TechScreens.js').includes('<AppInfoSection />'));
  const misc = read('src/screens/misc/MiscScreens.js');
  for (const s of ['Thông tin ứng dụng', 'AppInfoSection', 'utils/appInfo']) {
    assert.ok(!misc.includes(s), `màn khách không được có "${s}"`);
  }
});
