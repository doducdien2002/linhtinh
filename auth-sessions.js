// Sign-in sessions. An account can be signed in on any number of devices; each
// device has one session.
const MAX_SESSIONS = 800; // they all live in one Firestore document (1 MB)

function revokeSession(session, reason, now = new Date().toISOString()) {
  if (!session || session.revokedAt) return;
  session.revokedAt = now;
  session.revokedReason = reason;
}

// Signs the account out everywhere (except `keepId`, when given).
function revokeUserSessions(store, user, reason, keepId = '') {
  for (const session of store.sessions) {
    if (session.userId === user.id && session.id !== keepId) revokeSession(session, reason);
  }
  if (user.activeSessionId !== keepId) user.activeSessionId = '';
}

// Adds a session. The same device signing in again replaces its old session.
// Sessions that ended more than a day ago are dropped (kept until then so the
// device can still be told why it was signed out).
function addSession(store, session, now = Date.now()) {
  const dayAgo = now - 86400000;
  store.sessions = store.sessions.filter((item) => {
    if (session.deviceId && item.userId === session.userId && item.deviceId === session.deviceId) return false;
    const ended = Date.parse(item.revokedAt || item.expiresAt);
    return !(ended < dayAgo);
  });
  store.sessions.push(session);
  if (store.sessions.length > MAX_SESSIONS) {
    // Make room: signed-out sessions first, then the least recently used.
    store.sessions = store.sessions
      .sort((a, b) => Number(Boolean(b.revokedAt)) - Number(Boolean(a.revokedAt))
        || String(a.lastSeenAt || '').localeCompare(String(b.lastSeenAt || '')))
      .slice(-MAX_SESSIONS);
  }
}

module.exports = { MAX_SESSIONS, addSession, revokeSession, revokeUserSessions };
