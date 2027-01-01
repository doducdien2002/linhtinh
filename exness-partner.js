// Asks Exness whether an MT5 account was opened under our partner account:
// Partnership API, report "Client accounts" (https://www.exness-api.com).
// Needs a key with the scope Partnership > Read-only, from the environment:
//   EXNESS_API_HOST     hostname under DNS Hostnames in API Management
//   EXNESS_API_KEY      the key's identifier
//   EXNESS_PRIVATE_KEY  its private signing key: the 128 hex characters Exness
//                       gives, or a PEM
// Server only: listed in blockedFileNames of server.js.
const ACCOUNTS_PATH = '/v1/partnership/reports/clients/accounts';
const PKCS8_ED25519 = '302e020100300506032b657004220420'; // what comes before the 32-byte seed

function readPrivateKey(text) {
  const { createPrivateKey } = require('node:crypto');
  const value = String(text).trim();
  if (/^([0-9a-f]{64}|[0-9a-f]{128})$/i.test(value)) {
    return createPrivateKey({ key: Buffer.from(PKCS8_ED25519 + value.slice(0, 64), 'hex'), format: 'der', type: 'pkcs8' });
  }
  return createPrivateKey(value.replace(/\\n/g, '\n')); // a PEM kept on one line
}

// The headers of a GET request, `path` with its query exactly as it is sent.
function signedHeaders(apiKey, privateKey, path, timestamp) {
  const { createHash, sign } = require('node:crypto');
  const payload = Buffer.from(JSON.stringify({
    api_key: apiKey,
    idempotency_key: '',
    timestamp,
    sign_version: 1,
    method: 'GET',
    path,
    body_hash: createHash('sha256').update('').digest('base64url'),
  }));
  return {
    'EXN-API-KEY': apiKey,
    'EXN-TIMESTAMP': String(timestamp),
    'EXN-SIGN-VERSION': '1',
    'EXN-DATA': payload.toString('base64url'),
    'EXN-SIGN': sign(null, payload, readPrivateKey(privateKey)).toString('base64url'),
  };
}

function createExnessPartner({
  host = '', apiKey = '', privateKey = '', request = fetch, headersFor = signedHeaders, now = Date.now, timeoutMs = 8000,
}) {
  const hostName = String(host).trim().replace(/^https:\/\//, '').replace(/\/+$/, '');
  const key = String(apiKey).trim();
  const isConfigured = /^[\w.-]+$/.test(hostName) && Boolean(key && String(privateKey).trim());

  // Is this MT5 account one of our clients'? Throws when Exness gave no answer.
  async function hasAccount(id) {
    if (!isConfigured) throw new Error('Chưa cấu hình API Exness.');
    const path = `${ACCOUNTS_PATH}?client_account=${encodeURIComponent(id)}&limit=10&offset=0`;
    const response = await request(`https://${hostName}${path}`, {
      headers: { ...headersFor(key, privateKey, path, now()), 'User-Agent': 'generic-client' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(body?.data)) {
      // For the admin and the log: never the key or the signature.
      throw new Error(`Exness trả lời ${response.status} ${body?.code ?? ''} ${body?.error_message || body?.message || ''}`.trim());
    }
    return body.data.some((row) => String(row.client_account) === id);
  }

  return { isConfigured, hasAccount };
}

module.exports = { createExnessPartner, readPrivateKey, signedHeaders };
