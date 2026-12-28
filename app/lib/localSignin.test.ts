import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isLocalSigninEnabled, isLoopbackRequest } from './localSignin';

const makeEnv = (overrides: Record<string, string | undefined> = {}) => ({
  NODE_ENV: 'development',
  LOCAL_DATA_DIR: '.local-data',
  LOCAL_SIGNIN: '1',
  ...overrides,
});

describe('isLocalSigninEnabled', () => {
  it('is on for a local development server that asks for it', () => {
    assert.equal(isLocalSigninEnabled(makeEnv()), true);
  });

  it('is off on Vercel', () => {
    assert.equal(isLocalSigninEnabled(makeEnv({ VERCEL: '1' })), false);
  });

  it('is off in a production build', () => {
    const env = makeEnv({ NODE_ENV: 'production' });
    assert.equal(isLocalSigninEnabled(env), false);
  });

  it('is off without NODE_ENV', () => {
    const env = makeEnv({ NODE_ENV: undefined });
    assert.equal(isLocalSigninEnabled(env), false);
  });

  it('is off without a local data folder', () => {
    const env = makeEnv({ LOCAL_DATA_DIR: '' });
    assert.equal(isLocalSigninEnabled(env), false);
  });

  it('is off unless LOCAL_SIGNIN is set', () => {
    const env = makeEnv({ LOCAL_SIGNIN: undefined });
    assert.equal(isLocalSigninEnabled(env), false);
  });

  it('is off when LOCAL_SIGNIN is not 1', () => {
    const env = makeEnv({ LOCAL_SIGNIN: '0' });
    assert.equal(isLocalSigninEnabled(env), false);
  });
});

describe('isLoopbackRequest', () => {
  const accepts = (headers: Record<string, string>) =>
    isLoopbackRequest(new Headers(headers));

  it('accepts the names of this computer, with or without a port', () => {
    for (const host of ['localhost:3000', '127.0.0.1', '[::1]:3000']) {
      assert.equal(accepts({ host }), true, host);
    }
  });

  it('refuses another host', () => {
    for (const host of [
      'evil.example:3000',
      '192.168.1.10:3000',
      'localhost.evil.example',
      'localhost@evil.example',
    ]) {
      assert.equal(accepts({ host }), false, host);
    }
  });

  it('refuses a request without a host', () => {
    assert.equal(accepts({}), false);
  });

  it('refuses another forwarded host', () => {
    const headers = {
      host: 'localhost:3000',
      'x-forwarded-host': 'evil.example',
    };
    assert.equal(accepts(headers), false);
  });
});
