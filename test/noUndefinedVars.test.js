// Chặn lỗi "X is not defined" lúc chạy (03/12/2026: genderMap bị tách vào hàm phụ làm sập app sau đăng nhập).
// Không có ESLint nên tự dò: mọi tên biến được dùng phải được khai báo trong file hoặc là biến toàn cục.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');
const traverse = require('@babel/traverse').default;

// Biến toàn cục của React Native / trình duyệt mà app dùng (luôn được kiểm tra typeof trước khi gọi khi cần).
const EXTRA_GLOBALS = [
  '__DEV__', 'require', 'module', 'process', 'fetch', 'FormData', 'navigator', 'window', 'document',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'AbortController', 'URLSearchParams',
  'Blob', 'File', 'localStorage', 'sessionStorage', 'alert', 'atob', 'btoa', 'location', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame', 'structuredClone',
];
const GLOBALS = new Set([...Object.getOwnPropertyNames(globalThis), ...EXTRA_GLOBALS]);

const FILES = ['../src/context/AppContext.js', '../src/screens/home/HomeScreen.js'];

const undefinedNames = (rel) => {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const found = [];
  traverse(ast, {
    ReferencedIdentifier(p) {
      const { name } = p.node;
      if (p.scope.hasBinding(name) || GLOBALS.has(name)) return;
      if (p.isJSXIdentifier() && /^[a-z]/.test(name)) return; // thẻ HTML thường
      found.push(`${name} (dòng ${p.node.loc.start.line})`);
    },
  });
  return found;
};

for (const rel of FILES) {
  test(`không dùng biến chưa khai báo: ${rel.replace('../', '')}`, () => {
    assert.deepEqual(undefinedNames(rel), []);
  });
}
