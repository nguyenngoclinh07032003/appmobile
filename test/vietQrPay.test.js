import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Harness dùng chung cho loader mock React / API / Socket khi chạy VietQRPay thật trong Node.
const harness = {
  api: null,
  socketConnected: false,
  socketListeners: new Map(),
  hooks: [],
  hookIndex: 0,
  effects: [],
  cleanups: [],
  renderFn: null,
  lastTree: null,
};
globalThis.__VIETQR_TEST_HARNESS__ = harness;

const reactMockSrc = `
  const h = globalThis.__VIETQR_TEST_HARNESS__;
  export default {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children };
    },
  };
  export function useState(init) {
    const idx = h.hookIndex++;
    if (!(idx in h.hooks)) h.hooks[idx] = typeof init === 'function' ? init() : init;
    const set = (val) => {
      h.hooks[idx] = typeof val === 'function' ? val(h.hooks[idx]) : val;
    };
    return [h.hooks[idx], set];
  }
  export function useRef(init) {
    const idx = h.hookIndex++;
    if (!(idx in h.hooks)) h.hooks[idx] = { current: init };
    return h.hooks[idx];
  }
  export function useCallback(fn, deps) {
    const idx = h.hookIndex++;
    const prev = h.hooks[idx];
    const changed = !prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
    if (changed) h.hooks[idx] = { fn, deps };
    return h.hooks[idx].fn;
  }
  export function useEffect(fn, deps) {
    const idx = h.hookIndex++;
    const prev = h.hooks[idx];
    const changed = !prev || !deps || deps.some((d, i) => !Object.is(d, prev[i]));
    if (changed) {
      h.hooks[idx] = deps;
      h.effects.push(() => {
        if (typeof h.cleanups[idx] === 'function') h.cleanups[idx]();
        h.cleanups[idx] = fn();
      });
    }
  }
`;

register(
  `data:text/javascript,${encodeURIComponent(`
    import { readFileSync } from 'node:fs';
    import { fileURLToPath } from 'node:url';
    import { createRequire } from 'node:module';
    const require = createRequire(${JSON.stringify(import.meta.url)});
    const babel = require('@babel/core');
    const REACT_SRC = ${JSON.stringify(reactMockSrc)};

    export async function resolve(specifier, context, nextResolve) {
      if (specifier === 'react' || specifier === 'react/jsx-runtime') {
        return { url: 'vqr-mock:react', shortCircuit: true };
      }
      if (specifier === 'react-native' || specifier === 'react-native-svg') {
        return { url: 'vqr-mock:rn', shortCircuit: true };
      }
      if (specifier.endsWith('/services/api') || specifier.endsWith('/services/socketService')
        || specifier.endsWith('/constants/data') || specifier.endsWith('/theme') || specifier.endsWith('/utils/viText')) {
        return { url: 'vqr-mock:' + specifier.split('/').pop(), shortCircuit: true };
      }
      return nextResolve(specifier, context);
    }

    export async function load(url, context, nextLoad) {
      if (url === 'vqr-mock:react') {
        return { format: 'module', source: REACT_SRC, shortCircuit: true };
      }
      if (url === 'vqr-mock:rn') {
        return {
          format: 'module',
          source: 'export const View="View", Text="Text", Image="Image", ActivityIndicator="ActivityIndicator", TouchableOpacity="TouchableOpacity", SvgUri="SvgUri", Share={ share: async () => {} }, Platform={ OS: "test" };',
          shortCircuit: true,
        };
      }
      if (url === 'vqr-mock:api') {
        return {
          format: 'module',
          source: 'const h = globalThis.__VIETQR_TEST_HARNESS__; export default new Proxy({}, { get: (_, k) => (...args) => h.api[k](...args) });',
          shortCircuit: true,
        };
      }
      if (url === 'vqr-mock:socketService') {
        return {
          format: 'module',
          source: \`
            const h = globalThis.__VIETQR_TEST_HARNESS__;
            export const isSocketConnected = () => h.socketConnected;
            export const subscribeSocketEvent = (evt, cb) => {
              if (!h.socketListeners.has(evt)) h.socketListeners.set(evt, new Set());
              h.socketListeners.get(evt).add(cb);
              return () => h.socketListeners.get(evt)?.delete(cb);
            };
          \`,
          shortCircuit: true,
        };
      }
      if (url === 'vqr-mock:data') {
        return { format: 'module', source: 'export const formatVND = (n) => String(n);', shortCircuit: true };
      }
      if (url === 'vqr-mock:theme') {
        return { format: 'module', source: 'export const C = new Proxy({}, { get: () => "#000" });', shortCircuit: true };
      }
      if (url === 'vqr-mock:viText') {
        return { format: 'module', source: 'export const toVietnamese = (s, fb = "") => s || fb;', shortCircuit: true };
      }
      if (url.startsWith('file:') && url.endsWith('/VietQRPay.js')) {
        const src = readFileSync(fileURLToPath(url), 'utf8');
        const out = babel.transformSync(src, {
          filename: fileURLToPath(url),
          babelrc: false,
          configFile: false,
          plugins: [['@babel/plugin-transform-react-jsx', { runtime: 'classic', pragma: 'React.createElement' }]],
        });
        return { format: 'module', source: out.code, shortCircuit: true };
      }
      return nextLoad(url, context);
    }
  `)}`,
  import.meta.url,
);

const { VietQRPay, isTerminalPaymentResponse } = await import('../src/components/order/VietQRPay.js');

function resetHarness(api) {
  harness.api = api;
  harness.socketConnected = false;
  harness.socketListeners = new Map();
  harness.hooks = [];
  harness.hookIndex = 0;
  harness.effects = [];
  harness.cleanups = [];
  harness.lastTree = null;
}

function renderComponent(props) {
  harness.hookIndex = 0;
  harness.effects = [];
  harness.lastTree = VietQRPay(props);
  harness.effects.forEach((fn) => fn());
  return harness.lastTree;
}

function unmountComponent() {
  harness.cleanups.forEach((fn) => { if (typeof fn === 'function') fn(); });
  harness.cleanups = [];
}

function findNode(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  if (Array.isArray(node.children)) {
    for (const ch of node.children) {
      const found = findNode(ch, predicate);
      if (found) return found;
    }
  }
  return null;
}

function emitSocket(evt, payload) {
  (harness.socketListeners.get(evt) || new Set()).forEach((cb) => cb(payload));
}

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

test('isTerminalPaymentResponse nhận diện đúng mã lỗi cuối 400/403/404 và NOT_PAYABLE_YET', () => {
  assert.equal(isTerminalPaymentResponse({ code: 'NOT_PAYABLE_YET', status: 409 }), true);
  assert.equal(isTerminalPaymentResponse({ status: 404 }), true);
  assert.equal(isTerminalPaymentResponse({ status: 400 }), true);
  assert.equal(isTerminalPaymentResponse({ status: 403 }), true);
  assert.equal(isTerminalPaymentResponse({ status: 500 }), false);
  assert.equal(isTerminalPaymentResponse({ status: 0 }), false);
  assert.equal(isTerminalPaymentResponse(null), false);
});

test('APP3: polling dừng hẳn khi gặp NOT_PAYABLE_YET hoặc 404/400/403', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const errRes of [
    { ok: false, status: 409, code: 'NOT_PAYABLE_YET', message: 'Not payable' },
    { ok: false, status: 404, code: 'NOT_FOUND', message: 'Not found' },
    { ok: false, status: 400, code: 'BAD_REQUEST', message: 'Bad' },
    { ok: false, status: 403, code: 'FORBIDDEN', message: 'Forbidden' },
  ]) {
    let qrCalls = 0;
    let billCalls = 0;
    resetHarness({
      createVietQr: async () => { qrCalls += 1; return errRes; },
      getBill: async () => { billCalls += 1; return errRes; },
    });

    renderComponent({ requestId: 42, onPaid: () => {} });
    await flushMicrotasks();
    assert.equal(qrCalls, 1);
    assert.equal(billCalls, 1);

    // Tua thời gian 60 giây -> không được gọi thêm bất kỳ lần poll nào nữa
    t.mock.timers.tick(60000);
    await flushMicrotasks();
    assert.equal(billCalls, 1, `Polling phải dừng hẳn với lỗi ${errRes.code}/${errRes.status}`);
    unmountComponent();
  }
});

test('APP3: socket báo đổi trạng thái tự tạo QR và mở lại vòng polling khi đơn mới chưa thanh toán được', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let qrCalls = 0;
  let billCalls = 0;
  let paidCount = 0;
  let phase = 'not_ready'; // 'not_ready' -> 'pending' -> 'paid'

  resetHarness({
    createVietQr: async () => {
      qrCalls += 1;
      if (phase === 'not_ready') return { ok: false, status: 409, code: 'NOT_PAYABLE_YET' };
      return {
        ok: true,
        data: { amount: 250000, transfer_content: 'HRMSS42', qr_image_url: 'https://img.vietqr.io/image/a.png' },
      };
    },
    getBill: async () => {
      billCalls += 1;
      if (phase === 'not_ready') return { ok: false, status: 409, code: 'NOT_PAYABLE_YET' };
      if (phase === 'pending') return { ok: true, data: { payment_status: 'UNPAID', remaining_amount: 250000 } };
      return { ok: true, data: { payment_status: 'PAID', paid_amount: 250000 } };
    },
  });

  renderComponent({ requestId: 42, onPaid: () => { paidCount += 1; } });
  await flushMicrotasks();
  assert.equal(qrCalls, 1);
  assert.equal(billCalls, 1);

  // Đang dừng vì NOT_PAYABLE_YET -> không poll nữa
  t.mock.timers.tick(20000);
  await flushMicrotasks();
  assert.equal(billCalls, 1);

  // Server chuyển đơn sang bước thanh toán và phát socket request:status -> tự tạo QR và chạy lại vòng polling
  phase = 'pending';
  emitSocket('request:status', { request_id: 42, new_status: 'PAYMENT_PENDING' });
  await flushMicrotasks();
  assert.equal(qrCalls, 2, 'Socket đổi trạng thái phải tự tạo QR khi chưa có QR');
  assert.equal(billCalls, 2, 'Socket đổi trạng thái phải poll hoá đơn ngay');

  // Vòng polling tiếp tục tự chạy đều sau mỗi 5000ms
  t.mock.timers.tick(5000);
  await flushMicrotasks();
  assert.equal(billCalls, 3);
  t.mock.timers.tick(5000);
  await flushMicrotasks();
  assert.equal(billCalls, 4);

  // Thanh toán xong -> gọi onPaid đúng 1 lần và dừng hẳn polling
  phase = 'paid';
  t.mock.timers.tick(5000);
  await flushMicrotasks();
  assert.equal(billCalls, 5);
  assert.equal(paidCount, 1);

  t.mock.timers.tick(20000);
  await flushMicrotasks();
  assert.equal(billCalls, 5, 'Đã PAID phải dừng polling');
  unmountComponent();
});

test('APP3: bấm Thử lại chạy lại đầy đủ vòng polling (không dừng sau 1 lần)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let qrCalls = 0;
  let billCalls = 0;
  let paidCount = 0;
  let phase = 'not_ready';

  resetHarness({
    createVietQr: async () => {
      qrCalls += 1;
      if (phase === 'not_ready') return { ok: false, status: 409, code: 'NOT_PAYABLE_YET' };
      return {
        ok: true,
        data: { amount: 250000, transfer_content: 'HRMSS42', qr_image_url: 'https://img.vietqr.io/image/a.png' },
      };
    },
    getBill: async () => {
      billCalls += 1;
      if (phase === 'not_ready') return { ok: false, status: 409, code: 'NOT_PAYABLE_YET' };
      if (phase === 'pending') return { ok: true, data: { payment_status: 'UNPAID', remaining_amount: 250000 } };
      return { ok: true, data: { payment_status: 'PAID', paid_amount: 250000 } };
    },
  });

  renderComponent({ requestId: 42, onPaid: () => { paidCount += 1; } });
  await flushMicrotasks();
  assert.equal(billCalls, 1);

  // Render lại để lấy RetryButton đang hiển thị khi lỗi tạo QR, rồi bấm Thử lại khi server đã sẵn sàng
  phase = 'pending';
  const tree = renderComponent({ requestId: 42, onPaid: () => { paidCount += 1; } });
  const retryBtn = findNode(tree, (n) => typeof n.type === 'function' && n.type.name === 'RetryButton');
  assert.ok(retryBtn, 'Phải hiển thị nút Thử lại khi lỗi tạo QR');
  retryBtn.props.onPress();
  await flushMicrotasks();
  assert.equal(qrCalls, 2);
  assert.equal(billCalls, 2);

  // Sau lần bấm Thử lại, polling phải tiếp tục lặp lại nhiều nhịp
  t.mock.timers.tick(5000);
  await flushMicrotasks();
  assert.equal(billCalls, 3);
  t.mock.timers.tick(5000);
  await flushMicrotasks();
  assert.equal(billCalls, 4);

  phase = 'paid';
  t.mock.timers.tick(5000);
  await flushMicrotasks();
  assert.equal(billCalls, 5);
  assert.equal(paidCount, 1);
  unmountComponent();
});
