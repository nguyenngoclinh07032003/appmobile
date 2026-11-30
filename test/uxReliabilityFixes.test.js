import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/register-loader.mjs';

const { getCompletionAfterPhotos } = await import('../src/utils/procedureHelpers.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('getCompletionAfterPhotos dùng lại ảnh từ bước bàn giao đã DONE và loại ảnh bước 1 / ảnh ẩn', () => {
  const procedure = {
    services: [
      {
        request_service_id: 1,
        service_name: 'Sửa điều hòa',
        steps: [
          { step_id: 10, step_no: 1, status: 'DONE', photo_ids: [101] },
          { step_id: 11, step_no: 2, status: 'PENDING', photo_ids: [102] },
          { step_id: 12, step_no: 3, status: 'DONE', photo_ids: [103] },
        ],
      },
    ],
  };
  const evidence = [
    { id: 'e1', dbAttachmentId: 101, uri: 'https://img/step1.jpg', stage: 'diagnosis', procedureStepId: 10 },
    { id: 'e2', dbAttachmentId: 102, uri: 'https://img/step2.jpg', stage: 'progress', procedureStepId: 11 },
    { id: 'e3', dbAttachmentId: 103, uri: 'https://img/step3.jpg', stage: 'progress', procedureStepId: 12 },
    { id: 'e4', dbAttachmentId: 104, uri: 'https://img/after.jpg', stage: 'after', note: 'Ảnh hoàn thành' },
    { id: 'e5', dbAttachmentId: 105, uri: 'https://img/auto.jpg', stage: 'after', note: 'Ảnh kiểm tra quy trình tự động' },
    { id: 'e3_dup', dbAttachmentId: 103, uri: 'https://img/step3.jpg', stage: 'after', note: 'Ảnh hoàn thành bàn giao thiết bị' },
  ];

  const photos = getCompletionAfterPhotos(evidence, procedure);
  const uris = photos.map((p) => p.uri);
  assert.ok(uris.includes('https://img/step3.jpg'), 'Phải dùng lại ảnh bước 3 đã DONE');
  assert.ok(uris.includes('https://img/after.jpg'), 'Phải giữ ảnh stage=after');
  assert.ok(!uris.includes('https://img/step1.jpg'), 'Không lấy ảnh bước 1');
  assert.ok(!uris.includes('https://img/step2.jpg'), 'Không lấy ảnh bước chưa DONE');
  assert.ok(!uris.includes('https://img/auto.jpg'), 'Không lấy ảnh kiểm tra tự động ẩn');
});

test('Giai đoạn 1-3: kiểm tra tích hợp chống trùng GET, includeProfile, GPS 9s và VietQR socket', () => {
  const miscSrc = fs.readFileSync(path.join(rootDir, 'src/screens/misc/MiscScreens.js'), 'utf8');
  assert.equal((miscSrc.match(/ensureOrderHydrated\?\.\(/g) || []).length, 1, 'Chỉ gọi ensureOrderHydrated ở 1 effect duy nhất');
  assert.match(miscSrc, /winfo\.noWorkingDaysLeft/);
  assert.match(miscSrc, /showRepairNotes/);

  const ctxSrc = fs.readFileSync(path.join(rootDir, 'src/context/AppContext.js'), 'utf8');
  assert.ok((ctxSrc.match(/includeProfile:\s*true/g) || []).length >= 3, 'Các thao tác đổi điểm/đặt đơn/huỷ đơn phải truyền includeProfile: true');
  assert.ok((ctxSrc.match(/refreshOrderById\(/g) || []).length >= 8, 'Các thao tác ghi đơn lẻ phải dùng refreshOrderById');

  const nextActSrc = fs.readFileSync(path.join(rootDir, 'src/screens/tech/components/nextAction.js'), 'utf8');
  assert.match(nextActSrc, /timeoutMs:\s*9000/);

  const qrSrc = fs.readFileSync(path.join(rootDir, 'src/components/order/VietQRPay.js'), 'utf8');
  assert.match(qrSrc, /POLL_CONNECTED_MS\s*=\s*12000/);
  assert.match(qrSrc, /subscribeSocketEvent\('request:status'/);
  assert.match(qrSrc, /subscribeSocketEvent\('request:updated'/);

  // Kiểm tra 5 bản sửa vòng rà soát 2:
  assert.match(ctxSrc, /if \(acc\.role === "tech"\) \{\s*return \{\s*techNotifs: notifItems/s, 'notificationsOnly phải cập nhật techNotifs cho thợ');
  assert.doesNotMatch(ctxSrc, /screen: acc\.role === "tech"/, 'Không dùng link.screen sai định dạng trong notificationsOnly');

  const handoverSrc = fs.readFileSync(path.join(rootDir, 'src/screens/tech/TechHandoversScreen.js'), 'utf8');
  assert.match(handoverSrc, /u\.confirm\(\s*'Xác nhận nộp tiền mặt\?'/);

  const bookingSrc = fs.readFileSync(path.join(rootDir, 'src/screens/booking/BookingScreens.js'), 'utf8');
  assert.match(bookingSrc, /setTimeout\(\(\) => setPendingVoucher\(null\), 2500\)/);

  const attSrc = fs.readFileSync(path.join(rootDir, 'src/screens/tech/TechAttendanceScreen.js'), 'utf8');
  assert.doesNotMatch(attSrc, /const refreshBtn = Platform\.OS === 'web'/);
});
