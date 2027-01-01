const test = require('node:test');
const assert = require('node:assert/strict');
const { createExnessPartner } = require('../exness-partner');

function setup(body, { status = 200, ...options } = {}) {
  const calls = [];
  const partner = createExnessPartner({
    host: 'https://ap-test.example.com/',
    apiKey: ' key ',
    privateKey: 'secret',
    headersFor: (apiKey, privateKey, path, timestamp) => ({ signed: [apiKey, path, timestamp].join('|') }),
    request: async (url, init) => {
      calls.push({ url, init });
      return { ok: status < 300, status, json: async () => body };
    },
    now: () => 5,
    ...options,
  });
  return { partner, calls };
}

test('asks for one account and signs the exact path', async () => {
  const { partner, calls } = setup({ data: [{ client_account: '12345678' }], totals: {} });
  assert.equal(await partner.hasAccount('12345678'), true);
  const path = '/v1/partnership/reports/clients/accounts?client_account=12345678&limit=10&offset=0';
  assert.equal(calls[0].url, `https://ap-test.example.com${path}`);
  assert.equal(calls[0].init.headers.signed, `key|${path}|5`);
  assert.equal(calls[0].init.redirect, 'error');
});

test('no row, or the row of another account, is not ours', async () => {
  assert.equal(await setup({ data: [] }).partner.hasAccount('12345678'), false);
  assert.equal(await setup({ data: [{ client_account: '123456789' }] }).partner.hasAccount('12345678'), false);
});

test('an error or a strange answer throws, without the key', async () => {
  const refused = setup({ code: 1002, error_message: 'AUTH_PERMISSION_DENIED' }, { status: 403 });
  await assert.rejects(refused.partner.hasAccount('12345678'), (error) => /403 1002 AUTH_PERMISSION_DENIED/.test(error.message) && !/secret/.test(error.message));
  await assert.rejects(setup({ hello: 1 }).partner.hasAccount('12345678'));
});

test('is off until host, key and private key are there', async () => {
  for (const missing of [{ host: '' }, { apiKey: '' }, { privateKey: ' ' }, { host: 'a.com/path' }]) {
    const { partner, calls } = setup({}, missing);
    assert.equal(partner.isConfigured, false);
    await assert.rejects(partner.hasAccount('12345678'));
    assert.equal(calls.length, 0);
  }
});
