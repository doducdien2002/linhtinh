const COLORS = {
  background: '#111722',
  text: '#d1d4dc',
  grid: '#283142',
  border: '#2f3a4c',
  candleUp: '#089981',
  candleDown: '#f23645',
  lime: '#7fff00',
  yellow: '#ffff00',
  gold: '#daa520',
  magenta: '#ff1493',
  blue: '#148cff',
  cyan: '#00f0ff',
  kcb: '#c8f3ff',
  mlp: '#fff6a6',
  boysBuy: '#089981',
  boysSell: '#f23645',
  blinkGreen: '#00b300',
  markerAdd: '#ffd199',
};

let symbolPicker = null;

function tvExchange(symbol) {
  const item = window.CraziiSymbolCatalog?.find(symbol);
  return item ? item.tv.split(':')[0] : 'FX_IDC';
}

const el = {
  chart: document.querySelector('#chart'),
  status: document.querySelector('#status'),
  symbol: document.querySelector('#symbolInput'),
  opOffset: document.querySelector('#opOffsetInput'),
  resetOpOffset: document.querySelector('#resetOpOffsetButton'),
  interval: document.querySelector('#intervalSelect'),
  limit: document.querySelector('#limitSelect'),
  reload: document.querySelector('#reloadButton'),
  signalFilterButton: document.querySelector('#signalFilterButton'),
  signalFilterMenu: document.querySelector('#signalFilterMenu'),
  showProbabilitySignals: document.querySelector('#showProbabilitySignalsCheckbox'),
  showAddSignals: document.querySelector('#showAddSignalsCheckbox'),
  showDiamondSignals: document.querySelector('#showDiamondSignalsCheckbox'),
  timeframeButtons: [...document.querySelectorAll('.timeframe-button')],
  iconButtons: [...document.querySelectorAll('.icon-button[data-action]')],
  chartFrame: document.querySelector('.chart-frame'),
  ksiTitle: document.querySelector('#ksiTitle'),
  kcxTitle: document.querySelector('#kcxTitle'),
  candleCountdown: document.querySelector('#candleCountdown'),
  bias: document.querySelector('#biasText'),
  ktr: document.querySelector('#ktrText'),
  nearest: document.querySelector('#nearestText'),
  signal: document.querySelector('#signalText'),
  signalNotice: document.querySelector('#signalNotice'),
  signalNoticeTitle: document.querySelector('#signalNoticeTitle'),
  signalNoticeText: document.querySelector('#signalNoticeText'),
  signalRiskText: document.querySelector('#signalRiskText'),
  copySignal: document.querySelector('#copySignalButton'),
  sendTelegram: document.querySelector('#sendTelegramButton'),
  pushNotificationButton: document.querySelector('#pushNotificationButton'),
  hideSignal: document.querySelector('#hideSignalButton'),
  signalToggle: document.querySelector('#signalToggleButton'),
  advancedControlsButton: document.querySelector('#advancedControlsButton'),
  advancedControlsPanel: document.querySelector('#advancedControlsPanel'),
  levelVisibilityCheckboxes: [...document.querySelectorAll('.level-visibility-checkbox')],
  authScreen: document.querySelector('#authScreen'),
  loginForm: document.querySelector('#loginForm'),
  loginUsername: document.querySelector('#loginUsername'),
  loginPassword: document.querySelector('#loginPassword'),
  loginButton: document.querySelector('#loginButton'),
  loginError: document.querySelector('#loginError'),
  accountName: document.querySelector('#accountName'),
  logout: document.querySelector('#logoutButton'),
  adminButton: document.querySelector('#adminButton'),
  sessionKickNotice: document.querySelector('#sessionKickNotice'),
  kickLoginAgain: document.querySelector('#kickLoginAgainButton'),
};

// --- DEVICE-AWARE FETCH --------------------------------------------------
// Every request to our own /api/* endpoints is tagged with a persistent
// device id (and a human-readable device name) via headers, so the server
// can recognize/block a specific device instead of guessing from IP+UA.
// Patched globally so we don't have to touch every individual fetch() call
// scattered through this file.
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const requestUrl = typeof input === 'string' ? input : input?.url || '';
  if (!requestUrl.startsWith('/api/')) return nativeFetch(input, init);

  const headers = new Headers(init.headers || (typeof input === 'object' ? input.headers : undefined));
  headers.set('x-device-id', getDeviceId());
  headers.set('x-device-name', getDeviceName());
  if (authState?.sessionId) headers.set('x-session-id', authState.sessionId);
  return nativeFetch(input, { ...init, headers });
};
// --------------------------------------------------------------------------

// Left by versions that had other price feeds (one is an API key).
for (const key of ['marketSource', 'marketSourceDefaultVersion', 'twelveDataToken', 'tradingviewToken']) window.localStorage.removeItem(key);
const savedOpOffset = window.localStorage.getItem('opOffset');
if (savedOpOffset === '2.55') {
  window.localStorage.setItem('opOffset', '0');
}
el.opOffset.value = savedOpOffset && savedOpOffset !== '2.55' ? savedOpOffset : '0';

let chart;
let candleSeries;
let ksiSeries;
let bullishSeries;
let blinkSeries;
let markerApi;
let markerLayer;
let levelLayer;
let chartResizeObserver;
let chartResizeFrame = null;

function applyChartSize() {
  if (!chart) return;
  const width = el.chart.clientWidth;
  const height = el.chart.clientHeight;
  if (width > 0 && height > 0) {
    chart.applyOptions({ width, height });
    // Without VIP the two indicator panes are empty: they only make room for the
    // VIP row over them (32px each), the rest goes to the price chart.
    const panes = isVipUser() ? [] : chart.panes?.() || [];
    if (panes.length >= 3) {
      panes[0].setStretchFactor(Math.max(120, height - 96));
      panes[1].setStretchFactor(32);
      panes[2].setStretchFactor(32);
    }
    // The panes get their new heights on the chart's next frame.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      positionVipPaneLock();
      positionPaneTitles();
    }));
  }
}

function ensureChartResizeObserver() {
  if (chartResizeObserver || typeof ResizeObserver === 'undefined') return;
  chartResizeObserver = new ResizeObserver(() => {
    if (chartResizeFrame) cancelAnimationFrame(chartResizeFrame);
    chartResizeFrame = requestAnimationFrame(applyChartSize);
  });
  chartResizeObserver.observe(el.chart);
}
let latestMarkers = [];
const persistentSignalMarkers = new Map();
let persistentMarkerContext = '';
let latestLevelItems = [];
let latestDiamondLine = null;
let priceLines = [];
let livePriceLine = null;
let refreshTimer;
let liveSocket;
let socketHeartbeatTimer;
let fullRenderTimer;
let liveRenderFrame = 0;
let queuedLiveCandle = null;
let queuedLivePrice = null;
let lastFullRenderAt = 0;
let lastLiveComputedCandleTime = null;
let currentCandles = [];
let currentDailyCandles = [];
let latestBlinkData = [];
let blinkOn = true;
let blinkTimer;
let currentBarSpacing = 5;
let latestSignalId = '';
let latestAutoTelegramSignalId = '';
let autoTelegramSignalInFlightId = '';
const telegramSignalActivationPromises = new Map();
let latestSignalCopy = '';
let latestSignalTelegram = null;
let telegramSignalStates = [];
let telegramPriceCheckRunning = false;
let telegramQueuedPrice = null;
let telegramRetryTimer = null;
let signalDetectionReady = false;
let telegramSignalRestorePromise = null;
// The signal panel starts hidden; the TIN HIỆU button opens it.
let signalNoticeCollapsed = true;
let signalNoticeDragState = null;
let reconnectTimer = 0;
let reconnectAttempts = 0;
let chartLoadId = 0; // a newer loadChart() makes the one before it stop
const SIGNAL_NOTICE_POSITION_KEY = 'signalNoticePosition';
function savedHiddenDefaultOn(key) {
  const saved = window.localStorage.getItem(key);
  return saved === null ? true : saved === '1';
}

let hideAddSignals = savedHiddenDefaultOn('hideAddSignals');
let hideProbabilitySignals = savedHiddenDefaultOn('hideProbabilitySignals');
// Diamond (Kim cương) signals are no longer drawn.
const hideDiamondSignals = true;
// Off by default: only standard (grade A) BUY/SELL waves are drawn.
let showWeakSignals = window.localStorage.getItem('showWeakSignals') === '1';
const isShownSignal = (marker) => showWeakSignals || marker?.grade !== 'B';
let hiddenPriceLevels = new Set();
let suppressNextSignalSend = false;
let drawingTools = null;
let rtLayer = null;
let trendLayer = null;
let smcLayer = null;
let extremesLayer = null;
let lastPriceLayer = null;
let trendFrames = {};
let trendFramesKey = '';
let trendFramesTimer = null;
let authHeartbeatTimer = null;
let authState = {
  sessionId: window.localStorage.getItem('craziiSessionId') || '',
  deviceId: window.localStorage.getItem('craziiDeviceId') || '',
  user: null,
};
let firebaseSignalSyncTimer = null;
let firebaseSignalSyncErrorShown = false;

async function syncTelegramSignalStatesToFirebase(signals = telegramSignalStates) {
  if (!authState.sessionId || !isVipUser() || !Array.isArray(signals) || !signals.length) return;

  try {
    await authPost('/api/signals/sync', {
      sessionId: authState.sessionId,
      signals,
    });
    firebaseSignalSyncErrorShown = false;
  } catch (error) {
    console.warn('Firebase server sync failed:', error);
    if (!firebaseSignalSyncErrorShown) {
      el.status.textContent = 'Server chưa ghi được kèo; vẫn lưu cục bộ.';
      firebaseSignalSyncErrorShown = true;
    }
  }
}

function scheduleFirebaseSignalSync(signals = telegramSignalStates) {
  window.clearTimeout(firebaseSignalSyncTimer);
  const snapshot = Array.isArray(signals) ? signals.map((signal) => ({ ...signal })) : [];
  firebaseSignalSyncTimer = window.setTimeout(() => {
    syncTelegramSignalStatesToFirebase(snapshot);
  }, 250);
}

async function restoreTelegramSignalStatesFromFirebase() {
  if (!authState.sessionId || !isVipUser()) return;

  if (telegramSignalRestorePromise) {
    await telegramSignalRestorePromise;
    return;
  }

  telegramSignalRestorePromise = (async () => {
  try {
    const data = await authPost('/api/signals/open', { sessionId: authState.sessionId });
    const restored = (Array.isArray(data.signals) ? data.signals : [])
      .filter((signal) => signal && !signal.closed && signal.id && Number.isFinite(Number(signal.entry)))
      .slice(-TELEGRAM_SIGNAL_MAX_OPEN);
    if (!restored.length) return;

    const merged = new Map(telegramSignalStates.map((signal) => [signal.id, signal]));
    for (const signal of restored) merged.set(signal.id, signal);
    telegramSignalStates = [...merged.values()].slice(-TELEGRAM_SIGNAL_MAX_OPEN);
    saveTelegramSignalStates();
  } catch (error) {
    console.warn('Firebase signal restore failed:', error);
  } finally {
    telegramSignalRestorePromise = null;
  }
  })();

  await telegramSignalRestorePromise;
}

const ADD_SIGNAL_TP_MIN_MOVE = 10;
const ADD_SIGNAL_TP_MAX_MOVE = 10;
const TELEGRAM_AUTO_INTERVAL = '5m';
const TELEGRAM_SIGNAL_STORAGE_KEY = 'craziiTelegramOpenSignals';
const TELEGRAM_SIGNAL_MAX_OPEN = 10;
const TELEGRAM_TP_ORDER = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5'];
const PRICE_LEVEL_STORAGE_KEY = 'craziiHiddenPriceLevels';
const PRICE_LEVEL_KEYS = [
  'price',
  'op',
  'ktrPlus3',
  'ktrPlus2',
  'ktrPlus1',
  'ktrMinus1',
  'ktrMinus2',
  'ktrMinus3',
  'ma30',
  'ma200',
  'pivot1',
  'pivot2',
  'mlp',
  'kcb01',
  'kcb02',
  'kcb03',
  'diamondLine',
];

const CRAZII_LEVEL_RATIOS = {
  pivot1: -0.47,
  ma30Fallback: -0.6208,
  mlp: 0.3622,
  kcb01: -4.25,
  kcb02: -5.11855357,
  pivot2: 1.2286,
  kcb03: -7.13861742,
};

const intervalMs = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '8h': 28_800_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
  // A month is not a fixed length; this is only an upper-bound guess used for
  // staleness checks. Candle boundaries use nextCandleTime() instead.
  '1mo': 2_678_400_000,
};

// 8h, 12h, week and month candles follow the feed's own session boundaries
// (gold opens 22:00/23:00 UTC, weeks start Sunday evening), not UTC multiples,
// so a new candle is opened one period after the previous one instead.
const sessionAlignedIntervals = new Set(['8h', '12h', '1w', '1mo']);

function nextCandleTime(time, interval) {
  if (interval === '1mo') {
    // A month candle opens at the session start (e.g. 30 Nov 22:00 UTC for
    // December): find the month it belongs to, then the same session hour on
    // the eve of the next month (31 Dec 22:00 UTC).
    const ref = new Date((time + 3 * 86400) * 1000);
    const d = new Date(time * 1000);
    let minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (minutes >= 720) minutes -= 1440;
    return Math.floor(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 1) / 1000) + minutes * 60;
  }
  return time + Math.floor((intervalMs[interval] || intervalMs['5m']) / 1000);
}

// TradingView's free feed has no 8h/12h: they are built from 4h candles. Buckets start
// at the market's session open (gold: 22:00 UTC, 21:00 in US summer time), the
// way TradingView cuts them, found from the last weekend gap in the data.
function sessionOffsetSeconds(candles, stepSeconds) {
  for (let i = candles.length - 1; i > 0; i -= 1) {
    if (candles[i].time - candles[i - 1].time > 86400) {
      return ((candles[i].time % 86400) % stepSeconds + stepSeconds) % stepSeconds;
    }
  }
  return 0;
}

function aggregateCandles(candles, stepSeconds) {
  const out = [];
  const offset = sessionOffsetSeconds(candles, stepSeconds);
  for (const candle of candles) {
    const bucket = Math.floor((candle.time - offset) / stepSeconds) * stepSeconds + offset;
    const last = out.at(-1);
    if (last && last.time === bucket) {
      last.high = Math.max(last.high, candle.high);
      last.low = Math.min(last.low, candle.low);
      last.close = candle.close;
      last.volume = (last.volume || 0) + (candle.volume || 0);
    } else {
      out.push({ ...candle, time: bucket });
    }
  }
  return out;
}

const dailyRefreshMinMs = 15 * 60_000;

const BEARISHNESS_SCALE = {
  min: -420,
  max: 20,
  extreme: -300,
};

function formatPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '--';
  if (number >= 1000) return number.toFixed(2);
  if (number >= 10) return number.toFixed(3);
  return number.toFixed(5);
}

function lerp(previous, current, weight) {
  return previous * (1 - weight) + current * weight;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function candleSide(candle) {
  return candle.close >= candle.open ? 'buy' : 'sell';
}

function fixedAutoscale(minValue, maxValue, margins = { above: 6, below: 4 }) {
  return () => ({
    priceRange: { minValue, maxValue },
    margins,
  });
}

function getDeviceId() {
  if (authState.deviceId) return authState.deviceId;
  authState.deviceId = window.crypto?.randomUUID?.() || `device_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  window.localStorage.setItem('craziiDeviceId', authState.deviceId);
  return authState.deviceId;
}

function getDeviceName() {
  const platform = navigator.userAgentData?.platform || navigator.platform || 'Web';
  return `${platform} ${screen.width}x${screen.height}`;
}

async function authPost(path, payload = {}) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || `Lỗi đăng nhập ${response.status}`);
    error.status = response.status;
    error.reason = data.reason || '';
    error.data = data;
    throw error;
  }
  return data;
}

async function authGet(path) {
  const response = await fetch(path);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || `Lỗi tải dữ liệu ${response.status}`);
    error.status = response.status;
    error.reason = data.reason || '';
    error.data = data;
    throw error;
  }
  return data;
}

function decodePushApplicationKey(base64UrlKey) {
  const padding = '='.repeat((4 - (base64UrlKey.length % 4)) % 4);
  const base64 = (base64UrlKey + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

// The status line is hidden on phones, so every message about switching
// notifications on or off also shows as a small box over the chart.
let pushNoticeTimer = null;
let lastPushProblem = '';

function showPushNotice(message, ok = false) {
  lastPushProblem = ok ? '' : message;
  if (el.status) el.status.textContent = message;
  let box = document.querySelector('#pushNotice');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pushNotice';
    box.setAttribute('role', 'status');
    box.addEventListener('click', () => box.classList.add('hidden'));
    document.body.append(box);
  }
  box.textContent = message;
  box.className = ok ? 'push-notice ok' : 'push-notice';
  window.clearTimeout(pushNoticeTimer);
  pushNoticeTimer = window.setTimeout(() => box.classList.add('hidden'), ok ? 6000 : 15000);
}

// Why this device cannot get notifications right now ('' = it can).
function pushBlocker() {
  const agent = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/.test(agent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  // iPhone first: Safari has no Web Push at all until the site is on the Home
  // Screen, so the general check below would give the wrong reason.
  if (isIos && !isStandalone) {
    return 'iPhone chỉ nhận thông báo khi mở từ Màn hình chính: mở trang bằng Safari → nút Chia sẻ → Thêm vào MH chính → mở biểu tượng mới, đăng nhập rồi bật lại.';
  }
  if (/Zalo|FBAN|FBAV|Instagram|; wv\)/.test(agent)) {
    return 'Bạn đang mở trang trong Zalo/Facebook nên không bật được. Hãy mở kimchivang.net bằng Chrome rồi bật lại.';
  }
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIos
      ? 'iPhone cần iOS 16.4 trở lên. Vào Cài đặt → Cài đặt chung → Cập nhật phần mềm rồi bật lại.'
      : 'Trình duyệt này không hỗ trợ thông báo. Hãy mở trang bằng Chrome rồi bật lại.';
  }
  if (Notification.permission === 'denied') {
    return isIos
      ? 'Thông báo đang bị chặn. Vào Cài đặt iPhone → Thông báo → CRAZII → Cho phép thông báo.'
      : 'Thông báo đang bị chặn. Trong Chrome bấm biểu tượng cạnh địa chỉ trang → Quyền → Thông báo → Cho phép.';
  }
  return '';
}

function samePushKey(subscription, key) {
  const current = subscription?.options?.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

async function subscribeThisDevice(registration, key, renew = false) {
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && (renew || !samePushKey(subscription, key))) {
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  await authPost('/api/push/subscribe', { sessionId: authState.sessionId, subscription: subscription.toJSON() });
}

// This device's push address ('' = it is not registered).
async function pushEndpoint() {
  try {
    if (window.Notification?.permission !== 'granted') return '';
    const registration = await navigator.serviceWorker?.getRegistration();
    return (await registration?.pushManager?.getSubscription())?.endpoint || '';
  } catch (error) {
    return '';
  }
}

async function enableLockScreenPush() {
  const button = el.pushNotificationButton;
  if (!button) return false;
  if (!authState.sessionId) {
    showPushNotice('Vui lòng đăng nhập trước khi bật thông báo.');
    return false;
  }
  const blocker = pushBlocker();
  if (blocker) {
    showPushNotice(blocker);
    return false;
  }

  button.disabled = true;
  const permissionPromise = Notification.requestPermission();
  try {
    if ((await permissionPromise) !== 'granted') {
      showPushNotice(pushBlocker() || 'Bạn chưa bấm Cho phép nên chưa bật được thông báo. Bấm bật lại rồi chọn Cho phép.');
      return false;
    }
    const [config] = await Promise.all([
      authGet('/api/push/config'),
      navigator.serviceWorker.register('/service-worker.js'),
    ]);
    if (!config.configured || !config.publicKey) {
      throw new Error('Máy chủ chưa cấu hình khóa Web Push (VAPID).');
    }
    // subscribe() fails while a first-time worker is still installing.
    const registration = await navigator.serviceWorker.ready;
    const key = decodePushApplicationKey(config.publicKey);
    await subscribeThisDevice(registration, key);
    try {
      await authPost('/api/push/test', { sessionId: authState.sessionId, endpoint: await pushEndpoint() });
    } catch (error) {
      // An old registration can be dead: make a new one and try once more.
      await subscribeThisDevice(registration, key, true);
      await authPost('/api/push/test', { sessionId: authState.sessionId, endpoint: await pushEndpoint() });
    }
    showPushNotice('Đã bật thông báo. Vừa gửi một thông báo thử tới máy này.', true);
    return true;
  } catch (error) {
    console.warn(error);
    showPushNotice('Không bật được thông báo: ' + error.message);
    return false;
  } finally {
    button.disabled = !authState.sessionId;
  }
}

// The server forgets a device whose delivery failed. When this browser is still
// subscribed, register it again so it does not look "on" while getting nothing.
async function syncPushSubscription() {
  try {
    if (!('serviceWorker' in navigator) || window.Notification?.permission !== 'granted') return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    await authPost('/api/push/subscribe', { sessionId: authState.sessionId, subscription: subscription.toJSON() });
  } catch (error) {
    console.warn('Push sync failed:', error.message);
  }
}

// --- Signal notifications (🔔) -------------------------------------------------
// On: this device gets the RT M30 orders (Entry, SL, TP1-4) when XAUUSD touches
// an RT SELL / RT BUY zone, and the admin's messages, even with the site closed.
// Every device has its own switch. The server does the watching (sendRtOrder).
let signalAlertsEnabled = null; // null = not known yet
let signalAlertsSilent = false; // this device shows them without a sound

function syncSignalAlertButton() {
  const button = el.pushNotificationButton;
  if (!button) return;
  button.classList.toggle('is-on', signalAlertsEnabled === true);
  button.setAttribute('aria-pressed', signalAlertsEnabled ? 'true' : 'false');
  button.title = signalAlertsEnabled
    ? 'Máy này đang nhận lệnh RT M30 và tin admin. Bấm để tắt.'
    : 'Bật thông báo lệnh RT M30 và tin admin trên máy này';
}

async function loadSignalAlertPreference() {
  if (!authState.sessionId || !isVipUser()) {
    signalAlertsEnabled = null;
    syncSignalAlertButton();
    return;
  }
  try {
    const data = await authPost('/api/alerts/signals', { sessionId: authState.sessionId, endpoint: await pushEndpoint() });
    signalAlertsEnabled = data.enabled === true;
    signalAlertsSilent = data.silent === true;
    syncPushSubscription();
  } catch (error) {
    signalAlertsEnabled = false;
  }
  syncSignalAlertButton();
}

async function setSignalAlertsSilent(silent) {
  try {
    const data = await authPost('/api/alerts/signals', { sessionId: authState.sessionId, endpoint: await pushEndpoint(), silent });
    signalAlertsSilent = data.silent === true;
    showPushNotice(silent ? 'Đã tắt tiếng: thông báo vẫn hiện nhưng không kêu.' : 'Đã bật tiếng thông báo.', true);
  } catch (error) {
    showPushNotice('Không đổi được tiếng thông báo: ' + error.message);
  }
}

async function toggleSignalAlerts() {
  if (!authState.sessionId) return;
  const button = el.pushNotificationButton;
  if (signalAlertsEnabled) {
    button.disabled = true;
    try {
      await authPost('/api/alerts/signals', { sessionId: authState.sessionId, enabled: false, endpoint: await pushEndpoint() });
      signalAlertsEnabled = false;
      showPushNotice('Đã tắt thông báo lệnh và tin admin trên máy này.', true);
    } catch (error) {
      showPushNotice('Không tắt được thông báo: ' + error.message);
    } finally {
      button.disabled = false;
      syncSignalAlertButton();
    }
    return;
  }
  if (!(await enableLockScreenPush())) return;
  try {
    await authPost('/api/alerts/signals', { sessionId: authState.sessionId, enabled: true, endpoint: await pushEndpoint() });
    signalAlertsEnabled = true;
    showPushNotice('Đã bật: máy này sẽ báo khi có lệnh RT M30 hoặc tin mới từ admin.', true);
  } catch (error) {
    showPushNotice('Không bật được thông báo lệnh: ' + error.message);
  }
  syncSignalAlertButton();
}
// --- Tiers -----------------------------------------------------------------
// guest  : no account, watches the live price chart only
// member : signed in, same chart; locked tools invite them to upgrade
// vip    : every signal tool, alerts and the course (admins are always VIP)
// The server enforces this (/api/indicators/compute answers 403 to non-VIP);
// the locks here only explain it.
function currentTier() {
  if (!authState.user || !authState.sessionId) return 'guest';
  return authState.user.vip ? 'vip' : 'member';
}

function isVipUser() {
  return currentTier() === 'vip';
}

const VIP_LOCKED_SELECTORS = [
  '#signalFilterButton',
  '#trendToggleButton',
  '#trendSettingsButton',
  '#rtToggleButton',
  '#rtSettingsButton',
  '#smcToggleButton',
  '#smcSettingsButton',
  '#buySellToggleButton',
  '#signalToggleButton',
  '#pushNotificationButton',
  '#signalBoxButton',
  '#priceAlertButton',
  '#advancedControlsButton',
];

let chartTier = null;
let vipContactUrl = '';

let signalAlertPreferenceKey = '';

function applyTierLocks() {
  const tier = currentTier();
  const preferenceKey = `${authState.sessionId || ''}:${tier}`;
  if (preferenceKey !== signalAlertPreferenceKey) {
    signalAlertPreferenceKey = preferenceKey;
    loadSignalAlertPreference();
  }
  document.body.classList.remove('tier-guest', 'tier-member', 'tier-vip');
  document.body.classList.add(`tier-${tier}`);
  const locked = tier !== 'vip';
  for (const selector of VIP_LOCKED_SELECTORS) {
    document.querySelectorAll(selector).forEach((node) => {
      node.classList.toggle('vip-locked', locked);
      if (locked) node.setAttribute('data-vip-lock', '');
      else node.removeAttribute('data-vip-lock');
    });
  }
  // Members open the free lessons; for guests the Học button is a locked teaser.
  const learnButton = document.querySelector('#learnButton');
  if (learnButton && !(authState.user && authState.sessionId)) {
    learnButton.hidden = false;
    learnButton.classList.add('vip-locked');
    learnButton.setAttribute('data-vip-lock', '');
  } else if (learnButton) {
    learnButton.classList.remove('vip-locked');
    learnButton.removeAttribute('data-vip-lock');
  }
  const paneLock = document.querySelector('#vipPaneLock');
  if (paneLock) paneLock.hidden = !locked;
}

// The chart was drawn for one tier; when the tier changes (login, logout,
// admin grants VIP) draw it again so tools appear or disappear.
function reloadChartIfTierChanged() {
  if (chartTier === null || chartTier === currentTier()) return;
  loadChart().then(() => {
    if (isVipUser()) restoreTelegramSignalStatesFromFirebase();
  });
}

function openVipModal() {
  const modal = document.querySelector('#vipModal');
  if (!modal) return;
  const tier = currentTier();
  const lead = modal.querySelector('#vipModalLead');
  const primary = modal.querySelector('#vipPrimaryButton');
  const contact = modal.querySelector('#vipContactLink');
  const note = modal.querySelector('#vipModalNote');
  const name = authState.user?.displayName || authState.user?.username || '';
  if (tier === 'guest') {
    lead.textContent = 'Bạn đang xem ở chế độ khách: chỉ có biểu đồ giá chạy trực tiếp. Đăng nhập để học các bài miễn phí, lên VIP để mở toàn bộ công cụ và khóa học.';
    primary.textContent = 'Đăng nhập / Đăng ký';
    primary.dataset.vipAction = 'login';
    note.textContent = '';
  } else {
    lead.textContent = `Tài khoản ${name} đang là thành viên thường. Liên hệ admin để được nâng lên VIP.`;
    primary.textContent = vipContactUrl ? 'Liên hệ admin lên VIP' : 'Đã hiểu';
    primary.dataset.vipAction = vipContactUrl ? 'contact' : 'close';
    note.textContent = `Khi nhắn admin, gửi kèm tên tài khoản: ${authState.user?.username || ''}`;
  }
  contact.classList.toggle('hidden', !(tier === 'guest' && vipContactUrl));
  if (vipContactUrl) contact.href = vipContactUrl;
  modal.classList.remove('hidden');
}

function closeVipModal() {
  document.querySelector('#vipModal')?.classList.add('hidden');
}

// Capture phase: a locked control never reaches its own click handler.
document.addEventListener('click', (event) => {
  const lockedNode = event.target.closest?.('[data-vip-lock]');
  if (!lockedNode || isVipUser()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openVipModal();
}, true);

document.addEventListener('click', (event) => {
  if (event.target.closest?.('[data-vip-close]') || event.target.id === 'vipModal') {
    closeVipModal();
    return;
  }
  const primary = event.target.closest?.('#vipPrimaryButton');
  if (!primary) return;
  const action = primary.dataset.vipAction;
  closeVipModal();
  if (action === 'login') openLogin();
  if (action === 'contact' && vipContactUrl) window.open(vipContactUrl, '_blank', 'noopener');
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeVipModal();
    if (!authState.sessionId) el.authScreen?.classList.add('hidden');
  }
});

function openLogin(message = '') {
  el.sessionKickNotice?.classList.add('hidden');
  el.authScreen?.classList.remove('hidden');
  el.loginError.textContent = message;
  // On a phone the keyboard would cover the form before it has been read.
  if (!window.matchMedia('(pointer: coarse), (max-width: 620px)').matches) window.setTimeout(() => el.loginUsername?.focus(), 0);
}
// --------------------------------------------------------------------------

function syncAuthUi() {
  const loggedIn = Boolean(authState.user && authState.sessionId);
  // The chart is always visible: guests watch it without an account.
  document.body.classList.remove('auth-locked');
  if (loggedIn) el.authScreen?.classList.add('hidden');
  el.accountName.textContent = authState.user
    ? `${authState.user.displayName || authState.user.username}`
    : 'Khách';
  const avatar = document.querySelector('#accountAvatar');
  const tierLabel = document.querySelector('#accountTier');
  if (avatar) avatar.textContent = loggedIn ? el.accountName.textContent.trim().charAt(0).toUpperCase() : '';
  if (tierLabel) {
    tierLabel.textContent = {
      guest: 'Đăng nhập để học bài miễn phí',
      member: 'Thành viên thường',
      vip: authState.user?.role === 'admin' ? 'Quản trị viên' : 'Thành viên VIP',
    }[currentTier()];
  }
  if (el.logout) el.logout.textContent = loggedIn ? 'Thoát' : 'Đăng nhập';
  el.logout?.classList.toggle('login-cta', !loggedIn);
  document.dispatchEvent(new Event('crazii-auth')); // avatar.js
  el.adminButton?.classList.toggle('hidden', authState.user?.role !== 'admin');
  window.CraziiLearn?.setUser(loggedIn ? authState.user : null);
  if (el.pushNotificationButton) el.pushNotificationButton.disabled = !loggedIn;
  applyTierLocks();
}

function stopAuthHeartbeat() {
  window.clearInterval(authHeartbeatTimer);
  authHeartbeatTimer = null;
}

function stopMarketRuntime() {
  closeLiveSocket();
  window.clearInterval(refreshTimer);
  window.clearTimeout(fullRenderTimer);
}

function clearAuthSession() {
  authState.sessionId = '';
  authState.user = null;
  window.localStorage.removeItem('craziiSessionId');
  stopAuthHeartbeat();
}

function showLogin(message = '') {
  clearAuthSession();
  syncAuthUi();
  openLogin(message);
  reloadChartIfTierChanged();
}

function showKickNotice(message = 'Tài khoản này vừa đăng nhập trên thiết bị khác.') {
  clearAuthSession();
  el.authScreen?.classList.add('hidden');
  el.sessionKickNotice?.classList.remove('hidden');
  const paragraph = el.sessionKickNotice?.querySelector('p');
  if (paragraph) paragraph.textContent = message;
  syncAuthUi();
  reloadChartIfTierChanged();
}

// Only an explicit answer from the server ends the session: 401 (invalid /
// expired), 403 (disabled / blocked) or 409 (logged in elsewhere). A network
// error, a timeout, a 502/503 while the server restarts or Firestore hiccups
// says nothing about the session, so the user stays logged in and we retry.
function isSessionRejected(error) {
  return [401, 403, 409].includes(Number(error?.status));
}

let authConnectionLost = false;

function showAuthConnectionProblem() {
  authConnectionLost = true;
  el.status.textContent = 'Mất kết nối máy chủ, đang thử lại… (vẫn giữ đăng nhập)';
}

// Returns true when the user was logged out.
function handleAuthError(error) {
  if (!isSessionRejected(error)) {
    console.warn('Auth check failed, keeping the session:', error?.message || error);
    showAuthConnectionProblem();
    return false;
  }
  if (error.status === 409 || error.reason === 'another_device_login') {
    showKickNotice(error.message);
    return true;
  }
  if (error.reason === 'mt5_required') {
    askMt5Id(authState.sessionId);
    return true;
  }
  showLogin(error.message || 'Phiên đăng nhập không hợp lệ.');
  return true;
}

// The account is locked, or new: the "ID MT5" dialog opens it (mt5-gate.js).
// `sessionId` is the ended session the server lets it use for that.
const MT5_GATE_KEY = 'craziiMt5Gate';

function askMt5Id(sessionId) {
  clearAuthSession();
  // mt5-gate.js reads this when it loads, in case it has not yet.
  window.localStorage.setItem(MT5_GATE_KEY, sessionId);
  el.loginForm?.reset();
  el.authScreen?.classList.add('hidden');
  syncAuthUi();
  reloadChartIfTierChanged();
  window.openMt5Gate?.(sessionId);
}

async function checkAuthSession() {
  const data = await authPost('/api/auth/check', {
    sessionId: authState.sessionId,
    deviceId: getDeviceId(),
  });
  authState.user = data.user;
  if (authConnectionLost) {
    authConnectionLost = false;
    el.status.textContent = 'Đã kết nối lại máy chủ.';
  }
  syncAuthUi();
  reloadChartIfTierChanged();
  return data;
}

let authCheckInFlight = false;

async function runAuthHeartbeat() {
  if (!authState.sessionId || authCheckInFlight) return;
  authCheckInFlight = true;
  try {
    await checkAuthSession();
  } catch (error) {
    handleAuthError(error);
  } finally {
    authCheckInFlight = false;
  }
}

function startAuthHeartbeat() {
  stopAuthHeartbeat();
  authHeartbeatTimer = window.setInterval(() => {
    // A hidden tab does not need to know about a kick every 5 s; it checks
    // again as soon as it is shown (see visibilitychange below).
    if (document.visibilityState === 'hidden') return;
    runAuthHeartbeat();
  }, 5000);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && authState.sessionId && authHeartbeatTimer) runAuthHeartbeat();
});
window.addEventListener('online', () => {
  if (authState.sessionId && authHeartbeatTimer) runAuthHeartbeat();
});

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

// On page load: keep retrying while the server cannot be reached, and only
// show the login screen when the server says the session is no longer valid.
async function restoreAuthSession() {
  if (!authState.sessionId) {
    syncAuthUi();
    return false;
  }

  for (let attempt = 0; ; attempt += 1) {
    try {
      await checkAuthSession();
      startAuthHeartbeat();
      return true;
    } catch (error) {
      if (isSessionRejected(error)) {
        handleAuthError(error);
        return false;
      }
      console.warn('Auth restore failed, retrying:', error?.message || error);
      el.status.textContent = 'Đang kết nối máy chủ…';
      await sleep(Math.min(2000 * (attempt + 1), 10000));
    }
  }
}

async function login(username, password) {
  const data = await authPost('/api/auth/login', {
    username,
    password,
    deviceId: getDeviceId(),
    deviceName: getDeviceName(),
  });
  enterApp(data);
}

function enterApp(data) {
  authState.sessionId = data.sessionId;
  authState.user = data.user;
  window.localStorage.setItem('craziiSessionId', authState.sessionId);
  el.loginPassword.value = '';
  el.loginError.textContent = '';
  el.authScreen?.classList.add('hidden');
  el.sessionKickNotice?.classList.add('hidden');
  syncAuthUi();
  startAuthHeartbeat();
  loadChart().then(restoreTelegramSignalStatesFromFirebase);
}

// --- SIGN UP + GOOGLE SIGN-IN ---------------------------------------------
let authMode = 'login';

function setAuthMode(mode) {
  authMode = mode === 'register' ? 'register' : 'login';
  const registering = authMode === 'register';
  el.loginForm?.classList.toggle('mode-register', registering);
  document.querySelectorAll('[data-auth-mode]').forEach((button) => {
    button.classList.toggle('active', button.dataset.authMode === authMode);
  });
  const title = document.querySelector('#loginTitle');
  const subtitle = document.querySelector('#loginSubtitle');
  if (title) title.textContent = registering ? 'Tạo tài khoản' : 'Chào mừng trở lại';
  if (subtitle) {
    subtitle.textContent = registering
      ? 'Điền vài thông tin, nhập ID MT5 là dùng được ngay.'
      : 'Đăng nhập để xem lệnh, công cụ và bài học của bạn.';
  }
  el.loginButton.textContent = registering ? 'Tạo tài khoản' : 'Đăng nhập';
  el.loginPassword.setAttribute('autocomplete', registering ? 'new-password' : 'current-password');
  el.loginPassword.placeholder = registering ? 'Tối thiểu 12 ký tự' : 'Nhập mật khẩu';
  el.loginError.textContent = '';
  setLoginInfo('');
}

function setLoginInfo(message) {
  const info = document.querySelector('#loginInfo');
  if (info) info.textContent = message;
}

async function register() {
  const username = el.loginUsername.value.trim();
  const password = el.loginPassword.value;
  const password2 = document.querySelector('#registerPassword2')?.value || '';
  if (password !== password2) throw new Error('Hai mật khẩu không khớp.');
  if (password.length < 12) throw new Error('Mật khẩu cần tối thiểu 12 ký tự.');
  const data = await authPost('/api/auth/register', {
    username,
    password,
    displayName: document.querySelector('#registerDisplayName')?.value.trim() || '',
    contact: document.querySelector('#registerContact')?.value.trim() || '',
    deviceId: getDeviceId(),
    deviceName: getDeviceName(),
  });
  enterApp(data);
}

async function loginWithGoogle(credential) {
  el.loginError.textContent = '';
  setLoginInfo('Đang đăng nhập Google…');
  try {
    const data = await authPost('/api/auth/google', {
      credential,
      deviceId: getDeviceId(),
      deviceName: getDeviceName(),
    });
    setLoginInfo('');
    enterApp(data);
  } catch (error) {
    setLoginInfo('');
    if (error.data?.sessionId) askMt5Id(error.data.sessionId);
    else el.loginError.textContent = error.message;
  }
}

let googleScriptPromise = null;

function loadGoogleScript() {
  googleScriptPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Không tải được Google Sign-In.'));
    document.head.appendChild(script);
  });
  return googleScriptPromise;
}

async function initAuthOptions() {
  let config = {};
  try {
    config = await (await fetch('/api/auth/config')).json();
  } catch (error) {
    return;
  }
  document.querySelector('#authModeTabs')?.classList.toggle('hidden', config.registrationOpen === false);
  vipContactUrl = /^https:\/\//.test(String(config.vipContactUrl || '')) ? String(config.vipContactUrl) : '';
  if (!config.googleClientId) return;
  try {
    await loadGoogleScript();
    window.google.accounts.id.initialize({
      client_id: config.googleClientId,
      callback: (response) => loginWithGoogle(response.credential),
      ux_mode: 'popup',
    });
    const host = document.querySelector('#googleButton');
    window.google.accounts.id.renderButton(host, {
      theme: 'filled_black',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      locale: 'vi',
      width: Math.min(host?.clientWidth || 320, 400),
    });
    document.querySelector('#googleLoginBlock')?.classList.remove('hidden');
  } catch (error) {
    console.warn(error);
  }
}

document.querySelectorAll('[data-auth-mode]').forEach((button) => {
  button.addEventListener('click', () => setAuthMode(button.dataset.authMode));
});

initAuthOptions();

async function bootApp() {
  getDeviceId();
  el.authScreen?.classList.add('hidden');
  // A rejected stored session already opened the login / kick screen with the
  // server's reason; the chart still loads behind it, as a guest.
  await restoreAuthSession();
  syncAuthUi();
  await loadChart();
  if (isVipUser()) restoreTelegramSignalStatesFromFirebase();
}

function localDayKey(timestampSeconds) {
  const date = new Date(timestampSeconds * 1000);
  const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 10);
}

function isLocalMarketWeekday(timestampSeconds) {
  const date = new Date(timestampSeconds * 1000);
  const day = date.getUTCDay();
  return day >= 1 && day <= 5;
}

function previousChartDayOpen(candles, currentDay) {
  let previousDay = '';
  let previousOpen = null;

  for (const candle of candles) {
    if (!Number.isFinite(Number(candle?.open))) continue;
    if (!isLocalMarketWeekday(candle.time)) continue;
    const candleDay = localDayKey(candle.time);
    if (candleDay >= currentDay || candleDay === previousDay) continue;
    previousDay = candleDay;
    previousOpen = candle.open;
  }

  return previousOpen;
}

// TradingView's free feed does not serve 8h / 12h: built from 4h candles.
const tradingViewBuiltFrames = { '8h': 2, '12h': 3 };

async function fetchTradingViewCandles(symbol, interval, limit) {
  const factor = tradingViewBuiltFrames[interval];
  if (factor) {
    const base = await fetchTradingViewCandles(symbol, '4h', Math.min(limit * factor + factor, 5000));
    return aggregateCandles(base, Math.floor(intervalMs[interval] / 1000)).slice(-limit);
  }
  const params = new URLSearchParams({ symbol, interval, limit: String(limit) });
  const response = await fetch(`/api/tradingview/history?${params}`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`TradingView history returned ${response.status}.`);
  const data = await response.json();
  if (data.s !== 'ok' || !Array.isArray(data.candles)) {
    throw new Error(data.error || 'TradingView history unavailable.');
  }
  return data.candles;
}

// The chart's candles and the daily ones for its levels.
function fetchChartCandles(symbol, interval, limit) {
  return Promise.all([fetchTradingViewCandles(symbol, interval, limit), fetchTradingViewCandles(symbol, '1d', 260)]);
}

function makePriceLine(series, price, color, title, lineStyle = LightweightCharts.LineStyle.Solid, lineWidth = 1, axisLabelVisible = true) {
  if (!Number.isFinite(Number(price))) return null;
  const line = series.createPriceLine({
    price: Number(price),
    color,
    lineWidth,
    lineStyle,
    axisLabelVisible,
    // Names are already shown by the left-side badges. Keep only the
    // color-coded numeric price on the right price scale.
    title: '',
  });
  priceLines.push(line);
  return line;
}

function clearPriceLines() {
  if (!candleSeries) return;
  for (const line of priceLines) {
    candleSeries.removePriceLine(line);
  }
  priceLines = [];
  livePriceLine = null;
}

function renderLevels(levels, diamondLine = null) {
  clearPriceLines();
  const dashed = LightweightCharts.LineStyle.LargeDashed;
  const dotted = LightweightCharts.LineStyle.Dotted;
  const levelItems = [
    { key: 'ktrPlus3', title: 'KTR+3', price: levels.ktrPlus3, color: COLORS.gold, style: dashed, group: 'ktr gold' },
    { key: 'ktrPlus2', title: 'KTR+2', price: levels.ktrPlus2, color: COLORS.yellow, style: dashed, group: 'ktr yellow' },
    { key: 'ktrPlus1', title: 'KTR+1', price: levels.ktrPlus1, color: COLORS.lime, style: dashed, group: 'ktr lime' },
    { key: 'op', title: 'OP', price: levels.op, color: '#ffffff', style: dotted, group: 'plain' },
    { key: 'pivot1', title: 'Pivot 01', price: levels.pivot1, color: COLORS.magenta, style: LightweightCharts.LineStyle.Solid, group: 'pivot' },
    { key: 'price', title: 'Price Line', price: levels.price, color: '#d9d9d9', style: dotted, group: 'price' },
    { key: 'diamondLine', title: 'DL', price: diamondLine?.price, color: '#ffffff', style: LightweightCharts.LineStyle.Solid, lineWidth: 2, group: 'diamond-line' },
    { key: 'ktrMinus1', title: 'KTR-1', price: levels.ktrMinus1, color: COLORS.lime, style: dashed, group: 'ktr lime' },
    { key: 'ma30', title: '30MA', price: levels.ma30, color: COLORS.lime, style: LightweightCharts.LineStyle.Solid, group: 'ma lime' },
    { key: 'ktrMinus2', title: 'KTR-2', price: levels.ktrMinus2, color: COLORS.yellow, style: dashed, group: 'ktr yellow' },
    { key: 'mlp', title: 'MLP', price: levels.mlp, color: COLORS.mlp, style: dotted, group: 'mlp' },
    { key: 'kcb01', title: 'KCB 01', price: levels.kcb01, color: COLORS.kcb, style: dashed, group: 'kcb' },
    { key: 'ktrMinus3', title: 'KTR-3', price: levels.ktrMinus3, color: COLORS.gold, style: dashed, group: 'ktr gold' },
    { key: 'kcb02', title: 'KCB 02', price: levels.kcb02, color: COLORS.kcb, style: LightweightCharts.LineStyle.Solid, group: 'kcb' },
    { key: 'pivot2', title: 'Pivot 02', price: levels.pivot2, color: COLORS.magenta, style: LightweightCharts.LineStyle.Solid, group: 'pivot' },
    { key: 'kcb03', title: 'KCB 03', price: levels.kcb03, color: COLORS.kcb, style: LightweightCharts.LineStyle.Solid, group: 'kcb' },
    { key: 'ma200', title: '200MA', price: levels.ma200, color: '#f6a800', style: LightweightCharts.LineStyle.Solid, group: 'ma orange' },
  ];

  const visibleLevelItems = levelItems.filter(isPriceLevelVisible);

  for (const item of visibleLevelItems) {
    const line = makePriceLine(
      candleSeries,
      item.price,
      item.color,
      item.title,
      item.style,
      item.lineWidth || 1,
      true,
    );
    if (item.key === 'price') livePriceLine = line;
  }
  renderLevelBadges(visibleLevelItems);
}

function renderLevelBadges(levelItems) {
  if (!levelLayer || !candleSeries) return;
  latestLevelItems = levelItems;
  levelLayer.replaceChildren();

  for (const item of levelItems) {
    if (!Number.isFinite(Number(item.price))) continue;
    const y = candleSeries.priceToCoordinate(Number(item.price));
    if (y === null) continue;

    const badge = document.createElement('div');
    badge.className = `level-badge ${item.group}`;
    badge.textContent = item.title;
    badge.style.top = `${y}px`;
    levelLayer.appendChild(badge);
  }
}

function colorCandle(candle, phase = null) {
  const side = phase?.side || candleSide(candle);
  const color = side === 'buy' ? COLORS.candleUp : COLORS.candleDown;
  return {
    ...candle,
    color,
    borderColor: color,
    wickColor: color,
  };
}

function updatePaneTitles(indicators) {
  if (el.ksiTitle) {
    // The dot shows the side of the last bar, in the bar's own colour.
    el.ksiTitle.textContent = 'Boys Selling';
    el.ksiTitle.style.setProperty('--pane-dot', indicators?.ksi?.at?.(-1)?.color || '#8b93a7');
  }
  if (el.kcxTitle) {
    el.kcxTitle.textContent = 'Bearishness';
  }
  window.requestAnimationFrame(positionPaneTitles);
}

let indicatorComputeRequestId = 0;

async function fetchRtProfiles({ symbol, interval }, zones) {
  const response = await fetch('/api/indicators/rt-profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, interval, zones: zones.map(({ time, top, bottom }) => ({ time, top, bottom })) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error || `Server returned ${response.status}`);
  return data.profiles;
}

async function fetchServerIndicators(candles, dailyCandles) {
  const response = await fetch('/api/indicators/compute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      candles,
      dailyCandles,
      interval: el.interval.value,
      opOffset: Number(el.opOffset?.value || 0),
      hideProbabilitySignals,
      hideAddSignals,
      hideDiamondSignals,
      rt: window.CraziiRt ? window.CraziiRt.serverOptions() : undefined,
      trend: window.CraziiTrend ? window.CraziiTrend.serverOptions() : undefined,
      trendFrames,
      smc: window.CraziiSmc ? window.CraziiSmc.serverOptions() : undefined,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false || !data.levels || !data.indicators) {
    throw new Error(data.error || `Indicator server returned ${response.status}`);
  }
  return data;
}

// Guests and ordinary members: just the candles. No indicator request is
// made (the server would refuse it anyway).
function renderPlainChart(candles, shouldFit = false) {
  ++indicatorComputeRequestId;
  lastLiveComputedCandleTime = candles.at(-1)?.time ?? null;
  lastFullRenderAt = performance.now();
  latestDiamondLine = null;
  candleSeries.setData(candles.map((candle) => colorCandle(candle)));
  ksiSeries.setData([]);
  bullishSeries.setData([]);
  latestBlinkData = [];
  blinkSeries.setData([]);
  clearPriceLines();
  latestLevelItems = [];
  persistentSignalMarkers.clear();
  latestMarkers = [];
  markerLayer?.replaceChildren();
  rtLayer?.setZones([]);
  trendLayer?.setData(null);
  smcLayer?.setData(null);
  if (shouldFit) chart.timeScale().fitContent();
  window.CraziiAlerts?.redraw();
  window.requestAnimationFrame(positionVipPaneLock);
}

// Lay the "VIP" cover exactly over the indicator panes (their share of the
// chart differs between desktop and phone layouts).
function positionVipPaneLock() {
  const lock = document.querySelector('#vipPaneLock');
  const host = document.querySelector('#chart');
  if (!lock || lock.hidden || !chart?.panes || !host) return;
  const panes = chart.panes();
  if (panes.length < 2) return;
  const top = host.offsetTop + panes[0].getHeight() + 1;
  const height = panes.slice(1).reduce((sum, pane) => sum + pane.getHeight() + 1, 0);
  lock.style.top = `${top}px`;
  lock.style.height = `${height}px`;
  lock.style.bottom = 'auto';
}

// Each indicator name sits at the top of its own pane.
function positionPaneTitles() {
  const host = document.querySelector('#chart');
  if (!chart?.panes || !host) return;
  const panes = chart.panes();
  let top = host.offsetTop + 4;
  [el.ksiTitle, el.kcxTitle].forEach((title, index) => {
    if (!panes[index + 1]) return;
    top += panes[index].getHeight() + 1;
    if (title) title.style.top = `${top}px`;
  });
}

window.addEventListener('resize', () => window.requestAnimationFrame(() => {
  positionVipPaneLock();
  positionPaneTitles();
}));

async function renderComputed(candles, dailyCandles, shouldFit = false) {
  if (!isVipUser()) {
    renderPlainChart(candles, shouldFit);
    return;
  }
  const requestId = ++indicatorComputeRequestId;
  let computed;
  try {
    computed = await fetchServerIndicators(candles, dailyCandles);
  } catch (error) {
    console.error('Server indicator computation failed:', error);
    if (requestId === indicatorComputeRequestId) {
      el.status.textContent = 'Không thể tải bộ tính tín hiệu từ máy chủ.';
    }
    return;
  }
  if (requestId !== indicatorComputeRequestId) return;

  lastLiveComputedCandleTime = candles.at(-1)?.time ?? null;
  const { levels, indicators } = computed;
  latestDiamondLine = indicators.diamondLine;
  lastFullRenderAt = performance.now();

  candleSeries.setData(candles.map((candle, index) => colorCandle(candle, indicators.trendPhases[index])));
  ksiSeries.setData(indicators.ksi);
  bullishSeries.setData(indicators.bullishness);
  latestBlinkData = indicators.bullishness
    .filter((item) => item.value < BEARISHNESS_SCALE.extreme)
    .map((item) => ({ ...item, color: COLORS.blinkGreen }));
  blinkSeries.setData(latestBlinkData);
  renderLevels(levels, indicators.diamondLine);
  window.CraziiAlerts?.redraw();

  if (shouldFit) {
    chart.timeScale().fitContent();
  }

  setMarkers(indicators.markers);
  rtLayer?.setZones(indicators.rtZones || [], { symbol: el.symbol.value.trim().toUpperCase(), interval: el.interval.value });
  trendLayer?.setData(indicators.trend);
  smcLayer?.setData(indicators.smc);
  updatePaneTitles(indicators);
  updateAnalysis(levels, indicators);
  renderSignalNotice(candles, (indicators.markers || []).filter(isShownSignal), levels);

  window.requestAnimationFrame(() => {
    renderLevelBadges(latestLevelItems);
    renderDiamondMarkers();
  });
}

function setMarkers(markers) {
  for (const marker of markers || []) {
    if (!Number.isFinite(Number(marker?.time))) continue;
    // A signal belongs to its candle and direction. Labels/strategy text may
    // be refined on a later server recomputation, but the visible marker must
    // remain anchored to the original candle.
    const markerKey = [marker.time, marker.kind || 'marker'].join('|');
    if (!persistentSignalMarkers.has(markerKey)) {
      persistentSignalMarkers.set(markerKey, marker);
    }
  }

  const visibleTimes = new Set(currentCandles.map((candle) => candle.time));
  latestMarkers = [...persistentSignalMarkers.values()]
    .filter((marker) => visibleTimes.has(marker.time) && isShownSignal(marker))
    .sort((a, b) => a.time - b.time);
  renderDiamondMarkers(latestMarkers);
  markerApi?.setMarkers?.([]);
  markerApi = null;
  candleSeries?.setMarkers?.([]);
}

function renderDiamondMarkers(markers = latestMarkers) {
  if (!markerLayer || !chart || !candleSeries) return;
  markerLayer.replaceChildren();

  const placedLabels = [];
  const laneStep = 24;
  const labelHeight = 26;

  const collides = (candidate) => placedLabels.some((placed) => (
    Math.abs(candidate.x - placed.x) < (candidate.width + placed.width) / 2 + 6
    && Math.abs(candidate.top - placed.top) < labelHeight
  ));

  const chooseTop = (x, top, width, direction) => {
    const offsets = [0, laneStep, laneStep * 2, laneStep * 3, -laneStep, -laneStep * 2];
    for (const offset of offsets) {
      const candidate = { x, top: top + offset * direction, width };
      if (!collides(candidate)) return candidate.top;
    }
    return top + laneStep * 4 * direction;
  };

  const candleByTime = new Map(currentCandles.map((candle) => [candle.time, candle]));
  for (const marker of markers) {
    const isBuyArrow = marker.kind === 'buy-arrow';
    const isSellArrow = marker.kind === 'sell-arrow';
    // BUY/SELL arrows sit right under the candle's low / over its high. Some
    // signals carry a level price (support, entry) that can be far from it.
    const candle = candleByTime.get(marker.time);
    const anchorPrice = candle && isBuyArrow ? candle.low : candle && isSellArrow ? candle.high : marker.price;
    const x = chart.timeScale().timeToCoordinate(marker.time);
    const y = candleSeries.priceToCoordinate(anchorPrice);
    if (x === null || y === null) continue;

    // The chart only ever says BUY or SELL (no OK / ADD / BIG / HỒI suffix).
    const label = isBuyArrow ? 'BUY' : isSellArrow ? 'SELL' : '';
    const width = Math.max(32, String(label).length * 7 + 12);
    const direction = isBuyArrow ? 1 : isSellArrow ? -1 : 1;
    const desiredTop = y + (isBuyArrow ? 28 : isSellArrow ? -30 : marker.position === 'belowBar' ? 14 : -14);
    const top = chooseTop(x, desiredTop, width, direction);
    placedLabels.push({ x, top, width });
    const node = document.createElement('div');
    node.className = isBuyArrow
      ? 'buy-arrow-marker'
      : isSellArrow
        ? 'sell-arrow-marker'
        : `diamond-marker ${marker.kind === 'add' ? 'diamond-add' : 'diamond-buy'}`;
    node.style.left = `${x}px`;
    node.style.top = `${top}px`;
    if (isBuyArrow || isSellArrow) node.textContent = label;
    if (marker.grade === 'B') node.classList.add('weak-signal');
    if (!isBuyArrow && !isSellArrow) {
      node.style.background = marker.color;
      if (marker.stackCount > 1) {
        node.classList.add('diamond-accumulation');
      }
    }
    markerLayer.appendChild(node);
  }
}

function initChart() {
  drawingTools?.destroy();
  rtLayer?.destroy();
  rtLayer = null;
  trendLayer?.destroy();
  trendLayer = null;
  smcLayer?.destroy();
  smcLayer = null;
  extremesLayer?.destroy();
  extremesLayer = null;
  lastPriceLayer?.destroy();
  lastPriceLayer = null;
  drawingTools = null;
  if (chart) chart.remove();
  markerLayer?.remove();
  levelLayer?.remove();
  levelLayer = document.createElement('div');
  levelLayer.className = 'level-layer';
  markerLayer = document.createElement('div');
  markerLayer.className = 'marker-layer';
  el.chart.appendChild(levelLayer);
  el.chart.appendChild(markerLayer);

  const isCompactView = window.matchMedia('(max-width: 620px)').matches;
  chart = LightweightCharts.createChart(el.chart, {
    width: el.chart.clientWidth,
    height: el.chart.clientHeight,
    localization: { priceFormatter: formatPrice },
    layout: {
      textColor: COLORS.text,
      background: { type: 'solid', color: COLORS.background },
      fontFamily: '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif',
      panes: {
        separatorColor: COLORS.border,
        separatorHoverColor: COLORS.grid,
        enableResize: true,
      },
    },
    grid: {
      vertLines: { color: COLORS.grid, style: LightweightCharts.LineStyle.Solid },
      horzLines: { color: COLORS.grid, style: LightweightCharts.LineStyle.Solid },
    },
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal,
      vertLine: { color: '#758696', width: 1, style: LightweightCharts.LineStyle.Dashed },
      horzLine: { color: '#758696', width: 1, style: LightweightCharts.LineStyle.Dashed },
    },
    timeScale: {
      borderColor: COLORS.border,
      timeVisible: true,
      secondsVisible: false,
      minBarSpacing: 0.5,
      barSpacing: currentBarSpacing,
      rightOffset: isCompactView ? 8 : 18,
      fixLeftEdge: false,
      lockVisibleTimeRangeOnResize: true,
      tickMarkFormatter: (time) => {
        const d = new Date(time * 1000);
        const day = String(d.getUTCDate()).padStart(2, '0');
        const hour = String(d.getUTCHours()).padStart(2, '0');
        const minute = String(d.getUTCMinutes()).padStart(2, '0');
        return `${day} ${hour}:${minute}`;
      },
    },
    rightPriceScale: {
      borderColor: '#555555',
      visible: true,
      entireTextOnly: true,
      ticksVisible: true,
      minimumWidth: isCompactView ? 74 : 62,
      scaleMargins: { top: isCompactView ? 0.06 : 0.1, bottom: isCompactView ? 0.08 : 0.1 },
    },
  });
  el.chart.appendChild(levelLayer);
  el.chart.appendChild(markerLayer);

  candleSeries = chart.addSeries(LightweightCharts.CandlestickSeries, {
    priceLineVisible: false,
    // The last price label is drawn by price-countdown.js (price + candle timer).
    lastValueVisible: !window.CraziiPriceCountdown,
    upColor: COLORS.candleUp,
    downColor: COLORS.candleDown,
    borderUpColor: COLORS.candleUp,
    borderDownColor: COLORS.candleDown,
    wickUpColor: COLORS.candleUp,
    wickDownColor: COLORS.candleDown,
  }, 0);

  if (window.CraziiDrawingTools) {
    const drawingSymbol = String(el.symbol?.value || 'XAUUSD').trim().toUpperCase();
    drawingTools = window.CraziiDrawingTools.create({
      chart,
      series: candleSeries,
      container: el.chart,
      host: el.chartFrame,
      storageKey: `craziiDrawings.v1:${drawingSymbol}`,
      formatPrice,
      color: '#2962ff',
    });
  }
  if (window.CraziiRt) {
    rtLayer = window.CraziiRt.createLayer({ chart, series: candleSeries, fetchProfiles: fetchRtProfiles });
  }
  if (window.CraziiSmc) {
    smcLayer = window.CraziiSmc.createLayer({ chart, series: candleSeries });
  }
  if (window.CraziiTrend) {
    trendLayer = window.CraziiTrend.createLayer({ chart, series: candleSeries, formatPrice, host: el.chartFrame });
  }
  extremesLayer = window.CraziiPriceExtremes?.attach({ chart, series: candleSeries, formatPrice }) || null;
  lastPriceLayer = window.CraziiPriceCountdown?.attach({
    chart,
    series: candleSeries,
    getStepSeconds: () => Math.floor((intervalMs[el.interval?.value] || intervalMs['5m']) / 1000),
    getBarEnd: (time) => nextCandleTime(time, el.interval?.value || '5m'),
    upColor: COLORS.candleUp,
    downColor: COLORS.candleDown,
  }) || null;

  ksiSeries = chart.addSeries(LightweightCharts.HistogramSeries, {
    autoscaleInfoProvider: fixedAutoscale(0, 4.4),
    base: 0,
    priceScaleId: 'right',
    priceLineVisible: false,
    lastValueVisible: false,
  }, 1);

  bullishSeries = chart.addSeries(LightweightCharts.HistogramSeries, {
    autoscaleInfoProvider: fixedAutoscale(BEARISHNESS_SCALE.min, BEARISHNESS_SCALE.max, { above: 8, below: 4 }),
    base: 0,
    priceScaleId: 'right',
    priceLineVisible: false,
    lastValueVisible: false,
  }, 2);

  blinkSeries = chart.addSeries(LightweightCharts.HistogramSeries, {
    autoscaleInfoProvider: fixedAutoscale(BEARISHNESS_SCALE.min, BEARISHNESS_SCALE.max, { above: 8, below: 4 }),
    base: BEARISHNESS_SCALE.extreme,
    priceScaleId: 'right',
    priceLineVisible: false,
    lastValueVisible: false,
  }, 2);

  window.clearInterval(blinkTimer);
  blinkTimer = null;
  blinkOn = true;

  const panes = typeof chart.panes === 'function' ? chart.panes() : chart.panes;
  if (Array.isArray(panes) && panes.length >= 3) {
    panes[0].setStretchFactor(isCompactView ? 6 : 4);
    panes[1].setStretchFactor(isCompactView ? 0.55 : 0.8);
    panes[2].setStretchFactor(isCompactView ? 0.55 : 0.8);
  }

  chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
    renderDiamondMarkers();
  });

  ensureChartResizeObserver();
  requestAnimationFrame(applyChartSize);
  window.setTimeout(applyChartSize, 300);
  window.setTimeout(positionPaneTitles, 350);
}

function nearestLevel(levels) {
  const candidates = [
    ['KTR+1', levels.ktrPlus1],
    ['KTR+2', levels.ktrPlus2],
    ['KTR-1', levels.ktrMinus1],
    ['KTR-2', levels.ktrMinus2],
    ['Pivot 01', levels.pivot1],
    ['30MA', levels.ma30],
    ['OP', levels.op],
  ];
  return candidates
    .map(([name, price]) => ({ name, price, distance: Math.abs(levels.price - price) }))
    .sort((a, b) => a.distance - b.distance)[0];
}

function updateAnalysis(levels, indicators) {
  const lastBull = indicators.bullishness.at(-1)?.value || 0;
  const bias = levels.price >= levels.op ? 'BUY above OP' : 'SELL below OP';
  const near = nearestLevel(levels);
  const signal = indicators.diamondLine
    ? `DL ${formatPrice(indicators.diamondLine.price)} ${levels.price >= indicators.diamondLine.price ? 'BUY side' : 'SELL side'}`
    : levels.price >= levels.op && lastBull > -120
      ? 'Buy side, wait pullback'
      : levels.price < levels.op && lastBull < -180
        ? 'Sell side, avoid chasing'
        : 'Neutral / wait KTR reaction';

  el.bias.textContent = bias;
  el.ktr.textContent = formatPrice(levels.ktrStep);
  el.nearest.textContent = `${near.name} ${formatPrice(near.price)}`;
  el.signal.textContent = signal;
}

function formatSignalTime(timestampSeconds) {
  const date = new Date(timestampSeconds * 1000);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month} ${hour}:${minute}`;
}

function formatTelegramTime(timestampSeconds = Math.floor(Date.now() / 1000)) {
  const date = new Date(timestampSeconds * 1000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}.${month}.${day} ${hour}:${minute}`;
}

function formatIntervalLabel(interval) {
  const value = String(interval || '').toLowerCase();
  if (value === '1d') return 'D1';
  if (value === '1w') return 'W1';
  if (value === '1mo') return 'MN';
  if (value.endsWith('m')) return value.toUpperCase();
  if (value.endsWith('h')) return value.toUpperCase();
  return value.toUpperCase() || '--';
}

function formatPriceMove(value) {
  const number = Math.abs(Number(value));
  if (!Number.isFinite(number)) return '--';
  return `${number.toFixed(2)} giá`;
}

function formatTradePrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '--';
  return number.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

function formatEntryRange(signal) {
  if (signal.entryText) return String(signal.entryText);
  const entryLow = Number(signal.entryLow);
  const entryHigh = Number(signal.entryHigh);
  if (Number.isFinite(entryLow) && Number.isFinite(entryHigh)) {
    return signal.isBuy
      ? `${formatTradePrice(Math.max(entryLow, entryHigh))} - ${formatTradePrice(Math.min(entryLow, entryHigh))}`
      : `${formatTradePrice(Math.min(entryLow, entryHigh))} - ${formatTradePrice(Math.max(entryLow, entryHigh))}`;
  }
  return formatTradePrice(signal.entry);
}

// Entry, SL and TPs come with the arrow from the server.
function withEntryText(trade, isBuy) {
  if (!trade) return null;
  const { entryLow, entryHigh } = trade;
  return {
    ...trade,
    entryText: isBuy
      ? `${formatTradePrice(entryHigh)} - ${formatTradePrice(entryLow)}`
      : `${formatTradePrice(entryLow)} - ${formatTradePrice(entryHigh)}`,
  };
}

// The TPs a signal has: older saved ones stop at TP3.
function telegramTargets(signal) {
  const missing = TELEGRAM_TP_ORDER.findIndex((name) => !Number.isFinite(parseFloat(signal?.[name.toLowerCase()])));
  return TELEGRAM_TP_ORDER.slice(0, missing === -1 ? TELEGRAM_TP_ORDER.length : missing);
}

// Resolves to null when this signal is already on Telegram.
async function reserveTelegramSignalNumberFromFirebase(deliveryId) {
  if (!authState.sessionId) throw new Error('Cần đăng nhập để lấy STT kèo từ Firebase.');

  const data = await authPost('/api/signals/next-number', { sessionId: authState.sessionId, deliveryId });
  if (data.alreadySent) return null;
  const number = Number(data.number);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error('Firebase không trả về STT kèo hợp lệ.');
  }

  return {
    number: Math.floor(number),
    signalDate: String(data.dateKey || ''),
    signalNumberTimeZone: String(data.timeZone || ''),
  };
}

function telegramProfitLine(signal, price, isWin) {
  const move = signal.isBuy ? price - signal.entry : signal.entry - price;
  const gia = Math.abs(move);
  const pips = gia * 10;
  return `${isWin ? '💰 Lợi nhuận' : '💸 Thua lỗ'} ${isWin ? '+' : '-'}${pips.toFixed(1)} PIP (${gia.toFixed(2)} Giá)`;
}

function loadTelegramSignalStates() {
  try {
    const raw = window.localStorage.getItem(TELEGRAM_SIGNAL_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((signal) => signal && !signal.closed && Number.isFinite(Number(signal.entry)))
      .slice(-TELEGRAM_SIGNAL_MAX_OPEN);
  } catch (error) {
    return [];
  }
}

function saveTelegramSignalStates() {
  try {
    const openSignals = telegramSignalStates
      .filter((signal) => signal && !signal.closed)
      .slice(-TELEGRAM_SIGNAL_MAX_OPEN);
    window.localStorage.setItem(TELEGRAM_SIGNAL_STORAGE_KEY, JSON.stringify(openSignals));
  } catch (error) {
    console.warn(error);
  }
  scheduleFirebaseSignalSync(telegramSignalStates);
}

function formatTradeSignalMessage(signal) {
  const direction = signal.isBuy ? 'BUY' : 'SELL';
  const tradeLabel = signal.number ? `[KÈO ${signal.number}] ` : '';
  return [
    `⚡️ ${tradeLabel}${direction}`,
    ``,
    `Entry : ${formatEntryRange(signal)}`,
    ``,
    `SL : ${formatTradePrice(signal.sl)} ⚔️`,
    ``,
    telegramTargets(signal).map((name, n) => `TP ${n + 1} : ${formatTradePrice(signal[name.toLowerCase()])} 🍀🍀`).join('\n\n'),
  ].join('\n');
}
function formatTelegramOpenMessage(signal) {
  return formatTradeSignalMessage(signal);
}

function formatTelegramCloseMessage(signal, result, price) {
  const resultText = String(result || '').toUpperCase();
  const isWin = resultText.startsWith('TP');
  const isBreakEven = resultText === 'BE';
  const targetKey = resultText.toLowerCase();
  const targetPrice = isWin ? Number(signal[targetKey]) : isBreakEven ? Number(signal.entry) : Number(signal.sl);
  const targets = telegramTargets(signal);
  const nextTarget = isWin ? targets[targets.indexOf(resultText) + 1] : null;
  const targetProfit = isWin ? telegramProfitLine(signal, targetPrice, true) : '';
  const followUp = resultText === 'TP1'
    ? [
      targetProfit,
      `🔒 Cân nhắc chốt một phần hoặc kéo cắt lỗ về vùng entry: ${formatEntryRange(signal)}`,
    ].join('\n')
    : nextTarget
      ? [
        targetProfit,
        `📍 Cân nhắc chốt thêm một phần, phần còn lại quan sát ${nextTarget}: ${formatTradePrice(signal[nextTarget.toLowerCase()])}`,
      ].join('\n')
      : isWin
        ? [targetProfit, `🏁 Hoàn tất đủ ${targets.length} mục tiêu chốt lãi.`].join('\n')
        : isBreakEven
          ? '🟡 Giá quay về điểm vào sau TP1, kèo đã hòa vốn.'
          : '';
  const statusIcon = isWin ? '✅' : isBreakEven ? '🟡' : '❌';
  const statusText = isWin ? `ĐÃ ${resultText}` : isBreakEven ? 'ĐÃ HÒA VỐN' : 'ĐÃ SL';
  return [
    `${statusIcon} KÈO ${signal.number} ${signal.side} ${statusText}`,
    `Mã: ${signal.symbol || el.symbol.value.trim().toUpperCase()} | Khung: ${formatIntervalLabel(signal.interval)}`,
    `Entry: ${formatEntryRange(signal)}`,
    `Thời gian mở: ${formatTelegramTime(signal.time)}`,
    `Thời gian đóng: ${formatTelegramTime()}`,
    `${isWin ? resultText : isBreakEven ? 'Hòa vốn' : 'SL'}: ${formatTradePrice(targetPrice)}`,
    `Giá hiện tại: ${formatTradePrice(price)}`,
    isWin || isBreakEven ? '' : telegramProfitLine(signal, price, isWin),
    followUp,
  ].filter(Boolean).join('\n');
}
async function sendTelegramMessage(text, deliveryId = '') {
  if (!authState.sessionId) {
    el.status.textContent = 'Telegram loi: can dang nhap';
    return false;
  }

  try {
    const response = await fetch('/api/telegram/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, deliveryId, sessionId: authState.sessionId }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.description || data.error || `Telegram returned ${response.status}`);
    }
    el.status.textContent = data.deduplicated
      ? 'Telegram: thông báo này đã được gửi trước đó.'
      : `Đã gửi Telegram ${new Date().toLocaleTimeString()}`;
    return data.deduplicated ? 'deduplicated' : true;
  } catch (error) {
    console.warn(error);
    el.status.textContent = `Telegram lỗi: ${error.message}`;
    return false;
  }
}

async function doActivateTelegramSignal(signal, levels) {
  if (signal?.confirmed === false) {
    el.status.textContent = 'Chờ nến đóng để xác nhận mũi tên rồi mới bắn Telegram.';
    return false;
  }

  telegramSignalStates = loadTelegramSignalStates();
  await restoreTelegramSignalStatesFromFirebase();
  const existingSignal = telegramSignalStates.find((item) => item.id === signal.id && !item.closed);
  if (existingSignal) {
    await checkTelegramSignalPrice(levels.price);
    return true;
  }
  await checkTelegramSignalPrice(levels.price);

  const openSignals = telegramSignalStates.filter((item) => item && !item.closed);
  if (openSignals.length >= TELEGRAM_SIGNAL_MAX_OPEN) {
    el.status.textContent = `Đang có ${TELEGRAM_SIGNAL_MAX_OPEN} kèo ${formatIntervalLabel(TELEGRAM_AUTO_INTERVAL)} mở, tạm dừng bắn kèo mới.`;
    saveTelegramSignalStates();
    return false;
  }

  let reservedNumber;
  try {
    reservedNumber = await reserveTelegramSignalNumberFromFirebase(`open:${signal.id}`);
    if (!reservedNumber) {
      el.status.textContent = 'Kèo này đã được gửi lên Telegram rồi.';
      return true;
    }
  } catch (error) {
    console.warn(error);
    el.status.textContent = `Không lấy được STT kèo từ Firebase: ${error.message}`;
    return false;
  }

  const nextSignalState = {
    ...signal,
    number: reservedNumber.number,
    signalDate: reservedNumber.signalDate,
    signalNumberTimeZone: reservedNumber.signalNumberTimeZone,
    symbol: el.symbol.value.trim().toUpperCase(),
    interval: levels.interval,
    originalSl: signal.sl,
    tpHits: [],
    breakEvenMoved: false,
    closed: false,
  };
  const sent = await sendTelegramMessage(
    formatTelegramOpenMessage(nextSignalState),
    `open:${nextSignalState.id}`,
  );
  if (sent === 'deduplicated') return true;
  if (!sent) return false;
  telegramSignalStates = [
    ...openSignals,
    nextSignalState,
  ];
  saveTelegramSignalStates();
  await syncTelegramSignalStatesToFirebase(telegramSignalStates);
  checkTelegramSignalPrice(levels.price);
  return true;
}

async function activateTelegramSignal(signal, levels) {
  const signalId = String(signal?.id || '');
  if (!signalId) return false;

  const existingPromise = telegramSignalActivationPromises.get(signalId);
  if (existingPromise) return existingPromise;

  const promise = doActivateTelegramSignal(signal, levels)
    .finally(() => {
      telegramSignalActivationPromises.delete(signalId);
    });
  telegramSignalActivationPromises.set(signalId, promise);
  return promise;
}

function normalizeTelegramTpHits(tpHits) {
  const hitNames = new Set(
    (Array.isArray(tpHits) ? tpHits : [])
      .map((item) => String(item || '').toUpperCase())
      .filter((item) => TELEGRAM_TP_ORDER.includes(item)),
  );
  const orderedHits = [];
  for (const name of TELEGRAM_TP_ORDER) {
    if (!hitNames.has(name)) break;
    orderedHits.push(name);
  }
  return orderedHits;
}

function nextPendingTelegramTarget(signal) {
  signal.tpHits = normalizeTelegramTpHits(signal.tpHits);
  const nextName = telegramTargets(signal)[signal.tpHits.length];
  if (!nextName) return null;

  const key = nextName.toLowerCase();
  const price = Number(signal[key]);
  return Number.isFinite(price) ? { key, name: nextName, price } : null;
}

function scheduleTelegramPriceRetry(price) {
  window.clearTimeout(telegramRetryTimer);
  telegramRetryTimer = window.setTimeout(() => {
    checkTelegramSignalPrice(price);
  }, 5000);
}

async function notifyTelegramTradeResult(signal, result, price) {
  const sent = await sendTelegramMessage(
    formatTelegramCloseMessage(signal, result, price),
    `result:${signal.id}:${String(result || '').toUpperCase()}`,
  );
  if (!sent) scheduleTelegramPriceRetry(price);
  return sent;
}

async function checkTelegramSignalPrice(price) {
  const numericPrice = Number(price);
  if (!Number.isFinite(numericPrice)) return;

  telegramQueuedPrice = numericPrice;
  if (telegramPriceCheckRunning) return;

  telegramPriceCheckRunning = true;
  try {
    while (Number.isFinite(telegramQueuedPrice)) {
      const currentPrice = telegramQueuedPrice;
      telegramQueuedPrice = null;

      if (!telegramSignalStates.length) {
        telegramSignalStates = loadTelegramSignalStates();
      }

      let changed = false;
      for (const signal of telegramSignalStates) {
        if (!signal || signal.closed) continue;
        signal.tpHits = normalizeTelegramTpHits(signal.tpHits);

        const hitSl = signal.isBuy ? currentPrice <= Number(signal.sl) : currentPrice >= Number(signal.sl);
        if (hitSl) {
          const isBreakEven = signal.breakEvenMoved && Math.abs(Number(signal.sl) - Number(signal.entry)) < 0.000001;
          // Announce it before closing: once closed here, the server skips it.
          // The server uses the same delivery id, so it is never sent twice.
          const sent = await notifyTelegramTradeResult(signal, isBreakEven ? 'BE' : 'SL', currentPrice);
          if (!sent) continue;
          signal.closed = true;
          signal.closedAt = Date.now();
          signal.closeResult = isBreakEven ? 'BE' : 'SL';
          changed = true;
          continue;
        }

        const target = nextPendingTelegramTarget(signal);
        if (target) {
          const hitTp = signal.isBuy ? currentPrice >= target.price : currentPrice <= target.price;
          if (!hitTp) continue;
          const sent = await notifyTelegramTradeResult(signal, target.name, currentPrice);
          if (!sent) continue;

          signal.tpHits.push(target.name);
          if (target.name === 'TP1') {
            signal.originalSl = Number.isFinite(Number(signal.originalSl)) ? signal.originalSl : signal.sl;
            signal.sl = signal.entry;
            signal.breakEvenMoved = true;
          }
          if (target.name === telegramTargets(signal).at(-1)) {
            signal.closed = true;
            signal.closedAt = Date.now();
            signal.closeResult = target.name;
          }
          changed = true;
        }
      }
      if (changed) saveTelegramSignalStates();
    }
  } finally {
    telegramPriceCheckRunning = false;
  }
}

function signalRiskLabel(reward, risk) {
  if (!Number.isFinite(risk) || risk <= 0) return 'RR dang cho tinh lai';
  return `RR ${Math.max(reward / risk, 0).toFixed(2)}`;
}

function entryZoneText(entry) {
  return formatPrice(entry);
}

function targetMoveText() {
  return `${ADD_SIGNAL_TP_MIN_MOVE} giá`;
}

function syncSignalFilterMenu() {
  const visibleCount = [!hideProbabilitySignals, !hideAddSignals].filter(Boolean).length;
  if (el.signalFilterButton) {
    el.signalFilterButton.textContent = `Tín hiệu: ${visibleCount}/2`;
  }
  if (el.showProbabilitySignals) el.showProbabilitySignals.checked = !hideProbabilitySignals;
  const weakCheckbox = document.querySelector('#showWeakSignalsCheckbox');
  if (weakCheckbox) weakCheckbox.checked = showWeakSignals;
  if (el.showAddSignals) el.showAddSignals.checked = !hideAddSignals;
  if (el.showDiamondSignals) el.showDiamondSignals.checked = !hideDiamondSignals;
}

function loadHiddenPriceLevels() {
  try {
    const stored = window.localStorage.getItem(PRICE_LEVEL_STORAGE_KEY);
    if (stored === null) return new Set(PRICE_LEVEL_KEYS);
    const saved = JSON.parse(stored);
    return new Set(Array.isArray(saved) ? saved.filter((key) => PRICE_LEVEL_KEYS.includes(key)) : []);
  } catch (error) {
    return new Set(PRICE_LEVEL_KEYS);
  }
}

function isPriceLevelVisible(item) {
  return !hiddenPriceLevels.has(item.key);
}

function syncLevelVisibilityControls() {
  for (const checkbox of el.levelVisibilityCheckboxes) {
    checkbox.checked = !hiddenPriceLevels.has(checkbox.dataset.levelKey);
  }
}

function applyLevelVisibilityChange() {
  hiddenPriceLevels = new Set(
    el.levelVisibilityCheckboxes
      .filter((checkbox) => !checkbox.checked)
      .map((checkbox) => checkbox.dataset.levelKey)
      .filter((key) => PRICE_LEVEL_KEYS.includes(key)),
  );
  window.localStorage.setItem(PRICE_LEVEL_STORAGE_KEY, JSON.stringify([...hiddenPriceLevels]));
  syncLevelVisibilityControls();

  if (currentCandles.length && currentDailyCandles.length) {
    renderComputed(currentCandles, currentDailyCandles, false);
  }
}

function setAdvancedControlsOpen(open) {
  el.advancedControlsPanel?.classList.toggle('hidden', !open);
  el.advancedControlsButton?.classList.toggle('active', open);
  el.advancedControlsButton?.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function buildTradeSignal(candles, markers, levels) {
  const tradeMarker = markers
    .filter((marker) => marker.kind === 'buy-arrow' || marker.kind === 'sell-arrow')
    .at(-1);
  if (!tradeMarker) return null;

  const candle = candles[tradeMarker.index];
  if (!candle) return null;

  const isBuy = tradeMarker.kind === 'buy-arrow';
  const side = isBuy ? 'BUY' : 'SELL';
  const label = tradeMarker.label || side;
  const strategy = tradeMarker.strategy || 'ksi';
  const strategyLabel = tradeMarker.strategyLabel || 'KSI';
  const markerEntry = Number(tradeMarker.entry);
  const entry = Number.isFinite(markerEntry) ? markerEntry : candle.close;
  const tradeLevels = withEntryText(tradeMarker.trade, isBuy);
  if (!tradeLevels) return null;
  const { entryLow, entryHigh, entryText, sl } = tradeLevels;
  const risk = Math.abs(entry - sl);
  const near = nearestLevel(levels);
  const diamondLineNote = Number.isFinite(Number(tradeMarker.diamondLinePrice))
    ? `→ DL Kim Cương mới nhất: ${formatPrice(tradeMarker.diamondLinePrice)}${tradeMarker.diamondStackCount >= 3 ? ` | Tích lũy ${tradeMarker.diamondStackCount} kim cương` : ''}`
    : '';
  const entryZone = entryText;
  const invalidationNote = isBuy
    ? 'Sai kịch bản nếu giá phá xuống dưới vùng SL.'
    : 'Sai kịch bản nếu giá phá lên trên vùng SL.';

  const signal = {
    id: `${tradeMarker.kind}:${strategy}:${tradeMarker.time}`,
    index: tradeMarker.index,
    time: tradeMarker.time,
    side,
    label,
    strategy,
    strategyLabel,
    isBuy,
    confirmed: tradeMarker.index < candles.length - 1,
    entry,
    entryLow,
    entryHigh,
    entryText,
    sl,
    ...Object.fromEntries(telegramTargets(tradeLevels).map((name) => [name.toLowerCase(), tradeLevels[name.toLowerCase()]])),
    risk,
    entryZone,
    diamondLinePrice: tradeMarker.diamondLinePrice,
    diamondStackCount: tradeMarker.diamondStackCount,
    invalidationNote,
  };
  signal.copy = formatTradeSignalMessage(signal);
  return signal;
}

function isSignalOnClosedCandle(signal, candles) {
  if (signal?.confirmed === false) return false;
  const index = Number(signal?.index);
  return Number.isInteger(index) && index >= 0 && index < candles.length - 1;
}

function syncSignalToggle(hasSignal) {
  if (!el.signalNotice || !el.signalToggle) return;
  const signal = hasSignal ? latestSignalTelegram?.signal : null;
  const isBuy = Boolean(signal?.isBuy);
  const isSell = Boolean(signal && !signal.isBuy);

  el.signalToggle.classList.remove(
    'hidden',
    'signal-state-empty',
    'signal-state-buy',
    'signal-state-sell',
    'signal-panel-open',
  );
  el.signalToggle.classList.add(isBuy ? 'signal-state-buy' : isSell ? 'signal-state-sell' : 'signal-state-empty');
  el.signalToggle.textContent = 'TÍN HIỆU';
  el.signalToggle.title = isBuy ? 'Kèo BUY đang chạy' : isSell ? 'Kèo SELL đang chạy' : 'Chưa có kèo';

  if (!hasSignal) {
    signalNoticeCollapsed = true;
    el.signalNotice.classList.add('signal-collapsed');
    if (el.sendTelegram) el.sendTelegram.disabled = true;
    return;
  }

  el.signalNotice.classList.toggle('signal-collapsed', signalNoticeCollapsed);
  el.signalToggle.classList.toggle('signal-panel-open', !signalNoticeCollapsed);
  if (el.sendTelegram) el.sendTelegram.disabled = false;
}

function renderSignalNotice(candles, markers, levels) {
  if (!el.signalNotice || !el.signalNoticeText || !el.signalNoticeTitle || !el.signalRiskText) return;
  const suppressAutoSend = suppressNextSignalSend;
  suppressNextSignalSend = false;
  const signal = buildTradeSignal(candles, markers, levels);
  if (!signal) {
    latestSignalCopy = '';
    latestSignalTelegram = null;
    latestSignalId = '';
    latestAutoTelegramSignalId = '';
    autoTelegramSignalInFlightId = '';
    signalDetectionReady = true;
    syncSignalToggle(false);
    return;
  }

  const isNewSignal = signalDetectionReady && latestSignalId !== signal.id;
  const isAutoTelegramInterval = levels.interval === TELEGRAM_AUTO_INTERVAL;
  const canAutoSendSignal = isAutoTelegramInterval && isSignalOnClosedCandle(signal, candles);
  // The server posts new signals to Telegram itself (scanForNewSignal in
  // server.js), so the browser no longer auto-sends; the send button stays.
  const shouldAutoSendSignal = false
    && signalDetectionReady
    && !suppressAutoSend
    && canAutoSendSignal
    && latestAutoTelegramSignalId !== signal.id
    && autoTelegramSignalInFlightId !== signal.id;
  latestSignalId = signal.id;
  latestSignalCopy = signal.copy;
  latestSignalTelegram = { signal, levels };
  signalDetectionReady = true;

  el.signalNotice.classList.remove('signal-collapsed', 'signal-buy', 'signal-sell', 'signal-pulse');
  el.signalNotice.classList.add(signal.isBuy ? 'signal-buy' : 'signal-sell');
  el.signalNoticeTitle.textContent = `${signal.label} ${signal.entryZone}`;
  el.signalNoticeText.textContent = signal.copy;
  el.signalRiskText.textContent = isAutoTelegramInterval
    ? `${signal.invalidationNote} Auto Telegram 5M đang bật. Rủi ro/lệnh nên <= 0.5-1% tài khoản.`
    : `${signal.invalidationNote} Đang ưu tiên bắn Telegram khung 5M, khung ${formatIntervalLabel(levels.interval)} chỉ hiển thị trên chart.`;
  syncSignalToggle(true);

  if (isNewSignal && !suppressAutoSend) {
    // Do not pop the panel over the chart: flash the TIN HIỆU button instead.
    el.signalToggle?.classList.add('signal-new');
    window.setTimeout(() => el.signalToggle?.classList.remove('signal-new'), 6000);
  }

  if (shouldAutoSendSignal) {
    autoTelegramSignalInFlightId = signal.id;
    activateTelegramSignal(signal, levels)
      .then((opened) => {
        if (opened) latestAutoTelegramSignalId = signal.id;
      })
      .catch((error) => {
        console.warn(error);
      })
      .finally(() => {
        if (autoTelegramSignalInFlightId === signal.id) autoTelegramSignalInFlightId = '';
      });
  }

  checkTelegramSignalPrice(levels.price);
}

function readSignalNoticePosition() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SIGNAL_NOTICE_POSITION_KEY) || 'null');
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return saved;
  } catch (error) {
    window.localStorage.removeItem(SIGNAL_NOTICE_POSITION_KEY);
  }
  return null;
}

function signalNoticeFrame() {
  return el.signalNotice?.closest('.chart-frame') || el.chart?.parentElement || document.body;
}

function clampSignalNoticePosition(x, y) {
  const frame = signalNoticeFrame();
  const notice = el.signalNotice;
  const margin = 8;
  const frameWidth = frame?.clientWidth || window.innerWidth;
  const frameHeight = frame?.clientHeight || window.innerHeight;
  const width = notice?.offsetWidth || 360;
  const height = notice?.offsetHeight || 180;
  return {
    x: clamp(x, margin, Math.max(margin, frameWidth - width - margin)),
    y: clamp(y, margin, Math.max(margin, frameHeight - height - margin)),
  };
}

function applySignalNoticePosition(x, y, persist = true) {
  if (!el.signalNotice) return;
  const position = clampSignalNoticePosition(Number(x), Number(y));
  el.signalNotice.classList.add('signal-custom-position');
  el.signalNotice.style.left = `${position.x}px`;
  el.signalNotice.style.top = `${position.y}px`;
  el.signalNotice.style.right = 'auto';
  el.signalNotice.style.bottom = 'auto';
  if (persist) {
    window.localStorage.setItem(SIGNAL_NOTICE_POSITION_KEY, JSON.stringify(position));
  }
}

function restoreSignalNoticePosition() {
  const position = readSignalNoticePosition();
  if (position) applySignalNoticePosition(position.x, position.y, false);
}

function initSignalNoticeDrag() {
  const notice = el.signalNotice;
  const handle = notice?.querySelector('.signal-head');
  if (!notice || !handle) return;

  restoreSignalNoticePosition();

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target.closest('button')) return;
    const frameRect = signalNoticeFrame().getBoundingClientRect();
    const noticeRect = notice.getBoundingClientRect();
    signalNoticeDragState = {
      pointerId: event.pointerId,
      offsetX: event.clientX - noticeRect.left,
      offsetY: event.clientY - noticeRect.top,
      frameLeft: frameRect.left,
      frameTop: frameRect.top,
    };
    notice.classList.add('signal-dragging');
    notice.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });

  notice.addEventListener('pointermove', (event) => {
    if (!signalNoticeDragState || signalNoticeDragState.pointerId !== event.pointerId) return;
    const x = event.clientX - signalNoticeDragState.frameLeft - signalNoticeDragState.offsetX;
    const y = event.clientY - signalNoticeDragState.frameTop - signalNoticeDragState.offsetY;
    applySignalNoticePosition(x, y, true);
  });

  const finishDrag = (event) => {
    if (!signalNoticeDragState || signalNoticeDragState.pointerId !== event.pointerId) return;
    notice.classList.remove('signal-dragging');
    notice.releasePointerCapture?.(event.pointerId);
    signalNoticeDragState = null;
  };

  notice.addEventListener('pointerup', finishDrag);
  notice.addEventListener('pointercancel', finishDrag);
}

function closeLiveSocket() {
  window.clearTimeout(reconnectTimer);
  window.clearTimeout(fullRenderTimer);
  window.clearInterval(socketHeartbeatTimer);
  window.cancelAnimationFrame(liveRenderFrame);
  fullRenderTimer = null;
  socketHeartbeatTimer = null;
  liveRenderFrame = 0;
  liveAnimState = null;
  queuedLiveCandle = null;
  queuedLivePrice = null;

  if (!liveSocket) return;
  liveSocket.onopen = null;
  liveSocket.onmessage = null;
  liveSocket.onerror = null;
  liveSocket.onclose = null;
  liveSocket.close();
  liveSocket = null;
}

function updateLivePriceLine(price) {
  if (!livePriceLine || !Number.isFinite(price)) return;
  if (typeof livePriceLine.applyOptions === 'function') {
    livePriceLine.applyOptions({ price });
  }
  checkTelegramSignalPrice(price);
  if (latestLevelItems.length) {
    renderLevelBadges(latestLevelItems.map((item) => (
      item.key === 'price' ? { ...item, price } : item
    )));
  }
}

// function renderLiveCandle(candle, price) {
//   queuedLiveCandle = candle;
//   queuedLivePrice = price;

//   if (liveRenderFrame) return;
//   liveRenderFrame = window.requestAnimationFrame(() => {
//     liveRenderFrame = 0;
//     if (queuedLiveCandle) {
//       const livePhases = computeTrendPhases(currentCandles);
//       candleSeries?.update(colorCandle(queuedLiveCandle, livePhases.at(-1)));
//     }
//     updateLivePriceLine(queuedLivePrice);
//     queuedLiveCandle = null;
//     queuedLivePrice = null;
//   });
// }
let liveAnimState = null;

function renderLiveCandle(candle, price) {
  if (!candleSeries || !Number.isFinite(price)) return;
  const liveCandle = {
    ...candle,
    close: price,
    high: Math.max(Number(candle.high), price),
    low: Math.min(Number(candle.low), price),
  };
  currentCandles[currentCandles.length - 1] = liveCandle;
  candleSeries.update(colorCandle(liveCandle, candleSide(liveCandle)));
  updateLivePriceLine(price);
}

function stepLiveCandleAnimation(now) {
  if (!liveAnimState) {
    liveRenderFrame = 0;
    return;
  }

  const t = clamp((now - liveAnimState.start) / liveAnimState.duration, 0, 1);
  // easeInOutQuad: mượt cả lúc bắt đầu lẫn lúc gần tới đích, không giật ở 2 đầu
  const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const displayClose = lerp(liveAnimState.fromClose, liveAnimState.toClose, eased);
  const displayPrice = lerp(liveAnimState.fromPrice, liveAnimState.toPrice, eased);

  liveAnimState.currentClose = displayClose;
  liveAnimState.currentPrice = displayPrice;

  candleSeries?.update(colorCandle({ ...liveAnimState.base, close: displayClose }, liveAnimState.side));
  updateLivePriceLine(displayPrice);

  if (t >= 1) {
    liveRenderFrame = 0;
    return;
  }
  liveRenderFrame = window.requestAnimationFrame(stepLiveCandleAnimation);
}
function scheduleFullRender(delayMs = 450) {
  window.clearTimeout(fullRenderTimer);
  fullRenderTimer = window.setTimeout(() => {
    if (!currentCandles.length || !currentDailyCandles.length) return;
    renderComputed(currentCandles, currentDailyCandles, false);
  }, delayMs);
}

function maybeRefreshComputed(maxAgeMs = 2500) {
  const currentCandleTime = currentCandles.at(-1)?.time;
  if (!Number.isFinite(currentCandleTime) || currentCandleTime === lastLiveComputedCandleTime) return;
  lastLiveComputedCandleTime = currentCandleTime;
  scheduleFullRender(0);
}

function alignCandleTime(timestampSeconds, interval) {
  const step = Math.floor((intervalMs[interval] || intervalMs['1m']) / 1000);
  return Math.floor(timestampSeconds / step) * step;
}

function formatCandleCountdown(seconds) {
  const remaining = Math.max(0, Math.ceil(Number(seconds) || 0));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const secs = remaining % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateCandleCountdown() {
  if (!el.candleCountdown) return;
  const interval = el.interval?.value || '5m';
  const step = Math.floor((intervalMs[interval] || intervalMs['5m']) / 1000);
  const now = Date.now() / 1000;
  const candleStart = Math.floor(now / step) * step;
  el.candleCountdown.textContent = `Nến ${formatCandleCountdown(candleStart + step - now)}`;
}

function updateCurrentPrice(price, interval, limit, tickTime = Math.floor(Date.now() / 1000)) {
  const lastIndex = currentCandles.length - 1;
  if (lastIndex < 0 || !Number.isFinite(price)) return;

  const candle = currentCandles[lastIndex];
  let liveTime = alignCandleTime(tickTime, interval);
  if (sessionAlignedIntervals.has(interval)) {
    liveTime = candle.time;
    for (let next = nextCandleTime(candle.time, interval); next <= tickTime; next = nextCandleTime(next, interval)) {
      liveTime = next;
    }
  }

  if (liveTime > candle.time) {
    currentCandles.push({
      time: liveTime,
      open: candle.close,
      high: Math.max(candle.close, price),
      low: Math.min(candle.close, price),
      close: price,
      volume: 1,
    });
    currentCandles = currentCandles.slice(-limit);
    return currentCandles.at(-1);
  }

  currentCandles[lastIndex] = {
    ...candle,
    high: Math.max(candle.high, price),
    low: Math.min(candle.low, price),
    close: price,
    volume: Math.max(candle.volume || 1, 1),
  };
  return currentCandles[lastIndex];
}

// TradingView is the only feed: when it is lost, try again until it is back,
// 2 s later at first, then up to 30 s.
function retryTradingView(run) {
  const delay = Math.min(2000 * 2 ** reconnectAttempts, 30000);
  reconnectAttempts += 1;
  el.status.textContent = `Mất kết nối TradingView, đang thử lại sau ${Math.round(delay / 1000)} giây…`;
  window.clearTimeout(reconnectTimer);
  reconnectTimer = window.setTimeout(run, delay);
}

function startTradingViewStream(symbol, interval, limit, isReconnect = false) {
  closeLiveSocket();
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({
    source: 'tradingview',
    symbol,
    deviceId: getDeviceId(),
    deviceName: getDeviceName(),
    sessionId: authState.sessionId,
  });
  liveSocket = new WebSocket(`${protocol}//${window.location.host}/api/ws/price?${params}`);

  liveSocket.onopen = () => {
    reconnectAttempts = 0;
    socketHeartbeatTimer = window.setInterval(() => {
      if (liveSocket?.readyState === WebSocket.OPEN) liveSocket.send('ping');
    }, 15000);
    el.status.textContent = `${symbol} ${interval} TRADINGVIEW ${tvExchange(symbol)} đang kết nối`;
    if (isReconnect) fillMissedCandles(symbol, interval, limit);
  };

  liveSocket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'ready') {
      el.status.textContent = `${symbol} ${interval} TRADINGVIEW ${tvExchange(symbol)} LIVE`;
      return;
    }
    if (message.type === 'error') {
      el.status.textContent = `${symbol} TradingView lỗi: ${message.error || 'stream error'}`;
      return;
    }
    const price = Number(message.price ?? message.p ?? message.value);
    if (!Number.isFinite(price)) return;
    const timestampMs = Number(message.timestamp || Date.now());
    const candle = updateCurrentPrice(price, interval, limit, Math.floor(timestampMs / 1000));
    if (candle) renderLiveCandle(candle, price);
    maybeRefreshComputed(1800);
    el.status.textContent = `${symbol} ${interval} TRADINGVIEW ${tvExchange(symbol)} LIVE ${formatPrice(price)} ${new Date(timestampMs).toLocaleTimeString()}`;
  };

  // A failed connection closes too, so this covers both.
  liveSocket.onclose = () => {
    window.clearInterval(socketHeartbeatTimer);
    socketHeartbeatTimer = null;
    liveSocket = null;
    retryTradingView(() => startTradingViewStream(symbol, interval, limit, true));
  };
}

// The candles that closed while the connection was lost.
async function fillMissedCandles(symbol, interval, limit) {
  const loadId = chartLoadId;
  try {
    const [candles, dailyCandles] = await fetchChartCandles(symbol, interval, limit);
    if (loadId !== chartLoadId) return;
    currentCandles = candles;
    currentDailyCandles = dailyCandles;
    renderComputed(currentCandles, currentDailyCandles, false);
  } catch (error) {
    console.warn('Missed candles not loaded:', error.message);
  }
}

async function loadChart() {
  const loadId = ++chartLoadId;
  chartTier = currentTier();
  window.CraziiAlerts?.refresh();
  const symbol = el.symbol.value.trim().toUpperCase();
  const interval = el.interval.value;
  const limit = Number(el.limit.value);
  syncTimeframeButtons();
  el.symbol.value = symbol;
  symbolPicker?.setSymbol(symbol);
  window.localStorage.setItem('chartSymbol', symbol);
  el.status.textContent = `${symbol} ${interval} TRADINGVIEW ${tvExchange(symbol)} đang tải…`;
  el.reload.disabled = true;
  closeLiveSocket();
  window.clearInterval(refreshTimer);
  latestSignalId = '';
  latestAutoTelegramSignalId = '';
  autoTelegramSignalInFlightId = '';
  latestSignalCopy = '';
  latestSignalTelegram = null;
  telegramSignalStates = [];
  signalDetectionReady = false;
  let loaded;
  try {
    loaded = await fetchChartCandles(symbol, interval, limit);
  } catch (error) {
    if (loadId !== chartLoadId) return;
    console.warn('TradingView candles not loaded:', error.message);
    retryTradingView(loadChart);
    return;
  } finally {
    if (loadId === chartLoadId) el.reload.disabled = false;
  }
  if (loadId !== chartLoadId) return;
  reconnectAttempts = 0;

  const nextMarkerContext = `${symbol}|${interval}`;
  if (persistentMarkerContext !== nextMarkerContext) {
    persistentSignalMarkers.clear();
    persistentMarkerContext = nextMarkerContext;
  }
  [currentCandles, currentDailyCandles] = loaded;

  initChart();
  renderComputed(currentCandles, currentDailyCandles, true);
  loadTrendFrames(symbol, interval);
  startTradingViewStream(symbol, interval, limit);

  refreshTimer = window.setInterval(async () => {
    try {
      const dailyCandles = await fetchTradingViewCandles(symbol, '1d', 260);
      if (loadId === chartLoadId) currentDailyCandles = dailyCandles;
    } catch (error) {
      console.warn('Daily candles not refreshed:', error.message); // asked again next time
    }
  }, Math.min(Math.max(intervalMs[interval] || dailyRefreshMinMs, dailyRefreshMinMs), 6 * 3_600_000));
}

// Real H4 / H1 / M15 candles for the trend indicator (refreshed every 5 min).
// Without them the server builds those frames from the chart's own candles.
async function loadTrendFrames(symbol, interval) {
  const key = `${symbol}|${interval}`;
  if (key !== trendFramesKey) trendFrames = {};
  trendFramesKey = key;
  window.clearTimeout(trendFramesTimer);
  if (!isVipUser()) return;
  if (window.CraziiTrend?.settings.enabled !== false) {
    const frames = ['4h', '1h', '15m'].filter((name) => name !== interval);
    const results = await Promise.allSettled(frames.map((name) => fetchTradingViewCandles(symbol, name, 300)));
    if (key !== trendFramesKey) return;
    const next = {};
    results.forEach((result, i) => {
      if (result.status === 'fulfilled' && Array.isArray(result.value) && result.value.length) {
        next[frames[i]] = result.value.slice(-300).map(({ time, open, high, low, close }) => ({ time, open, high, low, close }));
      }
    });
    trendFrames = next;
    if (currentCandles?.length) renderComputed(currentCandles, currentDailyCandles);
  }
  trendFramesTimer = window.setTimeout(() => loadTrendFrames(symbol, interval), 5 * 60 * 1000);
}

const timeframeLabels = {
  '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m',
  '1h': '1h', '4h': '4h', '8h': '8h', '12h': '12h',
  '1d': '1D', '1w': '1W', '1mo': '1M',
};
const timeframeMenu = {
  button: document.querySelector('#timeframeMoreButton'),
  label: document.querySelector('#timeframeMoreLabel'),
  menu: document.querySelector('#timeframeMenu'),
};

function syncTimeframeButtons() {
  const value = el.interval.value;
  // A quick button counts only while it is on screen (the phone hides 1h/4h).
  let shown = false;
  for (const button of el.timeframeButtons) {
    const active = button.dataset.timeframe === value;
    button.classList.toggle('active', active);
    if (active && button.offsetParent !== null) shown = true;
  }
  if (!timeframeMenu.button) return;
  // Like TradingView: a frame without its own button shows on the ▾ button.
  timeframeMenu.label.textContent = shown ? '' : (timeframeLabels[value] || value);
  timeframeMenu.button.classList.toggle('active', !shown);
  for (const item of timeframeMenu.menu.querySelectorAll('[data-timeframe]')) {
    item.classList.toggle('active', item.dataset.timeframe === value);
  }
}

function setTimeframeMenuOpen(open) {
  if (!timeframeMenu.menu) return;
  timeframeMenu.menu.hidden = !open;
  timeframeMenu.button.setAttribute('aria-expanded', String(open));
  if (!open) return;
  // The toolbar scrolls (overflow: auto) and would clip the menu, so it is
  // fixed to the viewport and placed under the ▾ button.
  const rect = timeframeMenu.button.getBoundingClientRect();
  const width = timeframeMenu.menu.offsetWidth || 196;
  const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
  timeframeMenu.menu.style.top = `${Math.round(rect.bottom + 6)}px`;
  timeframeMenu.menu.style.left = `${Math.round(left)}px`;
}

function selectTimeframe(value) {
  setTimeframeMenuOpen(false);
  if (!value || value === el.interval.value) return;
  el.interval.value = value;
  loadChart();
}

function handleChartAction(action) {
  if (action === 'fit') {
    chart?.timeScale().fitContent();
    return;
  }

  if (action === 'zoom-in' || action === 'zoom-out') {
    currentBarSpacing = clamp(currentBarSpacing + (action === 'zoom-in' ? 1.4 : -1.4), 1, 28);
    chart?.timeScale().applyOptions({ barSpacing: currentBarSpacing });
    renderDiamondMarkers();
    return;
  }

  if (action === 'fullscreen') {
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      document.documentElement.requestFullscreen?.();
    }
  }
}

function handleViewportChange() {
  applyChartSize();
  renderLevelBadges(latestLevelItems);
  renderDiamondMarkers();
}

window.addEventListener('resize', handleViewportChange);
window.addEventListener('orientationchange', () => {
  window.setTimeout(handleViewportChange, 250);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportChange);
}

el.reload.addEventListener('click', loadChart);
function isAddStrategy(strategy) {
  return strategy === 'add-pullback'
    || strategy === 'tp-window-add'
    || strategy === 'cycle-continuation-add';
}

function clearHiddenSignalNotice() {
  const visibleStrategy = (strategy) => {
    if (isAddStrategy(strategy)) return !hideAddSignals;
    if (strategy === 'probability-ok') return !hideProbabilitySignals;
    return true;
  };

  if (latestSignalTelegram?.signal && !visibleStrategy(latestSignalTelegram.signal.strategy)) {
    latestSignalCopy = '';
    latestSignalTelegram = null;
    latestSignalId = '';
    latestAutoTelegramSignalId = '';
    autoTelegramSignalInFlightId = '';
    syncSignalToggle(false);
  }
  telegramSignalStates = telegramSignalStates.filter((signal) => visibleStrategy(signal.strategy));
}

function applySignalFilterChange() {
  hideProbabilitySignals = !Boolean(el.showProbabilitySignals?.checked);
  hideAddSignals = !Boolean(el.showAddSignals?.checked);
  showWeakSignals = Boolean(document.querySelector('#showWeakSignalsCheckbox')?.checked);
  window.localStorage.setItem('showWeakSignals', showWeakSignals ? '1' : '0');
  window.localStorage.setItem('hideProbabilitySignals', hideProbabilitySignals ? '1' : '0');
  window.localStorage.setItem('hideAddSignals', hideAddSignals ? '1' : '0');
  syncSignalFilterMenu();
  suppressNextSignalSend = true;
  clearHiddenSignalNotice();
  // Which arrows are drawn depends on the signal types switched on (one arrow
  // per move), so arrows from the previous setting must not stay on the chart.
  persistentSignalMarkers.clear();

  if (currentCandles.length && currentDailyCandles.length) {
    renderComputed(currentCandles, currentDailyCandles, false);
  }
}

function positionFixedPanel(panel, anchorEl, { align = 'right' } = {}) {
  if (!panel || !anchorEl) return;
  // Keep floating controls outside the app/chart stacking contexts. The chart
  // uses clipped canvas layers, which can otherwise cover fixed descendants.
  if (panel.parentElement !== document.body) document.body.appendChild(panel);
  const margin = 8;
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const viewportWidth = window.visualViewport?.width || window.innerWidth;

  const place = () => {
    if (panel.classList.contains('hidden')) return; // closed again before we ran
    const anchorRect = anchorEl.getBoundingClientRect();
    panel.style.top = `${Math.round(anchorRect.bottom + margin)}px`;
    panel.style.right = 'auto';
    panel.style.left = '0px';

    // Measure natural width/position first, then clamp within the viewport.
    const panelRect = panel.getBoundingClientRect();
    let left = align === 'right'
      ? anchorRect.right - panelRect.width
      : anchorRect.left;
    left = Math.max(8, Math.min(left, viewportWidth - panelRect.width - 8));
    panel.style.left = `${Math.round(left)}px`;

    // Never let the panel bottom fall below the visible viewport: if the
    // anchor is low on screen, flip the panel to open upward instead of
    // clamping it to a sliver that's effectively invisible.
    let maxHeight = viewportHeight - anchorRect.bottom - margin - 8;
    if (maxHeight < 160 && anchorRect.top - margin - 8 > 160) {
      const upHeight = Math.min(anchorRect.top - margin - 8, viewportHeight * 0.72);
      panel.style.top = 'auto';
      panel.style.bottom = `${Math.round(viewportHeight - anchorRect.top + margin)}px`;
      panel.style.maxHeight = `${Math.round(upHeight)}px`;
    } else {
      panel.style.bottom = 'auto';
      panel.style.maxHeight = `${Math.max(160, Math.round(maxHeight))}px`;
    }
  };

  // Run once immediately (covers the common case) and once more on the next
  // animation frame in case the "hidden" class removal hasn't been painted
  // yet (seen on some mobile browsers), so the anchor rect is never stale.
  place();
  requestAnimationFrame(place);
}

function setSignalFilterMenuOpen(open) {
  el.signalFilterMenu?.classList.toggle('hidden', !open);
  el.signalFilterButton?.parentElement?.classList.toggle('open', open);
  el.signalFilterButton?.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) positionFixedPanel(el.signalFilterMenu, el.signalFilterButton, { align: 'right' });
}

el.signalFilterButton?.addEventListener('click', (event) => {
  event.stopPropagation();
  setSignalFilterMenuOpen(el.signalFilterMenu?.classList.contains('hidden'));
});
el.signalFilterMenu?.addEventListener('click', (event) => {
  event.stopPropagation();
});
el.showProbabilitySignals?.addEventListener('change', applySignalFilterChange);
document.querySelector('#showWeakSignalsCheckbox')?.addEventListener('change', applySignalFilterChange);
el.showAddSignals?.addEventListener('change', applySignalFilterChange);
el.showDiamondSignals?.addEventListener('change', applySignalFilterChange);
el.advancedControlsButton?.addEventListener('click', (event) => {
  event.stopPropagation();
  const opening = el.advancedControlsPanel?.classList.contains('hidden');
  setAdvancedControlsOpen(opening);
  if (opening) positionFixedPanel(el.advancedControlsPanel, el.advancedControlsButton, { align: 'right' });
});
el.advancedControlsPanel?.addEventListener('click', (event) => {
  event.stopPropagation();
});
for (const checkbox of el.levelVisibilityCheckboxes) {
  checkbox.addEventListener('change', applyLevelVisibilityChange);
}
document.addEventListener('click', () => {
  setSignalFilterMenuOpen(false);
  setAdvancedControlsOpen(false);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !liveSocket && authState.sessionId) {
    loadChart();
  }
});
document.querySelector('.toolbar')?.addEventListener('scroll', () => {
  setSignalFilterMenuOpen(false);
  setAdvancedControlsOpen(false);
}, { passive: true });
window.addEventListener('resize', () => {
  if (!el.advancedControlsPanel?.classList.contains('hidden')) {
    positionFixedPanel(el.advancedControlsPanel, el.advancedControlsButton, { align: 'right' });
  }
  if (!el.signalFilterMenu?.classList.contains('hidden')) {
    positionFixedPanel(el.signalFilterMenu, el.signalFilterButton, { align: 'right' });
  }
  const signalPosition = readSignalNoticePosition();
  if (signalPosition) applySignalNoticePosition(signalPosition.x, signalPosition.y, true);
});
window.addEventListener('orientationchange', () => {
  setSignalFilterMenuOpen(false);
  setAdvancedControlsOpen(false);
});
initSignalNoticeDrag();
el.pushNotificationButton?.addEventListener('click', toggleSignalAlerts);
el.hideSignal?.addEventListener('click', () => {
  signalNoticeCollapsed = true;
  syncSignalToggle(Boolean(latestSignalCopy));
});
el.signalToggle?.addEventListener('click', () => {
  if (!latestSignalCopy) {
    syncSignalToggle(false);
    return;
  }
  signalNoticeCollapsed = !signalNoticeCollapsed;
  el.signalToggle.classList.remove('signal-new');
  syncSignalToggle(true);
});
el.sendTelegram?.addEventListener('click', async () => {
  if (!latestSignalTelegram) return;
  const oldText = el.sendTelegram.textContent;
  el.sendTelegram.disabled = true;
  el.sendTelegram.textContent = '...';
  await activateTelegramSignal(latestSignalTelegram.signal, latestSignalTelegram.levels);
  window.setTimeout(() => {
    el.sendTelegram.textContent = oldText;
    el.sendTelegram.disabled = false;
  }, 1200);
});
el.copySignal?.addEventListener('click', async () => {
  if (!latestSignalCopy) return;
  try {
    await navigator.clipboard.writeText(latestSignalCopy);
  } catch (error) {
    const textarea = document.createElement('textarea');
    textarea.value = latestSignalCopy;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
  const oldText = el.copySignal.textContent;
  el.copySignal.textContent = 'COPIED';
  window.setTimeout(() => {
    el.copySignal.textContent = oldText;
  }, 1200);
});
el.symbol.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') loadChart();
});
symbolPicker = window.CraziiSymbolPicker?.mount({
  buttonEl: document.querySelector('#symbolPickerButton'),
  labelEl: document.querySelector('#symbolPickerLabel'),
  markEl: document.querySelector('#symbolCoinMark'),
  onSelect(code) {
    el.symbol.value = code;
    loadChart();
  },
});
const savedChartSymbol = window.localStorage.getItem('chartSymbol');
if (savedChartSymbol && /^[A-Z0-9:._!-]{2,30}$/.test(savedChartSymbol)) el.symbol.value = savedChartSymbol;
symbolPicker?.setSymbol(el.symbol.value);
function applyOpOffsetChange() {
  window.localStorage.setItem('opOffset', el.opOffset.value.trim() || '0');
  if (currentCandles.length && currentDailyCandles.length) {
    renderComputed(currentCandles, currentDailyCandles, false);
  }
}

el.opOffset.addEventListener('input', applyOpOffsetChange);
el.opOffset.addEventListener('change', applyOpOffsetChange);
el.resetOpOffset?.addEventListener('click', () => {
  el.opOffset.value = '0';
  applyOpOffsetChange();
});
el.opOffset.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.currentTarget.blur();
  }
});
el.interval.addEventListener('change', loadChart);
updateCandleCountdown();
window.setInterval(updateCandleCountdown, 250);
for (const button of el.timeframeButtons) {
  button.addEventListener('click', () => selectTimeframe(button.dataset.timeframe));
}
if (timeframeMenu.button) {
  // The toolbar is its own stacking layer under the chart, so the menu lives
  // on <body> to stay above the chart's cards.
  document.body.appendChild(timeframeMenu.menu);
  timeframeMenu.button.addEventListener('click', (event) => {
    event.stopPropagation();
    setTimeframeMenuOpen(timeframeMenu.menu.hidden);
  });
  timeframeMenu.menu.addEventListener('click', (event) => {
    const item = event.target.closest('[data-timeframe]');
    if (item) selectTimeframe(item.dataset.timeframe);
  });
  document.addEventListener('click', (event) => {
    if (!timeframeMenu.menu.hidden && !event.target.closest('.timeframe-more, #timeframeMenu')) setTimeframeMenuOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setTimeframeMenuOpen(false);
  });
  window.matchMedia('(max-width: 620px)').addEventListener('change', syncTimeframeButtons);
  window.addEventListener('resize', () => setTimeframeMenuOpen(false));
  syncTimeframeButtons();
}
for (const button of el.iconButtons) {
  button.addEventListener('click', () => handleChartAction(button.dataset.action));
}
el.limit.addEventListener('change', loadChart);

const buySellToggleButton = document.querySelector('#buySellToggleButton');
function applyBuySellVisibility(visible) {
  el.chartFrame?.classList.toggle('hide-buysell', !visible);
  buySellToggleButton?.classList.toggle('active', visible);
  buySellToggleButton?.setAttribute('aria-pressed', String(visible));
}
// Arrows are hidden until this device's user turns them on. Display only: the
// signal list and Telegram work the same either way.
applyBuySellVisibility(window.localStorage.getItem('showBuySellArrows') === '1');
buySellToggleButton?.addEventListener('click', () => {
  const visible = !buySellToggleButton.classList.contains('active');
  window.localStorage.setItem('showBuySellArrows', visible ? '1' : '0');
  applyBuySellVisibility(visible);
});

window.CraziiRt?.mountControls({
  buttonEl: document.querySelector('#rtToggleButton'),
  settingsEl: document.querySelector('#rtSettingsButton'),
  panelHost: document.body,
});
window.CraziiRt?.onChange((settings, needsRecompute) => {
  if (needsRecompute && currentCandles?.length) renderComputed(currentCandles, currentDailyCandles);
});
window.CraziiSmc?.mountControls({
  buttonEl: document.querySelector('#smcToggleButton'),
  settingsEl: document.querySelector('#smcSettingsButton'),
  panelHost: document.body,
});
window.CraziiSmc?.onChange((settings, needsRecompute) => {
  if (needsRecompute && currentCandles?.length) renderComputed(currentCandles, currentDailyCandles);
});
window.CraziiTrend?.mountControls({
  buttonEl: document.querySelector('#trendToggleButton'),
  settingsEl: document.querySelector('#trendSettingsButton'),
  panelHost: document.body,
});
window.CraziiTrend?.onChange((settings, needsRecompute) => {
  if (needsRecompute && currentCandles?.length) renderComputed(currentCandles, currentDailyCandles);
});

el.loginForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = el.loginUsername.value.trim();
  const password = el.loginPassword.value;
  el.loginButton.disabled = true;
  el.loginError.textContent = '';
  setLoginInfo('');
  try {
    if (authMode === 'register') await register();
    else await login(username, password);
  } catch (error) {
    if (error.data?.sessionId) {
      askMt5Id(error.data.sessionId);
      return;
    }
    el.loginError.textContent = error.message;
  } finally {
    el.loginButton.disabled = false;
  }
});

el.logout?.addEventListener('click', async () => {
  const sessionId = authState.sessionId;
  if (!sessionId) {
    openLogin();
    return;
  }
  clearAuthSession();
  syncAuthUi();
  reloadChartIfTierChanged();
  try {
    await authPost('/api/auth/logout', { sessionId });
  } catch (error) {
    console.warn(error);
  }
});

document.querySelectorAll('#loginCloseButton, #loginSkipButton').forEach((button) => {
  button.addEventListener('click', () => el.authScreen?.classList.add('hidden'));
});

document.querySelector('#passwordToggle')?.addEventListener('click', (event) => {
  const show = el.loginPassword.type === 'password';
  el.loginPassword.type = show ? 'text' : 'password';
  event.currentTarget.textContent = show ? 'Ẩn' : 'Hiện';
  event.currentTarget.setAttribute('aria-pressed', String(show));
});

el.kickLoginAgain?.addEventListener('click', () => {
  el.sessionKickNotice?.classList.add('hidden');
  openLogin();
});

hiddenPriceLevels = loadHiddenPriceLevels();
syncSignalFilterMenu();
syncLevelVisibilityControls();
syncTimeframeButtons();
bootApp();

// The live price ticker ("XAUUSD 5m TRADINGVIEW OANDA LIVE 3678.85 13:04:43")
// is hidden: the price already sits on the price scale. The pill still shows
// loading and error messages.
if (el.status) {
  const syncStatusVisibility = () => {
    const text = el.status.textContent || '';
    el.status.classList.toggle('status-live-hidden', /\bLIVE\b|delayed feed/.test(text));
  };
  new MutationObserver(syncStatusVisibility).observe(el.status, { childList: true, characterData: true, subtree: true });
  syncStatusVisibility();
}
