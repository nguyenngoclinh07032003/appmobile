// Xử lý ảnh đính kèm đơn sửa chữa lưu trên VPS (URL ký hạn 15 phút ?expires=...&sig=...).
// Hàm thuần + bộ điều phối làm mới URL dùng chung (coalescing theo đơn / việc) — không phụ thuộc React Native
// để kiểm thử trực tiếp bằng node --test.
import { API_BASE_URL } from '../constants/config.js';

const RELATIVE_MEDIA_PREFIXES = ['/api/v1/attachment-media/', '/api/v1/media/'];

const originOf = (apiBaseUrl) =>
  String(apiBaseUrl || '')
    .replace(/\/api\/v1\/?$/, '')
    .replace(/\/+$/, '');

export function isLocalImageUri(uri) {
  return /^(?:data|blob|file|content|ph|assets-library):/i.test(String(uri || '').trim());
}

/**
 * Chuẩn hoá URL ảnh đính kèm mà vẫn giữ nguyên toàn bộ query string (?expires=...&sig=...).
 * - Giữ nguyên http(s):// (domain API hiện tại hoặc ảnh cũ chưa di chuyển) và URI cục bộ (file:/data:/blob:).
 * - Nếu server trả đường dẫn tương đối "/api/v1/attachment-media/..." -> ghép origin của API_BASE_URL.
 * - Từ chối scheme không an toàn (javascript:...).
 */
export function resolveAttachmentUrl(rawUrl, apiBaseUrl = API_BASE_URL) {
  const s = String(rawUrl ?? '').trim();
  if (!s) return null;
  if (/^(?:javascript|vbscript):/i.test(s)) return null;
  if (/^https?:\/\//i.test(s) || isLocalImageUri(s)) return s;
  if (RELATIVE_MEDIA_PREFIXES.some((p) => s.startsWith(p))) {
    const origin = originOf(apiBaseUrl);
    return origin ? `${origin}${s}` : null;
  }
  return s;
}

export function extractAttachmentList(res) {
  if (!res || !res.ok) return [];
  const d = res.data;
  if (Array.isArray(d?.items)) return d.items;
  if (Array.isArray(d?.attachments)) return d.attachments;
  if (Array.isArray(d?.photos)) return d.photos;
  if (Array.isArray(d)) return d;
  return [];
}

export function extractAttachmentRecord(res) {
  if (!res || !res.ok) return null;
  const d = res.data;
  if (d?.attachment && typeof d.attachment === 'object') return d.attachment;
  if (d && typeof d === 'object' && (d.attachment_id != null || d.image_url)) return d;
  return null;
}

export function parseSignedUrlExpiry(uri) {
  const s = String(uri || '').trim();
  if (!s) return null;
  const match = s.match(/[?&]expires=(\d{1,12})(?:&|$)/i);
  if (!match) return null;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 0 ? sec : null;
}

export function isSignedAttachmentUrl(uri) {
  const s = String(uri || '').trim();
  if (!s) return false;
  if (s.includes('/api/v1/attachment-media/')) return true;
  return /[?&]expires=\d+/i.test(s) && /[?&]sig=[A-Za-z0-9_-]+/i.test(s);
}

export function isSignedUrlExpired(uri, nowMs = Date.now(), skewSec = 30) {
  const expiresSec = parseSignedUrlExpiry(uri);
  if (expiresSec == null) return false;
  return expiresSec <= Math.floor(nowMs / 1000) + skewSec;
}

export function hasExpiredAttachmentUrl(items = [], nowMs = Date.now(), skewSec = 30) {
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.some((it) => {
    const uri = typeof it === 'string' ? it : (it?.uri || it?.image_url || it?.file_url || it?.url || '');
    return Boolean(uri && isSignedUrlExpired(uri, nowMs, skewSec));
  });
}

// Suy luận MIME + đuôi file khi gửi multipart trên native (backend vẫn kiểm tra magic bytes JPEG/PNG/WebP).
export function inferUploadFileMeta(uri, fallbackName = 'photo.jpg') {
  const cleanUri = String(uri || '').split('?')[0].toLowerCase();
  const base = String(fallbackName || 'photo.jpg').replace(/\.(jpe?g|png|webp)$/i, '');
  if (cleanUri.endsWith('.png') || /^data:image\/png/i.test(String(uri || ''))) {
    return { name: `${base}.png`, type: 'image/png' };
  }
  if (cleanUri.endsWith('.webp') || /^data:image\/webp/i.test(String(uri || ''))) {
    return { name: `${base}.webp`, type: 'image/webp' };
  }
  return { name: `${base}.jpg`, type: 'image/jpeg' };
}

/**
 * Bộ làm mới URL ảnh đính kèm dùng chung:
 * - Gom nhiều ảnh cùng đơn (request_id) hoặc cùng việc (job_id) vào MỘT lượt đồng bộ duy nhất.
 * - Hỗ trợ fallback GET /api/v1/uploads/:id cho màn xem đơn lẻ hoặc ảnh chỉ có attachment_id.
 * - Lưu cache ngắn hạn theo attachment_id để các thumbnail khác cùng đơn dùng ngay link mới mà không lỗi lại.
 */
export function createAttachmentUrlRefresher({
  listRequestPhotos,
  listJobPhotos,
  getPhoto,
  onUrlsRefreshed,
  apiBaseUrl = API_BASE_URL,
  now = () => Date.now(),
} = {}) {
  const urlCache = new Map(); // attachmentId(str) -> { url, fetchedAt }
  const inFlight = new Map(); // scopeKey -> Promise<Record<string, string>>
  const subscribers = new Set();

  const notifySubscribers = (updates) => {
    if (!updates || Object.keys(updates).length === 0) return;
    if (typeof onUrlsRefreshed === 'function') {
      try {
        onUrlsRefreshed(updates);
      } catch {}
    }
    subscribers.forEach((fn) => {
      try {
        fn(updates);
      } catch {}
    });
  };

  const rememberAttachments = (rows = [], { notify = false } = {}) => {
    const updates = {};
    const ts = now();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row || typeof row !== 'object') return;
      const rawId = row.attachment_id ?? row.dbAttachmentId ?? row.receiptAttachmentId ?? row.receiptId ?? null;
      const rawUrl = row.image_url ?? row.file_url ?? row.url ?? row.uri ?? null;
      if (rawId == null || !rawUrl) return;
      const resolved = resolveAttachmentUrl(rawUrl, apiBaseUrl);
      if (!resolved || isLocalImageUri(resolved)) return;
      const key = String(rawId);
      const prev = urlCache.get(key);
      // Không ghi đè link còn hạn bằng link đã hết hạn.
      if (prev && !isSignedUrlExpired(prev.url, ts) && isSignedUrlExpired(resolved, ts)) return;
      urlCache.set(key, { url: resolved, fetchedAt: ts });
      if (!prev || prev.url !== resolved) updates[key] = resolved;
    });
    if (notify) notifySubscribers(updates);
    return updates;
  };

  const getCachedUrl = (attachmentId) => {
    if (attachmentId == null || attachmentId === '') return null;
    const entry = urlCache.get(String(attachmentId));
    if (!entry?.url) return null;
    if (isSignedUrlExpired(entry.url, now())) return null;
    return entry.url;
  };

  const runCoalesced = (scopeKey, fetcher) => {
    if (inFlight.has(scopeKey)) return inFlight.get(scopeKey);
    const p = Promise.resolve()
      .then(fetcher)
      .catch(() => ({}))
      .finally(() => {
        if (inFlight.get(scopeKey) === p) inFlight.delete(scopeKey);
      });
    inFlight.set(scopeKey, p);
    return p;
  };

  const refreshUrl = async ({ attachmentId = null, requestId = null, jobId = null, failedUri = null, force = false } = {}) => {
    const attKey = attachmentId != null && attachmentId !== '' ? String(attachmentId) : null;
    const reqKey = requestId != null && requestId !== '' ? String(requestId) : null;
    const jobKey = jobId != null && jobId !== '' ? String(jobId) : null;

    if (!force && attKey) {
      const cached = getCachedUrl(attKey);
      if (cached && cached !== failedUri) return cached;
    }

    // 1. Ưu tiên đồng bộ chung 1 lượt theo việc (job_id) hoặc đơn (request_id) để nhiều ảnh cùng hưởng 1 request.
    if (jobKey && typeof listJobPhotos === 'function') {
      const scopeKey = reqKey ? `job:${jobKey}:req:${reqKey}` : `job:${jobKey}`;
      await runCoalesced(scopeKey, async () => {
        const calls = [listJobPhotos(jobKey).catch(() => null)];
        if (reqKey && typeof listRequestPhotos === 'function') {
          calls.push(listRequestPhotos(reqKey).catch(() => null));
        }
        const results = await Promise.all(calls);
        const rows = results.flatMap(extractAttachmentList);
        const updates = rememberAttachments(rows, { notify: true });
        return updates;
      });
      if (attKey) {
        const fresh = getCachedUrl(attKey);
        if (fresh && (force || fresh !== failedUri)) return fresh;
      }
    } else if (reqKey && typeof listRequestPhotos === 'function') {
      await runCoalesced(`req:${reqKey}`, async () => {
        const res = await listRequestPhotos(reqKey).catch(() => null);
        const rows = extractAttachmentList(res);
        return rememberAttachments(rows, { notify: true });
      });
      if (attKey) {
        const fresh = getCachedUrl(attKey);
        if (fresh && (force || fresh !== failedUri)) return fresh;
      }
    }

    // 2. Màn xem 1 ảnh hoặc ảnh chưa có trong batch -> gọi GET /api/v1/uploads/:id.
    if (attKey && typeof getPhoto === 'function') {
      await runCoalesced(`att:${attKey}`, async () => {
        const res = await getPhoto(attKey).catch(() => null);
        const rec = extractAttachmentRecord(res);
        return rec ? rememberAttachments([rec], { notify: true }) : {};
      });
      const fresh = getCachedUrl(attKey);
      if (fresh && (force || fresh !== failedUri)) return fresh;
    }

    return null;
  };

  const subscribe = (listener) => {
    if (typeof listener !== 'function') return () => {};
    subscribers.add(listener);
    return () => subscribers.delete(listener);
  };

  const clear = () => {
    urlCache.clear();
    inFlight.clear();
  };

  return {
    getCachedUrl,
    rememberAttachments,
    refreshUrl,
    subscribe,
    clear,
  };
}

/**
 * Cập nhật in-place các URL mới vào state orders (evidence, attachments, biên lai trong quote/externalParts).
 */
export function applyRefreshedUrlsToOrders(orders = [], urlMap = {}) {
  if (!Array.isArray(orders) || !orders.length) return orders;
  const keys = Object.keys(urlMap || {});
  if (!keys.length) return orders;

  let changedAny = false;
  const patchList = (list) => {
    if (!Array.isArray(list) || !list.length) return list;
    let changed = false;
    const next = list.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const id = item.dbAttachmentId ?? item.attachment_id ?? item.attachmentId ?? item.receiptAttachmentId ?? item.receiptId ?? null;
      if (id == null) return item;
      const fresh = urlMap[String(id)];
      if (!fresh) return item;
      const curUri = item.uri ?? item.image_url ?? item.receiptUri ?? null;
      if (curUri === fresh) return item;
      changed = true;
      return {
        ...item,
        ...(item.uri !== undefined ? { uri: fresh } : {}),
        ...(item.image_url !== undefined ? { image_url: fresh } : {}),
        ...(item.receiptUri !== undefined ? { receiptUri: fresh } : {}),
      };
    });
    if (changed) changedAny = true;
    return changed ? next : list;
  };

  const nextOrders = orders.map((o) => {
    if (!o || typeof o !== 'object') return o;
    const evidence = patchList(o.evidence);
    const _evidence = patchList(o._evidence);
    const attachments = patchList(o.attachments);
    const externalParts = patchList(o.externalParts);
    let quote = o.quote;
    if (quote && Array.isArray(quote.lines)) {
      const nextLines = patchList(quote.lines);
      if (nextLines !== quote.lines) {
        quote = { ...quote, lines: nextLines };
      }
    }
    if (evidence === o.evidence && _evidence === o._evidence && attachments === o.attachments && externalParts === o.externalParts && quote === o.quote) {
      return o;
    }
    return { ...o, evidence, ...(_evidence !== o._evidence ? { _evidence } : {}), attachments, externalParts, quote };
  });

  return changedAny ? nextOrders : orders;
}

// Singleton runtime registry cho <AttachmentImage> đọc trực tiếp mà không phụ thuộc vòng tròn vào AppContext.
let activeRefresher = createAttachmentUrlRefresher();

export function setAttachmentUrlRefresher(refresher) {
  activeRefresher = refresher || createAttachmentUrlRefresher();
  return activeRefresher;
}

export function getAttachmentUrlRefresher() {
  return activeRefresher;
}
