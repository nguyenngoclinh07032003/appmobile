import test from 'node:test';
import assert from 'node:assert/strict';
import { xhrFetch } from '../src/services/xhrFetch.js';

// XMLHttpRequest giả: ghi lại mọi lời gọi; kịch bản do test quy định (onSend nhận chính xhr để gọi onload / onerror).
function fakeXhrClass(onSend) {
  const instances = [];
  class FakeXHR {
    constructor() {
      this.headers = {};
      this.aborted = false;
      instances.push(this);
    }
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(k, v) { this.headers[k] = v; }
    getAllResponseHeaders() { return this.responseHeaders || ''; }
    abort() { this.aborted = true; }
    send(body) { this.body = body; onSend?.(this); }
  }
  FakeXHR.instances = instances;
  return FakeXHR;
}

test('xhrFetch: gửi đúng method / url / header / body (FormData giữ nguyên) và trả Response-like đọc được JSON', async () => {
  const XHR = fakeXhrClass((x) => {
    x.status = 201;
    x.responseText = '{"success":true,"data":{"attachment_id":7}}';
    x.responseHeaders = 'Content-Type: application/json; charset=utf-8\r\nX-Request-Id: abc';
    x.onload();
  });
  const form = { getParts: () => [] }; // đại diện FormData của React Native
  const res = await xhrFetch('https://server/api/v1/uploads', {
    method: 'POST', headers: { Accept: 'application/json', Authorization: 'Bearer t', Skip: undefined }, body: form,
  }, XHR);
  const x = XHR.instances[0];
  assert.deepEqual([x.method, x.url, x.body], ['POST', 'https://server/api/v1/uploads', form]);
  assert.deepEqual(x.headers, { Accept: 'application/json', Authorization: 'Bearer t' });
  assert.deepEqual([res.ok, res.status, res.headers.get('content-type')], [true, 201, 'application/json; charset=utf-8']);
  assert.equal(res.headers.get('X-REQUEST-ID'), 'abc');
  assert.deepEqual(await res.json(), { success: true, data: { attachment_id: 7 } });
});

test('xhrFetch: lỗi HTTP vẫn resolve (ok=false) để rawRequest đọc mã lỗi; lỗi mạng -> TypeError như fetch', async () => {
  const XHR401 = fakeXhrClass((x) => {
    x.status = 401;
    x.responseText = '{"code":"UNAUTHENTICATED"}';
    x.responseHeaders = 'content-type: application/json';
    x.onload();
  });
  const res = await xhrFetch('u', { method: 'POST' }, XHR401);
  assert.deepEqual([res.ok, res.status, (await res.json()).code], [false, 401, 'UNAUTHENTICATED']);

  const XHRFail = fakeXhrClass((x) => x.onerror());
  await assert.rejects(xhrFetch('u', { method: 'POST' }, XHRFail), (e) => e instanceof TypeError && /Network request failed/.test(e.message));
});

test('xhrFetch: AbortSignal (timeout của rawRequest) -> huỷ xhr và reject AbortError; signal đã huỷ thì không gửi', async () => {
  const XHR = fakeXhrClass(() => { /* server không trả lời */ });
  const controller = new AbortController();
  const pending = xhrFetch('u', { method: 'POST', signal: controller.signal }, XHR);
  controller.abort();
  await assert.rejects(pending, (e) => e.name === 'AbortError');
  assert.equal(XHR.instances[0].aborted, true);

  const XHR2 = fakeXhrClass(() => assert.fail('không được gửi'));
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(xhrFetch('u', { signal: aborted.signal }, XHR2), (e) => e.name === 'AbortError');
  assert.equal(XHR2.instances.length, 0);
});

test('xhrFetch: phản hồi không phải JSON -> text() đọc được', async () => {
  const XHR = fakeXhrClass((x) => {
    x.status = 502;
    x.responseText = '<html>Bad Gateway</html>';
    x.responseHeaders = 'content-type: text/html';
    x.onload();
  });
  const res = await xhrFetch('u', {}, XHR);
  assert.deepEqual([res.ok, res.headers.get('content-type'), await res.text()], [false, 'text/html', '<html>Bad Gateway</html>']);
});
