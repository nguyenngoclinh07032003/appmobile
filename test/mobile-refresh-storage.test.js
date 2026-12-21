// TC-SEC-038: Mobile refresh token storage (Android runtime check)
// Verifies that on Platform.OS === 'android', authTokens stores refresh tokens
// ONLY in expo-secure-store and NEVER in AsyncStorage or general storage.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

test('TC-SEC-038: On Android, refresh token is stored exclusively in SecureStore, never AsyncStorage', async () => {
  const cwd = new URL('..', import.meta.url);
  // Register a lightweight ESM hook in a child process that provides Android Platform.OS,
  // an in-memory spy SecureStore, and an in-memory spy AsyncStorage, then executes the
  // real src/services/api.js and src/services/storage.js modules.
  const loaderSource = `
    import { existsSync } from 'node:fs';
    import path from 'node:path';
    import { fileURLToPath, pathToFileURL } from 'node:url';
    export async function resolve(specifier, context, nextResolve) {
      if (specifier === 'react-native') return { url: 'mock:react-native', shortCircuit: true };
      if (specifier === 'expo-secure-store') return { url: 'mock:expo-secure-store', shortCircuit: true };
      if (specifier === '@react-native-async-storage/async-storage') return { url: 'mock:async-storage', shortCircuit: true };
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
        const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
        if (!existsSync(base) && existsSync(base + '.js')) {
          return { url: pathToFileURL(base + '.js').href, shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    }
    export async function load(url, context, nextLoad) {
      if (url === 'mock:react-native') {
        return { format: 'module', shortCircuit: true, source: 'export const Platform = { OS: "android" };' };
      }
      if (url === 'mock:expo-secure-store') {
        return {
          format: 'module',
          shortCircuit: true,
          source: \`
            globalThis.__SECURE_STORE__ = new Map();
            export async function setItemAsync(k, v) { globalThis.__SECURE_STORE__.set(k, v); }
            export async function getItemAsync(k) { return globalThis.__SECURE_STORE__.get(k) ?? null; }
            export async function deleteItemAsync(k) { globalThis.__SECURE_STORE__.delete(k); }
          \`,
        };
      }
      if (url === 'mock:async-storage') {
        return {
          format: 'module',
          shortCircuit: true,
          source: \`
            globalThis.__ASYNC_STORAGE__ = new Map();
            export default {
              async setItem(k, v) { globalThis.__ASYNC_STORAGE__.set(k, v); },
              async getItem(k) { return globalThis.__ASYNC_STORAGE__.get(k) ?? null; },
              async removeItem(k) { globalThis.__ASYNC_STORAGE__.delete(k); },
            };
          \`,
        };
      }
      return nextLoad(url, context);
    }
  `;

  const script = `
    import { register } from 'node:module';
    const loaderUrl = 'data:text/javascript;base64,' + Buffer.from(${JSON.stringify(loaderSource)}).toString('base64');
    register(loaderUrl);

    const { authTokens } = await import('./src/services/api.js');
    const { APP_CONFIG } = await import('./src/constants/config.js');
    await import('./src/services/storage.js');

    const fakeRefresh = 'f'.repeat(64);
    authTokens.setRefresh(fakeRefresh);
    const restored = await authTokens.restore();

    const secureEntries = Object.fromEntries(globalThis.__SECURE_STORE__.entries());
    const asyncEntries = Object.fromEntries(globalThis.__ASYNC_STORAGE__.entries());

    authTokens.clear();
    await authTokens.restore();
    const afterClearSecure = Object.fromEntries(globalThis.__SECURE_STORE__.entries());

    console.log(JSON.stringify({
      key: APP_CONFIG.refreshTokenStorageKey,
      restored,
      inMemory: authTokens.getRefresh(),
      secureEntries,
      asyncEntries,
      afterClearSecure,
    }));
  `;

  const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '-e', script], { cwd });
  const result = JSON.parse(stdout.trim());

  assert.equal(result.restored, true, 'restore() must find saved token in SecureStore');
  assert.equal(result.secureEntries[result.key], 'f'.repeat(64), 'Refresh token must be persisted in SecureStore');
  assert.equal(Object.keys(result.asyncEntries).length, 0, 'AsyncStorage must NOT contain refresh token');
  assert.equal(Object.keys(result.afterClearSecure).length, 0, 'clear() must remove refresh token from SecureStore');
  assert.equal(result.inMemory, null);
});
