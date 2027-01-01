const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { readPrivateKey, signedHeaders } = require('../exness-partner');

// RFC 8032, test 1.
const SEED = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const PUBLIC = 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a';

test('reads the 128 hex characters Exness gives, and a PEM on one line', () => {
  const key = readPrivateKey(SEED + PUBLIC);
  assert.equal(crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'), PUBLIC);
  const pem = key.export({ format: 'pem', type: 'pkcs8' }).replace(/\n/g, '\\n');
  assert.ok(readPrivateKey(pem).equals(key));
});

test('signs the payload Exness expects', () => {
  const headers = signedHeaders('exnsk-1', SEED + PUBLIC, '/v1/x?a=1', 1773656070123);
  const payload = Buffer.from(headers['EXN-DATA'], 'base64url');
  assert.deepEqual(JSON.parse(payload), {
    api_key: 'exnsk-1',
    idempotency_key: '',
    timestamp: 1773656070123,
    sign_version: 1,
    method: 'GET',
    path: '/v1/x?a=1',
    body_hash: '47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU',
  });
  assert.ok(crypto.verify(null, payload, crypto.createPublicKey(readPrivateKey(SEED)), Buffer.from(headers['EXN-SIGN'], 'base64url')));
  assert.equal(headers['EXN-TIMESTAMP'], '1773656070123');
});
