// Nút gọi thợ ở chi tiết đơn (03/12/2026): backend chỉ trả SĐT thợ khi thợ còn đang phục vụ đơn,
// nên đơn đã xong / huỷ chuyển sang gọi tổng đài thay vì báo "SĐT chưa sẵn sàng".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const misc = readFileSync(new URL('../src/screens/misc/MiscScreens.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('chi tiết đơn: đơn đã xong / huỷ -> nút gọi chuyển sang tổng đài, không báo "SĐT chưa sẵn sàng"', () => {
  assert.match(misc, /const jobClosed = o\.status === 'done' \|\| o\.status === 'cancelled';/);
  assert.match(misc, /if \(jobClosed\) \{\n\s*u\.call\(\);/);
  assert.match(misc, /\{jobClosed \? 'Tổng đài' : 'Gọi điện'\}/);
  assert.doesNotMatch(misc, /Số điện thoại kỹ thuật viên chưa sẵn sàng/);
});
