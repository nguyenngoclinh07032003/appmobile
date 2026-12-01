/**
 * fetch tối giản dựa trên XMLHttpRequest của React Native — chỉ dùng để gửi FormData (tải ảnh) trên Android / iOS.
 *
 * Vì sao (01/12/2026, log máy Samsung): Expo SDK 58 thay `fetch` toàn cục bằng `expo/fetch`
 * (node_modules/expo/src/winter/runtime.native.ts). Bản này KHÔNG nhận FormData kiểu React Native
 * `{ uri, name, type }` -> "Error: Unsupported FormDataPart implementation", request bị huỷ ngay trong máy
 * (backend không thấy gì) và app báo "Không kết nối được máy chủ". XMLHttpRequest vẫn là bản gốc của
 * React Native nên vẫn đọc được file theo uri và gửi multipart bình thường.
 *
 * Trả về object có ok / status / headers.get / json() / text() như Response để rawRequest xử lý y như fetch.
 * Huỷ bằng AbortSignal -> reject lỗi name 'AbortError' (rawRequest hiểu là quá thời gian);
 * lỗi mạng -> reject TypeError('Network request failed') như fetch của React Native.
 */
const parseHeaders = (raw) => {
  const map = {};
  String(raw || '')
    .split(/\r?\n/)
    .forEach((line) => {
      const i = line.indexOf(':');
      if (i > 0) map[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    });
  return map;
};

const abortError = () => {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
};

export function xhrFetch(url, { method = 'GET', headers = {}, body, signal } = {}, XHR = globalThis.XMLHttpRequest) {
  return new Promise((resolve, reject) => {
    if (typeof XHR !== 'function') {
      reject(new TypeError('XMLHttpRequest is not available'));
      return;
    }
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const xhr = new XHR();
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort);
      fn(value);
    };
    const onAbort = () => {
      try { xhr.abort(); } catch (_e) { /* đã dừng */ }
      done(reject, abortError());
    };

    xhr.open(method, url);
    Object.entries(headers || {}).forEach(([k, v]) => {
      if (v != null) xhr.setRequestHeader(k, String(v));
    });
    xhr.onload = () => {
      const text = typeof xhr.responseText === 'string' ? xhr.responseText : '';
      const map = parseHeaders(typeof xhr.getAllResponseHeaders === 'function' ? xhr.getAllResponseHeaders() : '');
      done(resolve, {
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        headers: { get: (name) => map[String(name).toLowerCase()] ?? null },
        json: async () => JSON.parse(text),
        text: async () => text,
      });
    };
    xhr.onerror = () => done(reject, new TypeError('Network request failed'));
    xhr.ontimeout = () => done(reject, new TypeError('Network request failed'));
    xhr.onabort = () => done(reject, abortError());
    if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', onAbort);
    xhr.send(body ?? null);
  });
}
