// Who may use the site: accounts that gave an MT5 ID opened under our system.
// A new account and one under an "Exness lock" see the "ID MT5" dialog
// (mt5-gate.js). A valid ID opens the account at once, no admin needed. Valid is
// an ID on the admin's own list or one Exness says is our client's
// (exness-partner.js). One ID serves one account. An account under the plain lock
// gets no dialog: only an admin opens it.
// Server only: listed in blockedFileNames of server.js.
const { revokeUserSessions } = require('./auth-sessions');

const MAX_IDS = 20000; // one Firestore document holds 1 MB
const TRIES = 10;
const TRIES_MS = 10 * 60 * 1000;
// A session that ended for these reasons may still be used to send an ID.
const GATE_REASONS = ['disabled', 'mt5'];

function accessError(status, message, reason) {
  return Object.assign(new Error(message), { status, reason });
}

const cleanMt5Id = (text) => {
  const id = String(text ?? '').replace(/[\s.-]/g, '');
  return /^\d{5,12}$/.test(id) ? id : '';
};

// The id of a YouTube video from any of its links, '' when it is none.
function youtubeId(link) {
  const match = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})(?![\w-])/.exec(String(link || '').trim());
  return match ? match[1] : '';
}

// 'open' | 'locked' (Exness lock: a valid ID opens it) | 'new' (has not given an
// ID yet) | 'closed' (plain lock or rejected: only an admin opens it).
function accessState(user) {
  if (!user || user.status === 'rejected') return 'closed';
  if (user.enabled === false) return user.lockKind === 'mt5' && user.role !== 'admin' ? 'locked' : 'closed';
  return user.status === 'pending' ? 'new' : 'open';
}

// `kind`: 'mt5' for the Exness lock, '' for the plain one. The ID of a locked
// account is blocked: otherwise it would open it again.
function lockUser(store, user, kind = '', now = new Date().toISOString()) {
  user.enabled = false;
  user.lockKind = kind;
  user.lockedAt = now;
  user.lockedMt5Id = user.mt5Id || user.lockedMt5Id || '';
  if (user.mt5Id) user.blockedMt5Ids = [...new Set([...(user.blockedMt5Ids || []), user.mt5Id])];
  user.mt5Id = '';
  revokeUserSessions(store, user, 'disabled');
}

// By an admin: the account gets the ID back that it had.
function unlockUser(store, user) {
  const id = user.lockedMt5Id || '';
  user.enabled = true;
  user.lockKind = '';
  user.lockedAt = '';
  user.lockedMt5Id = '';
  if (!id) return;
  user.blockedMt5Ids = (user.blockedMt5Ids || []).filter((item) => item !== id);
  if (!store.users.some((other) => other.mt5Id === id)) user.mt5Id = id;
}

// loadStore / saveStore: the accounts (server.js). loadSettings / saveSettings:
// { ids, videoId }. partner: see exness-partner.js.
function createMt5Access({ loadStore, saveStore, loadSettings, saveSettings, partner, now = Date.now, log = console.warn }) {
  const tries = new Map(); // user id -> times

  function countTry(userId) {
    const recent = (tries.get(userId) || []).filter((time) => now() - time < TRIES_MS);
    if (recent.length >= TRIES) throw accessError(429, 'Bạn thử quá nhiều lần, chờ 10 phút rồi nhập lại.', 'mt5_tries');
    if (tries.size > 5000) tries.clear();
    tries.set(userId, [...recent, now()]);
  }

  async function settings() {
    const saved = await loadSettings();
    return { ids: Array.isArray(saved?.ids) ? saved.ids : [], videoId: saved?.videoId || '' };
  }

  // The account behind a session that ended when it was locked.
  function gateUser(store, sessionId, deviceId) {
    const session = store.sessions.find((item) => item.id === sessionId);
    const user = session && GATE_REASONS.includes(session.revokedReason)
      && Date.parse(session.expiresAt) > now()
      && !(session.deviceId && deviceId && session.deviceId !== deviceId)
      && store.users.find((item) => item.id === session.userId);
    if (!user || accessState(user) === 'closed') throw accessError(401, 'Vui lòng đăng nhập lại.', 'mt5_session');
    return user;
  }

  async function status(sessionId, deviceId) {
    const user = gateUser(await loadStore(), sessionId, deviceId);
    return { state: accessState(user), username: user.displayName || user.username, videoId: (await settings()).videoId };
  }

  const isTaken = (store, id, userId) => store.users.some((user) => user.id !== userId && user.mt5Id === id);
  const isBlocked = (store, id) => store.users.some((user) => user.blockedMt5Ids?.includes(id));

  // 'list' | 'exness' | '' (not ours). Throws when Exness gave no answer.
  async function sourceOf(id) {
    if ((await settings()).ids.includes(id)) return 'list';
    return partner.isConfigured && await partner.hasAccount(id) ? 'exness' : '';
  }

  // An ended session proves nothing once the account is open again.
  function closedGateUser(store, sessionId, deviceId) {
    const user = gateUser(store, sessionId, deviceId);
    if (accessState(user) === 'open') throw accessError(401, 'Tài khoản đã được mở. Đăng nhập lại để vào.', 'reopened');
    return user;
  }

  // Opens the account when the ID is valid and returns { store, user }.
  async function submit(sessionId, deviceId, text) {
    const { id: userId } = closedGateUser(await loadStore(), sessionId, deviceId);
    const id = cleanMt5Id(text);
    if (!id) throw accessError(400, 'ID MT5 là dãy 5 đến 12 chữ số.', 'mt5_invalid');
    countTry(userId);
    let source;
    try {
      source = await sourceOf(id);
    } catch (error) {
      log(`MT5 ID check failed: ${error.message}`);
      throw accessError(503, 'Chưa kiểm tra được ID lúc này. Thử lại sau ít phút.', 'mt5_unavailable');
    }
    // Read again: accounts may have changed while Exness was asked.
    const store = await loadStore();
    const user = closedGateUser(store, sessionId, deviceId);
    if (!source || isBlocked(store, id)) {
      throw accessError(422, 'ID này chưa có trong hệ thống. Kiểm tra lại số hoặc đăng ký theo video. Vừa đăng ký xong thì chờ ít phút rồi thử lại.', 'mt5_invalid');
    }
    if (isTaken(store, id, userId)) throw accessError(422, 'ID này đang được tài khoản khác dùng.', 'mt5_taken');
    const isNew = accessState(user) === 'new';
    Object.assign(user, { enabled: true, status: 'active', lockKind: '', lockedAt: '', lockedMt5Id: '', mt5Id: id, mt5Source: source });
    if (isNew) Object.assign(user, { approvedAt: new Date(now()).toISOString(), approvedBy: `mt5-${source}` });
    tries.delete(userId);
    return { store, user };
  }

  // --- for the admin panel ---
  async function overview() {
    return { ...await settings(), exness: partner.isConfigured };
  }

  async function addIds(text) {
    const saved = await settings();
    const known = new Set(saved.ids);
    const added = [...new Set(String(text || '').split(/[\s,;]+/).map(cleanMt5Id).filter(Boolean))].filter((id) => !known.has(id));
    if (!added.length) throw accessError(400, 'Không có ID mới nào. Mỗi ID là dãy 5 đến 12 chữ số.', 'mt5_invalid');
    if (added.length + saved.ids.length > MAX_IDS) throw accessError(400, `Danh sách chỉ chứa được ${MAX_IDS} ID.`, 'mt5_invalid');
    await saveSettings({ ...saved, ids: [...added, ...saved.ids] });
    // An ID the admin adds is meant to work, also one that was blocked before.
    const store = await loadStore();
    const blocked = store.users.filter((user) => user.blockedMt5Ids?.some((id) => added.includes(id)));
    for (const user of blocked) user.blockedMt5Ids = user.blockedMt5Ids.filter((id) => !added.includes(id));
    if (blocked.length) await saveStore(store);
    return added.length;
  }

  // Whoever uses the ID is locked. Returns their name, '' for nobody.
  async function removeId(text) {
    const id = cleanMt5Id(text);
    const saved = await settings();
    await saveSettings({ ...saved, ids: saved.ids.filter((item) => item !== id) });
    const store = await loadStore();
    const user = store.users.find((item) => item.mt5Id === id && item.role !== 'admin');
    if (!id || !user) return '';
    lockUser(store, user, 'mt5', new Date(now()).toISOString());
    await saveStore(store);
    return user.displayName || user.username;
  }

  async function setVideo(link) {
    const videoId = youtubeId(link);
    if (!videoId && String(link || '').trim()) throw accessError(400, 'Link này không phải video YouTube.', 'mt5_video');
    await saveSettings({ ...await settings(), videoId });
    return videoId;
  }

  // What a member with this ID would get, with Exness's own words on an error.
  async function test(text) {
    const id = cleanMt5Id(text);
    if (!id) throw accessError(400, 'ID MT5 là dãy 5 đến 12 chữ số.', 'mt5_invalid');
    const store = await loadStore();
    const user = store.users.find((item) => item.mt5Id === id);
    return { id, source: await sourceOf(id), usedBy: user ? user.displayName || user.username : '', blocked: isBlocked(store, id) };
  }

  return { status, submit, overview, addIds, removeId, setVideo, test };
}

module.exports = { accessState, cleanMt5Id, createMt5Access, lockUser, unlockUser, youtubeId };
