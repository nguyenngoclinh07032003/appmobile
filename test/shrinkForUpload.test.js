import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/register-loader.mjs';

const { shrinkForUpload } = await import('../src/utils/media.js');

// ImageManipulator giả: ghi lại lệnh resize / tuỳ chọn lưu, trả uri mới hoặc ném lỗi.
const fakeManipulator = ({ fail = false } = {}) => {
  const calls = { resize: [], save: [] };
  return {
    calls,
    manipulate: (uri) => {
      if (fail) throw new Error('native module missing');
      const ctx = {
        resize: (size) => { calls.resize.push(size); return ctx; },
        renderAsync: async () => ({
          saveAsync: async (opts) => { calls.save.push(opts); return { uri: `${uri}.small.jpg` }; },
        }),
      };
      return ctx;
    },
  };
};

test('shrinkForUpload: ảnh ngang 4000x3000 thu nhỏ cạnh rộng về 1600 và nén 0.75', async () => {
  const m = fakeManipulator();
  const uri = await shrinkForUpload({ uri: 'file:///a.jpg', width: 4000, height: 3000 }, m);
  assert.equal(uri, 'file:///a.jpg.small.jpg');
  assert.deepEqual(m.calls.resize, [{ width: 1600 }]);
  assert.equal(m.calls.save[0].compress, 0.75);
});

test('shrinkForUpload: ảnh dọc 3000x4000 thu nhỏ cạnh cao về 1600', async () => {
  const m = fakeManipulator();
  await shrinkForUpload({ uri: 'file:///b.jpg', width: 3000, height: 4000 }, m);
  assert.deepEqual(m.calls.resize, [{ height: 1600 }]);
});

test('shrinkForUpload: ảnh nhỏ hơn 1600 không phóng to, chỉ nén', async () => {
  const m = fakeManipulator();
  const uri = await shrinkForUpload({ uri: 'file:///c.jpg', width: 1200, height: 900 }, m);
  assert.deepEqual(m.calls.resize, []);
  assert.equal(m.calls.save.length, 1);
  assert.equal(uri, 'file:///c.jpg.small.jpg');
});

test('shrinkForUpload: lỗi thu nhỏ thì trả lại ảnh gốc', async () => {
  const uri = await shrinkForUpload({ uri: 'file:///d.jpg', width: 4000, height: 3000 }, fakeManipulator({ fail: true }));
  assert.equal(uri, 'file:///d.jpg');
});
