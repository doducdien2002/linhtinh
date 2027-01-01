const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tv } = require('tradingview-api-adapter');
const { computeLevels, computeSessionLevels, computeIndicators, computeRtZones, computeTrendStructure } = require('./indicator-engine');
const { RT_FRAME, RT_TREND_FRAME, decideRtOrder, rtOrderMessage, rtTrend, createRtWatcher } = require('./rt-alerts');
const { answeredOrderPost, createRtJournal, orderCard, orderPostId, resultPostId } = require('./rt-journal');
const { rebuildOrders } = require('./rt-rebuild');
const { createAvatars } = require('./avatars');
const { cleanOrder, manualOrderMessage } = require('./manual-orders');
const { createProfileService } = require('./volume-profile');
const {
  advanceSignal, mergeSignalProgress, monitorStart, normalizeTpHits, signalResultPips, signalTargets, tradeLevels,
} = require('./signal-outcome');
const { lessonsFor, canHearAudio } = require('./learn-access');
const symbolCatalog = require('./symbol-catalog');
const { clientScript } = require('./client-code');
const { addSession, revokeSession, revokeUserSessions } = require('./auth-sessions');
const { accessState, createMt5Access, lockUser, unlockUser } = require('./mt5-access');
const { createExnessPartner } = require('./exness-partner');
const { cleanPost, createFeed, createRateLimit, viewPost } = require('./signal-feed');

const root = __dirname;
const port = Number(process.env.PORT || 8097);
const host = process.env.HOST || '0.0.0.0';
const telegramConfigPath = path.join(root, 'telegram.config.json');
const authStorePath = path.join(root, 'auth.store.json');
const firebaseServiceAccountPath = path.join(root, 'firebase.service-account.json');
const sessionTtlMs = 1000 * 60 * 60 * 24 * 14;
const isProduction = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
const loginAttempts = new Map();
const telegramDeliveryPending = new Map();
let firestore = null;
let firestoreInitErrorShown = false;
let signalMonitorRunning = false;
let authStoreCache = null;
let authStoreCacheAt = 0;
const deviceCache = new Map();
const priceCache = new Map();
const proxyResponseCache = new Map();
const priceStreams = new Map();
const tradingViewStreams = new Map();
let tradingViewClient = null;
const runtimeCollectionName = process.env.FIRESTORE_RUNTIME_COLLECTION || 'craziiRuntime';
const authStoreDocName = process.env.FIRESTORE_AUTH_DOC || 'authStore';
const devicesCollectionName = process.env.FIRESTORE_DEVICES_COLLECTION || 'craziiDevices';
const telegramDeliveriesCollectionName = process.env.FIRESTORE_DELIVERIES_COLLECTION || 'telegramDeliveries';
const telegramSignalsCollectionName = process.env.FIRESTORE_SIGNALS_COLLECTION || 'telegramSignals';
const pushSubscriptionsCollectionName = process.env.FIRESTORE_PUSH_SUBSCRIPTIONS_COLLECTION || 'craziiPushSubscriptions';
const pushDeliveriesCollectionName = process.env.FIRESTORE_PUSH_DELIVERIES_COLLECTION || 'craziiPushDeliveries';
const priceAlertsCollectionName = process.env.FIRESTORE_PRICE_ALERTS_COLLECTION || 'craziiPriceAlerts';
const signalAlertPrefsCollectionName = process.env.FIRESTORE_SIGNAL_ALERT_PREFS_COLLECTION || 'craziiSignalAlertPrefs';
const signalBroadcastsCollectionName = process.env.FIRESTORE_SIGNAL_BROADCASTS_COLLECTION || 'craziiSignalBroadcasts';
const authCacheTtlMs = Number(process.env.AUTH_CACHE_TTL_MS || 5000);
// Google sign-in (Google Identity Services). Create an OAuth client of type
// "Web application" in Google Cloud Console, add the site's origin to
// "Authorized JavaScript origins", and put its client id here.
const googleClientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
// Self sign-up with username + password. New accounts wait for an admin.
const registrationOpen = process.env.AUTH_REGISTRATION !== 'off';
const deviceWriteIntervalMs = Number(process.env.DEVICE_WRITE_INTERVAL_MS || 300000);
const realtimePricePollMs = Math.max(Number(process.env.REALTIME_PRICE_POLL_MS || 60_000), 2_000);
const priceCacheTtlMs = Math.max(Number(process.env.PRICE_CACHE_TTL_MS || realtimePricePollMs - 1000), 5_000);
const signalMonitorIntervalMs = Math.max(Number(process.env.SIGNAL_MONITOR_MS || 60_000), 10_000);
const signalNumberTimeZone = process.env.SIGNAL_NUMBER_TIME_ZONE || 'Asia/Ho_Chi_Minh';
const signalNumberScope = process.env.SIGNAL_NUMBER_SCOPE || 'global';
const apiLimitCooldownMs = Math.max(Number(process.env.TWELVEDATA_LIMIT_COOLDOWN_MS || 60 * 60_000), 60_000);
const proxyDailyCacheTtlMs = Math.max(Number(process.env.PROXY_DAILY_CACHE_TTL_MS || 15 * 60_000), 60_000);
const marketApiKeys = [
  ...(process.env.MARKET_API_KEYS || '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean),
  
].filter((key, index, all) => all.indexOf(key) === index);
const priceFetchPending = new Map();
const apiLimitCooldowns = new Map();
const blockedFileNames = new Set([
  'server.js',
  'local-firestore.js',
  'indicator-engine.js',
  'smc-engine.js',
  'volume-profile.js',
  'signal-outcome.js',
  'learn-access.js',
  'rt-alerts.js',
  'rt-journal.js',
  'rt-rebuild.js',
  'avatars.js',
  'manual-orders.js',
  'client-code.js',
  'signal-feed.js',
  'auth-sessions.js',
  'mt5-access.js',
  'exness-partner.js',
  'package.json',
  'package-lock.json',
  '.env',
  '.env.local',
  'auth.store.json',
  'telegram.config.json',
  'telegram.delivery.store.json',
  'telegram.signals.store.json',
  'firebase.service-account.json',
  'devices.store.json',
]);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};
const servableExtensions = new Set(['.html', '.css', '.js', '.svg', '.png', '.ico', '.webmanifest', '.woff2']);

function securityHeaders(type) {
  const headers = {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    // Google sign-in opens a popup that must be able to message back.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Origin-Agent-Cluster': '?1',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' https://cdn.jsdelivr.net https://accounts.google.com/gsi/client",
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
      "img-src 'self' data: https://*.googleusercontent.com",
      "media-src 'self' blob:",
      "frame-src https://accounts.google.com/gsi/ https://www.youtube-nocookie.com",
      "connect-src 'self' https://api.telegram.org https://accounts.google.com/gsi/",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  };
  if (isProduction) headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return headers;
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    ...securityHeaders(type),
  });
  res.end(body);
}

function readTelegramConfig() {
  try {
    if (!fs.existsSync(telegramConfigPath)) return {};
    return JSON.parse(fs.readFileSync(telegramConfigPath, 'utf8'));
  } catch (error) {
    console.warn(`Telegram config error: ${error.message}`);
    return {};
  }
}

function firebaseConfigError() {
  return 'Firebase server is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_SERVICE_ACCOUNT_BASE64, GOOGLE_APPLICATION_CREDENTIALS, firebase.service-account.json, or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY.';
}

function readFirebaseServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const decoded = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8');
    return JSON.parse(decoded);
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    return JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
  }

  if (fs.existsSync(firebaseServiceAccountPath)) {
    return JSON.parse(fs.readFileSync(firebaseServiceAccountPath, 'utf8'));
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

function getFirestore() {
  if (firestore) return firestore;

  try {
    const admin = require('firebase-admin');
    const getApps = typeof admin.getApps === 'function'
      ? admin.getApps
      : () => (Array.isArray(admin.apps) ? admin.apps : []);

    if (!getApps().length) {
      const serviceAccount = readFirebaseServiceAccount();
      if (!serviceAccount && !isProduction) {
        // Dev machine without Firebase credentials: keep data in a local file.
        const { createLocalFirestore } = require('./local-firestore');
        firestore = createLocalFirestore(path.join(root, 'local-firestore.store.json'));
        console.warn('Firebase not configured: using local-firestore.store.json (dev only). Login: admin / ' + (process.env.CRAZII_ADMIN_PASSWORD ? '$CRAZII_ADMIN_PASSWORD' : 'admin123'));
        return firestore;
      }
      if (!serviceAccount) {
        if (!firestoreInitErrorShown) {
          console.error(firebaseConfigError());
          firestoreInitErrorShown = true;
        }
        return null;
      }
      const cert = admin.credential?.cert
        ? admin.credential.cert(serviceAccount)
        : admin.cert(serviceAccount);
      admin.initializeApp({ credential: cert });
    }

    firestore = typeof admin.firestore === 'function'
      ? admin.firestore()
      : require('firebase-admin/firestore').getFirestore();
    return firestore;
  } catch (error) {
    if (!firestoreInitErrorShown) {
      console.error(`Firebase Admin initialization failed: ${error.message}`);
      firestoreInitErrorShown = true;
    }
    return null;
  }
}

function requireFirestore() {
  const db = getFirestore();
  if (!db) throw sessionError(503, firebaseConfigError(), 'firebase_required');
  return db;
}

function runtimeDoc(name) {
  return requireFirestore().collection(runtimeCollectionName).doc(name);
}

function readJsonBody(req, maxBytes = 20000) {
  return new Promise((resolve, reject) => {
    let body = '';
    // Decode across chunks: a Vietnamese letter can be split between two.
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > maxBytes) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sameOriginRequest(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const hostHeader = String(req.headers.host || '').toLowerCase();
    return originUrl.host.toLowerCase() === hostHeader;
  } catch (error) {
    return false;
  }
}

function rejectCrossOrigin(req, res) {
  if (sameOriginRequest(req)) return false;
  sendJson(res, 403, { ok: false, error: 'Cross-origin request blocked.' });
  return true;
}

function sendJson(res, status, payload) {
  send(res, status, JSON.stringify(payload), 'application/json; charset=utf-8');
}

function nowIso() {
  return new Date().toISOString();
}

function createId(prefix) {
  return `${prefix}_${crypto.randomBytes(18).toString('hex')}`;
}

function requireInitialAdminPassword() {
  const password = process.env.CRAZII_ADMIN_PASSWORD;
  if (isProduction && (!password || password.length < 12)) {
    throw new Error('Set CRAZII_ADMIN_PASSWORD with at least 12 characters before first deploy.');
  }
  return password || 'admin123';
}

function validatePassword(password) {
  const value = String(password || '');
  if (value.length < 12 || value.length > 200) {
    throw sessionError(400, 'Mật khẩu cần từ 12 đến 200 ký tự.');
  }
  return value;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 32, 'sha256').toString('hex');
  return { salt, hash };
}

function verifyPassword(password, user) {
  if (!user?.passwordSalt || !user?.passwordHash) return false;
  const { hash } = hashPassword(password, user.passwordSalt);
  const expected = Buffer.from(user.passwordHash, 'hex');
  const actual = Buffer.from(hash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function defaultAuthStore() {
  const password = hashPassword(requireInitialAdminPassword());
  const createdAt = nowIso();
  return {
    version: 1,
    createdAt,
    updatedAt: createdAt,
    users: [{
      id: createId('user'),
      username: 'admin',
      displayName: 'Admin',
      role: 'admin',
      enabled: true,
      passwordSalt: password.salt,
      passwordHash: password.hash,
      activeSessionId: '',
      activeDeviceId: '',
      activeDeviceName: '',
      activeIp: '',
      activeUserAgent: '',
      activeAt: '',
      createdAt,
      loginCount: 0,
    }],
    sessions: [],
  };
}

function normalizeAuthStore(store) {
  const normalized = store && typeof store === 'object' ? store : {};
  normalized.version = normalized.version || 1;
  normalized.createdAt = normalized.createdAt || nowIso();
  normalized.updatedAt = normalized.updatedAt || normalized.createdAt;
  normalized.users = Array.isArray(normalized.users) ? normalized.users : [];
  normalized.sessions = Array.isArray(normalized.sessions) ? normalized.sessions : [];
  return normalized;
}

async function requireAuthenticatedRequest(req, res) {
  if (rejectCrossOrigin(req, res)) return null;
  try {
    const sessionId = String(req.headers['x-session-id'] || requestQueryValue(req, 'sessionId') || '').trim();
    if (!sessionId) throw sessionError(401, 'Vui lòng đăng nhập để sử dụng dữ liệu thị trường.', 'missing_session');
    const store = await loadAuthStore();
    return await resolveSession(store, { sessionId }, req);
  } catch (error) {
    if (!error.status) console.warn(`Auth check failed (server side): ${error.message}`);
    sendJson(res, authFailureStatus(error), {
      ok: false,
      error: error.status ? error.message : 'Máy chủ đang bận, thử lại sau giây lát.',
      reason: authFailureReason(error, 'unauthorized'),
    });
    return null;
  }
}

// Market data is public (guests can watch the chart). A session, when sent
// and still valid, identifies a member; otherwise the request is a guest's.
async function optionalAuthenticatedRequest(req) {
  const sessionId = String(req.headers['x-session-id'] || requestQueryValue(req, 'sessionId') || '').trim();
  if (!sessionId) return null;
  try {
    return await resolveSession(await loadAuthStore(), { sessionId }, req);
  } catch (error) {
    return null;
  }
}

// Guests share no account, so each IP gets a modest budget of market-data
// requests (a chart load is ~3 requests, then it lives on the WebSocket).
const guestRequestWindowMs = 60000;
const guestRequestLimit = 90;
const guestRequestLog = new Map();

function guestRateLimited(req) {
  const ip = requestIp(req) || 'unknown';
  const now = Date.now();
  const entry = guestRequestLog.get(ip);
  if (!entry || now - entry.start > guestRequestWindowMs) {
    guestRequestLog.set(ip, { start: now, count: 1 });
    if (guestRequestLog.size > 5000) {
      for (const [key, value] of guestRequestLog) {
        if (now - value.start > guestRequestWindowMs) guestRequestLog.delete(key);
      }
    }
    return false;
  }
  entry.count += 1;
  return entry.count > guestRequestLimit;
}

function loadLegacyAuthStore() {
  try {
    if (!fs.existsSync(authStorePath)) return null;
    const store = JSON.parse(fs.readFileSync(authStorePath, 'utf8'));
    return normalizeAuthStore(store);
  } catch (error) {
    console.warn(`Legacy auth store migration skipped: ${error.message}`);
    return null;
  }
}

async function loadAuthStore() {
  if (authStoreCache && Date.now() - authStoreCacheAt < authCacheTtlMs) {
    return authStoreCache;
  }

  const ref = runtimeDoc(authStoreDocName);
  const snapshot = await ref.get();
  if (snapshot.exists) {
    authStoreCache = normalizeAuthStore(snapshot.data());
    authStoreCacheAt = Date.now();
    return authStoreCache;
  }

  const store = loadLegacyAuthStore() || defaultAuthStore();
  await saveAuthStore(store);
  return store;
}

async function saveAuthStore(store) {
  store.updatedAt = nowIso();
  authStoreCache = store;
  authStoreCacheAt = Date.now();
  await runtimeDoc(authStoreDocName).set(store, { merge: false });
}

// Three tiers: a guest (no account) and an ordinary member only see the live
// price chart; a VIP member (granted by an admin) gets every signal tool and
// the course. Admins are always VIP.
function hasVip(user) {
  return user?.role === 'admin' || user?.vip === true;
}

function vipRequiredError() {
  return sessionError(403, 'Tính năng dành cho thành viên VIP.', 'vip_required');
}

// The whole course is for VIP members and accounts granted it; every other
// signed-in member can open the free lessons (see learn-access.js).
function hasCourseAccess(user) {
  return hasVip(user) || user?.courseAccess === true;
}

// lessons.json is read once and again only when the file changes.
let lessonsCache = { mtimeMs: 0, data: null };
async function loadLessons() {
  const file = path.join(root, 'learn', 'lessons.json');
  const { mtimeMs } = await fs.promises.stat(file);
  if (!lessonsCache.data || lessonsCache.mtimeMs !== mtimeMs) {
    lessonsCache = { mtimeMs, data: JSON.parse(await fs.promises.readFile(file, 'utf8')) };
  }
  return lessonsCache.data;
}

function sanitizeUser(user, includeAdminFields = false) {
  const safeUser = {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role || 'user',
    enabled: user.enabled !== false,
    status: userStatus(user),
    email: user.email || '',
    provider: user.googleSub ? 'google' : 'password',
    courseAccess: hasCourseAccess(user),
    vip: hasVip(user),
  };

  if (!includeAdminFields) return safeUser;

  return {
    ...safeUser,
    vipGranted: user.vip === true,
    courseGranted: user.courseAccess === true,
    activeSessionId: user.activeSessionId || '',
    activeDeviceId: user.activeDeviceId || '',
    activeDeviceName: user.activeDeviceName || '',
    activeIp: user.activeIp || '',
    activeUserAgent: user.activeUserAgent || '',
    activeAt: user.activeAt || '',
    createdAt: user.createdAt || '',
    loginCount: Number(user.loginCount || 0),
    contact: user.contact || '',
    signupIp: user.signupIp || '',
    approvedAt: user.approvedAt || '',
    mt5Id: user.mt5Id || '',
    lockKind: user.lockKind || '',
  };
}

function sanitizeSession(session, store) {
  const user = store.users.find((item) => item.id === session.userId);
  return {
    id: session.id,
    userId: session.userId,
    username: user?.username || '',
    deviceId: session.deviceId || '',
    deviceName: session.deviceName || '',
    ip: session.ip || '',
    userAgent: session.userAgent || '',
    createdAt: session.createdAt || '',
    lastSeenAt: session.lastSeenAt || '',
    expiresAt: session.expiresAt || '',
    revokedAt: session.revokedAt || '',
    revokedReason: session.revokedReason || '',
  };
}

// 'active' | 'pending' (signed up, has not given an MT5 ID yet) | 'rejected'.
// Accounts created before this field existed are active.
function userStatus(user) {
  return user?.status || 'active';
}

// Why an account cannot be used now, null when it can (see mt5-access.js).
// 'mt5_required' makes the site ask for an MT5 ID (mt5-gate.js).
function accessProblem(user) {
  const state = accessState(user);
  if (state === 'open') return null;
  if (state === 'locked') return sessionError(403, 'ID MT5 không hợp lệ.', 'mt5_required');
  if (state === 'new') return sessionError(403, 'Nhập ID MT5 để sử dụng.', 'mt5_required');
  return userStatus(user) === 'rejected'
    ? sessionError(403, 'Tài khoản đã bị admin từ chối.', 'rejected')
    : sessionError(403, 'Tài khoản đã bị khóa.', 'disabled');
}

function newUserRecord(fields) {
  return {
    id: createId('user'),
    username: '',
    displayName: '',
    role: 'user',
    enabled: true,
    status: 'active',
    email: '',
    googleSub: '',
    passwordSalt: '',
    passwordHash: '',
    activeSessionId: '',
    activeDeviceId: '',
    activeDeviceName: '',
    activeIp: '',
    activeUserAgent: '',
    activeAt: '',
    createdAt: nowIso(),
    loginCount: 0,
    ...fields,
  };
}

function findUserByUsername(store, username) {
  const normalized = String(username || '').trim().toLowerCase();
  return store.users.find((user) => user.username.toLowerCase() === normalized);
}

function requestIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}

function requestQueryValue(req, key) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
    return url.searchParams.get(key) || '';
  } catch (error) {
    return '';
  }
}

// --- DEVICE MANAGEMENT -------------------------------------------------
// Every request is attributed to a "device". If the client sends an
// `x-device-id` header (recommended: a random id the frontend generates
// once and stores locally) that id is used. Otherwise we fall back to a
// fingerprint derived from IP + User-Agent, so blocking still works even
// without any frontend changes (though a shared IP/browser will then
// share one fingerprint).
//
// Device state is stored in Firestore so Render remains authoritative even
// when the browser/computer that opened the chart is offline.
function normalizeDeviceId(value) {
  const id = String(value || '').trim().slice(0, 120);
  return id.replace(/[\/\\#?\[\]]/g, '_');
}

function deviceFingerprint(req) {
  const headerId = normalizeDeviceId(req.headers['x-device-id'] || requestQueryValue(req, 'deviceId'));
  if (headerId) return headerId;
  const ip = requestIp(req);
  const ua = String(req.headers['user-agent'] || '');
  return `fp_${crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 32)}`;
}

function deviceDoc(deviceId) {
  return requireFirestore().collection(devicesCollectionName).doc(normalizeDeviceId(deviceId));
}

async function touchDevice(req) {
  const id = deviceFingerprint(req);
  const now = nowIso();
  const headerName = String(req.headers['x-device-name'] || requestQueryValue(req, 'deviceName') || '').trim().slice(0, 80);
  const cached = deviceCache.get(id);
  if (cached) {
    const cachedDevice = cached.device;
    cachedDevice.lastSeenAt = now;
    cachedDevice.lastIp = requestIp(req);
    cachedDevice.lastUserAgent = String(req.headers['user-agent'] || '').slice(0, 220);
    cachedDevice.lastPath = req.url ? String(req.url).split('?')[0].slice(0, 200) : '';
    cachedDevice.requestCount = Number(cachedDevice.requestCount || 0) + 1;
    if (headerName) cachedDevice.deviceName = headerName;
    if (Date.now() - cached.wroteAt >= deviceWriteIntervalMs) {
      await deviceDoc(id).set(cachedDevice, { merge: true });
      cached.wroteAt = Date.now();
    }
    return cachedDevice;
  }

  const ref = deviceDoc(id);
  const snapshot = await ref.get();
  const existing = snapshot.exists ? snapshot.data() : {
    id,
    deviceName: headerName || '',
    firstSeenAt: now,
    requestCount: 0,
    blocked: false,
    blockedAt: '',
    note: '',
  };
  const updates = {
    ...existing,
    id,
    lastSeenAt: now,
    lastIp: requestIp(req),
    lastUserAgent: String(req.headers['user-agent'] || '').slice(0, 220),
    lastPath: req.url ? String(req.url).split('?')[0].slice(0, 200) : '',
    requestCount: Number(existing.requestCount || 0) + 1,
    deviceName: headerName || existing.deviceName || '',
    blocked: existing.blocked === true,
    blockedAt: existing.blockedAt || '',
    note: String(existing.note || '').slice(0, 240),
  };
  if (!snapshot.exists || Date.now() - new Date(existing.lastSeenAt || 0).getTime() >= deviceWriteIntervalMs) {
    await ref.set(updates, { merge: true });
  }
  deviceCache.set(id, { device: updates, wroteAt: Date.now() });
  return updates;
}

// Called once at the very top of every request. Returns true if the
// request was blocked (response already sent) and the caller must stop.
async function enforceDeviceGate(req, res) {
  const device = await touchDevice(req);
  if (device.blocked) {
    sendJson(res, 403, {
      ok: false,
      error: 'Thiết bị này đã bị chặn truy cập.',
      reason: 'device_blocked',
    });
    return true;
  }
  return false;
}

async function listDevices() {
  const snapshot = await requireFirestore().collection(devicesCollectionName).get();
  return snapshot.docs
    .map((document) => ({ id: document.id, ...document.data() }))
    .sort((left, right) => String(right.lastSeenAt || '').localeCompare(String(left.lastSeenAt || '')));
}

async function getDeviceOrThrow(deviceId) {
  const ref = deviceDoc(deviceId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw sessionError(404, 'Không tìm thấy thiết bị.');
  return { ref, device: { id: snapshot.id, ...snapshot.data() } };
}

async function blockDevice(deviceId) {
  const { ref, device } = await getDeviceOrThrow(deviceId);
  Object.assign(device, { blocked: true, blockedAt: nowIso() });
  await ref.set(device, { merge: true });
  deviceCache.set(device.id, { device, wroteAt: Date.now() });
  return device;
}

async function unblockDevice(deviceId) {
  const { ref, device } = await getDeviceOrThrow(deviceId);
  Object.assign(device, { blocked: false, blockedAt: '' });
  await ref.set(device, { merge: true });
  deviceCache.set(device.id, { device, wroteAt: Date.now() });
  return device;
}

async function deleteDevice(deviceId) {
  const { ref } = await getDeviceOrThrow(deviceId);
  await ref.delete();
  deviceCache.delete(normalizeDeviceId(deviceId));
}

async function setDeviceNote(deviceId, note) {
  const { ref, device } = await getDeviceOrThrow(deviceId);
  device.note = String(note || '').trim().slice(0, 240);
  await ref.set({ note: device.note }, { merge: true });
  deviceCache.set(device.id, { device, wroteAt: Date.now() });
  return device;
}
// -------------------------------------------------------------------------

function loginAttemptKey(req, username) {
  return `${requestIp(req)}:${String(username || '').trim().toLowerCase()}`;
}

function isLoginBlocked(key) {
  const attempt = loginAttempts.get(key);
  if (!attempt) return false;
  if (!attempt.blockedUntil) return false;
  if (Date.now() > attempt.blockedUntil) {
    loginAttempts.delete(key);
    return false;
  }
  return true;
}

function recordLoginFailure(key) {
  const current = loginAttempts.get(key) || { count: 0, blockedUntil: 0 };
  current.count += 1;
  current.blockedUntil = current.count >= 8 ? Date.now() + 10 * 60 * 1000 : 0;
  loginAttempts.set(key, current);
}

function clearLoginFailures(key) {
  loginAttempts.delete(key);
}

// Errors thrown by resolveSession() carry a status (401/403/409). Anything else
// (Firestore down, quota exceeded, timeout) is the server's fault, not the
// session's: answer 503 so the browser keeps its session and retries instead
// of logging the user out.
function authFailureStatus(error) {
  return error && error.status ? error.status : 503;
}

function authFailureReason(error, fallback) {
  if (error && error.status) return error.reason || fallback;
  return 'server_unavailable';
}

function sessionError(status, message, reason = '') {
  const error = new Error(message);
  error.status = status;
  error.reason = reason;
  return error;
}

function payloadDeviceId(payload, req) {
  return String(payload?.deviceId || req.headers['x-device-id'] || requestQueryValue(req, 'deviceId') || deviceFingerprint(req) || '').trim();
}

async function resolveSession(store, payload = {}, req = null) {
  const sessionId = String(payload.sessionId || '').trim();
  if (!sessionId) throw sessionError(401, 'Vui lòng đăng nhập lại.', 'missing_session');

  const session = store.sessions.find((item) => item.id === sessionId);
  if (!session || session.revokedAt) {
    const reason = session?.revokedReason || 'invalid_session';
    const owner = ['disabled', 'mt5'].includes(reason) && store.users.find((item) => item.id === session.userId);
    if (owner) throw accessProblem(owner) || sessionError(401, 'Tài khoản đã được mở. Đăng nhập lại để vào.', 'reopened');
    const messages = {
      another_device_login: [409, 'Tài khoản này vừa đăng nhập trên thiết bị khác.'],
      logout: [401, 'Bạn đã đăng xuất.'],
      expired: [401, 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.'],
      disabled: [403, 'Tài khoản đã bị khóa.'],
      admin_kick: [401, 'Admin đã đăng xuất phiên này.'],
      device_mismatch: [401, 'Thiết bị không khớp với phiên đăng nhập.'],
    };
    const [status, message] = messages[reason] || [401, 'Phiên đăng nhập không hợp lệ.'];
    throw sessionError(status, message, reason);
  }

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    revokeSession(session, 'expired');
    const expiredUser = store.users.find((item) => item.id === session.userId);
    if (expiredUser?.activeSessionId === session.id) expiredUser.activeSessionId = '';
    await saveAuthStore(store);
    throw sessionError(401, 'Phiên đăng nhập đã hết hạn.', 'expired');
  }

  const user = store.users.find((item) => item.id === session.userId);
  if (!user || accessState(user) !== 'open') {
    revokeSession(session, 'disabled');
    await saveAuthStore(store);
    throw (user && accessProblem(user)) || sessionError(403, 'Tài khoản đã bị khóa.', 'disabled');
  }

  const currentDeviceId = req ? payloadDeviceId(payload, req) : String(payload.deviceId || '');
  if (session.deviceId && currentDeviceId && session.deviceId !== currentDeviceId) {
    revokeSession(session, 'device_mismatch');
    if (user.activeSessionId === session.id) user.activeSessionId = '';
    await saveAuthStore(store);
    throw sessionError(401, 'Thiết bị không khớp với phiên đăng nhập.', 'device_mismatch');
  }

  // Sliding expiry: a session in use is extended, so a daily user is not
  // logged out 14 days after their last login. Saved at most ~once a week.
  if (new Date(session.expiresAt).getTime() - Date.now() < sessionTtlMs / 2) {
    session.expiresAt = new Date(Date.now() + sessionTtlMs).toISOString();
    await saveAuthStore(store);
  }

  session.lastSeenAt = nowIso();
  // The device seen last, shown in the admin list.
  user.activeSessionId = session.id;
  user.activeDeviceId = session.deviceId || currentDeviceId;
  user.activeDeviceName = session.deviceName || String(req?.headers['x-device-name'] || '').slice(0, 80);
  user.activeIp = req ? requestIp(req) : user.activeIp;
  user.activeUserAgent = req ? String(req.headers['user-agent'] || '').slice(0, 220) : user.activeUserAgent;
  user.activeAt = session.lastSeenAt;
  return { session, user };
}

async function requireAdmin(store, payload = {}, req = null) {
  const auth = await resolveSession(store, payload, req);
  if (auth.user.role !== 'admin') throw sessionError(403, 'Chỉ admin mới được thao tác.');
  return auth;
}

async function handleAuthLogin(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    const payload = await readJsonBody(req);
    const username = String(payload.username || '').trim();
    const key = loginAttemptKey(req, username);
    if (isLoginBlocked(key)) {
      sendJson(res, 429, { ok: false, error: 'Đăng nhập sai quá nhiều lần, thử lại sau 10 phút.' });
      return;
    }

    const store = await loadAuthStore();
    const user = findUserByUsername(store, username);
    if (!user || !verifyPassword(payload.password, user)) {
      recordLoginFailure(key);
      sendJson(res, 401, { ok: false, error: 'Sai tài khoản hoặc mật khẩu.' });
      return;
    }

    clearLoginFailures(key);
    await signIn(res, store, user, payload, req);
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message, reason: error.reason || '' });
  }
}

// Who the person is was checked already: lets them in, or has the site ask for
// an MT5 ID. For that they get a session that has ended, good for nothing else.
async function signIn(res, store, user, payload, req) {
  const problem = accessProblem(user);
  if (!problem) {
    const session = await startUserSession(store, user, payload, req);
    sendJson(res, 200, { ok: true, sessionId: session.id, user: sanitizeUser(user) });
    return;
  }
  if (problem.reason !== 'mt5_required') throw problem;
  const session = { ...newSession(user, payload, req), revokedAt: nowIso(), revokedReason: 'mt5' };
  addSession(store, session);
  await saveAuthStore(store);
  sendJson(res, problem.status, { ok: false, error: problem.message, reason: problem.reason, sessionId: session.id });
}

function newSession(user, payload, req) {
    const now = nowIso();
    return {
      id: createId('sess'),
      userId: user.id,
      deviceId: payloadDeviceId(payload, req),
      deviceName: String(payload.deviceName || req.headers['x-device-name'] || '').trim().slice(0, 80),
      ip: requestIp(req),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + sessionTtlMs).toISOString(),
      revokedAt: '',
      revokedReason: '',
    };
}

// A new login leaves the account's other devices signed in.
async function startUserSession(store, user, payload, req) {
    const session = newSession(user, payload, req);
    addSession(store, session);
    user.activeSessionId = session.id;
    user.activeDeviceId = session.deviceId;
    user.activeDeviceName = session.deviceName;
    user.activeIp = session.ip;
    user.activeUserAgent = session.userAgent;
    user.activeAt = session.createdAt;
    user.loginCount = Number(user.loginCount || 0) + 1;
    await saveAuthStore(store);
    return session;
}

const registerAttempts = new Map();

function tooManyRegistrations(req) {
  const ip = requestIp(req);
  const now = Date.now();
  const recent = (registerAttempts.get(ip) || []).filter((time) => now - time < 60 * 60 * 1000);
  if (recent.length >= 5) return true;
  recent.push(now);
  registerAttempts.set(ip, recent);
  return false;
}

// Where an ordinary member asks to become VIP (a Zalo / Telegram / Facebook
// link). Optional; without it the VIP dialog just says to contact the admin.
const vipContactUrl = /^https:\/\//.test(String(process.env.VIP_CONTACT_URL || '').trim())
  ? String(process.env.VIP_CONTACT_URL).trim()
  : '';

async function handleAuthConfig(req, res) {
  sendJson(res, 200, { ok: true, googleClientId, registrationOpen, vipContactUrl });
}

async function handleAuthRegister(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    if (!registrationOpen) throw sessionError(403, 'Đăng ký đang tạm đóng.');
    const payload = await readJsonBody(req);
    const username = String(payload.username || '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      throw sessionError(400, 'Tên tài khoản 3-32 ký tự, chỉ dùng chữ/số/._-');
    }
    const password = validatePassword(payload.password);
    const displayName = String(payload.displayName || '').trim().slice(0, 60);
    const contact = String(payload.contact || '').trim().slice(0, 120);
    if (tooManyRegistrations(req)) {
      throw sessionError(429, 'Đăng ký quá nhiều lần, thử lại sau 1 giờ.');
    }

    const store = await loadAuthStore();
    if (findUserByUsername(store, username)) throw sessionError(409, 'Tên tài khoản đã có người dùng.');
    const hashed = hashPassword(password);
    const user = newUserRecord({
      username,
      displayName: displayName || username,
      status: 'pending',
      contact,
      passwordSalt: hashed.salt,
      passwordHash: hashed.hash,
      signupIp: requestIp(req),
    });
    store.users.push(user);
    await signIn(res, store, user, payload, req);
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message, reason: error.reason || '' });
  }
}

// Verifies a Google ID token (from Google Identity Services) with Google's
// tokeninfo endpoint and checks it was issued for this site's client id.
async function verifyGoogleIdToken(idToken) {
  if (!googleClientId) throw sessionError(503, 'Chưa cấu hình đăng nhập Google (GOOGLE_CLIENT_ID).');
  const token = String(idToken || '').trim();
  if (!token || token.length > 4096) throw sessionError(400, 'Thiếu mã đăng nhập Google.');
  let info;
  try {
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
    info = await response.json();
    if (!response.ok) throw new Error(info?.error_description || 'invalid token');
  } catch (error) {
    throw sessionError(401, 'Đăng nhập Google không hợp lệ, thử lại.', 'google_invalid');
  }
  const issuerOk = info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com';
  const fresh = Number(info.exp || 0) * 1000 > Date.now();
  const verified = info.email_verified === true || info.email_verified === 'true';
  if (info.aud !== googleClientId || !issuerOk || !fresh || !info.sub || !info.email || !verified) {
    throw sessionError(401, 'Đăng nhập Google không hợp lệ, thử lại.', 'google_invalid');
  }
  return {
    sub: String(info.sub),
    email: String(info.email).toLowerCase(),
    name: String(info.name || '').slice(0, 60),
    picture: String(info.picture || ''),
  };
}

function uniqueUsernameFromEmail(store, email) {
  const base = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 24) || 'google';
  let candidate = base.length >= 3 ? base : `${base}_gg`;
  for (let n = 2; findUserByUsername(store, candidate); n += 1) candidate = `${base}${n}`;
  return candidate;
}

async function handleAuthGoogle(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    const payload = await readJsonBody(req);
    const profile = await verifyGoogleIdToken(payload.credential);
    const store = await loadAuthStore();
    let user = store.users.find((item) => item.googleSub && item.googleSub === profile.sub)
      || store.users.find((item) => item.email && item.email.toLowerCase() === profile.email);

    if (!user) {
      // First time this Gmail signs in: create the account, waiting for its MT5 ID.
      user = newUserRecord({
        username: uniqueUsernameFromEmail(store, profile.email),
        displayName: profile.name || profile.email,
        email: profile.email,
        googleSub: profile.sub,
        status: 'pending',
        signupIp: requestIp(req),
      });
      store.users.push(user);
    }

    if (!user.googleSub) user.googleSub = profile.sub;
    if (!user.email) user.email = profile.email;
    await signIn(res, store, user, payload, req);
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message, reason: error.reason || '' });
  }
}

// --- MT5 ID (mt5-access.js) ----------------------------------------------------
const mt5SettingsDocName = 'mt5Settings'; // { ids, videoId }
const mt5Access = createMt5Access({
  loadStore: loadAuthStore,
  saveStore: saveAuthStore,
  loadSettings: async () => (await runtimeDoc(mt5SettingsDocName).get()).data(),
  saveSettings: (settings) => runtimeDoc(mt5SettingsDocName).set({ ...settings, updatedAt: nowIso() }),
  partner: createExnessPartner({
    host: process.env.EXNESS_API_HOST,
    apiKey: process.env.EXNESS_API_KEY,
    privateKey: process.env.EXNESS_PRIVATE_KEY,
  }),
});

// From the dialog of a locked or new account: what to show, or its MT5 ID.
async function handleAuthMt5(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;
  try {
    const payload = await readJsonBody(req);
    const gate = [String(payload.sessionId || ''), payloadDeviceId(payload, req)];
    if (payload.mt5Id === undefined) {
      sendJson(res, 200, { ok: true, ...await mt5Access.status(...gate) });
      return;
    }
    const { store, user } = await mt5Access.submit(...gate, payload.mt5Id);
    await signIn(res, store, user, payload, req);
  } catch (error) {
    if (!error.status) console.warn(`MT5 ID request failed: ${error.message}`);
    sendJson(res, error.status || 503, {
      ok: false,
      error: error.status ? error.message : 'Máy chủ đang bận, thử lại sau giây lát.',
      reason: error.reason || '',
    });
  }
}

async function handleAuthCheck(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    const payload = await readJsonBody(req);
    const store = await loadAuthStore();
    const auth = await resolveSession(store, payload, req);
    sendJson(res, 200, { ok: true, user: sanitizeUser(auth.user) });
  } catch (error) {
    if (!error.status) console.warn(`Auth check failed (server side): ${error.message}`);
    sendJson(res, authFailureStatus(error), {
      ok: false,
      error: error.status ? error.message : 'Máy chủ đang bận, thử lại sau giây lát.',
      reason: authFailureReason(error, ''),
    });
  }
}

async function handleAuthLogout(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    const payload = await readJsonBody(req);
    const store = await loadAuthStore();
    const auth = await resolveSession(store, payload, req);
    revokeSession(auth.session, 'logout');
    if (auth.user.activeSessionId === auth.session.id) auth.user.activeSessionId = '';
    await saveAuthStore(store);
  } catch (error) {
    // Logout should be idempotent from the browser's point of view.
  }
  sendJson(res, 200, { ok: true });
}

async function handleAuthAdmin(req, res, url) {
  try {
    const store = await loadAuthStore();

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }
    if (rejectCrossOrigin(req, res)) return;

    const payload = await readJsonBody(req, 300000); // a pasted list of MT5 IDs
    const admin = await requireAdmin(store, payload, req);

    if (url.pathname === '/api/auth/admin/list') {
      sendJson(res, 200, {
        ok: true,
        users: store.users.map((user) => sanitizeUser(user, true)),
        sessions: store.sessions.slice(-80).reverse().map((session) => sanitizeSession(session, store)),
      });
      return;
    }

    if (url.pathname === '/api/auth/admin/create-user') {
      const username = String(payload.username || '').trim();
      const password = validatePassword(payload.password);
      const role = payload.role === 'admin' ? 'admin' : 'user';
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
        sendJson(res, 400, { ok: false, error: 'Tên tài khoản 3-32 ký tự, chỉ dùng chữ/số/._-' });
        return;
      }
      if (findUserByUsername(store, username)) {
        sendJson(res, 409, { ok: false, error: 'Tài khoản đã tồn tại.' });
        return;
      }

      const hashed = hashPassword(password);
      store.users.push(newUserRecord({
        username,
        displayName: String(payload.displayName || username).trim().slice(0, 60) || username,
        role,
        passwordSalt: hashed.salt,
        passwordHash: hashed.hash,
        approvedAt: nowIso(),
      }));
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/kick') {
      const user = store.users.find((item) => item.id === String(payload.userId || ''));
      if (!user) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      revokeUserSessions(store, user, 'admin_kick');
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/approve-user' || url.pathname === '/api/auth/admin/reject-user') {
      const user = store.users.find((item) => item.id === String(payload.userId || ''));
      if (!user) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      const approve = url.pathname.endsWith('/approve-user');
      user.status = approve ? 'active' : 'rejected';
      user.approvedAt = approve ? nowIso() : '';
      user.approvedBy = approve ? admin.user.username : '';
      if (!approve) {
        revokeUserSessions(store, user, 'disabled');
      }
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/delete-user') {
      const index = store.users.findIndex((item) => item.id === String(payload.userId || ''));
      if (index < 0) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      if (store.users[index].id === admin.user.id) {
        sendJson(res, 400, { ok: false, error: 'Không thể xóa tài khoản admin đang dùng.' });
        return;
      }
      const [removed] = store.users.splice(index, 1);
      store.sessions.forEach((session) => {
        if (session.userId === removed.id) revokeSession(session, 'disabled');
      });
      await saveAuthStore(store);
      await avatars.set(removed.id, '').catch((error) => console.warn(`Avatar not removed: ${error.message}`));
      sendJson(res, 200, { ok: true });
      return;
    }

    // Pre-approve a Gmail: the account is created now (active) and is linked
    // to Google the first time that address signs in with Google.
    if (url.pathname === '/api/auth/admin/allow-email') {
      const email = String(payload.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        sendJson(res, 400, { ok: false, error: 'Email không hợp lệ.' });
        return;
      }
      const existing = store.users.find((item) => item.email && item.email.toLowerCase() === email);
      if (existing) {
        if (existing.enabled === false) unlockUser(store, existing);
        existing.status = 'active';
        existing.approvedAt = nowIso();
        existing.approvedBy = admin.user.username;
      } else {
        store.users.push(newUserRecord({
          username: uniqueUsernameFromEmail(store, email),
          displayName: email,
          email,
          approvedAt: nowIso(),
          approvedBy: admin.user.username,
        }));
      }
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/toggle-user') {
      const user = store.users.find((item) => item.id === String(payload.userId || ''));
      if (!user) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      if (user.id === admin.user.id && payload.enabled === false) {
        sendJson(res, 400, { ok: false, error: 'Không thể tự khóa tài khoản admin đang dùng.' });
        return;
      }
      if (payload.enabled === false) lockUser(store, user, payload.kind === 'mt5' ? 'mt5' : '');
      else unlockUser(store, user);
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/mt5') {
      const { action } = payload;
      const result = {};
      if (action === 'add') result.added = await mt5Access.addIds(payload.ids);
      else if (action === 'remove') result.locked = await mt5Access.removeId(payload.id);
      else if (action === 'video') await mt5Access.setVideo(payload.link);
      else if (action === 'test') result.test = await mt5Access.test(payload.id);
      sendJson(res, 200, { ok: true, ...result, ...await mt5Access.overview() });
      return;
    }

    if (url.pathname === '/api/auth/admin/set-course') {
      const user = store.users.find((item) => item.id === String(payload.userId || ''));
      if (!user) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      user.courseAccess = payload.enabled === true;
      user.courseGrantedAt = user.courseAccess ? nowIso() : '';
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/set-vip') {
      const user = store.users.find((item) => item.id === String(payload.userId || ''));
      if (!user) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      user.vip = payload.enabled === true;
      user.vipGrantedAt = user.vip ? nowIso() : '';
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/list-devices') {
      sendJson(res, 200, { ok: true, devices: await listDevices(), currentDeviceId: deviceFingerprint(req) });
      return;
    }

    if (url.pathname === '/api/auth/admin/block-device') {
      const deviceId = String(payload.deviceId || '').trim();
      if (!deviceId) {
        sendJson(res, 400, { ok: false, error: 'Thiếu deviceId.' });
        return;
      }
      const device = await blockDevice(deviceId);
      sendJson(res, 200, { ok: true, device });
      return;
    }

    if (url.pathname === '/api/auth/admin/unblock-device') {
      const deviceId = String(payload.deviceId || '').trim();
      if (!deviceId) {
        sendJson(res, 400, { ok: false, error: 'Thiếu deviceId.' });
        return;
      }
      const device = await unblockDevice(deviceId);
      sendJson(res, 200, { ok: true, device });
      return;
    }

    if (url.pathname === '/api/auth/admin/delete-device') {
      const deviceId = String(payload.deviceId || '').trim();
      if (!deviceId) {
        sendJson(res, 400, { ok: false, error: 'Thiếu deviceId.' });
        return;
      }
      await deleteDevice(deviceId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/auth/admin/set-device-note') {
      const deviceId = String(payload.deviceId || '').trim();
      if (!deviceId) {
        sendJson(res, 400, { ok: false, error: 'Thiếu deviceId.' });
        return;
      }
      const device = await setDeviceNote(deviceId, payload.note);
      sendJson(res, 200, { ok: true, device });
      return;
    }

    if (url.pathname === '/api/auth/admin/change-password') {
      const user = store.users.find((item) => item.id === String(payload.userId || ''));
      const password = validatePassword(payload.password);
      if (!user) {
        sendJson(res, 404, { ok: false, error: 'Không tìm thấy tài khoản.' });
        return;
      }
      const hashed = hashPassword(password);
      user.passwordSalt = hashed.salt;
      user.passwordHash = hashed.hash;
      // A locked account has to sign in again before it can send an MT5 ID.
      store.sessions = store.sessions.filter((item) => item.userId !== user.id || !item.revokedAt);
      await saveAuthStore(store);
      sendJson(res, 200, { ok: true });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Auth admin endpoint not found' });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message, reason: error.reason || '' });
  }
}

function handleAuth(req, res, url) {
  if (url.pathname === '/api/auth/login') {
    handleAuthLogin(req, res);
    return;
  }
  if (url.pathname === '/api/auth/check') {
    handleAuthCheck(req, res);
    return;
  }
  if (url.pathname === '/api/auth/config') {
    handleAuthConfig(req, res);
    return;
  }
  if (url.pathname === '/api/auth/register') {
    handleAuthRegister(req, res);
    return;
  }
  if (url.pathname === '/api/auth/google') {
    handleAuthGoogle(req, res);
    return;
  }
  if (url.pathname === '/api/auth/mt5') {
    handleAuthMt5(req, res);
    return;
  }
  if (url.pathname === '/api/auth/logout') {
    handleAuthLogout(req, res);
    return;
  }
  if (url.pathname.startsWith('/api/auth/admin/')) {
    handleAuthAdmin(req, res, url);
    return;
  }
  sendJson(res, 404, { ok: false, error: 'Auth endpoint not found' });
}

// Web Push keys: the VAPID_* environment variables when all are set;
// otherwise the server makes a key pair once and keeps it in Firestore, so
// nobody has to copy a private key around. Keep the pair: replacing it
// silently cuts every device that already switched notifications on.
const webPushConfigCollectionName = process.env.FIRESTORE_CONFIG_COLLECTION || 'craziiConfig';
const defaultVapidSubject = 'https://www.kimchivang.net';
let storedWebPushKeys = null;
let webPushKeysLoading = null;

function webPushConfig() {
  const fromEnv = {
    publicKey: String(process.env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: String(process.env.VAPID_PRIVATE_KEY || '').trim(),
    subject: String(process.env.VAPID_SUBJECT || '').trim(),
  };
  if (fromEnv.publicKey && fromEnv.privateKey) {
    return { ...fromEnv, subject: fromEnv.subject || defaultVapidSubject };
  }
  if (storedWebPushKeys) {
    return { ...storedWebPushKeys, subject: fromEnv.subject || storedWebPushKeys.subject || defaultVapidSubject };
  }
  return fromEnv;
}

async function ensureWebPushKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return;
  if (storedWebPushKeys) return;
  if (webPushKeysLoading) return webPushKeysLoading;
  webPushKeysLoading = (async () => {
    const db = getFirestore();
    if (!db) return;
    const ref = db.collection(webPushConfigCollectionName).doc('webPush');
    const saved = await ref.get();
    const data = saved.exists ? saved.data() : null;
    if (data?.publicKey && data?.privateKey) {
      storedWebPushKeys = { publicKey: data.publicKey, privateKey: data.privateKey, subject: data.subject || defaultVapidSubject };
      return;
    }
    const keys = require('web-push').generateVAPIDKeys();
    storedWebPushKeys = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: defaultVapidSubject };
    await ref.set({ ...storedWebPushKeys, createdAt: nowIso() });
    console.log('Created Web Push keys and saved them in Firestore.');
  })().catch((error) => {
    console.warn(`Web Push keys not ready: ${error.message}`);
  }).finally(() => {
    webPushKeysLoading = null;
  });
  return webPushKeysLoading;
}

let webPushClient = null;
let webPushClientConfig = '';

function getWebPushClient() {
  const config = webPushConfig();
  if (!config.publicKey || !config.privateKey || !config.subject) return null;
  const signature = config.publicKey + ':' + config.privateKey + ':' + config.subject;
  if (webPushClient && webPushClientConfig === signature) return webPushClient;
  const client = require('web-push');
  client.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  webPushClient = client;
  webPushClientConfig = signature;
  return client;
}

const pushSubscriptionId = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex');

// 🔔 is kept per device: `muted` on a subscription means that device only gets
// price alerts; `silent` shows its notifications without a sound.
async function readPushDevice(db, userId, endpoint) {
  const device = endpoint
    ? await db.collection(pushSubscriptionsCollectionName).doc(pushSubscriptionId(endpoint)).get()
    : null;
  const own = device?.exists && device.data().ownerId === userId;
  return { signals: Boolean(own) && device.data().muted !== true, silent: Boolean(own) && device.data().silent === true };
}

// `target.signals`: only devices with 🔔 on. `target.endpoint`: only that device.
async function sendWebPushToUser(ownerId, notification, deliveryId = '', target = {}) {
  const userId = String(ownerId || '').trim();
  if (!userId) return 0;
  await ensureWebPushKeys();
  const client = getWebPushClient();
  if (!client) return 0;
  const db = getFirestore();
  if (!db) return 0;

  const normalizedDeliveryId = String(deliveryId || '').trim();
  const deliveryRef = normalizedDeliveryId
    ? db.collection(pushDeliveriesCollectionName).doc(deliveryDocumentId(userId + ':' + normalizedDeliveryId))
    : null;
  if (deliveryRef && (await deliveryRef.get()).exists) return 0;

  const snapshot = await db.collection(pushSubscriptionsCollectionName).where('ownerId', '==', userId).get();
  if (snapshot.empty) return 0;
  const content = {
    title: String(notification?.title || 'KIM CHỈ VÀNG').slice(0, 100),
    body: String(notification?.body || '').slice(0, 1200),
    url: String(notification?.url || '/').slice(0, 300),
    tag: normalizedDeliveryId ? 'crazii-' + deliveryDocumentId(normalizedDeliveryId) : 'crazii-notification',
    requireInteraction: notification?.requireInteraction === true,
  };
  let sentCount = 0;
  await Promise.all(snapshot.docs.map(async (document) => {
    const subscription = document.data()?.subscription;
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) return;
    if (target.signals && document.data().muted === true) return;
    if (target.endpoint && subscription.endpoint !== target.endpoint) return;
    const payload = JSON.stringify({ ...content, silent: document.data().silent === true });
    try {
      await client.sendNotification(subscription, payload, { TTL: notification?.ttl || 600, urgency: 'high' });
      sentCount += 1;
    } catch (error) {
      // 404/410: the device unsubscribed. 401/403: the subscription was made
      // with another key pair. Either way it can never be delivered again.
      if ([401, 403, 404, 410].includes(error.statusCode)) {
        await document.ref.delete().catch(() => {});
        return;
      }
      console.warn('Web push delivery failed for ' + userId + ': ' + (error.statusCode || '') + ' ' + error.message);
    }
  }));
  if (deliveryRef && sentCount > 0) {
    await deliveryRef.set({ ownerId: userId, deliveryId: normalizedDeliveryId, sentAt: nowIso(), count: sentCount });
  }
  return sentCount;
}

async function sendUserNotifications(ownerId, text, deliveryId = '') {
  let telegram = null;
  let telegramError = null;
  try {
    telegram = await deliverTelegramText(text, deliveryId);
  } catch (error) {
    telegramError = error;
  }
  let pushSent = 0;
  let pushError = null;
  try {
    pushSent = await sendWebPushToUser(ownerId, {
      title: 'KIM CHỈ VÀNG · Tín hiệu giao dịch',
      body: String(text || '').trim(),
      url: '/',
    }, deliveryId);
  } catch (error) {
    pushError = error;
    console.warn('Web push error for ' + ownerId + ': ' + error.message);
  }
  if (!telegram && pushSent === 0) {
    throw telegramError || pushError || new Error('Chưa gửi được thông báo. Hãy cấu hình Telegram hoặc Web Push.');
  }
  return {
    deduplicated: Boolean(telegram?.deduplicated),
    telegramSent: Boolean(telegram),
    pushSent,
  };
}

async function handlePushApi(req, res, url) {
  if (url.pathname === '/api/push/config' && req.method === 'GET') {
    await ensureWebPushKeys();
    const config = webPushConfig();
    sendJson(res, 200, {
      ok: true,
      configured: Boolean(config.publicKey && config.privateKey && config.subject),
      publicKey: config.publicKey,
    });
    return;
  }
  if (!['/api/push/subscribe', '/api/push/unsubscribe', '/api/push/test'].includes(url.pathname)) {
    sendJson(res, 404, { ok: false, error: 'Push endpoint not found' });
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;
  try {
    const payload = await readJsonBody(req);
    const auth = await resolveSession(await loadAuthStore(), payload, req);
    const db = requireFirestore();
    if (url.pathname === '/api/push/subscribe' && !hasVip(auth.user)) throw vipRequiredError();
    if (url.pathname === '/api/push/subscribe') {
      const subscription = payload.subscription;
      const endpoint = String(subscription?.endpoint || '').trim();
      const p256dh = String(subscription?.keys?.p256dh || '').trim();
      const authKey = String(subscription?.keys?.auth || '').trim();
      if (!endpoint.startsWith('https://') || !p256dh || !authKey) {
        throw sessionError(400, 'Thông tin đăng ký thông báo không hợp lệ.');
      }
      const ref = db.collection(pushSubscriptionsCollectionName).doc(pushSubscriptionId(endpoint));
      const known = await ref.get();
      // A device that is new to this account waits for its own 🔔 tap.
      const isNew = !known.exists || known.data().ownerId !== auth.user.id;
      await ref.set({
        ...(isNew ? { muted: true, silent: false } : {}),
        ownerId: auth.user.id,
        endpoint,
        subscription: { endpoint, keys: { p256dh, auth: authKey } },
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        updatedAt: nowIso(),
      }, { merge: true });
      sendJson(res, 200, { ok: true });
      return;
    }
    if (url.pathname === '/api/push/unsubscribe') {
      const endpoint = String(payload.endpoint || '').trim();
      if (!endpoint.startsWith('https://')) throw sessionError(400, 'Endpoint không hợp lệ.');
      const ref = db.collection(pushSubscriptionsCollectionName).doc(pushSubscriptionId(endpoint));
      const snapshot = await ref.get();
      if (snapshot.exists && snapshot.data()?.ownerId === auth.user.id) await ref.delete();
      sendJson(res, 200, { ok: true });
      return;
    }
    const sent = await sendWebPushToUser(auth.user.id, {
      title: 'KIM CHỈ VÀNG · Thông báo đã bật',
      body: 'Điện thoại này đã sẵn sàng nhận lệnh RT M30 và cảnh báo giá.',
      url: '/',
    }, 'test:' + Date.now(), { endpoint: String(payload.endpoint || '').trim() });
    if (sent < 1) {
      sendJson(res, 503, { ok: false, error: 'Chưa gửi được thông báo thử. Kiểm tra cấu hình VAPID và Firestore.' });
      return;
    }
    sendJson(res, 200, { ok: true, sent });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Push request failed', reason: error.reason || '' });
  }
}
async function deliverTelegramText(text, deliveryId = '') {
  const telegramConfig = readTelegramConfig();
  const token = telegramConfig.botToken || process.env.TELEGRAM_BOT_TOKEN;
  const chatId = telegramConfig.chatId || process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    throw new Error('Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID');
  }

  const normalizedText = String(text || '').trim();
  if (!normalizedText) throw new Error('Missing message text');
  const normalizedDeliveryId = String(deliveryId || '').trim().slice(0, 180);
  const deliveryRef = normalizedDeliveryId
    ? requireFirestore().collection(telegramDeliveriesCollectionName).doc(deliveryDocumentId(normalizedDeliveryId))
    : null;
  if (deliveryRef) {
    const snapshot = await deliveryRef.get();
    if (snapshot.exists) {
      return { deduplicated: true, sentAt: snapshot.data().sentAt };
    }
  }

  const deliver = async () => {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: normalizedText.slice(0, 3900),
        disable_web_page_preview: true,
      }),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`Telegram returned ${response.status}: ${body.slice(0, 300)}`);
  };

  let pending = normalizedDeliveryId ? telegramDeliveryPending.get(normalizedDeliveryId) : null;
  if (!pending) {
    pending = deliver();
    if (normalizedDeliveryId) telegramDeliveryPending.set(normalizedDeliveryId, pending);
  }
  try {
    await pending;
    if (deliveryRef) {
      await deliveryRef.set({
        deliveryId: normalizedDeliveryId,
        sentAt: nowIso(),
        textHash: crypto.createHash('sha256').update(normalizedText).digest('hex'),
      });
    }
    return { deduplicated: false };
  } finally {
    if (normalizedDeliveryId) telegramDeliveryPending.delete(normalizedDeliveryId);
  }
}

async function sendTelegramMessage(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    const payload = await readJsonBody(req);
    const auth = await resolveSession(await loadAuthStore(), payload, req);
    if (!hasVip(auth.user)) throw vipRequiredError();
    const delivered = await sendUserNotifications(auth.user.id, payload.text, payload.deliveryId);
    sendJson(res, 200, { ok: true, ...delivered });
  } catch (error) {
    sendJson(res, error.status || 502, { ok: false, error: error.message || 'Notification delivery failed' });
  }
}
function signalDocumentId(signal) {
  return String(signal?.id || '').replace(/\//g, '_').slice(0, 240);
}

function ownedSignalDocumentId(ownerId, signalId) {
  const owner = String(ownerId || '').replace(/\//g, '_').slice(0, 80);
  return `${owner}__${String(signalId || '').replace(/\//g, '_')}`.slice(0, 400);
}

function deliveryDocumentId(deliveryId) {
  const normalized = String(deliveryId || '').trim();
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function currentSignalNumberDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: signalNumberTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

function signalNumberCounterDoc(dateKey = currentSignalNumberDateKey()) {
  const safeDateKey = String(dateKey || '').replace(/[^0-9-]/g, '') || currentSignalNumberDateKey();
  return runtimeDoc(`telegramSignalNumber_${safeDateKey}`);
}

async function latestSignalNumberForDate(transaction, dateKey) {
  const snapshot = await transaction.get(
    requireFirestore()
      .collection(telegramSignalsCollectionName)
      .where('signalDate', '==', dateKey)
  );
  return snapshot.docs.reduce((max, document) => {
    const number = Number(document.data()?.number || 0);
    return Number.isFinite(number) && number > max ? Math.floor(number) : max;
  }, 0);
}

async function reserveTelegramSignalNumber(ownerId) {
  const db = requireFirestore();
  const dateKey = currentSignalNumberDateKey();
  const ref = signalNumberCounterDoc(dateKey);

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const stored = Number(snapshot.data()?.lastNumber || 0);
    const existingMax = snapshot.exists ? 0 : await latestSignalNumberForDate(transaction, dateKey);
    const current = Math.max(
      Number.isFinite(stored) ? stored : 0,
      Number.isFinite(existingMax) ? existingMax : 0,
    );
    const number = (Number.isFinite(current) && current > 0 ? Math.floor(current) : 0) + 1;
    transaction.set(ref, {
      scope: signalNumberScope,
      lastOwnerId: ownerId,
      dateKey,
      timeZone: signalNumberTimeZone,
      lastNumber: number,
      updatedAt: nowIso(),
    }, { merge: true });
    return { number, dateKey, timeZone: signalNumberTimeZone };
  });
}

// Gives back a number that no message used, unless a later one was taken.
async function releaseTelegramSignalNumber({ number, dateKey }) {
  const ref = signalNumberCounterDoc(dateKey);
  await requireFirestore().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (Number(snapshot.data()?.lastNumber) !== number) return;
    transaction.set(ref, { lastNumber: number - 1, updatedAt: nowIso() }, { merge: true });
  });
}

async function telegramAlreadySent(deliveryId) {
  const id = String(deliveryId || '').trim().slice(0, 180);
  if (!id) return false;
  return (await requireFirestore().collection(telegramDeliveriesCollectionName).doc(deliveryDocumentId(id)).get()).exists;
}

function normalizeTradeSignal(input) {
  const signal = input && typeof input === 'object' ? input : {};
  const id = signalDocumentId(signal);
  const entry = Number(signal.entry);
  const entryLow = Number(signal.entryLow);
  const entryHigh = Number(signal.entryHigh);
  const sl = Number(signal.sl);
  const tp1 = Number(signal.tp1);
  const tp2 = Number(signal.tp2);
  const tp3 = Number(signal.tp3);
  if (!id || ![entry, sl, tp1, tp2, tp3].every(Number.isFinite)) {
    throw new Error('Invalid trade signal');
  }
  const isBuy = signal.isBuy === true || String(signal.side || '').toUpperCase() === 'BUY';
  return {
    id,
    number: Number.isFinite(Number(signal.number)) ? Number(signal.number) : 0,
    symbol: String(signal.symbol || 'XAUUSD').trim().toUpperCase().slice(0, 40),
    side: isBuy ? 'BUY' : 'SELL',
    isBuy,
    confirmed: signal.confirmed !== false,
    interval: String(signal.interval || '5m').slice(0, 12),
    entry,
    entryLow: Number.isFinite(entryLow) ? entryLow : entry,
    entryHigh: Number.isFinite(entryHigh) ? entryHigh : entry,
    entryText: String(signal.entryText || '').slice(0, 80),
    sl,
    originalSl: Number.isFinite(Number(signal.originalSl)) ? Number(signal.originalSl) : sl,
    tp1,
    tp2,
    tp3,
    // Signals saved before TP4 and TP5 existed end at TP3.
    ...Object.fromEntries(signalTargets(signal).slice(3).map((name) => [name.toLowerCase(), Number(signal[name.toLowerCase()])])),
    tpHits: normalizeTpHits(signal.tpHits),
    breakEvenMoved: Boolean(signal.breakEvenMoved),
    closed: Boolean(signal.closed),
    closedAt: signal.closedAt || null,
    closeResult: String(signal.closeResult || '').slice(0, 12),
    signalDate: String(signal.signalDate || '').slice(0, 20),
    signalNumberTimeZone: String(signal.signalNumberTimeZone || '').slice(0, 60),
    signalTime: signal.time || null,
  };
}

async function handleTradeSignals(req, res, url) {
  if (req.method !== 'POST' || !['/api/signals/sync', '/api/signals/open', '/api/signals/next-number'].includes(url.pathname)) {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;

  try {
    const payload = await readJsonBody(req);
    const auth = await resolveSession(await loadAuthStore(), payload, req);
    if (!hasVip(auth.user)) throw vipRequiredError();
    const db = requireFirestore();

    if (url.pathname === '/api/signals/next-number') {
      if (await telegramAlreadySent(payload.deliveryId)) {
        sendJson(res, 200, { ok: true, alreadySent: true });
        return;
      }
      const reserved = await reserveTelegramSignalNumber(auth.user.id);
      sendJson(res, 200, { ok: true, ...reserved });
      return;
    }

    if (url.pathname === '/api/signals/open') {
      const snapshot = await db.collection(telegramSignalsCollectionName).where('ownerId', '==', auth.user.id).get();
      const signals = snapshot.docs
        .map((document) => document.data())
        .filter((signal) => signal && !signal.closed)
        .sort((left, right) => String(left.updatedAt || '').localeCompare(String(right.updatedAt || '')))
        .slice(-10);
      sendJson(res, 200, { ok: true, signals });
      return;
    }

    const incoming = Array.isArray(payload.signals) ? payload.signals.slice(-10) : [];
    const syncedAt = nowIso();
    const collection = db.collection(telegramSignalsCollectionName);
    const batch = db.batch();
    for (const input of incoming) {
      const normalized = normalizeTradeSignal(input);
      // The browser builds signal ids as kind:strategy:time, so two accounts
      // watching the same chart send the same id. Key the document by owner
      // too, or each sync overwrites the other account's signal (ownerId
      // included) and only the last account gets its TP/SL notifications.
      const reference = collection.doc(ownedSignalDocumentId(auth.user.id, normalized.id));
      const saved = await reference.get();
      batch.set(reference, {
        ...mergeSignalProgress(saved.exists ? saved.data() : null, normalized),
        ownerId: auth.user.id,
        owner: auth.user.username,
        updatedAt: syncedAt,
      }, { merge: true });
    }
    if (incoming.length) await batch.commit();
    sendJson(res, 200, { ok: true, count: incoming.length });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Signal sync failed' });
  }
}

function normalizeIndicatorCandles(input) {
  if (!Array.isArray(input) || input.length < 5 || input.length > 5000) {
    throw sessionError(400, 'Dữ liệu nến không hợp lệ.');
  }
  return input.map((item) => {
    const candle = {
      time: Number(item?.time),
      open: Number(item?.open),
      high: Number(item?.high),
      low: Number(item?.low),
      close: Number(item?.close),
      volume: Math.max(Number(item?.volume) || 1, 1),
    };
    if (!Number.isFinite(candle.time) || ![candle.open, candle.high, candle.low, candle.close].every(Number.isFinite)) {
      throw sessionError(400, 'Dữ liệu nến chứa giá trị không hợp lệ.');
    }
    if (candle.high < Math.max(candle.open, candle.close) || candle.low > Math.min(candle.open, candle.close)) {
      throw sessionError(400, 'Biên nến không hợp lệ.');
    }
    return candle;
  });
}

// Optional real H4 / H1 / M15 candles for the trend indicator.
function normalizeTrendFrames(input) {
  const frames = {};
  if (!input || typeof input !== 'object') return frames;
  for (const name of ['4h', '1h', '15m']) {
    if (!Array.isArray(input[name]) || !input[name].length) continue;
    try {
      frames[name] = normalizeIndicatorCandles(input[name].slice(-600));
    } catch (error) {
      // Bad frame: fall back to candles built from the chart's own.
    }
  }
  return frames;
}

// Volume profile + POC of the RT candles the chart shows.
const rtProfiles = createProfileService((symbol, frame, limit) => fetchTradingViewHistory(symbol, frame, limit));

async function handleRtProfile(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  try {
    const payload = await readJsonBody(req);
    const symbol = String(payload.symbol || '').trim().toUpperCase();
    if (!/^[A-Z0-9:._!/-]{1,40}$/.test(symbol)) throw sessionError(400, 'Mã không hợp lệ.');
    const zones = (Array.isArray(payload.zones) ? payload.zones : []).slice(0, 40).map((zone) => ({
      time: Number(zone?.time),
      top: Number(zone?.top),
      bottom: Number(zone?.bottom),
    }));
    if (!zones.every((zone) => [zone.time, zone.top, zone.bottom].every(Number.isFinite))) {
      throw sessionError(400, 'Ô RT không hợp lệ.');
    }
    const profiles = await rtProfiles(symbol, String(payload.interval || ''), zones);
    sendJson(res, 200, { ok: true, profiles });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Volume profile unavailable' });
  }
}

async function handleIndicatorCompute(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  try {
    const payload = await readJsonBody(req, 900000);
    const candles = normalizeIndicatorCandles(payload.candles);
    const dailyCandles = normalizeIndicatorCandles(payload.dailyCandles || candles);
    const interval = ['1m', '5m', '15m', '30m', '1h', '4h', '8h', '12h', '1d', '1w', '1mo'].includes(payload.interval)
      ? payload.interval
      : '5m';
    const opOffset = Number(payload.opOffset || 0);
    if (!Number.isFinite(opOffset) || Math.abs(opOffset) > 100000) {
      throw sessionError(400, 'OP offset không hợp lệ.');
    }
    const levels = computeLevels(candles, dailyCandles, interval, opOffset);
    const indicators = computeIndicators(candles, levels, {
      hideProbabilitySignals: payload.hideProbabilitySignals === true,
      hideAddSignals: payload.hideAddSignals === true,
      hideDiamondSignals: payload.hideDiamondSignals === true,
      rt: payload.rt && typeof payload.rt === 'object' ? payload.rt : {},
      trend: payload.trend && typeof payload.trend === 'object' ? payload.trend : {},
      trendFrames: normalizeTrendFrames(payload.trendFrames),
      levelsAt: computeSessionLevels(candles, dailyCandles, interval, opOffset),
      smc: payload.smc && typeof payload.smc === 'object' ? payload.smc : {},
      interval,
    });
    for (const marker of indicators.markers) {
      if (marker.kind !== 'buy-arrow' && marker.kind !== 'sell-arrow') continue;
      const entry = Number.isFinite(Number(marker.entry)) ? Number(marker.entry) : candles[marker.index]?.close;
      if (Number.isFinite(entry)) marker.trade = tradeLevels(entry, marker.kind === 'buy-arrow', marker.stopMove);
    }
    sendJson(res, 200, { ok: true, levels, indicators });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Indicator computation failed' });
  }
}

function twelveDataSignalSymbol(symbol) {
  const normalized = String(symbol || '').trim().toUpperCase();
  if (normalized === 'XAUUSD' || normalized === 'XAU/USD' || normalized === 'GOLD') return 'XAU/USD';
  if (normalized === 'XAGUSD' || normalized === 'XAG/USD' || normalized === 'SILVER') return 'XAG/USD';
  if (/^[A-Z0-9]+USDT$/.test(normalized)) return `${normalized.slice(0, -4)}/USD`;
  return String(symbol || '').trim().toUpperCase();
}

async function fetchSignalPrice(symbol) {
  return fetchRealtimePrice(symbol);
}

let marketKeyRotationIndex = 0;

function marketKeyCandidates(token = '') {
  const total = marketApiKeys.length;
  const rotated = [];
  if (total) {
    const start = marketKeyRotationIndex % total;
    for (let i = 0; i < total; i += 1) {
      rotated.push(marketApiKeys[(start + i) % total]);
    }
    marketKeyRotationIndex = (marketKeyRotationIndex + 1) % total;
  }

  return [
    String(token || '').trim(),
    ...rotated,
  ].filter((key, index, all) => key && all.indexOf(key) === index);
}

function apiKeyLabel(key) {
  return crypto.createHash('sha1').update(String(key || '')).digest('hex').slice(0, 8);
}

function apiKeyCooldownUntil(key) {
  const until = apiLimitCooldowns.get(key);
  if (!until) return 0;
  if (Date.now() >= until) {
    apiLimitCooldowns.delete(key);
    return 0;
  }
  return until;
}

function markApiKeyCoolingDown(key, reason = '') {
  const until = Date.now() + apiLimitCooldownMs;
  apiLimitCooldowns.set(key, until);
  console.warn(`TwelveData key ${apiKeyLabel(key)} cooldown ${Math.ceil(apiLimitCooldownMs / 60000)}m${reason ? `: ${reason}` : ''}`);
}

function clearApiKeyCooldown(key) {
  apiLimitCooldowns.delete(key);
}

async function fetchRealtimePrice(symbol, token = '') {
  const normalizedSymbol = String(symbol || 'XAUUSD').trim().toUpperCase();
  const tokenHash = token ? crypto.createHash('sha1').update(String(token)).digest('hex').slice(0, 10) : 'server';
  const cacheKey = `${normalizedSymbol}:${tokenHash}`;
  const cached = priceCache.get(cacheKey);
  if (cached && Date.now() - cached.at < priceCacheTtlMs) return cached.price;
  const pending = priceFetchPending.get(cacheKey);
  if (pending) return pending;

  const request = (async () => {
    const target = new URL('https://api.twelvedata.com/price');
    target.searchParams.set('symbol', twelveDataSignalSymbol(normalizedSymbol));
    let lastError = 'No Twelve Data key available';
    for (const key of marketKeyCandidates(token)) {
      const coolingUntil = apiKeyCooldownUntil(key);
      if (coolingUntil) {
        lastError = `key cooldown, retry in ${Math.ceil((coolingUntil - Date.now()) / 1000)}s`;
        continue;
      }
      target.searchParams.set('apikey', key);
      try {
        const response = await fetch(target, { headers: { 'User-Agent': 'Mozilla/5.0 CRAZII-realtime-proxy' } });
        const body = await response.json();
        const price = Number(body?.price);
        if (response.ok && Number.isFinite(price)) {
          clearApiKeyCooldown(key);
          priceCache.set(cacheKey, { price, at: Date.now() });
          return price;
        }
        lastError = body?.message || `Twelve Data returned ${response.status}`;
        if (looksLikeApiLimit(response.status, JSON.stringify(body))) {
          markApiKeyCoolingDown(key, lastError);
        }
      } catch (error) {
        lastError = error.message;
      }
    }
    throw new Error(`Twelve Data price unavailable for ${normalizedSymbol}: ${lastError}`);
  })();

  priceFetchPending.set(cacheKey, request);
  try {
    return await request;
  } finally {
    priceFetchPending.delete(cacheKey);
  }
}

function websocketAcceptKey(key) {
  return crypto
    .createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');
}

function websocketFrame(payload) {
  const body = Buffer.from(String(payload));
  const length = body.length;
  if (length < 126) return Buffer.concat([Buffer.from([0x81, length]), body]);
  if (length < 65536) {
    const header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
    return Buffer.concat([header, body]);
  }
  const header = Buffer.alloc(10);
  header[0] = 0x81;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(length), 2);
  return Buffer.concat([header, body]);
}

function sendWebSocketJson(socket, payload) {
  if (socket.destroyed) return;
  socket.write(websocketFrame(JSON.stringify(payload)));
}

function websocketCloseFrame() {
  return Buffer.from([0x88, 0x00]);
}

function closeWebSocket(socket) {
  if (socket.destroyed) return;
  try {
    socket.write(websocketCloseFrame());
  } catch (error) {
    // Ignore close races.
  }
  socket.destroy();
}

function priceStreamKey(symbol, token = '') {
  const normalizedSymbol = String(symbol || 'XAUUSD').trim().toUpperCase();
  const tokenHash = token ? crypto.createHash('sha1').update(String(token)).digest('hex').slice(0, 10) : 'server';
  return `${normalizedSymbol}:${tokenHash}`;
}

function tradingViewSymbol(symbol) {
  const normalized = String(symbol || 'XAUUSD').trim().toUpperCase().replace('/', '');
  const known = symbolCatalog.find(normalized);
  if (known) return known.tv;
  return normalized.includes(':') ? normalized : `FX_IDC:${normalized}`;
}

// --- BUY/SELL arrow signals (Telegram) ------------------------------------------
// When a 5m XAUUSD candle closes with a new drawn (grade A) BUY/SELL arrow, the
// server posts it to Telegram with Entry / SL / TPs. Phones get the M30 RT
// orders instead (sendRtOrder). The chart's
// signal panel shows the same levels (marker.trade).
const SIGNAL_SCAN_SYMBOL = 'XAUUSD';
const SIGNAL_SCAN_INTERVAL = '5m';
const SIGNAL_SCAN_SECONDS = 300;
let lastSignalScanBucket = null;
let signalScanRunning = false;

function signalTradeLevels(entry, isBuy, stopMove) {
  const levels = tradeLevels(entry, isBuy, stopMove);
  return { ...levels, entryText: `${formatAlertPrice(entry)} - ${formatAlertPrice(levels.entryFar)}` };
}

// Telegram: the same message the chart's signal panel sends, posted by the
// server so it goes out with no browser open. TP/SL results follow from the
// existing monitor (monitorTradeSignals) through the saved signal document.
const SERVER_SIGNAL_OWNER_ID = 'server-signals';

function formatTelegramPrice(value) {
  return Number(value).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

async function postSignalToTelegram(db, marker, isBuy, entry) {
  const signalId = `${marker.kind}:${marker.strategy || 'ksi'}:${marker.time}`;
  // Checked before taking a number, so numbers have no holes.
  if (await telegramAlreadySent(`open:${signalId}`)) return;
  const { entryLow, entryHigh, entryFar, ...levels } = tradeLevels(entry, isBuy, marker.stopMove);
  const entryText = `${formatTelegramPrice(entry)} - ${formatTelegramPrice(entryFar)}`;
  const reserved = await reserveTelegramSignalNumber(SERVER_SIGNAL_OWNER_ID);
  const text = [
    `⚡️ [KÈO ${reserved.number}] ${isBuy ? 'BUY' : 'SELL'}`,
    '',
    `Entry : ${entryText}`,
    '',
    `SL : ${formatTelegramPrice(levels.sl)} ⚔️`,
    '',
    signalTargets(levels).map((name, n) => `TP ${n + 1} : ${formatTelegramPrice(levels[name.toLowerCase()])} 🍀🍀`).join('\n\n'),
  ].join('\n');
  if (process.env.SIGNAL_SCAN_TEST === '1') console.log(text);
  let delivery;
  try {
    delivery = await deliverTelegramText(text, `open:${signalId}`);
  } catch (error) {
    // Refused by Telegram, so nobody saw this number: the next signal takes it.
    if (/^(Telegram returned|Missing )/.test(error.message)) await releaseTelegramSignalNumber(reserved);
    throw error;
  }
  if (delivery?.deduplicated) {
    await releaseTelegramSignalNumber(reserved);
    return;
  }
  const signal = normalizeTradeSignal({
    id: signalId,
    number: reserved.number,
    signalDate: reserved.dateKey,
    signalNumberTimeZone: reserved.timeZone,
    symbol: SIGNAL_SCAN_SYMBOL,
    interval: SIGNAL_SCAN_INTERVAL,
    side: isBuy ? 'BUY' : 'SELL',
    isBuy,
    entry,
    entryLow,
    entryHigh,
    entryText,
    ...levels,
    time: marker.time,
  });
  await db.collection(telegramSignalsCollectionName).doc(ownedSignalDocumentId(SERVER_SIGNAL_OWNER_ID, signal.id)).set({
    ...signal,
    ownerId: SERVER_SIGNAL_OWNER_ID,
    owner: 'KIM CHỈ VÀNG',
    updatedAt: nowIso(),
  });
  console.log(`Telegram: sent KÈO ${reserved.number} ${signal.side}.`);
}

// Daily summary on Telegram, sent at 23:55-23:59 Vietnam time for that day's
// signals (numbers restart from 1 the next day). Pips follow signalResultPips:
// an equal part closed at each TP, the rest at the entry after TP1. 1 giá = 10 pip,
// like the TP/SL messages.
let dailySummaryRunning = false;

function formatPips(pips) {
  const rounded = Math.round(pips);
  return `${rounded > 0 ? '+' : ''}${rounded || 0} pip`;
}

async function buildDailySummary(db, dateKey) {
  const snapshot = await db.collection(telegramSignalsCollectionName).where('signalDate', '==', dateKey).get();
  const byNumber = new Map();
  for (const document of snapshot.docs) {
    const signal = document.data();
    const number = Number(signal?.number);
    if (!Number.isFinite(number) || number <= 0) continue;
    // Prefer the server's own copy when a number was saved twice.
    if (!byNumber.has(number) || signal.ownerId === SERVER_SIGNAL_OWNER_ID) byNumber.set(number, signal);
  }
  const signals = [...byNumber.values()].sort((a, b) => a.number - b.number);
  if (!signals.length) return null;

  let total = 0;
  let wins = 0;
  let losses = 0;
  let running = 0;
  const lines = signals.map((signal) => {
    const hits = normalizeTpHits(signal.tpHits);
    const best = hits.at(-1);
    const side = signal.isBuy || signal.side === 'BUY' ? 'BUY' : 'SELL';
    signal.isBuy = side === 'BUY';
    const pips = signalResultPips(signal);
    total += pips;
    if (best) {
      wins += 1;
      // Highest TP reached; a trade that came back after a TP is still a win.
      const note = !signal.closed ? ' (đang chạy)' : signal.closeResult === 'BE' ? ' (phần còn lại hòa vốn)' : '';
      return `Kèo ${signal.number} · ${side} · ✅ ${best} · ${formatPips(pips)}${note}`;
    }
    if (signal.closed && signal.closeResult === 'SL') {
      losses += 1;
      return `Kèo ${signal.number} · ${side} · ❌ SL · ${formatPips(pips)}`;
    }
    if (signal.closed) return `Kèo ${signal.number} · ${side} · 🟡 Hòa vốn · 0 pip`;
    running += 1;
    return `Kèo ${signal.number} · ${side} · ⏳ Đang chạy`;
  });
  const [year, month, day] = dateKey.split('-');
  return [
    `📊 TỔNG KẾT KÈO NGÀY ${day}/${month}/${year}`,
    '',
    ...lines,
    '',
    `Tổng: ${signals.length} kèo · ${wins} thắng · ${losses} thua${running ? ` · ${running} đang chạy` : ''}`,
    `Tổng pip: ${formatPips(total)}`,
    'Cách tính: chốt đều ở mỗi TP (5 TP thì mỗi TP 1/5), sau TP1 dời SL về entry, chưa trừ spread.',
  ].join('\n');
}

// The RT orders' own summary at 23:00, in the box and on the phones. A server
// that was down then sends it as soon as it is back.
let rtSummaryDay = '';
let rtSummaryRunning = false;
async function sendRtSummaryIfDue() {
  const day = rtJournal.finishedDay();
  if (rtSummaryRunning || rtSummaryDay === day || !getFirestore()) return;
  rtSummaryRunning = true;
  try {
    const doneRef = runtimeDoc(`rtSummary_${day}`);
    if (!(await doneRef.get()).exists) {
      if (!await checkRtOrders()) return; // tried again in 30 seconds
      const message = await rtJournal.summary(day);
      if (message) await announceRtResult(message, `summary-${day}`, 12 * 60 * 60);
      await doneRef.set({ day, sentAt: nowIso(), empty: !message });
    }
    rtSummaryDay = day;
  } catch (error) {
    console.warn(`RT summary failed: ${error.message}`);
  } finally {
    rtSummaryRunning = false;
  }
}

async function sendDailySummaryIfDue() {
  if (dailySummaryRunning) return;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: signalNumberTimeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  const testMode = process.env.SIGNAL_SUMMARY_TEST === '1';
  if (!testMode && !(hour === 23 && minute >= 55)) return;
  const db = getFirestore();
  if (!db) return;
  dailySummaryRunning = true;
  try {
    const dateKey = currentSignalNumberDateKey();
    const doneRef = runtimeDoc(`dailySignalSummary_${dateKey}`);
    if (!testMode && (await doneRef.get()).exists) return;
    const text = await buildDailySummary(db, dateKey);
    if (text) {
      if (testMode) console.log(text);
      await deliverTelegramText(text, `summary:${dateKey}`);
    }
    await doneRef.set({ dateKey, sentAt: nowIso(), empty: !text }, { merge: true });
  } catch (error) {
    console.warn(`Daily summary failed: ${error.message}`);
  } finally {
    dailySummaryRunning = false;
  }
}

// Keep-alive: Render's free plan puts the service to sleep after ~15 minutes
// with no incoming request, which would stop the signal scanner, Telegram and
// phone notifications. Every 10 minutes the server calls its own public URL
// (RENDER_EXTERNAL_URL, set by Render; or KEEPALIVE_URL) so it stays awake.
// Not started when neither is set, e.g. on a local machine.
const keepAliveIntervalMs = 10 * 60 * 1000;

function startKeepAlive() {
  const base = String(process.env.KEEPALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base) || process.env.KEEPALIVE_DISABLED === '1') return;
  const target = `${base}/api/health`;
  const ping = async () => {
    try {
      const response = await fetch(target, { headers: { 'User-Agent': 'KIMCHIVANG-keepalive' } });
      if (!response.ok) console.warn(`Keep-alive ${target} returned ${response.status}`);
    } catch (error) {
      console.warn(`Keep-alive failed: ${error.message}`);
    }
  };
  setInterval(ping, keepAliveIntervalMs);
  console.log(`Keep-alive: calling ${target} every 10 minutes.`);
}

async function signalAlertRecipients(db) {
  const snapshot = await db.collection(signalAlertPrefsCollectionName).where('enabled', '==', true).get();
  if (snapshot.empty) return [];
  const store = await loadAuthStore();
  return snapshot.docs
    .map((document) => document.data()?.userId)
    .filter((userId) => {
      const user = store.users.find((item) => item.id === userId);
      return user && user.enabled !== false && userStatus(user) === 'active' && hasVip(user);
    });
}

async function scanForNewSignal() {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(nowSeconds / SIGNAL_SCAN_SECONDS);
  // Scan once per candle, a few seconds after it closed.
  if (signalScanRunning || bucket === lastSignalScanBucket || nowSeconds % SIGNAL_SCAN_SECONDS < 4) return;
  // SIGNAL_SCAN_TEST=1 (local testing only): 45s after start, handle the latest
  // drawn arrow again.
  const testMode = process.env.SIGNAL_SCAN_TEST === '1';
  if (testMode && process.uptime() < 45) return;
  const db = getFirestore();
  if (!db) return;
  signalScanRunning = true;
  try {
    const [candles, daily] = await Promise.all([
      fetchTradingViewHistory(SIGNAL_SCAN_SYMBOL, SIGNAL_SCAN_INTERVAL, 1000),
      fetchTradingViewHistory(SIGNAL_SCAN_SYMBOL, '1d', 300),
    ]);
    const closed = candles.filter((candle) => candle.time + SIGNAL_SCAN_SECONDS <= nowSeconds);
    if (closed.length < 300) throw new Error('not enough candles');
    // The newest candle can reach the feed a little late: try again for a minute,
    // or its arrow would never be sent. A longer hole means the market is closed.
    const missing = (bucket - 1) * SIGNAL_SCAN_SECONDS - closed.at(-1).time;
    if (missing > 0 && missing <= 3600 && nowSeconds % SIGNAL_SCAN_SECONDS < 60) return;
    lastSignalScanBucket = bucket;

    const levels = computeLevels(closed, daily, SIGNAL_SCAN_INTERVAL, 0);
    const { markers } = computeIndicators(closed, levels, {
      interval: SIGNAL_SCAN_INTERVAL,
      hideDiamondSignals: true,
      // Only what the chart draws by default: no "OK" / ADD arrows.
      hideProbabilitySignals: true,
      hideAddSignals: true,
      levelsAt: computeSessionLevels(closed, daily, SIGNAL_SCAN_INTERVAL, 0),
    });
    const marker = [...markers].reverse().find((item) => (
      (testMode || item.index === closed.length - 1)
      && item.grade === 'A'
      && (item.kind === 'buy-arrow' || item.kind === 'sell-arrow')
    ));
    if (!marker) return;

    const isBuy = marker.kind === 'buy-arrow';
    const side = isBuy ? 'BUY' : 'SELL';
    const broadcastId = `${SIGNAL_SCAN_SYMBOL}-${SIGNAL_SCAN_INTERVAL}-${marker.time}-${side}`;
    const broadcastRef = db.collection(signalBroadcastsCollectionName).doc(broadcastId);
    if (!testMode && (await broadcastRef.get()).exists) return;

    const entry = Number.isFinite(Number(marker.entry)) ? Number(marker.entry) : closed.at(-1).close;
    const trade = signalTradeLevels(entry, isBuy, marker.stopMove);
    // A signal that already ran (price reached SL or TP1 since the signal
    // candle closed) is not sent: it is too late to enter.
    const after = candles.filter((candle) => candle.time > marker.time);
    const live = tradingViewStreams.get(tradingViewSymbol(SIGNAL_SCAN_SYMBOL))?.lastPrice;
    const highs = after.map((candle) => candle.high).concat(Number.isFinite(live) ? [live] : []);
    const lows = after.map((candle) => candle.low).concat(Number.isFinite(live) ? [live] : []);
    const reachedTp = highs.length && (isBuy ? Math.max(...highs) >= trade.tp1 : Math.min(...lows) <= trade.tp1);
    const reachedSl = lows.length && (isBuy ? Math.min(...lows) <= trade.sl : Math.max(...highs) >= trade.sl);
    if (!testMode && (reachedTp || reachedSl)) {
      await broadcastRef.set({ id: broadcastId, side, entry, skipped: reachedTp ? 'tp' : 'sl', createdAt: nowIso() });
      console.log(`Signal ${broadcastId}: not sent, price already reached ${reachedTp ? 'TP1' : 'SL'}.`);
      return;
    }
    await broadcastRef.set({ id: broadcastId, side, entry, ...trade, time: marker.time, createdAt: nowIso() });
    if (!testMode || process.env.SIGNAL_SCAN_TEST_TELEGRAM === '1') {
      try {
        await postSignalToTelegram(db, marker, isBuy, entry);
      } catch (error) {
        console.warn(`Telegram signal failed: ${error.message}`);
      }
    }
  } catch (error) {
    console.warn(`Signal scan failed: ${error.message}`);
  } finally {
    signalScanRunning = false;
  }
}

async function handleSignalAlertPrefs(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;
  try {
    const payload = await readJsonBody(req);
    const auth = await resolveSession(await loadAuthStore(), payload, req);
    if (!hasVip(auth.user)) throw vipRequiredError();
    const db = requireFirestore();
    const devices = db.collection(pushSubscriptionsCollectionName);
    const ref = db.collection(signalAlertPrefsCollectionName).doc(auth.user.id);
    const saved = await ref.get();
    let accountOn = saved.exists && saved.data()?.enabled === true;
    const endpoint = String(payload.endpoint || '').trim();
    if (typeof payload.enabled === 'boolean') {
      const id = endpoint ? pushSubscriptionId(endpoint) : '';
      const own = await devices.where('ownerId', '==', auth.user.id).get();
      if (payload.enabled && !own.docs.some((document) => document.id === id)) {
        throw sessionError(409, 'Máy này chưa đăng ký nhận thông báo. Hãy bấm bật lại.');
      }
      // First 🔔 of the account: devices that only had price alerts stay quiet.
      await Promise.all(own.docs
        .filter((document) => document.id === id || (payload.enabled && !accountOn))
        .map((document) => document.ref.set({ muted: !(payload.enabled && document.id === id) }, { merge: true })));
      if (payload.enabled && !accountOn) {
        await ref.set({ userId: auth.user.id, enabled: true, updatedAt: nowIso() }, { merge: true });
        accountOn = true;
      }
    }
    if (typeof payload.silent === 'boolean') {
      const device = endpoint ? await devices.doc(pushSubscriptionId(endpoint)).get() : null;
      if (!device?.exists || device.data().ownerId !== auth.user.id) {
        throw sessionError(409, 'Máy này chưa bật thông báo.');
      }
      await device.ref.set({ silent: payload.silent }, { merge: true });
    }
    const device = await readPushDevice(db, auth.user.id, endpoint);
    sendJson(res, 200, { ok: true, enabled: accountOn && device.signals, silent: device.silent });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Không lưu được cài đặt thông báo.', reason: error.reason });
  }
}

// --- Signal box ("Hộp kèo") ------------------------------------------------------
// A chat VIP members read. Admins write in it, and members too when an admin
// opened the chat. An admin message can notify every member who switched 🔔 on;
// tapping the notification opens the box.
const SIGNAL_BOX_URL = '/?keo=1';
const signalFeedCollectionName = process.env.FIRESTORE_SIGNAL_FEED_COLLECTION || 'craziiSignalFeed';
const signalFeed = createFeed({
  requireDb: requireFirestore,
  postsName: signalFeedCollectionName,
  imagesName: process.env.FIRESTORE_SIGNAL_FEED_IMAGES_COLLECTION || 'craziiSignalFeedImages',
});
// Members' messages are kept apart, so a busy chat never pushes the orders out.
const memberChat = createFeed({
  requireDb: requireFirestore,
  postsName: process.env.FIRESTORE_MEMBER_CHAT_COLLECTION || 'craziiMemberChat',
  imagesName: process.env.FIRESTORE_MEMBER_CHAT_IMAGES_COLLECTION || 'craziiMemberChatImages',
});
const limitMemberChat = createRateLimit(8, 60 * 1000);
const avatars = createAvatars({
  requireDb: requireFirestore,
  ownersName: process.env.FIRESTORE_AVATARS_COLLECTION || 'craziiAvatars',
  imagesName: process.env.FIRESTORE_AVATAR_IMAGES_COLLECTION || 'craziiAvatarImages',
});
const limitAvatarChanges = createRateLimit(10, 10 * 60 * 1000);

// Everyone who is signed in, VIP or not. Without `image` it only answers which
// picture the account has now.
async function handleAccountAvatar(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;
  try {
    const payload = await readJsonBody(req, 100000);
    const { user } = await resolveSession(await loadAuthStore(), payload, req);
    if (payload.image !== undefined) limitAvatarChanges(user.id);
    const avatar = payload.image === undefined ? await avatars.keyOf(user.id) : await avatars.set(user.id, payload.image);
    sendJson(res, 200, { ok: true, avatar });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Không xử lý được.', reason: error.reason });
  }
}

async function sendAvatarImage(res, key) {
  const image = await avatars.read(key).catch(() => null);
  if (!image) {
    sendJson(res, 404, { ok: false, error: 'Không tìm thấy ảnh.' });
    return;
  }
  // A key always means the same picture.
  res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': image.length,
    'Cache-Control': 'private, max-age=604800, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(image);
}
let signalBoxSettings = null;

async function loadSignalBoxSettings() {
  if (!signalBoxSettings) {
    const document = await runtimeDoc('signalBox').get();
    signalBoxSettings = { membersCanChat: document.exists && document.data().membersCanChat === true };
  }
  return signalBoxSettings;
}

async function notifyFeedPost(post) {
  // Everyone with 🔔 on, the admin who wrote it included.
  const recipients = await signalAlertRecipients(requireFirestore());
  const notification = {
    title: 'KIM CHỈ VÀNG',
    body: post.text ? post.text.slice(0, 300) : 'Đã gửi một ảnh',
    url: SIGNAL_BOX_URL,
    ttl: 24 * 60 * 60, // a message is still worth reading later, an order is not
  };
  const results = await Promise.all(recipients.map((userId) => (
    sendWebPushToUser(userId, notification, `feed:${post.id}`, { signals: true }).catch((error) => {
      console.warn(`Box push failed for ${userId}: ${error.message}`);
      return 0;
    })
  )));
  return { members: results.filter((count) => count > 0).length, devices: results.reduce((sum, count) => sum + count, 0) };
}

async function viewFeedPost(post, userId) {
  // A fill, TP or SL is shown as an answer to its order, whatever came between.
  const replyTo = post.replyTo || answeredOrderPost(post.id);
  return { ...viewPost(post, userId), ...(replyTo ? { replyTo } : {}), avatar: await avatars.keyOf(post.authorId) };
}

// The message somebody answers: only its id is kept, the page has the rest.
async function readReplyTo(payload) {
  const id = String(payload.replyTo || '');
  if (!id) return {};
  if (!/^[\w-]{1,120}$/.test(id)) throw sessionError(400, 'Không tìm thấy tin này.');
  await (id.startsWith('msg_') ? memberChat : signalFeed).find(id);
  return { replyTo: id };
}

// An admin's order: numbered, saved in the box, sent to the phones, followed.
async function createManualOrder(payload, user) {
  let market;
  try {
    market = (await fetchMonitorBars(RT_ALERT_SYMBOL, Math.floor(Date.now() / 1000) - 60)).bars.at(-1).close;
  } catch (error) {
    throw sessionError(503, 'Chưa lấy được giá vàng, thử lại sau ít giây nhé.');
  }
  const order = cleanOrder(payload.order, market);
  const note = String(payload.text || '').trim();
  const { image } = note || payload.image ? cleanPost(payload) : { image: '' };
  const id = createId('post');
  const saved = await rtJournal.add(id, order, RT_ALERT_SYMBOL);
  order.number = saved.number;
  const post = await rtJournal.publish(async () => {
    const added = await signalFeed.add({ id, kind: 'admin', text: note, author: 'Admin', authorId: user.id, order: orderCard(saved) }, image);
    await pushToSignalMembers({ ...manualOrderMessage(order, RT_ALERT_SYMBOL, note), requireInteraction: true }, `rt:${id}`)
      .catch((error) => console.warn(`Order push failed: ${error.message}`));
    return added;
  });
  return { post: await viewFeedPost(post, user.id) };
}

async function runSignalFeedAction(action, payload, user) {
  const isAdmin = user.role === 'admin';
  const settings = await loadSignalBoxSettings();
  const canPost = isAdmin || settings.membersCanChat;

  if (action === 'list') {
    const posts = await Promise.all([...await signalFeed.list(), ...await memberChat.list()]
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .map((post) => viewFeedPost(post, user.id)));
    return { posts, canPost, isAdmin, membersCanChat: settings.membersCanChat };
  }

  if (action === 'open-chat') {
    if (!isAdmin) throw sessionError(403, 'Chỉ admin mới bật hoặc tắt chat được.');
    const membersCanChat = payload.open === true;
    await runtimeDoc('signalBox').set({ membersCanChat, updatedAt: nowIso() }, { merge: true });
    signalBoxSettings = { membersCanChat };
    return { membersCanChat };
  }

  if (action === 'post') {
    if (!canPost) throw sessionError(403, 'Admin đang tắt chat của thành viên.');
    const { text, image } = cleanPost(payload);
    const reply = await readReplyTo(payload);
    if (!isAdmin) {
      limitMemberChat(user.id);
      // Never show an e-mail address to the other members.
      const author = String(user.displayName || '').split('@')[0].trim().slice(0, 40) || 'Thành viên';
      const post = await memberChat.add({ id: createId('msg'), kind: 'member', text, author, authorId: user.id, ...reply }, image);
      return { post: await viewFeedPost(post, user.id), sent: null };
    }
    const post = await signalFeed.add({ id: createId('post'), kind: 'admin', text, author: 'Admin', authorId: user.id, ...reply }, image);
    // The message is saved: a push problem is reported, not treated as a failure.
    let sent = null;
    if (payload.notify !== false) {
      sent = await notifyFeedPost(post).catch((error) => {
        console.warn(`Box notification failed: ${error.message}`);
        return { members: 0, devices: 0, failed: true };
      });
    }
    return { post: await viewFeedPost(post, user.id), sent };
  }

  if (action === 'order') {
    if (!isAdmin) throw sessionError(403, 'Chỉ admin tạo lệnh được.');
    return createManualOrder(payload, user);
  }

  if (action === 'rebuild-orders') {
    if (!isAdmin) throw sessionError(403, 'Chỉ admin dựng lại kho kèo được.');
    return rebuildRtOrders();
  }

  const id = String(payload.id || '');
  if (!/^[\w-]{1,120}$/.test(id)) throw sessionError(400, 'Không tìm thấy tin này.');
  if (action === 'cancel-order') {
    if (!isAdmin) throw sessionError(403, 'Chỉ admin hủy lệnh được.');
    if (!await rtJournal.cancel(id)) throw sessionError(409, 'Lệnh này đã khớp hoặc đã đóng, không hủy được nữa.');
    return {};
  }
  const feed = id.startsWith('msg_') ? memberChat : signalFeed;
  if (action === 'image') {
    const image = await feed.image(id);
    if (!image) throw sessionError(404, 'Không tìm thấy ảnh.');
    return { image };
  }
  if (action === 'react') {
    return { post: await viewFeedPost(await feed.react(id, user.id, String(payload.emoji || '')), user.id) };
  }
  if (action === 'edit' || action === 'delete') {
    const post = await feed.find(id);
    const own = post.authorId === user.id;
    if (action === 'edit') {
      // Admins edit any admin message; nobody rewrites what a member said.
      const allowed = post.kind === 'admin' ? isAdmin : post.kind === 'member' && own && canPost;
      if (!allowed) throw sessionError(403, 'Bạn không sửa được tin này.');
      if (post.order) throw sessionError(400, 'Lệnh đã gửi thì không sửa được. Hãy hủy rồi tạo lệnh mới.');
      return { post: await viewFeedPost(await feed.edit(id, payload), user.id) };
    }
    if (!isAdmin && !own) throw sessionError(403, 'Bạn không xóa được tin này.');
    // An order that already runs is still counted; one that waits must not go on unseen.
    if (post.order?.manual) await rtJournal.cancel(id);
    await feed.remove(id);
    return {};
  }
  throw sessionError(404, 'Không tìm thấy.');
}

async function handleSignalFeedApi(req, res, url) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;
  try {
    const payload = await readJsonBody(req, 1000000);
    const auth = await resolveSession(await loadAuthStore(), payload, req);
    if (!hasVip(auth.user)) throw vipRequiredError();
    const result = await runSignalFeedAction(url.pathname.slice('/api/feed/'.length), payload, auth.user);
    sendJson(res, 200, { ok: true, ...result });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Không xử lý được.', reason: error.reason });
  }
}

// --- RT orders (phone notifications) --------------------------------------------
// When price comes back to a valid M30 RT zone of XAUUSD that is with the H1
// trend, every VIP member who switched 🔔 on gets the order (Entry, SL, TP1-4),
// even with the site closed.
const RT_ALERT_SYMBOL = 'XAUUSD';
const RT_ALERT_REFRESH_MS = 60000;
let rtRefreshRunning = false;
let rtTrendNow = null; // of H1, from its last closed candle
let rtSending = Promise.resolve();
const rtWatcher = createRtWatcher({
  computeZones: computeRtZones,
  onTouch: (...touch) => {
    // One after the other, so two zones touched together see each other.
    rtSending = rtSending.then(() => sendRtOrder(...touch)).catch((error) => console.warn(`RT order failed: ${error.message}`));
  },
});
const onRtPrice = (price) => {
  rtJournal.tick(price);
  rtWatcher.tick(price);
};

// Every order is followed to its last TP or its SL (rt-journal.js).
const rtOrdersCollectionName = process.env.FIRESTORE_RT_ORDERS_COLLECTION || 'craziiRtOrders';
const rtJournal = createRtJournal({
  requireDb: requireFirestore,
  ordersName: rtOrdersCollectionName,
  countersName: runtimeCollectionName,
  dateKey: currentSignalNumberDateKey,
  announce: announceRtResult,
  onChange: (order) => signalFeed.update(orderPostId(order.id), {
    order: orderCard(order),
  }),
});

// Deletes the old orders and works out yesterday's and today's again: see rt-rebuild.js. After
// the orders being sent, and before the next one.
function rebuildRtOrders() {
  const work = rtSending.then(() => rebuildOrders({
    db: requireFirestore(),
    ordersName: rtOrdersCollectionName,
    countersName: runtimeCollectionName,
    postsName: signalFeedCollectionName,
    backupName: process.env.FIRESTORE_ORDER_BACKUPS_COLLECTION || 'craziiOrderBackups',
    journal: rtJournal,
    computeZones: computeRtZones,
    computeTrend: computeTrendStructure,
    dateKey: currentSignalNumberDateKey,
    symbol: RT_ALERT_SYMBOL,
    loadCandles: async () => ({
      h1: await fetchTradingViewHistory(RT_ALERT_SYMBOL, RT_TREND_FRAME, 1100),
      m30: await fetchTradingViewHistory(RT_ALERT_SYMBOL, RT_FRAME, 1200), // 1000 before each minute of both days
      m1: await fetchTradingViewHistory(RT_ALERT_SYMBOL, '1m', 4000), // 55 hours at most
    }),
  })).finally(() => signalFeed.reload());
  rtSending = work.catch((error) => console.warn(`RT orders not rebuilt: ${error.message}`));
  return work;
}
async function pushToSignalMembers(notification, deliveryId) {
  const recipients = await signalAlertRecipients(requireFirestore());
  const results = await Promise.all(recipients.map((userId) => (
    sendWebPushToUser(userId, { ...notification, url: SIGNAL_BOX_URL }, deliveryId, { signals: true }).catch((error) => {
      console.warn(`RT push failed for ${userId}: ${error.message}`);
      return 0;
    })
  )));
  const sent = results.reduce((sum, count) => sum + count, 0);
  console.log(`${notification.title}: pushed to ${sent} device(s) of ${recipients.length} member(s).`);
}

// A TP, SL or the summary: into the box and to the phones. During a deploy two
// servers run side by side; the one that saves the message first sends it.
async function announceRtResult(message, id, ttl) {
  const post = { id: resultPostId(id), kind: 'rt', tone: message.tone, text: `${message.title}\n${message.body}` };
  const added = await signalFeed.add(post).catch((error) => {
    console.warn(`RT result not saved in the box: ${error.message}`);
    return post;
  });
  if (added) await pushToSignalMembers({ title: message.title, body: message.body, ttl }, `rtr:${id}`);
}

// TPs and SL reached while the live price was not there (restart, feed down).
let rtCheck = null;
function checkRtOrders() {
  rtCheck = rtCheck || runRtCheck().finally(() => {
    rtCheck = null;
  });
  return rtCheck;
}

// Orders in the box that were sent without a number (by an older version, or
// when saving failed) are numbered and followed from the time they were sent.
const rtAdopted = new Set();
async function adoptRtOrders() {
  const posts = [...await signalFeed.list()].reverse();
  for (const { id, kind, order, createdAt } of posts) {
    if (kind !== 'rt' || !order || order.number || rtAdopted.has(id)) continue;
    if (rtJournal.dayOf(Date.parse(createdAt)) < rtJournal.finishedDay()) continue;
    await rtJournal.add(id.replace(/^rt-/, '').replace(/-/g, ':'), order, RT_ALERT_SYMBOL, Date.parse(createdAt));
    rtAdopted.add(id);
  }
}

// true: every order is up to date.
async function runRtCheck() {
  if (!getFirestore()) return false;
  try {
    await rtJournal.load();
    await adoptRtOrders();
    if (rtJournal.openCount()) {
      const feed = await fetchMonitorBars(RT_ALERT_SYMBOL, rtJournal.oldestBar());
      rtJournal.check(feed.bars, feed.complete);
    }
    return !rtJournal.isQuiet();
  } catch (error) {
    console.warn(`RT orders check failed: ${error.message}`);
    return false;
  }
}

async function sendRtOrder(zone, price, drawn) {
  const trend = rtTrendNow;
  const { order, skip } = decideRtOrder(zone, price, drawn, trend, rtJournal);
  if (!order) {
    console.log(`RT order ${zone.id}: not sent, ${skip}.`);
    return;
  }
  if (!getFirestore()) return;
  const saved = await rtJournal.add(zone.id, order, RT_ALERT_SYMBOL).catch((error) => {
    console.warn(`RT order not numbered: ${error.message}`);
    return { number: 0 };
  });
  if (!saved) return; // sent before a restart
  if (saved.number) order.number = saved.number;
  const message = rtOrderMessage(order, RT_ALERT_SYMBOL, order.number, zone.touch, trend);
  await rtJournal.publish(async () => {
    // Kept in the signal box too; a failure there must not stop the notification.
    await signalFeed.add({ id: orderPostId(zone.id), kind: 'rt', title: message.title, text: message.body, order })
      .catch((error) => console.warn(`RT order not saved in the box: ${error.message}`));
    await pushToSignalMembers({ ...message, requireInteraction: true }, `rt:${RT_ALERT_SYMBOL}:${zone.id}`);
  });
}

async function refreshRtZones() {
  if (rtRefreshRunning || !getFirestore()) return;
  rtRefreshRunning = true;
  try {
    getTradingViewStream(RT_ALERT_SYMBOL).watchers.add(onRtPrice);
    // 1000 candles, like the chart, so the zones and the line are the same ones.
    const [candles, trendCandles] = await Promise.all([RT_FRAME, RT_TREND_FRAME]
      .map((frame) => fetchTradingViewHistory(RT_ALERT_SYMBOL, frame, 1000)));
    const now = Math.floor(Date.now() / 1000);
    rtTrendNow = rtTrend(trendCandles, now, computeTrendStructure); // before the zones: they can send an order at once
    rtWatcher.update(RT_FRAME, candles, now);
  } catch (error) {
    console.warn(`RT zones refresh failed: ${error.message}`);
  } finally {
    rtRefreshRunning = false;
  }
}

// Three seconds into every minute: a candle that just closed counts at once.
function scheduleRtRefresh() {
  setTimeout(() => {
    refreshRtZones();
    scheduleRtRefresh();
  }, RT_ALERT_REFRESH_MS - (Date.now() % RT_ALERT_REFRESH_MS) + 3000);
}

// --- Price alerts ------------------------------------------------------------
// A VIP member sets a price; when the live TradingView quote reaches it the
// server sends a Web Push to that member's devices, even with the site closed.
const priceAlertLimitPerUser = 20;
const priceAlerts = new Map(); // id -> alert (active ones only)
const priceAlertWatchers = new Map(); // tv symbol -> watcher function
let priceAlertsLoaded = false;

function formatAlertPrice(value) {
  const number = Number(value);
  const digits = Math.abs(number) >= 100 ? 2 : 5;
  return number.toFixed(digits);
}

function publicPriceAlert(alert) {
  return {
    id: alert.id,
    symbol: alert.symbol,
    price: alert.price,
    direction: alert.direction,
    note: alert.note || '',
    createdAt: alert.createdAt,
  };
}

function syncPriceAlertWatchers() {
  const needed = new Set([...priceAlerts.values()].map((alert) => tradingViewSymbol(alert.symbol)));
  for (const [tvSymbol, watcher] of priceAlertWatchers) {
    if (needed.has(tvSymbol)) continue;
    const stream = tradingViewStreams.get(tvSymbol);
    stream?.watchers.delete(watcher);
    priceAlertWatchers.delete(tvSymbol);
    stopTradingViewStreamIfIdle(stream);
  }
  for (const alert of priceAlerts.values()) {
    const tvSymbol = tradingViewSymbol(alert.symbol);
    if (priceAlertWatchers.has(tvSymbol)) continue;
    const watcher = (price) => checkPriceAlerts(tvSymbol, price);
    priceAlertWatchers.set(tvSymbol, watcher);
    try {
      getTradingViewStream(alert.symbol).watchers.add(watcher);
    } catch (error) {
      priceAlertWatchers.delete(tvSymbol);
      console.warn(`Price alert stream failed for ${alert.symbol}: ${error.message}`);
    }
  }
}

async function loadPriceAlerts() {
  const db = getFirestore();
  if (!db) return;
  try {
    const snapshot = await db.collection(priceAlertsCollectionName).where('active', '==', true).get();
    for (const document of snapshot.docs) {
      const alert = document.data();
      if (alert?.id && Number.isFinite(Number(alert.price))) priceAlerts.set(alert.id, alert);
    }
    priceAlertsLoaded = true;
    syncPriceAlertWatchers();
    if (priceAlerts.size) console.log(`Watching ${priceAlerts.size} price alert(s).`);
  } catch (error) {
    console.warn(`Price alerts not loaded: ${error.message}`);
  }
}

function checkPriceAlerts(tvSymbol, price) {
  for (const alert of priceAlerts.values()) {
    if (alert.firing || tradingViewSymbol(alert.symbol) !== tvSymbol) continue;
    const reached = alert.direction === 'above' ? price >= alert.price : price <= alert.price;
    if (!reached) continue;
    alert.firing = true;
    firePriceAlert(alert, price).catch((error) => {
      alert.firing = false;
      console.warn(`Price alert ${alert.id} failed: ${error.message}`);
    });
  }
}

async function firePriceAlert(alert, price) {
  priceAlerts.delete(alert.id);
  syncPriceAlertWatchers();
  const triggeredAt = nowIso();
  const db = getFirestore();
  if (db) {
    await db.collection(priceAlertsCollectionName).doc(alert.id).set(
      { active: false, triggeredAt, triggerPrice: price },
      { merge: true },
    );
  }
  const arrow = alert.direction === 'above' ? '▲' : '▼';
  const body = [
    `${arrow} ${alert.symbol} đã chạm ${formatAlertPrice(alert.price)} (giá hiện tại ${formatAlertPrice(price)}).`,
    alert.note ? `Ghi chú: ${alert.note}` : '',
  ].filter(Boolean).join('\n');
  await sendWebPushToUser(alert.ownerId, {
    title: `⏰ Cảnh báo giá ${alert.symbol}`,
    body,
    url: '/',
    requireInteraction: true,
  }, `alert:${alert.id}`);
}

async function handlePriceAlertsApi(req, res, url) {
  if (req.method !== 'POST' || !['/api/alerts/list', '/api/alerts/create', '/api/alerts/delete'].includes(url.pathname)) {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  if (rejectCrossOrigin(req, res)) return;
  try {
    const payload = await readJsonBody(req);
    const auth = await resolveSession(await loadAuthStore(), payload, req);
    if (!hasVip(auth.user)) throw vipRequiredError();
    if (!priceAlertsLoaded) await loadPriceAlerts();
    const db = requireFirestore();
    const mine = () => [...priceAlerts.values()]
      .filter((alert) => alert.ownerId === auth.user.id)
      .sort((left, right) => left.price - right.price);

    if (url.pathname === '/api/alerts/create') {
      const symbol = String(payload.symbol || 'XAUUSD').trim().toUpperCase().replace('/', '');
      if (!/^[A-Z0-9:._-]{2,30}$/.test(symbol)) throw sessionError(400, 'Mã không hợp lệ.');
      const price = Number(payload.price);
      if (!Number.isFinite(price) || price <= 0) throw sessionError(400, 'Mức giá không hợp lệ.');
      if (mine().length >= priceAlertLimitPerUser) {
        throw sessionError(400, `Tối đa ${priceAlertLimitPerUser} cảnh báo đang chờ. Xóa bớt rồi thêm.`);
      }
      const stream = getTradingViewStream(symbol);
      const current = Number.isFinite(stream.lastPrice) ? stream.lastPrice : Number(payload.currentPrice);
      if (!Number.isFinite(current)) throw sessionError(400, 'Chưa có giá hiện tại, thử lại sau vài giây.');
      if (Math.abs(current - price) < 1e-9) throw sessionError(400, 'Mức giá đang bằng giá hiện tại.');
      const alert = {
        id: createId('alert'),
        ownerId: auth.user.id,
        symbol,
        price,
        direction: price > current ? 'above' : 'below',
        note: String(payload.note || '').trim().slice(0, 80),
        createdAt: nowIso(),
        createdPrice: current,
        active: true,
      };
      await db.collection(priceAlertsCollectionName).doc(alert.id).set(alert);
      priceAlerts.set(alert.id, alert);
      syncPriceAlertWatchers();
    }

    if (url.pathname === '/api/alerts/delete') {
      const alert = priceAlerts.get(String(payload.id || ''));
      if (alert && alert.ownerId === auth.user.id) {
        priceAlerts.delete(alert.id);
        await db.collection(priceAlertsCollectionName).doc(alert.id).set({ active: false, deletedAt: nowIso() }, { merge: true });
        syncPriceAlertWatchers();
      }
    }

    sendJson(res, 200, { ok: true, alerts: mine().map(publicPriceAlert), limit: priceAlertLimitPerUser });
  } catch (error) {
    sendJson(res, error.status || 400, { ok: false, error: error.message || 'Không xử lý được cảnh báo giá.', reason: error.reason });
  }
}
// ------------------------------------------------------------------------------

function getTradingViewStream(symbol) {
  const tvSymbol = tradingViewSymbol(symbol);
  let stream = tradingViewStreams.get(tvSymbol);
  if (stream) return stream;

  if (!tradingViewClient) tradingViewClient = tv();
  const clients = new Set();
  const quoteStream = tradingViewClient.symbol(tvSymbol).stream(['lp', 'bid', 'ask']);
  stream = { key: tvSymbol, symbol: tvSymbol, clients, quoteStream, watchers: new Set(), lastPrice: null };
  quoteStream.on('price', (quote) => {
    const price = Number(quote?.price ?? quote?.lp);
    if (!Number.isFinite(price)) return;
    stream.lastPrice = price;
    for (const watcher of stream.watchers) {
      try {
        watcher(price);
      } catch (error) {
        console.warn(`Price watcher failed for ${tvSymbol}: ${error.message}`);
      }
    }
    const payload = {
      type: 'price',
      source: 'tradingview-oanda',
      symbol: tvSymbol,
      price,
      bid: Number.isFinite(Number(quote?.bid)) ? Number(quote.bid) : undefined,
      ask: Number.isFinite(Number(quote?.ask)) ? Number(quote.ask) : undefined,
      timestamp: Date.now(),
    };
    for (const client of clients) sendWebSocketJson(client, payload);
  });
  tradingViewStreams.set(tvSymbol, stream);
  return stream;
}

function stopTradingViewStreamIfIdle(stream) {
  if (!stream || stream.clients.size || stream.watchers?.size) return;
  stream.quoteStream.stop?.();
  tradingViewStreams.delete(stream.key);
}

function tradingViewTimeframe(interval) {
  return ({
    '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '4h': '240',
    '8h': '480', '12h': '720', '1d': '1D', '1w': '1W', '1mo': '1M',
  })[interval] || '5';
}

async function fetchTradingViewHistory(symbol, interval, limit) {
  if (!tradingViewClient) tradingViewClient = tv();
  const candles = await tradingViewClient.symbol(tradingViewSymbol(symbol)).candles({
    timeframe: tradingViewTimeframe(interval),
    count: Math.min(Math.max(Number(limit) || 1000, 1), 5000),
  });
  return candles.map((candle) => ({
    time: Number(candle.time),
    open: Number(candle.open),
    high: Number(candle.high),
    low: Number(candle.low),
    close: Number(candle.close),
    volume: Math.max(Number(candle.volume) || 1, 1),
  })).filter((candle) => Number.isFinite(candle.time) && Number.isFinite(candle.close));
}

function stopPriceStreamIfIdle(key) {
  const stream = priceStreams.get(key);
  if (!stream || stream.clients.size) return;
  clearInterval(stream.timer);
  priceStreams.delete(key);
}

function getPriceStream(symbol, token = '') {
  const key = priceStreamKey(symbol, token);
  let stream = priceStreams.get(key);
  if (stream) return stream;

  stream = {
    key,
    symbol: String(symbol || 'XAUUSD').trim().toUpperCase(),
    token: String(token || '').trim(),
    clients: new Set(),
    timer: null,
    busy: false,
  };

  const tick = async () => {
    if (stream.busy) return;
    stream.busy = true;
    try {
      const price = await fetchRealtimePrice(stream.symbol, stream.token);
      const payload = {
        type: 'price',
        source: 'twelvedata-proxy',
        symbol: stream.symbol,
        price,
        timestamp: Date.now(),
      };
      for (const client of stream.clients) sendWebSocketJson(client, payload);
    } catch (error) {
      const payload = {
        type: 'error',
        source: 'twelvedata-proxy',
        symbol: stream.symbol,
        error: error.message,
        timestamp: Date.now(),
      };
      for (const client of stream.clients) sendWebSocketJson(client, payload);
    } finally {
      stream.busy = false;
    }
  };

  stream.timer = setInterval(tick, realtimePricePollMs);
  priceStreams.set(key, stream);
  tick();
  return stream;
}

async function handlePriceWebSocket(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }

  try {
    const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
    if (await enforceDeviceGate(req, { writeHead: () => {}, end: () => {} })) {
      socket.destroy();
      return;
    }
    // Guests may watch the live price too; a session, if sent, must be valid.
    const sessionId = String(url.searchParams.get('sessionId') || '').trim();
    if (sessionId) {
      const store = await loadAuthStore();
      await resolveSession(store, { sessionId }, req);
    } else if (guestRateLimited(req)) {
      socket.destroy();
      return;
    }

    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${websocketAcceptKey(key)}`,
      '',
      '',
    ].join('\r\n'));

    const source = url.searchParams.get('source') || 'twelvedata-proxy';
    const requestedSymbol = url.searchParams.get('symbol') || 'XAUUSD';
    const stream = source === 'tradingview'
      ? getTradingViewStream(requestedSymbol)
      : getPriceStream(requestedSymbol, url.searchParams.get('apikey') || url.searchParams.get('token') || '');
    stream.clients.add(socket);
    sendWebSocketJson(socket, {
      type: 'ready',
      source: source === 'tradingview' ? 'tradingview-oanda' : 'twelvedata-proxy',
      symbol: stream.symbol,
      intervalMs: source === 'tradingview' ? 0 : realtimePricePollMs,
      timestamp: Date.now(),
    });

    const cleanup = () => {
      stream.clients.delete(socket);
      if (source === 'tradingview') stopTradingViewStreamIfIdle(stream);
      else stopPriceStreamIfIdle(stream.key);
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
    socket.on('data', (buffer) => {
      const opcode = buffer[0] & 0x0f;
      if (opcode === 0x8) closeWebSocket(socket);
      if (opcode === 0x9 && !socket.destroyed) socket.write(Buffer.from([0x8a, 0x00]));
    });
  } catch (error) {
    console.warn(`Price websocket refused: ${error.message}`);
    socket.destroy();
  }
}

function formatServerTradePrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '--';
  return number.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

function formatServerEntryRange(signal) {
  if (signal.entryText) return String(signal.entryText);
  const entryLow = Number(signal.entryLow);
  const entryHigh = Number(signal.entryHigh);
  if (Number.isFinite(entryLow) && Number.isFinite(entryHigh)) {
    return signal.isBuy === true || signal.side === 'BUY'
      ? `${formatServerTradePrice(Math.max(entryLow, entryHigh))} - ${formatServerTradePrice(Math.min(entryLow, entryHigh))}`
      : `${formatServerTradePrice(Math.min(entryLow, entryHigh))} - ${formatServerTradePrice(Math.max(entryLow, entryHigh))}`;
  }
  return formatServerTradePrice(signal.entry);
}

function formatServerTradeUpdate(signal, result, price) {
  const resultText = String(result).toUpperCase();
  const targetPrice = resultText === 'BE' ? signal.entry : resultText === 'SL' ? signal.sl : signal[resultText.toLowerCase()];
  return [
    `${resultText.startsWith('TP') ? '✅' : resultText === 'BE' ? '🟡' : '❌'} KÈO ${signal.number || ''} ${signal.side} ĐÃ ${resultText}`.trim(),
    `Mã: ${signal.symbol} | Khung: ${signal.interval}`,
    `Entry: ${formatServerEntryRange(signal)} | ${resultText}: ${formatServerTradePrice(targetPrice)}`,
    `Giá kiểm tra: ${formatServerTradePrice(price)}`,
  ].join('\n');
}

async function notifySignalOwner(signal, result, price, deliveryId) {
  const message = formatServerTradeUpdate(signal, result, price);
  try {
    await sendUserNotifications(signal.ownerId, message, deliveryId);
  } catch (error) {
    console.warn('Signal notification failed for ' + signal.ownerId + ': ' + error.message);
  }
}

// 1-minute candles since `from`, so a wick between two checks is not missed.
// Same feed as the signals. If it is down, the last known price is used and the
// candles are caught up on the next check.
async function fetchMonitorBars(symbol, from) {
  const minutes = Math.ceil((Date.now() / 1000 - from) / 60) + 5;
  try {
    const bars = await fetchTradingViewHistory(symbol, '1m', Math.min(Math.max(minutes, 10), 5000));
    if (bars.length) return { bars, complete: true };
    throw new Error('no candles');
  } catch (error) {
    console.warn(`Signal monitor candles for ${symbol}: ${error.message}`);
    const price = await fetchSignalPrice(symbol);
    const time = Math.floor(Date.now() / 60000) * 60;
    return { bars: [{ time, high: price, low: price, close: price }], complete: false };
  }
}

async function monitorTradeSignals() {
  if (signalMonitorRunning) return;
  const db = getFirestore();
  if (!db) return;
  signalMonitorRunning = true;
  try {
    const snapshot = await db.collection(telegramSignalsCollectionName).where('closed', '==', false).get();
    const bySymbol = new Map();
    for (const document of snapshot.docs) {
      const item = { reference: document.ref, signal: document.data() };
      if (!bySymbol.has(item.signal.symbol)) bySymbol.set(item.signal.symbol, []);
      bySymbol.get(item.signal.symbol).push(item);
    }
    for (const [symbol, items] of bySymbol) {
      let feed;
      try {
        feed = await fetchMonitorBars(symbol, Math.min(...items.map(({ signal }) => monitorStart(signal))));
      } catch (error) {
        console.warn(`Signal monitor price error for ${symbol}: ${error.message}`);
        continue;
      }
      for (const { reference, signal } of items) {
        const { updates, events } = advanceSignal(signal, feed.bars);
        if (!feed.complete) updates.monitorBar = monitorStart(signal);
        for (const { result, price } of events) {
          await notifySignalOwner(signal, result, price, 'result:' + signal.id + ':' + result);
        }
        await reference.set({
          ...updates, lastPrice: feed.bars.at(-1).close, checkedAt: nowIso(), updatedAt: nowIso(),
        }, { merge: true });
      }
    }
  } catch (error) {
    console.error(`Signal monitor error: ${error.message}`);
  } finally {
    signalMonitorRunning = false;
  }
}

async function proxyJson(res, target) {
  try {
    const upstream = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 CRAZII-local-chart',
        Accept: 'application/json,text/plain,*/*',
      },
    });
    const body = await upstream.text();
    send(res, upstream.status, body, upstream.headers.get('content-type') || 'application/json; charset=utf-8');
  } catch (error) {
    send(res, 502, JSON.stringify({ error: error.message }), 'application/json; charset=utf-8');
  }
}

function looksLikeApiLimit(status, body) {
  const text = String(body || '').toLowerCase();
  return status === 401
    || status === 403
    || status === 429
    || text.includes('api limit')
    || text.includes('rate limit')
    || text.includes('quota')
    || text.includes('credits')
    || text.includes('exceeded')
    || text.includes('too many requests')
    || text.includes('invalid api key')
    || text.includes('invalid token');
}

function proxyCacheKey(target, keyParam) {
  const cachedTarget = new URL(target);
  cachedTarget.searchParams.delete(keyParam);
  cachedTarget.searchParams.delete('_');
  cachedTarget.searchParams.delete('t');
  return cachedTarget.toString();
}

function proxyCacheTtlMs(target) {
  if (target.pathname.endsWith('/price')) return priceCacheTtlMs;
  const interval = String(target.searchParams.get('interval') || '').toLowerCase();
  if (interval === '1day' || interval === '1d') return proxyDailyCacheTtlMs;
  return Math.max(realtimePricePollMs, 60_000);
}

async function proxyJsonWithKeyFallback(res, target, keyParam) {
  const keyCandidates = marketKeyCandidates(target.searchParams.get(keyParam));
  if (!keyCandidates.length) {
    proxyJson(res, target);
    return;
  }

  const cachedKey = proxyCacheKey(target, keyParam);
  const cached = proxyResponseCache.get(cachedKey);
  if (cached && Date.now() - cached.at < cached.ttlMs) {
    send(res, cached.status, cached.body, cached.type);
    return;
  }

  let lastStatus = 502;
  let lastBody = '';
  let lastType = 'application/json; charset=utf-8';

  for (const key of keyCandidates) {
    const coolingUntil = apiKeyCooldownUntil(key);
    if (coolingUntil) {
      lastStatus = 429;
      lastBody = JSON.stringify({
        status: 'error',
        message: `TwelveData key cooling down, retry in ${Math.ceil((coolingUntil - Date.now()) / 1000)}s`,
      });
      continue;
    }

    const keyedTarget = new URL(target);
    keyedTarget.searchParams.set(keyParam, key);

    try {
      const upstream = await fetch(keyedTarget, {
        headers: {
          'User-Agent': 'Mozilla/5.0 CRAZII-local-chart',
          Accept: 'application/json,text/plain,*/*',
        },
      });
      const body = await upstream.text();
      lastStatus = upstream.status;
      lastBody = body;
      lastType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
      if (!looksLikeApiLimit(upstream.status, body)) {
        clearApiKeyCooldown(key);
        if (upstream.ok) {
          proxyResponseCache.set(cachedKey, {
            status: upstream.status,
            body,
            type: lastType,
            at: Date.now(),
            ttlMs: proxyCacheTtlMs(keyedTarget),
          });
        }
        send(res, upstream.status, body, lastType);
        return;
      }
      markApiKeyCoolingDown(key, body.slice(0, 180));
    } catch (error) {
      lastStatus = 502;
      lastBody = JSON.stringify({ error: error.message });
      lastType = 'application/json; charset=utf-8';
    }
  }

  send(res, lastStatus, lastBody || JSON.stringify({ error: 'All API keys failed' }), lastType);
}

function serveFile(res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.normalize(path.join(root, safePath));
  const lowerName = path.basename(filePath).toLowerCase();
  const relativePath = path.relative(root, filePath);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    send(res, 403, 'Forbidden');
    return;
  }
  // Only serve the frontend's own static asset types, and never dotfiles or
  // dot-folders (.git, .env.production...), backups (app.js.bak-codex) or
  // node_modules: anything else in the deploy folder stays private.
  const extension = path.extname(lowerName);
  const segments = relativePath.split(path.sep);
  if (
    !servableExtensions.has(extension)
    || segments.some((segment) => segment.startsWith('.') || segment === 'node_modules')
    || lowerName.includes('.bak')
    || blockedFileNames.has(lowerName)
    || lowerName.endsWith('.config.json')
    || lowerName.endsWith('.store.json')
    || lowerName.endsWith('.pine')
    || lowerName.includes('secret')
  ) {
    send(res, 403, 'Forbidden');
    return;
  }

  if (extension === '.js') {
    clientScript(root, filePath).then((code) => {
      res.writeHead(200, securityHeaders(contentTypes['.js']));
      res.end(code);
    }, () => send(res, 404, 'Not found'));
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      send(res, 404, 'Not found');
      return;
    }

    const type = contentTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const headers = securityHeaders(type);
    // Font files never change under the same name: let browsers keep them.
    if (extension === '.woff2') headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    res.writeHead(200, headers);
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  // A bad Host header or a malformed %-escape (e.g. GET /%E0%A4%A) throws.
  // Uncaught, that rejection would crash the whole Node process.
  handleRequest(req, res).catch((error) => {
    console.warn(`Request failed for ${String(req.url || '').slice(0, 200)}: ${error.message}`);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    send(res, error instanceof URIError || error instanceof TypeError ? 400 : 500, 'Bad request');
  });
});

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);

  if (req.method === 'OPTIONS') {
    send(res, 204, '');
    return;
  }

  try {
    if (await enforceDeviceGate(req, res)) return;
  } catch (error) {
    sendJson(res, error.status || 503, {
      ok: false,
      error: error.message || 'Firebase server is not configured.',
      reason: error.reason || 'firebase_required',
    });
    return;
  }

  if (url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, time: nowIso() });
    return;
  }

  if (url.pathname === '/api/alerts/signals') {
    handleSignalAlertPrefs(req, res);
    return;
  }

  if (url.pathname.startsWith('/api/alerts/')) {
    handlePriceAlertsApi(req, res, url);
    return;
  }

  if (url.pathname === '/api/account/avatar') {
    handleAccountAvatar(req, res);
    return;
  }

  if (url.pathname.startsWith('/api/avatar/')) {
    sendAvatarImage(res, url.pathname.slice('/api/avatar/'.length));
    return;
  }

  if (url.pathname.startsWith('/api/feed/')) {
    handleSignalFeedApi(req, res, url);
    return;
  }

  if (url.pathname.startsWith('/api/push/')) {
    handlePushApi(req, res, url);
    return;
  }
  if (url.pathname === '/api/telegram/send') {
    sendTelegramMessage(req, res);
    return;
  }

  if (url.pathname.startsWith('/api/signals/')) {
    handleTradeSignals(req, res, url);
    return;
  }

  if (url.pathname.startsWith('/api/auth/')) {
    handleAuth(req, res, url);
    return;
  }

  let auth = null;
  const isMarketData = url.pathname === '/api/yahoo/chart'
    || url.pathname === '/api/binance/klines'
    || url.pathname === '/api/binance/ticker'
    || url.pathname === '/api/tradingview/history'
    || url.pathname === '/api/twelvedata/time_series'
    || url.pathname === '/api/twelvedata/price';
  if (isMarketData) {
    if (rejectCrossOrigin(req, res)) return;
    auth = await optionalAuthenticatedRequest(req);
    if (!auth && guestRateLimited(req)) {
      sendJson(res, 429, { ok: false, error: 'Quá nhiều yêu cầu, thử lại sau ít phút hoặc đăng nhập.', reason: 'guest_rate_limited' });
      return;
    }
  } else if (url.pathname.startsWith('/api/learn/') || url.pathname.startsWith('/api/indicators/')) {
    auth = await requireAuthenticatedRequest(req, res);
    if (!auth) return;
  }

  if (url.pathname === '/api/yahoo/chart') {
    const symbol = url.searchParams.get('symbol') || 'GC=F';
    const range = url.searchParams.get('range') || '1d';
    const interval = url.searchParams.get('interval') || '1m';
    const target = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
    target.searchParams.set('range', range);
    target.searchParams.set('interval', interval);
    target.searchParams.set('includePrePost', 'true');
    target.searchParams.set('_', String(Date.now()));
    proxyJson(res, target);
    return;
  }

  if (url.pathname === '/api/binance/klines') {
    const target = new URL('https://api.binance.com/api/v3/klines');
    for (const [key, value] of url.searchParams) target.searchParams.set(key, value);
    proxyJson(res, target);
    return;
  }

  if (url.pathname === '/api/binance/ticker') {
    const target = new URL('https://api.binance.com/api/v3/ticker/price');
    for (const [key, value] of url.searchParams) target.searchParams.set(key, value);
    proxyJson(res, target);
    return;
  }

  if (url.pathname === '/api/learn/lessons') {
    try {
      const text = JSON.stringify(lessonsFor(await loadLessons(), hasCourseAccess(auth.user)));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(text);
    } catch (error) {
      sendJson(res, 500, { ok: false, error: 'Chưa có nội dung bài học.' });
    }
    return;
  }

  // Recorded narration: open to the same accounts as the lesson it belongs to.
  if (url.pathname === '/api/learn/audio') {
    const id = url.searchParams.get('id') || '';
    if (!/^[a-f0-9]{12}$/.test(id)) {
      sendJson(res, 400, { ok: false, error: 'Mã âm thanh không hợp lệ.' });
      return;
    }
    const allowed = await loadLessons()
      .then((data) => canHearAudio(data, hasCourseAccess(auth.user), id))
      .catch(() => false);
    if (!allowed) {
      sendJson(res, 403, { ok: false, error: 'Bài này dành cho thành viên VIP.', reason: 'no_course' });
      return;
    }
    fs.readFile(path.join(root, 'learn', 'audio', `${id}.mp3`), (error, data) => {
      if (error) {
        sendJson(res, 404, { ok: false, error: 'Chưa có file giọng đọc.' });
        return;
      }
      const headers = securityHeaders('audio/mpeg');
      // The id is a hash of the text, so a recording never changes.
      headers['Cache-Control'] = 'private, max-age=604800';
      res.writeHead(200, headers);
      res.end(data);
    });
    return;
  }

  if (url.pathname === '/api/tradingview/history') {
    try {
      const candles = await fetchTradingViewHistory(
        url.searchParams.get('symbol') || 'XAUUSD',
        url.searchParams.get('interval') || '5m',
        url.searchParams.get('limit') || '1000',
      );
      sendJson(res, 200, { s: 'ok', candles });
    } catch (error) {
      sendJson(res, 502, { s: 'error', error: error.message || 'TradingView history unavailable' });
    }
    return;
  }

  if (url.pathname === '/api/indicators/compute' || url.pathname === '/api/indicators/rt-profile') {
    if (!hasVip(auth.user)) {
      sendJson(res, 403, { ok: false, error: 'Tín hiệu, RT và xu hướng dành cho thành viên VIP.', reason: 'vip_required' });
      return;
    }
    if (url.pathname === '/api/indicators/rt-profile') handleRtProfile(req, res);
    else handleIndicatorCompute(req, res);
    return;
  }

  if (url.pathname === '/api/twelvedata/time_series') {
    const target = new URL('https://api.twelvedata.com/time_series');
    for (const [key, value] of url.searchParams) target.searchParams.set(key, value);
    proxyJsonWithKeyFallback(res, target, 'apikey');
    return;
  }

  if (url.pathname === '/api/twelvedata/price') {
    const target = new URL('https://api.twelvedata.com/price');
    for (const [key, value] of url.searchParams) target.searchParams.set(key, value);
    proxyJsonWithKeyFallback(res, target, 'apikey');
    return;
  }

  serveFile(res, decodeURIComponent(url.pathname));
}

server.on('upgrade', (req, socket) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`);
  } catch (error) {
    socket.destroy();
    return;
  }
  if (url.pathname !== '/api/ws/price') {
    socket.destroy();
    return;
  }
  handlePriceWebSocket(req, socket);
});

server.listen(port, host, () => {
  console.log(`CRAZII chart running at http://127.0.0.1:${port} (LAN: http://<server-ip>:${port})`);
  monitorTradeSignals();
  setInterval(monitorTradeSignals, signalMonitorIntervalMs);
  loadPriceAlerts();
  ensureWebPushKeys();
  setInterval(scanForNewSignal, 5000);
  refreshRtZones();
  scheduleRtRefresh();
  checkRtOrders();
  setInterval(checkRtOrders, RT_ALERT_REFRESH_MS);
  setInterval(sendDailySummaryIfDue, 30000);
  setInterval(sendRtSummaryIfDue, 30000);
  startKeepAlive();
  // Prepare the browser scripts now, so the first visitor does not wait.
  for (const file of fs.readdirSync(root)) {
    if (file.endsWith('.js') && !blockedFileNames.has(file)) clientScript(root, path.join(root, file)).catch(() => {});
  }
});
