import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(
  `data:text/javascript,${encodeURIComponent(`
    import { existsSync, statSync } from 'node:fs';
    import path from 'node:path';
    import { fileURLToPath, pathToFileURL } from 'node:url';
    const isFile = (p) => { try { return existsSync(p) && statSync(p).isFile(); } catch { return false; } };
    export async function resolve(specifier, context, nextResolve) {
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
        const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
        if (!isFile(base) && isFile(base + '.js')) {
          return { url: pathToFileURL(base + '.js').href, shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    }
  `)}`,
  import.meta.url,
);

const {
  initSocket,
  reconnectSocket,
  disconnectSocket,
  subscribeSocketEvent,
  isSocketConnected,
  computeReconnectDelay,
} = await import('../src/services/socketService.js');

function createFakeIoFactory() {
  const sockets = [];
  const ioFactory = (_url, _opts) => {
    const handlers = new Map();
    const sock = {
      id: `sock-${sockets.length + 1}`,
      connected: false,
      active: true,
      connectCalls: 0,
      disconnectCalls: 0,
      emitted: [],
      on(evt, fn) {
        if (!handlers.has(evt)) handlers.set(evt, []);
        handlers.get(evt).push(fn);
      },
      emit(evt, payload, cb) {
        sock.emitted.push({ evt, payload, cb });
      },
      connect() {
        sock.connectCalls += 1;
        sock.active = true;
      },
      disconnect() {
        sock.disconnectCalls += 1;
        sock.connected = false;
        sock.active = false;
      },
      trigger(evt, ...args) {
        if (evt === 'connect') {
          sock.connected = true;
          sock.active = true;
        } else if (evt === 'disconnect') {
          sock.connected = false;
          if (args[0] === 'io server disconnect') sock.active = false;
        } else if (evt === 'connect_error') {
          sock.connected = false;
          if (args[0]?.data) sock.active = false;
        }
        (handlers.get(evt) || []).forEach((fn) => fn(...args));
      },
    };
    sockets.push(sock);
    return sock;
  };
  return { ioFactory, sockets };
}

test('computeReconnectDelay tăng theo hàm mũ 2s -> 4s -> 8s -> 16s -> tối đa 30s và có jitter', () => {
  const d0Low = computeReconnectDelay(0, 0, () => 0);
  const d0High = computeReconnectDelay(0, 0, () => 0.999);
  assert.ok(d0Low >= 1700 && d0Low <= 2000);
  assert.ok(d0High >= 2100 && d0High <= 2350);

  assert.equal(computeReconnectDelay(1, 0, () => 0.5), 4000);
  assert.equal(computeReconnectDelay(2, 0, () => 0.5), 8000);
  assert.equal(computeReconnectDelay(3, 0, () => 0.5), 16000);
  assert.equal(computeReconnectDelay(4, 0, () => 0.5), 30000);
  assert.equal(computeReconnectDelay(10, 0, () => 0.99), 30000);
});

test('APP1: gặp SERVICE_UNAVAILABLE (503) tự kết nối lại theo backoff 2s->4s->8s... và reset khi connect', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  disconnectSocket();
  const { ioFactory, sockets } = createFakeIoFactory();
  const authEvents = [];
  const offAuth = subscribeSocketEvent('auth_required', (e) => authEvents.push(e));

  try {
    initSocket(() => 'tok-1', { ioFactory, random: () => 0.5 });
    const sock = sockets[0];

    const err503 = Object.assign(new Error('Redis down'), { data: { code: 'SERVICE_UNAVAILABLE', status: 503 } });
    sock.trigger('connect_error', err503);
    assert.equal(authEvents.length, 0, '503 không được kích hoạt auth_required');
    assert.equal(sock.connectCalls, 0);

    // Lần 1: 2000ms (random = 0.5 -> hệ số 1.0)
    t.mock.timers.tick(1999);
    assert.equal(sock.connectCalls, 0);
    t.mock.timers.tick(1);
    assert.equal(sock.connectCalls, 1);

    // Vẫn 503 -> lần 2: 4000ms
    sock.trigger('connect_error', err503);
    t.mock.timers.tick(3999);
    assert.equal(sock.connectCalls, 1);
    t.mock.timers.tick(1);
    assert.equal(sock.connectCalls, 2);

    // Kết nối thành công -> reset số lần thử về 0
    sock.trigger('connect');
    assert.equal(isSocketConnected(), true);

    // Sau đó mất mạng và 503 lại -> quay lại bắt đầu từ 2000ms
    sock.trigger('disconnect', 'transport close');
    sock.trigger('connect_error', err503);
    t.mock.timers.tick(2000);
    assert.equal(sock.connectCalls, 3);
  } finally {
    offAuth();
    disconnectSocket();
  }
});

test('APP2: mọi mã lỗi xác thực lúc bắt tay (trừ 503/5xx) đều phát auth_required và có lịch kết nối dự phòng', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  disconnectSocket();
  const { ioFactory, sockets } = createFakeIoFactory();
  const authEvents = [];
  const offAuth = subscribeSocketEvent('auth_required', (e) => authEvents.push(e));

  try {
    initSocket(() => 'tok-old', { ioFactory, random: () => 0.5 });
    const sock = sockets[0];

    sock.trigger('connect_error', Object.assign(new Error('Expired'), { data: { code: 'TOKEN_EXPIRED' } }));
    assert.equal(authEvents.length, 1);
    assert.equal(authEvents[0].code, 'TOKEN_EXPIRED');

    // Giả lập refresh token thất bại tạm thời -> không ai gọi reconnectSocket -> lịch dự phòng vẫn tự thử lại sau >= 10s
    t.mock.timers.tick(9999);
    assert.equal(sock.connectCalls, 0);
    t.mock.timers.tick(1);
    assert.equal(sock.connectCalls, 1);

    // Lần kế gặp INVALID_TOKEN -> phát auth_required; lần này refresh thành công và gọi reconnectSocket() ngay
    sock.trigger('connect_error', Object.assign(new Error('Invalid'), { data: { code: 'INVALID_TOKEN', status: 401 } }));
    assert.equal(authEvents.length, 2);
    assert.equal(authEvents[1].code, 'INVALID_TOKEN');

    reconnectSocket();
    assert.equal(sock.connectCalls, 2);

    // Timer dự phòng đã bị hủy bởi reconnectSocket nên không gọi thừa thêm lần nữa
    t.mock.timers.tick(15000);
    assert.equal(sock.connectCalls, 2);
  } finally {
    offAuth();
    disconnectSocket();
  }
});

test('APP1: server ngắt kết nối (không kèm session:expired vs có session:expired) đều có cơ chế kết nối lại', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  disconnectSocket();
  const { ioFactory, sockets } = createFakeIoFactory();
  const authEvents = [];
  const offAuth = subscribeSocketEvent('auth_required', (e) => authEvents.push(e));

  try {
    initSocket(() => 'tok-1', { ioFactory, random: () => 0.5 });
    const sock = sockets[0];
    sock.trigger('connect');

    // Trường hợp 1: Redis lỗi > 5 phút, server ngắt không gửi session:expired -> không spam auth_required, tự kết nối lại sau 2s
    sock.trigger('disconnect', 'io server disconnect');
    assert.equal(authEvents.length, 0);
    t.mock.timers.tick(2000);
    assert.equal(sock.connectCalls, 1);

    // Kết nối lại được
    sock.trigger('connect');

    // Trường hợp 2: server gửi session:expired rồi ngắt -> phát auth_required và có lịch dự phòng nếu refresh lỗi
    sock.trigger('session:expired', { reason: 'REVOKED' });
    sock.trigger('disconnect', 'io server disconnect');
    assert.equal(authEvents.length, 1);
    assert.equal(authEvents[0].code, 'SESSION_EXPIRED');

    t.mock.timers.tick(10000);
    assert.equal(sock.connectCalls, 2);
  } finally {
    offAuth();
    disconnectSocket();
  }
});

test('Lỗi mạng thông thường (không có error.data, socket.active=true) không phát auth_required và không đặt timer trùng', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  disconnectSocket();
  const { ioFactory, sockets } = createFakeIoFactory();
  const authEvents = [];
  const offAuth = subscribeSocketEvent('auth_required', (e) => authEvents.push(e));

  try {
    initSocket(() => 'tok-1', { ioFactory, random: () => 0.5 });
    const sock = sockets[0];

    sock.trigger('connect_error', new Error('xhr poll error'));
    assert.equal(authEvents.length, 0);
    t.mock.timers.tick(35000);
    assert.equal(sock.connectCalls, 0);
  } finally {
    offAuth();
    disconnectSocket();
  }
});
