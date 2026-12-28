const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_SESSIONS, addSession, revokeUserSessions } = require('../auth-sessions');

const NOW = Date.UTC(2026, 11, 28);
const iso = (offset) => new Date(NOW + offset).toISOString();
const DAY = 86400000;
const session = (id, userId, deviceId, extra = {}) => ({
  id, userId, deviceId, lastSeenAt: iso(0), expiresAt: iso(14 * DAY), revokedAt: '', ...extra,
});
const ids = (store) => store.sessions.map((item) => item.id);

test('a second device does not sign the first one out', () => {
  const store = { sessions: [] };
  addSession(store, session('a', 'u1', 'phone'), NOW);
  addSession(store, session('b', 'u1', 'laptop'), NOW);
  assert.deepEqual(ids(store), ['a', 'b']);
  assert.ok(store.sessions.every((item) => !item.revokedAt));
});

test('the same device keeps one session; long-ended ones are dropped', () => {
  const store = { sessions: [
    session('old', 'u1', 'phone'),
    session('other', 'u2', 'phone'),
    session('kicked-now', 'u1', 'x', { revokedAt: iso(-1000) }),
    session('kicked-long-ago', 'u1', 'y', { revokedAt: iso(-2 * DAY) }),
    session('expired', 'u1', 'z', { expiresAt: iso(-2 * DAY) }),
  ] };
  addSession(store, session('new', 'u1', 'phone'), NOW);
  assert.deepEqual(ids(store), ['other', 'kicked-now', 'new']);
});

test('kick and lock reach every device of that account only', () => {
  const store = { sessions: [session('a', 'u1', 'phone'), session('b', 'u1', 'laptop'), session('c', 'u2', 'pc')] };
  const user = { id: 'u1', activeSessionId: 'a' };
  revokeUserSessions(store, user, 'admin_kick');
  assert.deepEqual(store.sessions.filter((item) => item.revokedAt).map((item) => item.id), ['a', 'b']);
  assert.equal(user.activeSessionId, '');
});

test('when full, the least recently used session goes first', () => {
  const store = { sessions: [] };
  for (let i = 0; i < MAX_SESSIONS; i += 1) store.sessions.push(session(`s${i}`, `u${i}`, 'd', { lastSeenAt: iso(i === 5 ? -DAY : 0) }));
  addSession(store, session('new', 'v', 'd', { lastSeenAt: iso(1) }), NOW);
  assert.equal(store.sessions.length, MAX_SESSIONS);
  assert.equal(ids(store).includes('s5'), false);
  assert.equal(ids(store).includes('new'), true);
});
