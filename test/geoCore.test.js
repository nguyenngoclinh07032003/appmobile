import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectBestFix,
  describeLocationFailure,
  getNativeLocation,
  getWebLocation,
  isInAppBrowser,
  LOCATION_REASON as R,
  toLocationPayload,
} from '../src/utils/geoCore.js';

const pos = (latitude, longitude, accuracy) => ({ coords: { latitude, longitude, accuracy } });

// Trình duyệt giả: mỗi lời gọi được ghi lại; hành vi do test quy định.
function fakeGeolocation({ watch, current } = {}) {
  const calls = { watch: [], current: [], cleared: [] };
  return {
    calls,
    watchPosition(ok, err, opts) {
      calls.watch.push(opts);
      const id = calls.watch.length;
      if (watch) watch(ok, err);
      return id;
    },
    clearWatch(id) { calls.cleared.push(id); },
    getCurrentPosition(ok, err, opts) {
      calls.current.push(opts);
      if (current) current(ok, err, opts);
    },
  };
}
const permissionsOf = (state) => ({ query: async () => ({ state }) });

test('geoCore: toLocationPayload chuẩn hóa tọa độ, thiếu tọa độ -> null', () => {
  assert.deepEqual(toLocationPayload({ latitude: 21.03, longitude: 105.85, accuracy: 15.6 }, 1),
    { lat: 21.03, lng: 105.85, accuracy: 16, label: 'GPS ±16m', at: 1 });
  assert.equal(toLocationPayload({ latitude: null, longitude: 105 }), null);
  assert.equal(toLocationPayload(undefined), null);
});

test('geoCore: collectBestFix trả ngay khi đủ chính xác; vị trí thô thì chờ thêm rồi trả vị trí tốt nhất', async () => {
  const good = await collectBestFix({
    sources: [(onFix) => { onFix({ lat: 1, lng: 2, accuracy: 20 }); }],
    timeoutMs: 1000,
  });
  assert.deepEqual([good.loc.accuracy, good.reason], [20, null]);

  // Mạng trả ±900 m ngay, GPS trả ±40 m sau 30 ms (trong thời gian chờ thêm) -> lấy GPS.
  const refined = await collectBestFix({
    sources: [
      (onFix) => { onFix({ lat: 1, lng: 2, accuracy: 900 }); },
      (onFix) => { setTimeout(() => onFix({ lat: 1.1, lng: 2.1, accuracy: 40 }), 30); },
    ],
    timeoutMs: 1000,
    settleMs: 200,
  });
  assert.equal(refined.loc.accuracy, 40);

  // Chỉ có vị trí thô: hết thời gian chờ thêm thì trả vị trí thô (không đợi tới hạn chót).
  const started = Date.now();
  const coarse = await collectBestFix({
    sources: [(onFix) => { onFix({ lat: 1, lng: 2, accuracy: 900 }); }, () => null],
    timeoutMs: 2000,
    settleMs: 50,
  });
  assert.equal(coarse.loc.accuracy, 900);
  assert.ok(Date.now() - started < 1000, 'trả sau settleMs, không chờ timeoutMs');
});

test('geoCore: collectBestFix dừng ngay khi bị từ chối quyền; mọi nguồn lỗi -> lý do; hết giờ -> TIMEOUT', async () => {
  const denied = await collectBestFix({ sources: [(_f, onErr) => { onErr(R.DENIED); }, () => null], timeoutMs: 1000 });
  assert.deepEqual(denied, { loc: null, reason: R.DENIED });

  const failed = await collectBestFix({
    sources: [(_f, onErr) => { onErr(R.TIMEOUT); }, (_f, onErr) => { onErr(R.UNAVAILABLE); }],
    timeoutMs: 1000,
  });
  assert.deepEqual(failed, { loc: null, reason: R.UNAVAILABLE });

  const timedOut = await collectBestFix({ sources: [() => null], timeoutMs: 30 });
  assert.deepEqual(timedOut, { loc: null, reason: R.TIMEOUT });

  // Nguồn ném lỗi khi khởi động cũng được tính là lỗi, không làm treo.
  const thrown = await collectBestFix({ sources: [() => { throw new Error('x'); }], timeoutMs: 1000 });
  assert.deepEqual(thrown, { loc: null, reason: R.UNAVAILABLE });
});

test('geoCore web: không HTTPS -> INSECURE; không có geolocation -> UNSUPPORTED', async () => {
  assert.deepEqual(await getWebLocation({ geolocation: fakeGeolocation(), isSecureContext: false }),
    { loc: null, reason: R.INSECURE });
  assert.deepEqual(await getWebLocation({ geolocation: undefined, isSecureContext: true }),
    { loc: null, reason: R.UNSUPPORTED });
});

test('geoCore web: quyền đang bị chặn -> DENIED ngay, không gọi GPS; lời gọi âm thầm không bật hộp thoại xin quyền', async () => {
  const geo = fakeGeolocation();
  assert.deepEqual(await getWebLocation({ geolocation: geo, permissions: permissionsOf('denied'), timeoutMs: 1000 }),
    { loc: null, reason: R.DENIED });
  const silent = await getWebLocation({
    geolocation: geo, permissions: permissionsOf('prompt'), promptPermission: false, timeoutMs: 1000,
  });
  assert.deepEqual(silent, { loc: null, reason: R.DENIED });
  assert.equal(geo.calls.watch.length + geo.calls.current.length, 0, 'không gọi định vị khi chưa được phép hỏi quyền');
});

test('geoCore web: GPS điện thoại chưa bắt được -> dùng định vị mạng; dừng theo dõi GPS sau khi xong', async () => {
  // Lỗi cũ: chỉ chờ GPS 3,5 giây rồi bỏ. Giờ GPS (watch) im lặng, mạng trả ±60 m -> vẫn có vị trí.
  const geo = fakeGeolocation({ current: (ok) => setTimeout(() => ok(pos(21.0285, 105.8542, 60)), 20) });
  const res = await getWebLocation({ geolocation: geo, permissions: permissionsOf('granted'), timeoutMs: 1000 });
  assert.deepEqual([res.loc.lat, res.loc.lng, res.loc.accuracy, res.reason], [21.0285, 105.8542, 60, null]);
  assert.equal(geo.calls.watch[0].enableHighAccuracy, true);
  assert.equal(geo.calls.current[0].enableHighAccuracy, false);
  assert.ok(geo.calls.current[0].maximumAge >= 60000, 'cho dùng vị trí mạng đã lưu gần đây');
  assert.deepEqual(geo.calls.cleared, [1], 'clearWatch sau khi có kết quả');
});

test('geoCore web: đang chờ bấm "Cho phép" thì cộng thêm thời gian; từ chối trong hộp thoại -> DENIED', async () => {
  const geo = fakeGeolocation({ current: (_ok, err) => setTimeout(() => err({ code: 1 }), 10) });
  const res = await getWebLocation({ geolocation: geo, permissions: permissionsOf('prompt'), timeoutMs: 1000 });
  assert.deepEqual(res, { loc: null, reason: R.DENIED });
  assert.equal(geo.calls.current[0].timeout, 1000 + 30000, 'thời gian bấm "Cho phép" không bị tính vào GPS');

  // Không có Permissions API (Safari cũ): vẫn chạy bình thường.
  const geo2 = fakeGeolocation({ watch: (ok) => ok(pos(21, 105, 15)) });
  const res2 = await getWebLocation({ geolocation: geo2, permissions: undefined, timeoutMs: 1000 });
  assert.equal(res2.loc.accuracy, 15);
});

test('geoCore web: GPS và mạng đều không xác định được -> UNAVAILABLE (không treo tới hạn chót)', async () => {
  const geo = fakeGeolocation({ watch: (_ok, err) => err({ code: 2 }), current: (_ok, err) => err({ code: 2 }) });
  const started = Date.now();
  const res = await getWebLocation({ geolocation: geo, permissions: permissionsOf('granted'), timeoutMs: 5000 });
  assert.deepEqual(res, { loc: null, reason: R.UNAVAILABLE });
  assert.ok(Date.now() - started < 1000);
});

// expo-location giả.
function fakeLocation(over = {}) {
  const calls = { request: 0, enable: 0, current: [], lastKnown: [] };
  const L = {
    calls,
    Accuracy: { Balanced: 3, High: 4 },
    hasServicesEnabledAsync: async () => true,
    enableNetworkProviderAsync: async () => { calls.enable += 1; },
    getForegroundPermissionsAsync: async () => ({ status: 'granted', canAskAgain: true }),
    requestForegroundPermissionsAsync: async () => { calls.request += 1; return { status: 'granted', canAskAgain: true }; },
    getCurrentPositionAsync: async (opts) => { calls.current.push(opts.accuracy); return pos(21, 105, 20); },
    getLastKnownPositionAsync: async (opts) => { calls.lastKnown.push(opts); return null; },
    ...over,
  };
  return L;
}

test('geoCore native: tắt Vị trí trên Android -> mời bật; bấm "Không" -> SERVICES_OFF', async () => {
  let on = false;
  const L = fakeLocation({
    hasServicesEnabledAsync: async () => on,
    enableNetworkProviderAsync: async () => { on = true; },
  });
  const ok = await getNativeLocation({ Location: L, platformOS: 'android', timeoutMs: 1000 });
  assert.equal(ok.loc.accuracy, 20, 'bật Vị trí xong thì lấy được vị trí');

  const declined = fakeLocation({
    hasServicesEnabledAsync: async () => false,
    enableNetworkProviderAsync: async () => { throw new Error('user declined'); },
  });
  assert.deepEqual(await getNativeLocation({ Location: declined, platformOS: 'android', timeoutMs: 1000 }),
    { loc: null, reason: R.SERVICES_OFF });
  const ios = fakeLocation({ hasServicesEnabledAsync: async () => false });
  assert.deepEqual(await getNativeLocation({ Location: ios, platformOS: 'ios', timeoutMs: 1000 }),
    { loc: null, reason: R.SERVICES_OFF });
});

test('geoCore native: quyền bị chặn hẳn -> DENIED_PERMANENT không hỏi lại; từ chối -> DENIED; âm thầm -> không hỏi', async () => {
  const blocked = fakeLocation({ getForegroundPermissionsAsync: async () => ({ status: 'denied', canAskAgain: false }) });
  assert.deepEqual(await getNativeLocation({ Location: blocked, platformOS: 'android', timeoutMs: 1000 }),
    { loc: null, reason: R.DENIED_PERMANENT });
  assert.equal(blocked.calls.request, 0);

  const refuse = fakeLocation({
    getForegroundPermissionsAsync: async () => ({ status: 'undetermined', canAskAgain: true }),
    requestForegroundPermissionsAsync: async () => ({ status: 'denied', canAskAgain: true }),
  });
  assert.deepEqual(await getNativeLocation({ Location: refuse, platformOS: 'android', timeoutMs: 1000 }),
    { loc: null, reason: R.DENIED });

  const silent = fakeLocation({ getForegroundPermissionsAsync: async () => ({ status: 'undetermined', canAskAgain: true }) });
  assert.deepEqual(await getNativeLocation({ Location: silent, platformOS: 'android', promptPermission: false, timeoutMs: 1000 }),
    { loc: null, reason: R.DENIED });
  assert.equal(silent.calls.request, 0);
});

test('geoCore native: GPS chính xác cao chưa bắt được -> dùng định vị mạng; cả hai lỗi -> vị trí gần nhất', async () => {
  const L = fakeLocation({
    getCurrentPositionAsync: async (opts) => {
      if (opts.accuracy === 4) return new Promise(() => {}); // GPS trong nhà: không trả
      return pos(21.01, 105.81, 80);
    },
  });
  const res = await getNativeLocation({ Location: L, platformOS: 'android', timeoutMs: 1000 });
  assert.deepEqual([res.loc.lat, res.loc.accuracy, res.reason], [21.01, 80, null]);

  const fallback = fakeLocation({
    getCurrentPositionAsync: async () => { throw new Error('no fix'); },
    getLastKnownPositionAsync: async (opts) => { fallback.calls.lastKnown.push(opts); return pos(21.02, 105.82, 150); },
  });
  const res2 = await getNativeLocation({
    Location: fallback, platformOS: 'android', timeoutMs: 1000, lastKnownMaxAgeMs: 600000, lastKnownAccuracyM: 1000,
  });
  assert.equal(res2.loc.lat, 21.02);
  assert.deepEqual(fallback.calls.lastKnown[0], { maxAge: 600000, requiredAccuracy: 1000 });

  const none = fakeLocation({ getCurrentPositionAsync: async () => { throw new Error('no fix'); } });
  assert.deepEqual(await getNativeLocation({ Location: none, platformOS: 'android', timeoutMs: 1000 }),
    { loc: null, reason: R.UNAVAILABLE });
});

test('geoCore: câu báo lỗi theo lý do; trình duyệt Zalo/Facebook được hướng dẫn mở bằng Chrome/Safari', () => {
  const zaloUa = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Zalo android';
  assert.equal(isInAppBrowser(zaloUa), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 (iPhone) AppleWebKit Version/17.0 Mobile Safari/604.1'), false);

  assert.match(describeLocationFailure(R.DENIED, { platformOS: 'web', userAgent: zaloUa }).message, /Mở bằng trình duyệt/);
  assert.match(describeLocationFailure(R.DENIED, { platformOS: 'web', userAgent: 'iPhone Safari' }).message, /Trang web Safari/);
  assert.match(describeLocationFailure(R.INSECURE, { platformOS: 'web' }).message, /HTTPS/);
  assert.equal(describeLocationFailure(R.DENIED_PERMANENT, { platformOS: 'android' }).openSettings, true);
  assert.equal(describeLocationFailure(R.DENIED, { platformOS: 'android' }).openSettings, false);
  assert.match(describeLocationFailure(R.SERVICES_OFF, { platformOS: 'android' }).message, /Vị trí/);
  assert.match(describeLocationFailure(R.TIMEOUT, { platformOS: 'android' }).message, /tín hiệu định vị/);
});
