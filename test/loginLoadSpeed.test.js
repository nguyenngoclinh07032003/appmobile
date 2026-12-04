// Chặn hồi quy tốc độ tải sau đăng nhập (đo trên production 03/12/2026: Trang chủ hiện số 0 khoảng 4 giây).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Bỏ \r để chạy đúng cả trên Windows (git đổi xuống dòng sang CRLF) lẫn CI Linux.
const readSrc = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ctx = readSrc('../src/context/AppContext.js');
const home = readSrc('../src/screens/home/HomeScreen.js');

const between = (src, start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `không thấy: ${start}`);
  const j = src.indexOf(end, i + start.length);
  assert.ok(j > i, `không thấy: ${end}`);
  return src.slice(i, j);
};

test('đăng nhập: ghi hồ sơ/điểm/địa chỉ/danh sách đơn TRƯỚC khi tải chi tiết từng đơn', () => {
  const customer = between(ctx, 'if (acc.role === "customer") {', '} else if (acc.role === "tech") {');
  const firstPaint = customer.indexOf('const firstPaint = { prevOrders: null };');
  const detailWave = customer.indexOf('hrmssApi.getCustomerRequestDetail(r.request_id)');
  assert.ok(firstPaint > 0 && detailWave > 0 && firstPaint < detailWave);
  // Lần ghi cuối so với danh sách trước lần hiển thị đầu -> không báo đổi trạng thái giả.
  assert.match(customer, /const prevOrders = firstPaint\.prevOrders \|\| p\.orders;/);
  assert.match(customer, /detectCustomerStatusChanges\(prevOrders, nextOrdersRaw\)/);
});

test('đơn đã xong / huỷ: không tải chi tiết, thợ, ảnh lúc đồng bộ; vẫn tải hoá đơn; giữ bản đầy đủ trên máy', () => {
  const customer = between(ctx, 'if (acc.role === "customer") {', '} else if (acc.role === "tech") {');
  const needDetail = between(customer, 'const needDetail = prioritySorted', '.slice(0, 25);');
  const needTech = between(customer, 'const needTech = prioritySorted', '.slice(0, 20);');
  const needBill = between(customer, 'const needBill = prioritySorted', '.slice(0, 20);');
  const needPhotos = between(customer, 'const needPhotos = prioritySorted', '.slice(0, 25);');
  assert.match(needDetail, /loadDeep\(r\)/);
  assert.match(needTech, /loadDeep\(r\)/);
  assert.match(needPhotos, /loadDeep\(r\)/);
  assert.doesNotMatch(needBill, /loadDeep/);
  assert.match(customer, /keepLocalDetailIds\.has\(String\(o\.dbRequestId\)\)/);
  assert.match(customer, /light: true,/);
});

test('mở đơn: tải thêm thông tin thợ và thử lại 1 lần nếu có đồng bộ chen vào', () => {
  const hydrate = between(ctx, 'ensureOrderHydrated: async', 'reconcilePartReceipts:');
  assert.match(hydrate, /hrmssApi\.getRequestTracking\(o\.dbRequestId\)/);
  assert.match(hydrate, /mergedReq\.technician = trackRes\.data\.technician/);
  assert.match(hydrate, /retried \? false : a\.ensureOrderHydrated\(code, \{ force, retried: true \}\)/);
});

test('thợ: không chờ GPS trước khi tải danh sách việc', () => {
  const tech = between(ctx, '} else if (acc.role === "tech") {', 'const [jobsRes, openRes');
  assert.doesNotMatch(tech, /await pingTechLocation/);
  assert.match(tech, /Promise\.race\(\[locationPromise, new Promise\(\(r\) => setTimeout\(r, 800\)\)\]\)/);
});

test('Trang chủ: khung chờ khi chưa có dữ liệu đầu tiên; cờ luôn được tắt kể cả khi đồng bộ lỗi', () => {
  assert.match(home, /const loadingFirst = s\.customerSynced === false;/);
  assert.match(home, /loadingFirst\s*\? <View style=\{st\.skelStat\}/);
  assert.match(home, /loadingFirst\s*\? <View style=\{st\.skelAddr\}/);
  assert.equal((ctx.match(/customerSynced: false,/g) || []).length, 3); // applyAuth, login, register
  const fin = between(ctx, '    } finally {\n      syncingRef.current = false;', 'const queued = pendingForceSyncRef.current;');
  assert.match(fin, /customerSynced: true/);
  // Toast đăng nhập không đợi tải xong.
  const login = between(ctx, '    login: async (payload) => {', '    register: async');
  assert.ok(login.indexOf('ui.toast(') < login.indexOf('await syncFromBackend(res.account, true);'));
});
