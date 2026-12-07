import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveAttachmentUrl,
  extractAttachmentList,
  extractAttachmentRecord,
  parseSignedUrlExpiry,
  isSignedAttachmentUrl,
  isSignedUrlExpired,
  hasExpiredAttachmentUrl,
  inferUploadFileMeta,
  createAttachmentUrlRefresher,
  applyRefreshedUrlsToOrders,
} from '../src/utils/attachmentImage.js';

const API_BASE = 'https://server.hrmss.cyou/api/v1';

test('resolveAttachmentUrl: giữ nguyên URL ký đầy đủ (?expires=&sig=), ghép origin cho đường dẫn tương đối, chặn javascript:', () => {
  const signedAbs =
    'https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/10/11111111-2222-3333-4444-555555555555.webp?expires=1900000000&sig=AbCdEf0123456789_xyz';
  assert.equal(resolveAttachmentUrl(signedAbs, API_BASE), signedAbs);

  const signedRel =
    '/api/v1/attachment-media/attachments/visits/5/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.webp?expires=1900000000&sig=SigValue123';
  assert.equal(resolveAttachmentUrl(signedRel, API_BASE), `https://server.hrmss.cyou${signedRel}`);

  assert.equal(resolveAttachmentUrl('file:///cache/photo.jpg', API_BASE), 'file:///cache/photo.jpg');
  assert.equal(resolveAttachmentUrl('data:image/jpeg;base64,abc', API_BASE), 'data:image/jpeg;base64,abc');
  assert.equal(resolveAttachmentUrl('javascript:alert(1)', API_BASE), null);
  assert.equal(resolveAttachmentUrl('', API_BASE), null);
});

test('parseSignedUrlExpiry & isSignedUrlExpired: nhận diện chính xác link ký 15 phút đã hết hạn hay còn hạn', () => {
  const nowMs = 1_700_000_000_000; // 1700000000s
  const expiredUrl =
    'https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/1/a.webp?expires=1699999900&sig=abc_123';
  const freshUrl =
    'https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/1/a.webp?expires=1700000900&sig=abc_123';
  const plainUrl = 'https://server.hrmss.cyou/api/v1/media/services/s.webp';

  assert.equal(parseSignedUrlExpiry(expiredUrl), 1699999900);
  assert.equal(isSignedAttachmentUrl(expiredUrl), true);
  assert.equal(isSignedUrlExpired(expiredUrl, nowMs), true);
  assert.equal(isSignedUrlExpired(freshUrl, nowMs), false);
  assert.equal(isSignedUrlExpired(plainUrl, nowMs), false);

  assert.equal(hasExpiredAttachmentUrl([{ uri: freshUrl }, { uri: expiredUrl }], nowMs), true);
  assert.equal(hasExpiredAttachmentUrl([{ uri: freshUrl }, { uri: plainUrl }], nowMs), false);
});

test('extractAttachmentList & extractAttachmentRecord: đọc đúng data.items và data.attachment của backend', () => {
  const items = [{ attachment_id: 11, image_url: 'https://server.hrmss.cyou/api/v1/attachment-media/a.webp?expires=2000000000&sig=x' }];
  assert.deepEqual(extractAttachmentList({ ok: true, data: { items } }), items);
  assert.deepEqual(extractAttachmentList({ ok: true, data: { attachments: items } }), items);
  assert.deepEqual(extractAttachmentList({ ok: false, data: { items } }), []);

  const rec = { attachment_id: 12, image_url: 'https://server.hrmss.cyou/api/v1/attachment-media/b.webp?expires=2000000000&sig=y' };
  assert.deepEqual(extractAttachmentRecord({ ok: true, data: { attachment: rec } }), rec);
  assert.equal(extractAttachmentRecord({ ok: false, data: { attachment: rec } }), null);
});

test('inferUploadFileMeta: suy luận đúng JPEG / PNG / WebP', () => {
  assert.deepEqual(inferUploadFileMeta('file:///tmp/x.png', 'anh-don.jpg'), { name: 'anh-don.png', type: 'image/png' });
  assert.deepEqual(inferUploadFileMeta('file:///tmp/x.webp', 'anh-don.jpg'), { name: 'anh-don.webp', type: 'image/webp' });
  assert.deepEqual(inferUploadFileMeta('file:///tmp/x.jpg', 'anh-don.jpg'), { name: 'anh-don.jpg', type: 'image/jpeg' });
});

test('createAttachmentUrlRefresher: gom 5 ảnh lỗi cùng đơn vào ĐÚNG 1 lần gọi listRequestPhotos và cập nhật cache dùng chung', async () => {
  const nowMs = 1_700_000_000_000;
  let reqCalls = 0;
  let singleCalls = 0;
  const refreshedBatches = [];

  const refresher = createAttachmentUrlRefresher({
    apiBaseUrl: API_BASE,
    now: () => nowMs,
    listRequestPhotos: async (reqId) => {
      reqCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return {
        ok: true,
        data: {
          items: [1, 2, 3, 4, 5].map((id) => ({
            attachment_id: id,
            image_url: `https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/${reqId}/${id}.webp?expires=1700000900&sig=fresh_${id}`,
          })),
        },
      };
    },
    getPhoto: async () => {
      singleCalls += 1;
      return { ok: false };
    },
    onUrlsRefreshed: (map) => refreshedBatches.push(map),
  });

  const expiredOf = (id) =>
    `https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/77/${id}.webp?expires=1699999000&sig=old_${id}`;

  // 5 ảnh báo lỗi tải cùng lúc khi mở màn ảnh từ dữ liệu đã hết hạn
  const results = await Promise.all(
    [1, 2, 3, 4, 5].map((id) =>
      refresher.refreshUrl({ attachmentId: id, requestId: 77, failedUri: expiredOf(id) }),
    ),
  );

  assert.equal(reqCalls, 1, 'Phải dùng chung đúng 1 lượt listRequestPhotos cho cả 5 ảnh');
  assert.equal(singleCalls, 0, 'Không cần gọi GET /uploads/:id khi batch đã có đủ');
  assert.equal(refreshedBatches.length, 1);
  results.forEach((url, idx) => {
    const id = idx + 1;
    assert.ok(url && url.includes(`sig=fresh_${id}`), `Ảnh ${id} phải nhận URL mới`);
  });

  // Lần hỏi kế tiếp cho ảnh #3 dùng ngay cache, không gọi lại API
  const cached3 = await refresher.refreshUrl({ attachmentId: 3, requestId: 77, failedUri: expiredOf(3) });
  assert.equal(reqCalls, 1);
  assert.ok(cached3.includes('sig=fresh_3'));
});

test('createAttachmentUrlRefresher: app thợ gom listJobPhotos + listRequestPhotos và fallback sang GET /uploads/:id cho màn xem 1 ảnh', async () => {
  const nowMs = 1_700_000_000_000;
  let jobCalls = 0;
  let reqCalls = 0;
  let singleCalls = 0;

  const refresher = createAttachmentUrlRefresher({
    apiBaseUrl: API_BASE,
    now: () => nowMs,
    listJobPhotos: async (jobId) => {
      jobCalls += 1;
      return {
        ok: true,
        data: {
          items: [
            {
              attachment_id: 101,
              image_url: `https://server.hrmss.cyou/api/v1/attachment-media/attachments/visits/${jobId}/101.webp?expires=1700000900&sig=job101`,
            },
          ],
        },
      };
    },
    listRequestPhotos: async (reqId) => {
      reqCalls += 1;
      return {
        ok: true,
        data: {
          items: [
            {
              attachment_id: 202,
              image_url: `https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/${reqId}/202.webp?expires=1700000900&sig=req202`,
            },
          ],
        },
      };
    },
    getPhoto: async (attId) => {
      singleCalls += 1;
      return {
        ok: true,
        data: {
          attachment: {
            attachment_id: attId,
            image_url: `https://server.hrmss.cyou/api/v1/attachment-media/attachments/migrated/0/${attId}.webp?expires=1700000900&sig=single_${attId}`,
          },
        },
      };
    },
  });

  // Thợ mở màn chi tiết việc: ảnh trước/sau (101) và ảnh khách gửi (202) đồng bộ cùng 1 lượt
  const [u101, u202] = await Promise.all([
    refresher.refreshUrl({ attachmentId: 101, jobId: 55, requestId: 88, failedUri: 'https://old/101' }),
    refresher.refreshUrl({ attachmentId: 202, jobId: 55, requestId: 88, failedUri: 'https://old/202' }),
  ]);
  assert.equal(jobCalls, 1);
  assert.equal(reqCalls, 1);
  assert.equal(singleCalls, 0);
  assert.ok(u101.includes('sig=job101'));
  assert.ok(u202.includes('sig=req202'));

  // Màn chỉ xem 1 ảnh (chỉ có attachment_id, không có requestId/jobId) -> gọi GET /uploads/:id
  const u999 = await refresher.refreshUrl({ attachmentId: 999, failedUri: 'https://old/999' });
  assert.equal(singleCalls, 1);
  assert.ok(u999.includes('sig=single_999'));

  // clear() xoá sạch cache khi đăng xuất
  refresher.clear();
  assert.equal(refresher.getCachedUrl(101), null);
});

test('applyRefreshedUrlsToOrders: cập nhật URL mới vào evidence, _evidence, attachments, externalParts và quote.lines', () => {
  const orders = [
    {
      code: 'ORD-1',
      evidence: [{ id: 'att-10', dbAttachmentId: 10, uri: 'https://old/10?expires=1&sig=old' }],
      _evidence: [{ id: 'att-10', attachmentId: '10', uri: 'https://old/10?expires=1&sig=old' }],
      attachments: [{ id: 'att-10', dbAttachmentId: 10, uri: 'https://old/10?expires=1&sig=old' }],
      externalParts: [{ itemId: 1, receiptId: 20, receiptUri: 'https://old/20?expires=1&sig=old' }],
      quote: {
        lines: [{ dbItemId: 1, receiptId: 20, receiptUri: 'https://old/20?expires=1&sig=old' }],
      },
    },
  ];
  const fresh10 = 'https://server.hrmss.cyou/api/v1/attachment-media/attachments/requests/1/10.webp?expires=1900000000&sig=new10';
  const fresh20 = 'https://server.hrmss.cyou/api/v1/attachment-media/attachments/visits/1/20.webp?expires=1900000000&sig=new20';

  const next = applyRefreshedUrlsToOrders(orders, { 10: fresh10, 20: fresh20 });
  assert.notEqual(next, orders);
  assert.equal(next[0].evidence[0].uri, fresh10);
  assert.equal(next[0]._evidence[0].uri, fresh10);
  assert.equal(next[0].attachments[0].uri, fresh10);
  assert.equal(next[0].externalParts[0].receiptUri, fresh20);
  assert.equal(next[0].quote.lines[0].receiptUri, fresh20);
});
