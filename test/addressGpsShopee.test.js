import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchHanoiWardFromAddress,
  formatSuggestedStreet,
  formatReverseGeocodeSummary,
} from '../src/utils/geoCore.js';

const WARDS = [
  { code: 1, name: 'Phường Ba Đình' },
  { code: 2, name: 'Xã Thạch Thất' },
  { code: 3, name: 'Phường Cầu Giấy' },
  { code: 4, name: 'Xã Hòa Lạc' },
];

test('matchHanoiWardFromAddress: khớp chính xác không phân biệt dấu và tiền tố', () => {
  const m1 = matchHanoiWardFromAddress({ district: 'Thach That', city: 'Ha Noi' }, WARDS);
  assert.equal(m1?.code, 2);

  const m2 = matchHanoiWardFromAddress({ district: 'Phường Ba Đình', city: 'Hà Nội' }, WARDS);
  assert.equal(m2?.code, 1);

  const m3 = matchHanoiWardFromAddress({ subregion: 'Xã Hòa Lạc' }, WARDS);
  assert.equal(m3?.code, 4);
});

test('matchHanoiWardFromAddress: trả null khi không có phường/xã khớp', () => {
  assert.equal(matchHanoiWardFromAddress({ district: 'Quận 1', city: 'TP HCM' }, WARDS), null);
  assert.equal(matchHanoiWardFromAddress(null, WARDS), null);
});

test('formatSuggestedStreet: ghép số nhà + tên đường và bỏ qua Plus Code', () => {
  assert.equal(formatSuggestedStreet({ streetNumber: '12', street: 'Ngõ 88' }), '12 Ngõ 88');
  assert.equal(formatSuggestedStreet({ name: '2H4G+QX Thạch Thất', city: 'Hà Nội' }), '');
  assert.equal(formatSuggestedStreet({ name: 'Đại học FPT Hà Nội', district: 'Thạch Thất', city: 'Hà Nội' }), 'Đại học FPT Hà Nội');
});

test('formatReverseGeocodeSummary: loại bỏ phần trùng lặp', () => {
  const text = formatReverseGeocodeSummary({
    streetNumber: '12',
    street: 'Ngõ 88',
    district: 'Ba Đình',
    subregion: 'Ba Đình',
    city: 'Hà Nội',
  });
  assert.equal(text, '12 Ngõ 88, Ba Đình, Hà Nội');
});
