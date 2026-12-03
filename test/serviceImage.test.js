import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { primaryImagePath, toServiceImageUrl } from '../src/utils/serviceImage.js';
import { ALL_SERVICES, syncCatalogFromBackend } from '../src/constants/data.js';

const KEY = 'services/0a1b2c3d-0000-4000-8000-000000000001.webp';
const PATH = `/api/v1/media/${KEY}`;

test('serviceImage: ghép domain server vào đường dẫn /api/v1/media; link đầy đủ giữ nguyên; dạng lạ -> null', () => {
  assert.equal(toServiceImageUrl(PATH, 'https://server.hrmss.cyou/api/v1'), `https://server.hrmss.cyou${PATH}`);
  assert.equal(toServiceImageUrl(PATH, 'http://localhost:5000/api/v1/'), `http://localhost:5000${PATH}`);
  assert.equal(toServiceImageUrl('https://cdn.example.com/a.webp'), 'https://cdn.example.com/a.webp');
  for (const bad of [null, undefined, '', '   ', 'javascript:alert(1)', 'file:///x.jpg', KEY]) {
    assert.equal(toServiceImageUrl(bad, 'https://server.hrmss.cyou/api/v1'), null, String(bad));
  }
});

test('serviceImage: ảnh chính của images[] (is_primary, chưa chọn thì ảnh đầu); rỗng -> null', () => {
  assert.equal(primaryImagePath([{ image_url: '/a' }, { image_url: '/b', is_primary: true }]), '/b');
  assert.equal(primaryImagePath([{ image_url: '/a' }, { image_url: '/b' }]), '/a');
  assert.equal(primaryImagePath([]), null);
  assert.equal(primaryImagePath(undefined), null);
  assert.equal(primaryImagePath([{ image_url: '' }]), null);
});

test('serviceImage: danh sách GET /customer/services có primary_image_url -> item.imagePath; không ảnh / sai kiểu -> null', () => {
  syncCatalogFromBackend({
    services: [
      { service_id: 901, category_id: 1, service_name: 'Vệ sinh điều hòa treo tường', base_price: '180000.00', primary_image_url: PATH },
      { service_id: 902, category_id: 1, service_name: 'Vệ sinh máy giặt', base_price: '250000.00', primary_image_url: null },
      { service_id: 903, category_id: 1, service_name: 'Vệ sinh tủ lạnh', base_price: '200000.00' }, // server cũ: không có trường
      { service_id: 904, category_id: 1, service_name: 'Vệ sinh lò vi sóng', base_price: '150000.00', primary_image_url: { x: 1 } },
    ],
  });
  const byDb = Object.fromEntries(ALL_SERVICES.map((s) => [s.dbId, s]));
  assert.equal(byDb[901].imagePath, PATH);
  assert.equal(toServiceImageUrl(byDb[901].imagePath, 'https://server.hrmss.cyou/api/v1'), `https://server.hrmss.cyou${PATH}`);
  for (const id of [902, 903, 904]) assert.equal(byDb[id].imagePath, null, String(id));
});

test('serviceImage: data.js không import gì (backend/test chép riêng file này ra để so công thức tiền)', () => {
  const src = readFileSync(new URL('../src/constants/data.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
});

test('serviceImage: Media hiện ảnh khi có và quay về icon khi ảnh lỗi; màn chi tiết dùng ảnh chính', () => {
  const ui = readFileSync(new URL('../src/components/common/UIComponents.js', import.meta.url), 'utf8');
  assert.match(ui, /const imageUri = uri \|\| toServiceImageUrl\(item\?\.imagePath\);/);
  assert.match(ui, /onError=\{\(\) => setFailedUri\(imageUri\)\}/);
  const booking = readFileSync(new URL('../src/screens/booking/BookingScreens.js', import.meta.url), 'utf8');
  assert.ok(booking.includes('uri={toServiceImageUrl(primaryImagePath(detail?.images))}'));
  // Màn khách chưa đăng nhập vẽ thẻ riêng: dịch vụ có ảnh cũng phải đi qua Media.
  const guest = readFileSync(new URL('../src/screens/auth/GuestHomeScreen.js', import.meta.url), 'utf8');
  assert.ok(guest.includes('service.imagePath ? (') && guest.includes('<Media item={service}'));
});
